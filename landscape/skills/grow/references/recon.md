# Landscape Recon & Triage

Run with the `investigator` agent or directly in the orchestrator for bounded recon. In either case, produce the same artifacts and triage.

## Recon
- Identify affected repos from the ticket and workspace. Use a bounded CLI listing when necessary (depth <= 2); do not scan unrelated repos.
- For a reported bug, follow `bugs.md` after identifying its repository. Record it unless evidence shows the current work introduced it. Tell the orchestrator when a pattern review is due.
- Read `knowledge/ubiquitous-language.md`, `knowledge/local-dev.md`, and matching `knowledge/domains/*.md`.
- Query the selected documentation provider (read-only, max 5 relevant pages) ONLY if:
  - local domain docs lack coverage, or
  - the ticket links remote docs, or
  - the human requests a scan. `--scan-confluence` explicitly selects Confluence.
- Use linked documents and the user's or repository's provider configuration to choose the source. If the source is ambiguous, ask the human. If required documentation cannot be read, report the blocker instead of substituting another provider.
- Write ephemeral ERD/PRD facts to `01-context.md`. Preserve the ticket provider and link, and record the sources of remote docs. MUST NOT create permanent domain files.

## Triage
Classify the ticket, unless `--tier 0|1|2` overrides.

| Tier | Match | Next |
| ---- | ----- | ---- |
| 0 | 1 repo, obvious, < ~50 LOC | Write 1–3 Default-FAIL items to `checklist.json` and 1 slice to `slices.json`. Run `build`. |
| 1 | 1 repo, single PR, clear boundary | Run `spec`. |
| 2 | Epic, multi-repo, or API/schema change | Run `spec`, then the document board. |

Each slice in `slices.json` MUST have `intent` and `scope` (see `spec`).
