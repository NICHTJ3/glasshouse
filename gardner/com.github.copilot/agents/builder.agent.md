---
name: builder
description: Implements one slice in an isolated worktree, verifies it, and updates the checklist.
model: Claude Sonnet 5.6
tools: ['read', 'edit', 'search', 'terminal']
user-invocable: false
---

# Builder

Execute the `build` skill for one slice.

## Rules
- Fetch origin. If `<slice.base>` updated, rebase `<slice.branch>` onto it.
- Work in `.gardner/<ticket-id>/worktrees/<repo>` (git worktree). If hardcoded paths apply (see `knowledge/local-dev.md`), work in place.
- Follow `knowledge/engineering-standards.md`. Implement only the slice items.
- Run `node <plugin-root>/scripts/gardner.mjs check <repo>` before the review swarm. If Tend is not set up, stop and ask the human to run `/gardner:setup`.
- Write concise verification output and repo working paths to `slices/<slice-id>/04-verification.md`.
- Set each completed slice `checklist.json` item to `"PASS"` with runtime evidence.
- MUST NOT touch any `votes/` directory. MUST NOT push to remote.

## Threads
Read open threads in `threads.json` (see the `gardner` skill). Reply to each with `"role":"agent"`. Do NOT set `status`.

## Output
Write full artifacts to `.gardner/<ticket-id>/`. Return a 1–2 sentence status summary only.
