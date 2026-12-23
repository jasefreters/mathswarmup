# Napkin runbook

Rules that keep coming up here. Reprioritise on every read, keep at most 10 per category, and drop what no longer matters.

## Execution & validation
1. **[2026-12-23] Answers must be proved, not trusted**
   Do instead: work each one out, then run `node --test tests/*.test.js`, which answers all 3,200 in a browser.
2. **[2026-12-23] Some answer parts have no single stored answer**
   Do instead: `expr` questions accept many answers, so the test builds one. Copy that when adding a new open type.

## Domain behaviour guardrails
1. **[2026-12-23] Modelling tools never block an answer**
   Do instead: let only the answer parts decide Check.
