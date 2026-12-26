---
name: build
description: Implement one slice in an isolated worktree and record verification evidence. Use for each slice in slices.json.
---

# Gardner Build & Verify

Run with the `builder` agent, once per slice.

- Fetch origin. If `<slice.base>` updated, rebase `<slice.branch>` onto it.
- Isolate with `git worktree` under `.gardner/<ticket-id>/worktrees/<repo>`. If hardcoded paths apply (for example IIS bindings in `local-dev.md`), work in place.
- Read the matching `knowledge/domains/*.md`. Use its "How to drive" and "What usually lies" sections to produce runtime evidence.
- Implement only the slice `intent`. Stay inside the slice `scope`.
- Run `node <plugin-root>/scripts/gardner.mjs check <repo>` before the review swarm. If Tend is not set up, stop and ask the human to run `/gardner:setup`.
- Record concise verification output and repo working paths in `slices/<slice-id>/04-verification.md`.
- Set the slice `checklist.json` items to `"PASS"` with runtime evidence. "It compiles" is NOT evidence.
- MUST NOT touch any `votes/` directory. MUST NOT push.

Next: run `review` (code).
