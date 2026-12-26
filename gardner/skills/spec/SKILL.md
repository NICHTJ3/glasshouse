---
name: spec
description: Resolve ambiguities, write PRD, requirements, tickets, slices, and the Default-FAIL checklist. Use for tier 1 and tier 2 tickets after recon.
---

# Gardner Spec

Run with the `architect` agent. Apply `asd-ste100` and `knowledge/ubiquitous-language.md`.

## Grilling Gate
- Identify product, edge-case, or boundary ambiguities that code and docs cannot answer.
- If none exist, skip.
- Otherwise stop. Ask numbered questions with `ask_user` (prefer multiple choice). Save replies to `01b-grill-answers.md`.

## Specs and Slices
- **tier 1**: Write a Default-FAIL `checklist.json` and a single-entry `slices.json`. Run `build`.
- **tier 2**: Fill `02-prd.md`, `03-requirements.md`, and `03b-tickets.md` from `knowledge/templates/*.template.md`.
  - Split work into reviewable vertical slices (< ~400 LOC).
  - Write a Default-FAIL `checklist.json` with each item tagged by `sliceId`.

## `slices.json`

```json
[{"id":"S1","repo":"...","branch":"feat/<ticket>-01-...","base":"main","title":"...","intent":"...","scope":["src/api/**"]}]
```

- `intent`: One sentence. State what the slice achieves. Reviewers judge the diff against it.
- `scope`: Globs for the files the slice may change. Reviewers flag changes outside it.
