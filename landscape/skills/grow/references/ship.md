# Landscape Ship

## Human Gate
Before the human code review, write `.landscape/<ticket-id>/slices/<slice-id>/05-pr.json`. Include the exact PR title, Markdown body, and draft status: `{"title":"...","body":"...","draft":true}`. Use `knowledge/templates/pr.template.md`. Do not push or create the PR when you prepare the draft.

STOP before `git push` and before creating remote tickets or PRs. Present the exact PR title, body, repository, branch, base, and draft status. Present the diff summary, verification log, and voice opinions. A separate approval is required for each slice.

The UI action approves the current code review and the exact push and PR together. Both fingerprints must still match. For chat approval, run `node <plugin-root>/scripts/approvals.mjs state <ticket-id>`. Present the current slice's `ship` content and fingerprint. Use `ask_user` to obtain explicit approval. Record that fingerprint with `node <plugin-root>/scripts/approvals.mjs ship <ticket-id> <slice-id> PASS <fingerprint>`. Never record approval without explicit confirmation.

Before pushing and before creating the PR, recheck all applicable artifact and review approvals and require `slice.ship.approved`. If the draft, remote, branch, base, commits, review, or worktree changes, obtain a fresh approval. Recheck parent approvals before creating remote tickets.

When the current ship approval becomes valid, start packaging immediately. Do not ask for a second approval for the approved push and PR. If a gate is stale or an action fails, record the blocker on the board before stopping. Use the board command in `SKILL.md` with the current status and a specific reason. Do not overwrite a human move. Do not merge the PR unless the human explicitly requests it for that repository.

When the human explicitly requests a merge, record its repository and scope in the current session. Apply that request only to the specified PRs. Before merging, check the PR's repository, head, and base against the approved slice. If the approved PR is a draft, mark it ready before merging. Do not bypass branch protections. If checks are pending, monitor the PR and merge after they pass. Stop on conflicts or a changed head or base.

## Ticket and Stack PR
Run with the `packager` agent or directly in the orchestrator for bounded packaging. Follow the same approvals and record the same remote state either way.
- Check the current parent and ancestor proposed-work approvals immediately before creating remote tickets or epics. Create only structured, approved proposals; if their contents, provider, or parent change, request a new approval.
- Create approved parents before children in the selected ticket provider per `knowledge/ticketing-rules.md`. Resolve `proposal:<local-id>` using the parent's recorded remote ID. Stop if the provider cannot create or link the requested type.
- After creation, record the provider, remote ID and link, and the approved proposal fingerprint in the child's `remote.json`. Reuse that record on resume; do not create the same item again. If creation's outcome is uncertain, reconcile it with the provider or human before retrying. If a created proposal changes, stop and ask how to reconcile the remote item.
- Run `node <plugin-root>/scripts/landscape.mjs check <repo>` before any push or PR creation.
- Report zero active rules as no checks run, not as verification. Use the slice verification log for behavioral evidence.
- Push the approved branch to `origin` using an explicit refspec: `git push --no-follow-tags origin HEAD:refs/heads/<slice.branch>`.
- Open a PR on the selected code hosting provider that targets `<slice.base>`. Use the available provider tool; for GitHub, `gh pr create --base <slice.base>` or `gh stack` can do this. If the provider cannot target the required base, stop and report the limitation.
- Use the approved title, body, and draft status from `05-pr.json`.
- Before a retry, check the remote branch and the provider for an existing PR with the approved head and base. Reuse an exact existing PR. If the result is uncertain or the existing PR differs, stop rather than creating a duplicate or changing it.
- After you create a pull request, or reuse an exact existing pull request, record its URL before cleanup. Run `node <plugin-root>/scripts/approvals.mjs pull-request <ticket-id> <slice-id> <url>`.
- Record only the URL the provider returned for that pull request. The command rejects an unsafe URL. It also rejects a URL whose host or repository does not match the configured `origin` remote.
- Do not put the URL in `05-pr.json` or `slices.json`. Those files are part of approval fingerprints.
- If the command fails, stop. Do not create another pull request.
- On resume, read `pullRequest` from `node <plugin-root>/scripts/approvals.mjs state <ticket-id>`. If `pullRequest.url` is present, reuse that pull request. Do not create another one.
- Describe what the change does. Do NOT include decision history or process notes.
- Follow `<plugin-root>/skills/writing-style/SKILL.md`.
- Include voice opinions in a `<details>` block in the draft before approval.

## Cleanup
After all slices ship, move the item from Review to Done with the board command. If the human requested a merge, wait until the PR merges. If the board changed, reread it and do not overwrite the human's move. Then remove `.landscape/<ticket-id>/worktrees/*`.
