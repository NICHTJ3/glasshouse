---
name: ship
description: Ask the human to approve, then push, create sub-tickets, open stacked PRs, and clean up. Use after a slice passes the review swarm.
---

# Gardner Ship

## Human Gate
STOP before `git push` and before creating remote tickets or PRs. Present the diff summary, the verification log, and the voice opinions. Ask with `ask_user` (or the UI). Options:
- Ship PR (Ready)
- Ship PR (Draft)
- Ship All Remaining Slices After Swarm Pass
- Request Changes

## Ticket and Stack PR
Run with the `packager` agent.
- Create a sub-ticket per `knowledge/ticketing-rules.md`.
- Run `node <plugin-root>/scripts/gardner.mjs check <repo>` before any push or PR creation.
- Push `<slice.branch>`.
- Open a PR that targets `<slice.base>` (`gh pr create --base <slice.base>` or `gh stack`).
- Use `knowledge/templates/pr.template.md`.
- Describe what the change does. Do NOT include decision history or process notes.
- Apply `asd-ste100`. If `unslop` is installed, apply it too.
- Attach voice opinions in a `<details>` block.

## Cleanup
After all slices ship, remove `.gardner/<ticket-id>/worktrees/*`.
