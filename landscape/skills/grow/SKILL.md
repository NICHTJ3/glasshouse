---
name: grow
description: Turn a ticket, epic, or idea into reviewed, stacked pull requests. Use for /landscape:grow or to set up, check status, open the UI, learn, or abort.
---

# Grow

State root: `.landscape/<ticket-id>/`. Reserve `tend` and `knowledge` (case-insensitive); do NOT use them as ticket IDs.

## Dependencies

Use the available integrations for the selected ticket, documentation, and code hosting providers. An Atlassian MCP server may provide Jira tickets or Confluence docs; other configured tools may serve those or other providers.

- Use the provider identified by the ticket or document link, the user's request, or the repository's configuration. If the provider or project is ambiguous, ask the human.
- Check that the selected tool supports the required operation. Do not send project content to another provider as a fallback.
- Require a ticket integration only when reading or creating remote tickets, a docs integration only when relevant remote docs are needed, and a code hosting integration when creating PRs.
- If a required operation cannot be performed, stop at that step and report the missing capability.

For all written output, follow `<plugin-root>/skills/writing-style/SKILL.md`. Pass this path to each agent that produces written output.

## Knowledge

- Resolve `knowledge/` references with `node <plugin-root>/scripts/knowledge.mjs list <repo|-> <scope>`. Use `-` when no repository is identified. Scope is a relative file or directory such as `domains` or `engineering-standards.md`; `.` lists all files. The JSON maps relative paths to effective files.
- Repository files in `<repo>/.landscape/knowledge/` replace global files at the same relative path; global files in `$XDG_CONFIG_HOME/landscape/knowledge/` (or `~/.config/landscape/knowledge/` when unset or relative) replace bundled files. Resolve each repository separately. Pass agents mappings for relevant paths, the repository, and the lookup commands.
- Search effective files with `node <plugin-root>/scripts/knowledge.mjs search <repo|-> <scope> <regex>`. It returns matching paths, not contents. Use narrow scopes and patterns; use `rg -n -C 2 -- <regex> <paths>` for snippets, then read surrounding context as needed. Narrow or paginate large results before drawing conclusions. Do not search raw layers, which include shadowed files.
- List the `voices` scope and select direct `voices/*.md` files. Inspect their `applies_to` fields with `rg` before reading matching voices. If none exist, skip voice agents. Report missing or unclear metadata. Pass each voice agent its resolved path and unique safe `voice-<name>` vote ID (`[A-Za-z0-9_.-]+`). If multi-repository document review finds different files for the same name, give each a stable, distinct ID. Run a shared file only once.
- If lookup or search fails, stop and report the error. Reread after knowledge changes.

## Pipeline

Read the matching reference under `<plugin-root>/skills/grow/references/` for each step. Pass the plugin root and reference path to each agent.

| Step | Reference | Agent | Runs for |
| ---- | ----- | ----- | -------- |
| 1. Recon and triage | `recon.md` | investigator | all tiers |
| 2–3. Grill, PRD, engineering design, slices | `spec.md` | architect | tier 1, 2 |
| 4. Document board | `review.md` (docs) | board-*, voice | tier 2 |
| 5a. Build and verify | `build.md` | builder | all tiers |
| 5b. Code review swarm | `review.md` (code) | board-*, voice | all tiers |
| 5c–6. Human gate, PR, cleanup | `ship.md` | packager | all tiers |
| Model setup | `setup.md` | orchestrator | before first ticket |
| Recurring corrections and checks | `tend` skill | orchestrator and plugin hook | on request and after setup |

## Input

Accept a ticket, an epic, or an idea.
- Ticket or epic: Use its key or issue number as `<ticket-id>`. Read it from its selected provider. Record the provider and ticket link in `01-context.md` for later steps.
- Idea (free text, no key): Derive a lowercase kebab-case `<ticket-id>` from the idea. Save the original text to `00-idea.md`. Create no remote ticket before the human gate.
- Epic: Default to tier 2 unless `--tier` overrides.
- If the ticket ID is `tend` or `knowledge` in any letter case, stop and ask for a different local ticket ID.

## Human review

- Chat and the optional UI are available together for every ticket. One UI shows all active tickets on a board; open a card to review it. Each ticket and slice keeps its own approvals and threads.
- Save the original idea or the fetched ticket's title, body, and link to `00-ticket.md`. For a proposed child, its ticket content comes from `proposal.json`. Present the content and wait for approval before recon or other work. Fetching the source ticket is allowed before this gate.
- For tier 2, approve the PRD before drafting the engineering requirements and design document; approve that document before drafting proposed work and slices. These are separate artifacts and gates. Revisit downstream work if an upstream document changes.
- Before working on a proposed child, check that its parent currently approves the child in `proposals.json`. Repeat the check up the parent chain; stop on a missing parent, invalid proposal, cycle, or stale approval. Each child also needs its own ticket approval and review gates.
- At each gate, run `node <plugin-root>/scripts/approvals.mjs state <ticket-id>` from the workspace root. Require `artifacts.ticket.approved`, `artifacts.prd.approved`, `artifacts.requirements.approved`, or `artifacts.tickets.approved` for the relevant artifact; require `docsReview.approved` or the matching slice's `review.approved` for a review gate. Recheck immediately before advancing or creating remote tickets. Missing, stale, or false approval blocks progress.
- The human can approve in the UI or in chat, regardless of whether the UI is open. An approval from either is visible in both. Use UI threads and chat feedback to discuss changes; the human resolves UI threads.
- For a chat approval, present the current content from `state` and obtain explicit confirmation with `ask_user`. Record the same fingerprint that was presented: `node <plugin-root>/scripts/approvals.mjs artifact <ticket-id> <ticket|prd|requirements|tickets> PASS <fingerprint>` or `node <plugin-root>/scripts/approvals.mjs review <ticket-id> <docs|code> PASS <fingerprint> [slice-id]`. The command rejects changed or missing content. Do not record PASS without explicit approval.
- If the human requests changes in chat, record FAIL for the relevant artifact or review using the same command with `FAIL -` instead of `PASS <fingerprint>`. Address the feedback and request a fresh approval. Revisions also invalidate approvals automatically.
- While a gate is pending, allow the human to respond in chat or approve in the UI. Recheck shared state after either interaction. If the runtime cannot wait for UI and chat concurrently, pause and ask the human to resume after a UI action; do not require a second approval or infer one from a running server.
- Shipping still needs a separate `ask_user` confirmation; review approval does not authorize a push or PR.

## Ticket board

- Each ticket's board status is stored in `.landscape/<ticket-id>/board.json`. A new source ticket starts in Todo; a proposed child starts in Proposed. The human can drag a card; workflow progress updates the same status. Keyboard and touch users can use the card's move buttons.
- Use `node <plugin-root>/scripts/approvals.mjs state <ticket-id>` to read `board.status`. Update it with `node <plugin-root>/scripts/approvals.mjs board <ticket-id> <new-status> <current-status>`; valid values are `proposed`, `todo`, `in-progress`, `review`, `blocked`, and `done`. If the update fails, reread state rather than overwriting another change.
- Set In progress when starting or revising work, Review when waiting for a human review, and Done only after all slices ship. Set Blocked when work cannot proceed and explain the blocker in chat. Check status before each step; if the human moves a ticket to Blocked, pause that ticket until the human moves it out or explicitly clears the blocker.
- Board moves are progress indicators, not approvals or permission to ship. Never skip a gate because a card was moved.

Follow `references/setup.md` to configure models and reasoning before the first ticket. After recon identifies the affected repos, follow its selected-repository checks section for each repo before building.

## Commands

- `/landscape:grow status`: Print a markdown table of active `.landscape/*` tickets, tiers, slice progress, and pending gates. Exclude `.landscape/tend/` and `.landscape/knowledge/`. Stop.
- `/landscape:grow ui`: If port 4310 is closed, start `bun run <plugin-root>/scripts/ui.ts` in the background. Print `http://localhost:4310`. Stop.
- `/landscape:grow abort <ticket-id>`:
  - Reject `tend` and `knowledge` in any letter case; they are not tickets.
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
- The UI inbox collects pending approvals and unresolved feedback across tickets.
- Document comments can target a line or range: `<doc>|L<start>` or `<doc>|L<start>-L<end>`. Older section targets use `<doc>|## Heading`. Code comments target `<file>:<line>`.
- New line comments save their original text as `anchor`. If the text changes or moves, the UI marks the comment outdated rather than attaching it to a different line. Read and address outdated threads too.
- Before each round, read open threads. Address each one. Append a reply with `"role":"agent"` and your agent name as `author`. Do NOT set `status`. The human resolves threads.

## Agent Rule

Every sub-agent MUST return a 1–2 sentence status summary. Every sub-agent MUST write full artifacts to `.landscape/<ticket-id>/`.
