// Answers every question on the site with its own stored answer, in a real browser, and expects Check to pass.
// Also checks the stored data itself. Run: node --test tests/*.test.js   (needs Node 22 and Playwright with Chromium; about 1 minute)
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');

const ctx = { window: {} };
vm.createContext(ctx);
const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx);
run('config.js');
ctx.UNITS = ctx.window.UNITS;
ctx.window.window = ctx.window;
fs.readdirSync(path.join(ROOT, 'units')).forEach((f) => run('units/' + f));
run('skills.js');
const all = [];
for (const u of ctx.UNITS) u.reviews.forEach((r, d) => r.forEach((q, i) => all.push({ u, q, key: `S${u.stage}${u.ab}-${u.unit}-${d}-${i}` })));

test('every unit is complete and every question has a valid answer', () => {
  const bad = [];
  assert.strictEqual(ctx.UNITS.length, 80);
  for (const u of ctx.UNITS) if (u.reviews.length !== 8 || u.reviews.some((r) => r.length !== 5)) bad.push(`unit ${u.stage}${u.ab}-${u.unit}: not 8 reviews of 5`);
  for (const { u, q, key } of all) {
    const say = (m) => bad.push(key + ': ' + m);
    if (q.type === 'mc' && !(q.answer >= 0 && q.answer < q.options.length)) say('answer is not one of the options');
    if (q.type === 'tf' && typeof q.answer !== 'boolean') say('true/false answer missing');
    if (q.type === 'mc' && new Set(q.options.map((o) => JSON.stringify(o))).size !== q.options.length) say('two options are the same');
    if (q.img && !fs.existsSync(path.join(ROOT, u.img, q.img))) say('picture missing: ' + u.img + q.img);
    if (!ctx.window.SKILL_TAGS[key]) say('no skill tag in skills.js');
    for (const p of q.interact || []) if (p.src && !fs.existsSync(path.join(ROOT, p.src))) say('picture missing: ' + p.src);
  }
  assert.deepStrictEqual(bad, []);
});

test('Check accepts the stored answer for every question', { timeout: 280000 }, async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const bad = [], keys = all.map((x) => x.key), chunks = [];
  for (let i = 0; i < keys.length; i += 100) chunks.push(keys.slice(i, i + 100));
  const worker = async () => {
    const page = await browser.newPage();
    page.on('pageerror', (e) => bad.push('page error: ' + e.message));
    await page.route(/^https?:/, (r) => r.abort());
    // A custom day normally holds 5 questions; let the test load 100 at a time.
    await page.route(/\/app\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8').replace('.filter(Boolean).slice(0, 5)', '.filter(Boolean)') }));
    let c;
    while ((c = chunks.shift())) {
      await page.goto('about:blank');
      await page.goto('file://' + ROOT + '/index.html#day=' + c.join(','));
      bad.push(...await page.evaluate(answerAll, c));
    }
  };
  await Promise.all([1, 2, 3, 4].map(worker));
  await browser.close();
  assert.deepStrictEqual(bad.sort(), []);
});

// Runs in the page: opens each question, puts in the stored answer the way a class would, and presses Check.
function answerAll(keys) {
  const $ = (id) => document.getElementById(id), out = [];
  const byKey = (k) => { const m = /^S(\d)(\w)-(\d+)-(\d+)-(\d+)$/.exec(k); return UNITS.find((u) => u.stage == m[1] && u.ab === m[2] && u.unit == m[3]).reviews[m[4]][m[5]]; };
  const ANSWER = ['input', 'fractions', 'sum6', 'pair', 'choose', 'select', 'order', 'expr', 'sentence', 'cells', 'scale'];
  const type = (i, v) => { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); };
  const fill = {
    input: (el, p) => p.fields.forEach((f, i) => type(el.querySelector(`[data-f='${i}']`), String(f.accept ? f.accept[0] : f.value ?? f.min))),
    choose: (el, p) => p.rows.forEach((r, i) => el.querySelector(`.pill[data-r='${i}'][data-o='${[].concat(r.a)[0]}']`).click()),
    select: (el, p) => p.items.forEach((it, i) => it[1] && el.querySelector(`.pill[data-i='${i}']`).click()),
    order: (el, p) => p.answer.forEach((i) => el.querySelector(`.tok[data-i='${i}']`).click()),
    expr: (el, p) => el.querySelectorAll('.inp').forEach((inp, i) => type(inp, (p.sample || [])[i] || `${p.target + i} - ${i}`)),
    sentence: (el, p) => p.fields.forEach((f, i) => type(el.querySelector(`[data-f='${i}']`), f.sample || '')),
    cells: (el, p) => { const v = p.grid.flat().filter((c) => c && typeof c === 'object' && 'v' in c).map((c) => c.v); el.querySelectorAll('input.cell').forEach((inp, i) => type(inp, String(v[i]))); },
    scale: (el, p) => type(el.querySelector('.sc-inp'), String(p.answer)),
    fractions: (el, p) => { const got = []; for (let d = 2; got.length < p.count; d++) { const f = p.value * d + '/' + d; if (Number.isInteger(p.value * d) && !(p.exclude || []).includes(f)) got.push(f); } el.querySelectorAll('.inp').forEach((inp, i) => type(inp, got[i])); },
    sum6: (el, p) => el.querySelectorAll('.inp').forEach((inp) => type(inp, String(p.target / 2))),
    pair: (el, p) => { const a = el.querySelectorAll('.inp'), no = (x, y) => (p.exclude || []).some((e) => (e[0] === x && e[1] === y) || (e[0] === y && e[1] === x));
      for (let x = 1; x <= 200; x++) { const y = p.rule === 'area' || p.rule === 'product' ? p.target / x : p.target / 2 - x; if (y > 0 && Number.isInteger(y) && !no(x, y)) { type(a[0], String(x)); type(a[1], String(y)); return; } } },
  };
  document.querySelector("#board .tile[data-i='0']").click();
  keys.forEach((k, n) => {
    const q = byKey(k);
    try {
      if (q.type !== 'sr') {
        const right = q.type === 'mc' ? q.answer : q.answer ? 0 : 1;
        document.querySelector(`#spotBody .opt[data-i='${right}']`).click();
        const opt = document.querySelector(`#spotBody .opt[data-i='${right}']`);
        if (!opt.classList.contains('right')) out.push(k + ': the right option was not marked right');
      } else {
        const parts = [...document.querySelectorAll('#spotBody [data-part]')], kindOf = (el) => q.interact[+el.dataset.part].kind;
        const mine = parts.filter((el) => ANSWER.includes(kindOf(el)));
        if (mine.length) {
          mine.forEach((el) => fill[kindOf(el)](el, q.interact[+el.dataset.part]));
          document.querySelector('#spotBody [data-check]').click();
          const fb = document.querySelector('#spotBody [data-fb]');
          if (!fb.classList.contains('ok')) out.push(k + ' (' + mine.map(kindOf) + '): ' + fb.textContent);
        }
      }
      $('sAns').click(); // Show answer must not break anything
    } catch (e) { out.push(k + ': ' + e.message); }
    if (n < keys.length - 1) $('sNext').click();
  });
  return out;
}
