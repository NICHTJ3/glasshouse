# Landscape Ship

## Human Gate
STOP before `git push` and before creating remote tickets or PRs. Present the diff summary, the verification log, and the voice opinions. Ask with `ask_user`. Options:
- Ship PR (Ready)
- Ship PR (Draft)
- Ship All Remaining Slices After Swarm Pass
- Request Changes

Before shipping, recheck all applicable artifact and review approvals. If content has changed, return to the relevant gate.

## Ticket and Stack PR
Run with the `packager` agent or directly in the orchestrator for bounded packaging. Follow the same approvals and record the same remote state either way.
- Check the current parent and ancestor proposed-work approvals immediately before creating remote tickets or epics. Create only structured, approved proposals; if their contents, provider, or parent change, request a new approval.
- Create approved parents before children in the selected ticket provider per `knowledge/ticketing-rules.md`. Resolve `proposal:<local-id>` using the parent's recorded remote ID. Stop if the provider cannot create or link the requested type.
- After creation, record the provider, remote ID and link, and the approved proposal fingerprint in the child's `remote.json`. Reuse that record on resume; do not create the same item again. If creation's outcome is uncertain, reconcile it with the provider or human before retrying. If a created proposal changes, stop and ask how to reconcile the remote item.
- Run `node <plugin-root>/scripts/landscape.mjs check <repo>` before any push or PR creation.
- Report zero active rules as no checks run, not as verification. Use the slice verification log for behavioral evidence.
- Push `<slice.branch>`.
- Open a PR on the selected code hosting provider that targets `<slice.base>`. Use the available provider tool; for GitHub, `gh pr create --base <slice.base>` or `gh stack` can do this. If the provider cannot target the required base, stop and report the limitation.
- Use `knowledge/templates/pr.template.md`.
- Describe what the change does. Do NOT include decision history or process notes.
- Follow `<plugin-root>/skills/writing-style/SKILL.md`.
- Attach voice opinions in a `<details>` block.

## Cleanup
After all slices ship, remove `.landscape/<ticket-id>/worktrees/*`.
