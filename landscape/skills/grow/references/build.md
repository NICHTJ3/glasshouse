# Landscape Build & Verify

Run with the `builder` agent, once per slice.

- Fetch origin. If `<slice.base>` updated, rebase `<slice.branch>` onto it.
- Isolate with `git worktree` under `.landscape/<ticket-id>/worktrees/<repo>`. If hardcoded paths apply (for example IIS bindings in `local-dev.md`), work in place.
- Read the matching `knowledge/domains/*.md`. Use its "How to drive" and "What usually lies" sections to produce runtime evidence.
- Implement only the slice `intent`. Stay inside the slice `scope`.
- Follow `bugs.md` for every reported or discovered bug. Record pre-existing and unclear bugs in the repository register. Report when a pattern review is due.
- Verify each changed behavior through an existing user-facing command, app flow, or test harness. Record the setup, exact commands, observed result, and cleanup in `04-verification.md`.
- Test behavior, not implementation. Update existing tests that cover the changed behavior first. Add a test only for behavior the slice introduces or fixes; do not add tests, helpers, or fixtures beyond what the slice needs.
- Regenerate approval or snapshot files only by running the tests and accepting their output. Never hand-edit them.
- Rebuild after the last edit and before the final test run. Check that removed or renamed tests no longer run, because a build that overlaps edits can leave stale binaries.
- Start long-lived services detached so an interrupt in the shell does not stop them. Prefer a settings file over command-line overrides that a shell may parse differently.
- Run test commands from the slice worktree. A wrapper script may run against the main checkout instead; confirm which tree it uses.
- If there is no suitable way to drive the behavior, create a small, reversible verification harness in a temporary directory or worktree. Prove that it exercises the changed behavior and detects a relevant failure. Preserve workspace changes and do not install dependencies without approval.
- If real behavior cannot be exercised, record the blocker and leave the affected checklist items at `"FAIL"`. Do not advance to review.
- Run `node <plugin-root>/scripts/landscape.mjs check <repo>` before the review swarm. If setup or a check fails, run the board command in `SKILL.md` from the workspace root. Record the blocker there. If Tend is not set up, stop and ask the human to run `/landscape:grow setup`.
- A successful check with zero active rules confirms configuration only. It is not verification evidence.
- Record concise verification output and repo working paths in `slices/<slice-id>/04-verification.md`.
- Commit the slice changes and leave its worktree clean before code review. The UI reviews the committed diff against the slice base.
- Set the slice `checklist.json` items to `"PASS"` with runtime evidence. "It compiles" is NOT evidence.
- MUST NOT touch any `votes/` directory. MUST NOT push.

Next: run `review` (code).
