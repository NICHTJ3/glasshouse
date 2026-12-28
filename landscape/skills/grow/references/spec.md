# Landscape Spec

Run with the `architect` agent. Follow `<plugin-root>/skills/writing-style/SKILL.md` and `knowledge/ubiquitous-language.md`.

## Grilling Gate
- Identify product, edge-case, or boundary ambiguities that code and docs cannot answer.
- If none exist, skip.
- Otherwise stop. Ask numbered questions with `ask_user` (prefer multiple choice). Save replies to `01b-grill-answers.md`.

## Specs and Slices
- **tier 1**: Write a Default-FAIL `checklist.json` and a single-entry `slices.json`. Run `build`.
- **tier 2**: Work through these stages separately, using `knowledge/templates/*.template.md`:
  - Draft `02-prd.md` and obtain its approval in chat or the UI.
  - Use the approved PRD to draft the engineering requirements and design document in `03-requirements.md`; cover the technical approach, interfaces, requirements, and applicable operational concerns. Obtain a separate approval.
  - Use the approved engineering document to draft proposed work and reviewable vertical slices (< ~400 LOC). Give each slice its own proposed work item and PR. Write a Default-FAIL `checklist.json` tagged by `sliceId`.
  - Check both document approvals again before advancing past the document board. If an upstream document changes, revisit the downstream work and request fresh approval for anything revised.

- Before creating remote tickets or epics in any tier, create local proposals and obtain approval for each parent's proposed children. Check the approval again immediately before creation. If a proposal changes, obtain a new approval.

## Proposed work

- Give every draft a unique, stable local ID and directory `.landscape/<child-id>/`. Add its ID to the immediate parent's `proposals.json` array. Use nested parents for an epic's children; never create cycles or reuse an existing ticket ID.
- Write the exact proposal to the child's `proposal.json`. Use `type` `ticket` or `epic`; include all provider-specific fields in `fields`. `remoteParent` is `null` for a top-level item, an existing remote key or URL, or `proposal:<local-id>` for a proposed parent whose remote ID is not yet known.

```json
{"parent":"idea-id","type":"epic","title":"Export reports","body":"...","provider":"...","remoteParent":null,"fields":{}}
```

- The parent's proposed work shows its direct children and their exact contents for group approval. Drafts do not appear on the board until work starts. Each child has its own applicable reviews, feedback, and progress. Moving a card does not approve it.
- Each new work item has at most one slice and one PR. Use separate child work items for dependent slices. Record their dependencies and build them in order.
- If an existing `03b-tickets.md` is present, it can still be read, but remote creation uses the structured proposals and their current approval.

## `slices.json`

```json
[{"id":"S1","repo":"...","branch":"feat/<ticket>-01-...","base":"main","title":"...","intent":"...","scope":["src/api/**"]}]
```

- `intent`: One sentence. State what the slice achieves. Reviewers judge the diff against it.
- `scope`: Globs for the files the slice may change. Reviewers flag changes outside it.
