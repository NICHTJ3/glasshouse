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

- Resolve and search `knowledge/` references using the Lookup instructions in `<plugin-root>/skills/knowledge/SKILL.md`.
- Repository files in `<repo>/.landscape/knowledge/` replace global files at the same relative path; global files in `$XDG_CONFIG_HOME/landscape/knowledge/` (or `~/.config/landscape/knowledge/` when unset or relative) replace bundled files. Resolve each repository separately. Pass agents mappings for relevant paths, the repository, and the lookup commands.
- List the `voices` scope and select direct `voices/*.md` files. Inspect their `applies_to` fields with `rg` before reading matching voices. If none exist, skip voice agents. Report missing or unclear metadata. Pass each voice agent its resolved path and unique safe `voice-<name>` vote ID (`[A-Za-z0-9_.-]+`). If multi-repository document review finds different files for the same name, give each a stable, distinct ID. Run a shared file only once.

## Pipeline

Read the matching reference under `<plugin-root>/skills/grow/references/` for each step. Pass the plugin root and reference path to each agent.

| Step | Reference | Agent | Runs for |
| ---- | ----- | ----- | -------- |
| 1. Recon and triage | `recon.md` | investigator or orchestrator | all tiers |
| Bug patterns | `bugs.md` | bug-analyst | when due or requested |
| 2–3. Grill, PRD, engineering design, slices | `spec.md` | architect | tier 1, 2 |
| 4. Document board | `review.md` (docs) | board-*, voice | tier 2 |
| 5a. Build and verify | `build.md` | builder | all tiers |
| 5b. Code review swarm | `review.md` (code) | board-*, voice | all tiers |
| 5c–6. Human gate, PR, cleanup | `ship.md` | packager or orchestrator | all tiers |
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
- Save the original idea or the fetched ticket's title, body, and link to `00-ticket.md`. Treat this content as an input, not an approval gate. For a proposed child, its content comes from `proposal.json`.
- For tier 2, approve the PRD before drafting the engineering requirements and design document; approve that document before drafting proposed work and slices. These are separate artifacts and gates. Revisit downstream work if an upstream document changes.
- Before working on a proposed child, check that its parent currently approves the child in `proposals.json`. Repeat the check up the parent chain; stop on a missing parent, invalid proposal, cycle, or stale approval. Each child also needs its own applicable review gates.
- At each gate, run `node <plugin-root>/scripts/approvals.mjs state <ticket-id>` from the workspace root. Require `artifacts.prd.approved`, `artifacts.requirements.approved`, or `artifacts.tickets.approved` for the relevant artifact; require `docsReview.approved` or the matching slice's `review.approved` for a review gate. Recheck immediately before advancing or creating remote tickets. Missing, stale, or false approval blocks progress.
- The human can approve in the UI or in chat, regardless of whether the UI is open. An approval from either is visible in both. Use UI threads and chat feedback to discuss changes; the human resolves UI threads.
- For a chat approval, present the current content from `state` and obtain explicit confirmation with `ask_user`. Record the same fingerprint that was presented: `node <plugin-root>/scripts/approvals.mjs artifact <ticket-id> <prd|requirements|tickets> PASS <fingerprint>` or `node <plugin-root>/scripts/approvals.mjs review <ticket-id> <docs|code> PASS <fingerprint> [slice-id]`. The command rejects changed or missing content. Do not record PASS without explicit approval.
- If the human requests changes in chat, record FAIL for the relevant artifact or review using the same command with `FAIL -` instead of `PASS <fingerprint>`. Address the feedback and request a fresh approval. Revisions also invalidate approvals automatically.
- While the UI is in use, run the session monitor described below. Keep chat available. Recheck shared state after a UI or chat interaction. Never infer approval from a monitor event or a running server.
- Shipping needs explicit approval for the exact push and PR. The UI can record code review and shipping approval in one action. A code review approval alone does not authorize shipping. Follow `references/ship.md` for UI or chat approval.

## Ticket board

- Each work item's board status is stored in `.landscape/<ticket-id>/board.json`. A source item starts in Todo. Proposed children stay in the parent's proposed work until they begin. The human can drag a card. Keyboard users can select a card with Space and choose a status with the arrow keys.
- Use `node <plugin-root>/scripts/approvals.mjs state <ticket-id>` to read `board.status`. Update it with `node <plugin-root>/scripts/approvals.mjs board <ticket-id> <new-status> <current-status>`; valid values are `proposed`, `todo`, `in-progress`, `review`, `blocked`, and `done`. If the update fails, reread state rather than overwriting another change.
- Set In progress when starting or revising work, Review when waiting for a human review, and Done only after all slices ship. When work cannot proceed, run `node <plugin-root>/scripts/approvals.mjs board <ticket-id> blocked <current-status> "<blocker-reason>"`. Explain the blocker in chat too. Check status before each step; if the human moves a ticket to Blocked, pause that ticket until the human moves it out or explicitly clears the blocker.
- After completing the work for a human gate, immediately run `node <plugin-root>/scripts/approvals.mjs ready <ticket-id> <prd|requirements|tickets|docs|slice-id>`. For a code gate, complete verification and the required agent reviews first. Prepare the PR draft before this command. The command checks the gate content and moves the item to Review. It does not approve the gate.
- New UI feedback, reopened threads, and FAIL votes move Review to In progress. For chat feedback, record FAIL as described above. Address the feedback and run `ready` again when the work is ready. Do not move Blocked or Done automatically.
- Board moves are progress indicators, not approvals or permission to ship. Never skip a gate because a card was moved.

Configure global models and reasoning through `/landscape:grow setup` before the first ticket. After recon identifies the affected repos, follow the selected-repository checks section of `references/setup.md` for each repo before building.

## Commands

- `/landscape:grow status`: Print a markdown table of active `.landscape/*` tickets, tiers, slice progress, and pending gates. Exclude `.landscape/tend/` and `.landscape/knowledge/`. Stop.
- `/landscape:grow ui`: Start or reuse the UI for the current workspace and start the session monitor described below. Print the UI URL.
- `/landscape:grow abort <ticket-id>`:
  - Reject `tend` and `knowledge` in any letter case; they are not tickets.
  - Run `git worktree remove --force` on `.landscape/<ticket-id>/worktrees/*`.
  - List the unpushed `feat/<ticket-id>*` branches. Ask the human to confirm with `ask_user`. Delete the branches ONLY after confirmation. If the human declines, keep them.
  - Delete `.landscape/<ticket-id>/`.
  - Stop.
- `/landscape:grow learn <ticket-id>`: Follow `references/learn.md` to propose knowledge updates. Stop.
- `/landscape:grow setup`: Ask whether to configure global settings or a private repository override, then follow `references/setup.md`. Stop.
- `/landscape:tend`: Investigate recurring mistakes and propose durable fixes or approved local checks. Stop.

## Resume Rule

On startup, inspect `.landscape/<ticket-id>/`. Skip each completed step whose artifacts exist and whose gates passed. If `--fresh` is passed, do NOT skip.

When the workspace has a `.landscape` directory, run `node <plugin-root>/scripts/workspaces.mjs register <workspace-root>`. This registers its work items with the global UI.

Run the `tend` skill to investigate recurring mistakes or change local rules.

## UI session monitor

The UI server and the agent monitor have different lifetimes. A running server does not mean an agent is listening.

1. Register the current workspace with `node <plugin-root>/scripts/workspaces.mjs register <workspace-root>`. Run `node <plugin-root>/scripts/workspaces.mjs ui` to discover a running global UI. This command checks the server and its registry. If no global UI is available and an older server occupies the port, leave the older server running and choose a free port.
2. Start the global UI server as a detached service when needed. Set `LANDSCAPE_UI_PORT` to the chosen port. Verify `/api/info` and `/api/state` respond. Check that the current workspace appears in `workspaces`.
3. Use a unique cursor file in the current agent session's private state directory. From the workspace root, start `node <plugin-root>/scripts/wait-for-ui.mjs --cursor <session-cursor> --timeout 300` as an attached background command. Use a runtime that notifies the agent when the command exits. Run one monitor per workspace session.
4. After the monitor starts, read current approvals, board status, and open feedback. This closes the gap between opening the UI and starting the monitor. Resume any currently approved shipping work without waiting for a new event. Address unanswered human messages and append agent replies. Only the human resolves threads.
5. On exit 0, read the reported events and current state. For feedback, inspect all human messages in the thread. An agent reply may precede a concurrent human message. Address feedback and run `ready` after verification and required reviews. When a review passes, advance to the next gate. For a current ship approval, immediately follow `references/ship.md` without another prompt. Recheck all gates before each remote action. Re-arm the monitor with the same cursor after handling the events.
6. On exit 2, check any pending merge that the human explicitly requested. Re-arm the monitor while the UI session remains active. Never run multiple waits with the same cursor.
7. If the runtime cannot deliver background completion notifications, tell the human automatic monitoring is unavailable. Check feedback and approvals when the human resumes the session. Stop the monitor when the UI session ends. Do not stop a server owned by another session.

The monitor reports new human messages, unanswered messages, thread status changes, board moves, and approval writes. It does not approve, push, create PRs, or interrupt a running tool. Unanswered messages remain pending until an agent replies or the human resolves them. If a message cannot be addressed, explain the blocker instead of repeatedly restarting the monitor.

## Agent Settings

Use global model settings for work not scoped to one repository. For repository-scoped work, run `node <plugin-root>/scripts/models.mjs read <repo>` and apply its overrides per field over the global settings. Read once per repository per phase; reread after settings change. Do not change global settings to apply an override. Report overrides that cannot be read, applied, or verified.

Code reviewers MUST run on a different model family than the builder of the slice. Verify the effective families before each code review round. Reviewers may share a family with one another; select them for their distinct review scopes. If the effective families cannot be verified, stop before the code review gate and ask the human to configure them.

At the first ticket in each session, ask whether the human allows per-task effort adjustments. If approved, lower the configured effort one step for routine work or raise it one step for unusually difficult work. Use the ladder in `setup.md`, stay within supported levels and at or below `xhigh`, and keep the model family. Adjust invocations only, not saved settings. If unsupported, use the configured effort and report the limitation. Use the default context window unless the task needs more.

## Work Allocation

- Use CLI tools for deterministic work such as listing files, computing diff size, running checks, and reading or updating structured state. Use agents for work requiring investigation, implementation, or judgment, not for wrapping a command.
- For bounded recon or packaging, the orchestrator may perform the role directly, following its reference and producing the same artifacts. Keep the builder and required reviewers independent; do not replace their review with an orchestrator check.
- Use one builder per slice. Before parallel work, identify dependencies and shared writes; run slices in parallel only when their dependencies are complete, their gates have passed, and their worktrees, branches, and writable artifacts do not overlap. Otherwise run serially. Do not race agents by default.
- Give each agent a self-contained goal, bounded scope, file pointers, output path, verification requirements, and expected result. For parallel work, give each worker its own writable output. Wait for every required result; a missing or failed result is not a pass.
- Use a fresh agent for independent work. Reuse an agent when its retained context is useful; give a fresh retry the original brief, feedback, and prior results.
- Select the smallest applicable reviewer set using `review.md`. Never skip required approvals or verification to save tokens.
- After a bug is recorded, check the repository register. Start `bug-analyst` when a pattern review is due or a pattern is suspected. If the agent is unavailable, the orchestrator follows `bugs.md`. The analyst writes its full artifact to the repository bug register.

## Feedback Threads

Humans and agents discuss work in threads. Threads persist in `threads.json`.
- Docs: `.landscape/<ticket-id>/threads.json`.
- Code: `.landscape/<ticket-id>/slices/<slice-id>/threads.json`.
- Code review and shipping approvals cover both files. An approval applies only to the thread content present when it was recorded. The UI stamps `statusChangedAt` on each Resolve or Reopen.
- Thread: `{"id","target","phase","status":"open|resolved","messages":[{"author","role":"human|agent","body","at"}]}`.
- The UI inbox collects pending approvals and unresolved feedback across tickets.
- Document comments can target a line or range: `<doc>|L<start>` or `<doc>|L<start>-L<end>`. Older section targets use `<doc>|## Heading`. Code comments target `<file>:<line>`.
- New line comments save their original text as `anchor`. If the text changes or moves, the UI marks the comment outdated rather than attaching it to a different line. Read and address outdated threads too.
- Before each round, read open threads. Address each one. Append a reply with `"role":"agent"` and your agent name as `author`. Do NOT set `status`. The human resolves threads.

## Agent Rule

Every sub-agent MUST return a 1–2 sentence status summary. Write full artifacts to `.landscape/<ticket-id>/`. The bug analyst writes its artifact to the repository bug register.
