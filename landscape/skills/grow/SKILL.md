---
name: grow
description: Turn a ticket, epic, or idea into reviewed, stacked pull requests. Use for /landscape:grow or to set up, check status, open the UI, learn, or abort.
---

# Grow

State root: `.landscape/<ticket-id>/`. Reserve `tend` (case-insensitive) for local checks and reports; do NOT use it as a ticket ID.

## Dependencies

This plugin bundles none of these. Install them separately.
- `asd-ste100` skill: Apply it to all written output.
- `unslop` skill (optional): Apply it to PR descriptions only. `asd-ste100` wins on conflict.
- Confluence MCP server: Read-only recon.
- GitHub MCP server: Read tickets. Create sub-tickets and PRs.

If a required dependency is missing, stop. Tell the user what to install.

## Pipeline

Read the matching reference under `<plugin-root>/skills/grow/references/` for each step. Pass the plugin root and reference path to each agent.

| Step | Reference | Agent | Runs for |
| ---- | ----- | ----- | -------- |
| 1. Recon and triage | `recon.md` | investigator | all tiers |
| 2–3. Grill, specs, slices | `spec.md` | architect | tier 1, 2 |
| 4. Document board | `review.md` (docs) | board-*, voice | tier 2 |
| 5a. Build and verify | `build.md` | builder | all tiers |
| 5b. Code review swarm | `review.md` (code) | board-*, voice | all tiers |
| 5c–6. Human gate, PR, cleanup | `ship.md` | packager | all tiers |
| Model setup | `setup.md` | orchestrator | before first ticket |
| Recurring corrections and checks | `tend` skill | orchestrator and plugin hook | on request and after setup |

## Input

Accept a ticket, an epic, or an idea.
- Ticket or epic: Use its key as `<ticket-id>`. Read it with the GitHub MCP.
- Idea (free text, no key): Derive a lowercase kebab-case `<ticket-id>` from the idea. Save the original text to `00-idea.md`. Create no remote ticket before the human gate.
- Epic: Default to tier 2 unless `--tier` overrides.
- If the ticket ID is `tend` in any letter case, stop and ask for a different local ticket ID.

Follow `references/setup.md` to configure models and reasoning before the first ticket. After recon identifies the affected repos, follow its selected-repository checks section for each repo before building.

## Commands

- `/landscape:grow status`: Print a markdown table of active `.landscape/*` tickets, tiers, slice progress, and pending gates. Exclude `.landscape/tend/`. Stop.
- `/landscape:grow ui`: If port 4310 is closed, start `bun run <plugin-root>/scripts/ui.ts` in the background. Print `http://localhost:4310`. Stop.
- `/landscape:grow abort <ticket-id>`:
  - Reject `tend` in any letter case; it contains local checks and reports, not a ticket.
  - Run `git worktree remove --force` on `.landscape/<ticket-id>/worktrees/*`.
  - List the unpushed `feat/<ticket-id>*` branches. Ask the human to confirm with `ask_user`. Delete the branches ONLY after confirmation. If the human declines, keep them.
  - Delete `.landscape/<ticket-id>/`.
  - Stop.
- `/landscape:grow learn <ticket-id>`: Follow `references/learn.md` to propose knowledge updates. Stop.
- `/landscape:grow setup`: Follow `references/setup.md` to configure models and reasoning. Configure checks only for a repo the human selects. Stop.
- `/landscape:tend`: Investigate recurring mistakes and propose durable fixes or approved local checks. Stop.

## Resume Rule

On startup, inspect `.landscape/<ticket-id>/`. Skip each completed step whose artifacts exist and whose gates passed. If `--fresh` is passed, do NOT skip.

Run the `tend` skill to investigate recurring mistakes or change local rules.

## Agent Settings

Use the model and effort settings chosen during setup. Apply them through the current runtime when delegating. If they cannot be applied or verified, report that limitation.

Reviewers MUST run on a different model family than the author. If the effective families cannot be verified, stop before the review gate and ask the human to configure them.

## Feedback Threads

Humans and agents discuss work in threads. Threads persist in `threads.json`.
- Docs: `.landscape/<ticket-id>/threads.json`.
- Code: `.landscape/<ticket-id>/slices/<slice-id>/threads.json`.
- Thread: `{"id","target","phase","status":"open|resolved","messages":[{"author","role":"human|agent","body","at"}]}`.
- `target` is `<doc>|## Heading` for docs, or `<file>:<line>` for code.
- Before each round, read open threads. Address each one. Append a reply with `"role":"agent"` and your agent name as `author`. Do NOT set `status`. The human resolves threads.

## Agent Rule

Every sub-agent MUST return a 1–2 sentence status summary. Every sub-agent MUST write full artifacts to `.landscape/<ticket-id>/`.
