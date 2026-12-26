---
name: gardner
description: Turn a ticket, epic, or idea into reviewed, stacked pull requests. Use for /gardner:gardner status, ui, or abort, or to start work on a ticket.
---

# Gardner

State root: `.gardner/<ticket-id>/`. Reserve `tend` (case-insensitive) for local checks and reports; do NOT use it as a ticket ID.

## Dependencies

This plugin bundles none of these. Install them separately.
- `asd-ste100` skill: Apply it to all written output.
- `unslop` skill (optional): Apply it to PR descriptions only. `asd-ste100` wins on conflict.
- Confluence MCP server: Read-only recon.
- GitHub MCP server: Read tickets. Create sub-tickets and PRs.

If a required dependency is missing, stop. Tell the user what to install.

## Pipeline

Run each step with its skill. Each skill has one job.

| Step | Skill | Agent | Runs for |
| ---- | ----- | ----- | -------- |
| 1. Recon and triage | `recon` | investigator | all tiers |
| 2–3. Grill, specs, slices | `spec` | architect | tier 1, 2 |
| 4. Document board | `review` (docs) | board-*, voice | tier 2 |
| 5a. Build and verify | `build` | builder | all tiers |
| 5b. Code review swarm | `review` (code) | board-*, voice | all tiers |
| 5c–6. Human gate, PR, cleanup | `ship` | packager | all tiers |
| Workspace setup | `setup` | setup skill | once per workspace |
| Recurring corrections and checks | `tend` | Tend skill and plugin hook | on request and after setup |

## Input

Accept a ticket, an epic, or an idea.
- Ticket or epic: Use its key as `<ticket-id>`. Read it with the GitHub MCP.
- Idea (free text, no key): Derive a lowercase kebab-case `<ticket-id>` from the idea. Save the original text to `00-idea.md`. Create no remote ticket before the human gate.
- Epic: Default to tier 2 unless `--tier` overrides.
- If the ticket ID is `tend` in any letter case, stop and ask for a different local ticket ID.

Run `/gardner:setup` once before the first ticket in a workspace.

## Commands

- `/gardner:gardner status`: Print a markdown table of active `.gardner/*` tickets, tiers, slice progress, and pending gates. Exclude `.gardner/tend/`. Stop.
- `/gardner:gardner ui`: If port 4310 is closed, start `bun run <plugin-root>/scripts/ui.ts` in the background. Print `http://localhost:4310`. Stop.
- `/gardner:gardner abort <ticket-id>`:
  - Reject `tend` in any letter case; it contains local checks and reports, not a ticket.
  - Run `git worktree remove --force` on `.gardner/<ticket-id>/worktrees/*`.
  - List the unpushed `feat/<ticket-id>*` branches. Ask the human to confirm with `ask_user`. Delete the branches ONLY after confirmation. If the human declines, keep them.
  - Delete `.gardner/<ticket-id>/`.
  - Stop.
- `/gardner:learn <ticket-id>`: Propose knowledge updates from ticket feedback. Stop.
- `/gardner:tend`: Investigate recurring mistakes and propose durable fixes or approved local checks. Stop.
- `/gardner:setup`: Detect workspace repos and configure approved local Gardner checks. Stop.

## Resume Rule

On startup, inspect `.gardner/<ticket-id>/`. Skip each completed step whose artifacts exist and whose gates passed. If `--fresh` is passed, do NOT skip.

Run `/gardner:setup` once per workspace. It initializes Tend checks in each selected repo. Run `/gardner:tend` later to investigate recurring mistakes or change local rules.

## Agent Effort Settings

Reasoning effort is NOT agent frontmatter. Set it per agent in the Copilot CLI config (`subagents.agents.<name>.effortLevel`) or with `/subagents`.

| Agent | Model | `effortLevel` |
| ----- | ----- | ------------- |
| architect | Claude Opus 5.6 | high |
| board-domain | GPT-6.1 Sol | medium |
| board-security | GPT-6.2 Astra | high |
| board-staff | GPT-6.3 Astra | high |
| builder | Claude Sonnet 5.6 | inherit |
| investigator | GPT-6 Luna | low |
| packager | GPT-6 Luna | low |
| voice | GPT-6.2 Sol | medium |

Reviewers MUST run on a different model family than the author. The architect and builder use Claude. Every reviewer uses GPT.

## Feedback Threads

Humans and agents discuss work in threads. Threads persist in `threads.json`.
- Docs: `.gardner/<ticket-id>/threads.json`.
- Code: `.gardner/<ticket-id>/slices/<slice-id>/threads.json`.
- Thread: `{"id","target","phase","status":"open|resolved","messages":[{"author","role":"human|agent","body","at"}]}`.
- `target` is `<doc>|## Heading` for docs, or `<file>:<line>` for code.
- Before each round, read open threads. Address each one. Append a reply with `"role":"agent"` and your agent name as `author`. Do NOT set `status`. The human resolves threads.

## Agent Rule

Every sub-agent MUST return a 1–2 sentence status summary. Every sub-agent MUST write full artifacts to `.gardner/<ticket-id>/`.
