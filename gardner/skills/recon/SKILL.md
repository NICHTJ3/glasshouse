---
name: recon
description: Scan workspace repos, gather context, and classify a ticket into tier 0, 1, or 2. Use at the start of every Gardner ticket.
---

# Gardner Recon & Triage

Run with the `investigator` agent.

## Recon
- Scan workspace repos (depth <= 2).
- Read `knowledge/ubiquitous-language.md`, `knowledge/local-dev.md`, and matching `knowledge/domains/*.md`.
- Query Confluence MCP (read-only, max 5 recent pages) ONLY if:
  - local domain docs lack coverage, or
  - the ticket links Confluence, or
  - `--scan-confluence` is set.
- Write ephemeral ERD/PRD facts to `01-context.md`. MUST NOT create permanent domain files.

## Triage
Classify the ticket, unless `--tier 0|1|2` overrides.

| Tier | Match | Next |
| ---- | ----- | ---- |
| 0 | 1 repo, obvious, < ~50 LOC | Write 1–3 Default-FAIL items to `checklist.json` and 1 slice to `slices.json`. Run `build`. |
| 1 | 1 repo, single PR, clear boundary | Run `spec`. |
| 2 | Epic, multi-repo, or API/schema change | Run `spec`, then the document board. |

Each slice in `slices.json` MUST have `intent` and `scope` (see `spec`).
