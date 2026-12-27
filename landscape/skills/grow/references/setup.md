# Landscape Setup

Configure agent models and reasoning once per user. Re-run to change them. Discover repository tools only when a task or the human needs checks.

## Model and Reasoning Budget

- Detect the models and reasoning levels available to subagents in the current runtime. Never invent a model ID or assume entitlement.
- Read the existing settings for `architect`, `builder`, `investigator`, `packager`, `board-domain`, `board-security`, `board-staff`, and `voice`. Keep existing choices unless the human approves changes.
- Ask the human to choose a reasoning budget. Offer `small`, `medium`, and `large`.
- Use the following Copilot model candidates as starting points, only if the runtime exposes them for the role. They are not claims of entitlement or measured superiority. For other clients, propose available models suited to the same jobs.

| Roles | Starting candidate | Alternative candidate |
| --- | --- | --- |
| architect, builder | `claude-sonnet-5.6` | `gpt-6.1-terra` |
| board-staff | `gpt-6.1-terra` | `claude-sonnet-5.6` |
| board-security | `gemini-4-hydrogen` | `gpt-6.1-terra` |
| investigator, packager | `gpt-6-luna` | `claude-haiku-5.5` |
| board-domain, voice | `grok-4.7` | `gemini-4-hydrogen` |

- Pick reviewers from different model families than their author and one another; prefer different providers when available. If a candidate is unavailable, choose from the detected models using role suitability and current published pricing. If cost or capability is unknown, say so instead of claiming a saving or a best model.
- Start with these `large` targets: `xhigh` for architect and builder; `high` for board-security and board-staff; `medium` for investigator, packager, board-domain, and voice.
- For `medium`, lower each target one step. For `small`, lower each target two steps. Use the ladder `xhigh`, `high`, `medium`, `low`; never go below `low`.
- The preset adjusts reasoning, not the required reviewers or their gates. It is NOT a spending limit.
- If a model does not offer a target level, show the available levels and ask the human to choose. Offer `inherit` when supported.
- Show a role-by-role table of model IDs and effort levels. Allow the human to change individual roles. Select enough distinct reviewer families for the roles that can run together, including multiple voices. When a role needs multiple models, obtain approval for per-invocation selections; retain its saved default. If a family cannot be determined or enough families are unavailable, ask for verifiable choices.
- Show known relative costs and unknowns alongside the table. An inherited or automatic selection is not evidence of a different family; verify every effective family before review. Revisit choices when availability, prices, or observed results change.
- When usage and task outcomes are available, compare like-for-like work, including retries and review findings, before claiming a configuration saves tokens or maintains quality.
- Obtain approval before writing settings. On a re-run, preserve choices not explicitly changed.
- In Copilot CLI, merge only the approved agent entries into `subagents.agents` in `${COPILOT_HOME:-~/.copilot}/settings.json`, or guide the human through `/subagents`. These user settings apply beyond Landscape. Preserve unrelated settings and JSONC comments.
- For another client, use its supported per-agent settings. If it cannot apply a selection, report that limitation instead of claiming the choice took effect.
- Confirm the effective settings through the runtime. If they cannot be confirmed, report that verification is pending.
- If the project has no documented way to verify real behavior, record that gap. During a build, use the verification procedure in `build.md`; obtain approval before adding a permanent harness or installing dependencies.

## Optional Credit Limit

- Ask whether the human wants a session AI-credit limit. Do NOT infer a monetary amount from the reasoning budget.
- In Copilot CLI, the human can use `/limits set max-ai-credits <credits>` or start a session with `--max-ai-credits <credits>`. Explain that the limit is session-wide, has a minimum of 30 credits, and is a post-call soft limit.
- Confirm a limit only if the runtime reports it. Do NOT claim Landscape enforces a hard spending cap.

## Checks for a Selected Repository

- Run this section only when the human requests checks or Grow or Tend needs a specific repository. Do NOT scan the workspace during model setup.
- Confirm the Landscape plugin is enabled, the workspace is trusted, and `/env` lists its `preToolUse` hook.
- Inspect that repository's existing manifests, toolchains, lint configuration, and verification commands. A repo can contain multiple languages. For .NET, consider project and solution files, `global.json`, and existing analyzers.
- Propose existing checks as argv arrays. Ask the human which checks to enable. Do NOT install dependencies or invent rules during setup.
- For the selected repo, run `node <plugin-root>/scripts/landscape.mjs setup <repo-root>`. Add only approved checks to `.landscape/tend/rules.json`.
- Run `node <plugin-root>/scripts/landscape.mjs check <repo-root>`. Stop if setup, a check, or hook verification fails.
- Report the selected repo, active checks, and hook status. If no checks are active, say that setup is complete but no behavior was verified. Rules apply only to that repository.

## Earlier Local State

- If a repo contains `.gardner/` or `.orion/` but no `.landscape/tend/rules.json`, setup and checks stop rather than silently dropping old rules.
- Inspect the old state and the destination. Do NOT overwrite existing files.
- Copy `.gardner/tend/rules.json` or `.orion/gardner/rules.json` to `.landscape/tend/rules.json`. If both exist, ask the human which rules to retain. If neither exists, create an empty `{"version":1,"rules":[]}` file after human approval.
- Copy any ticket state that the human wants to keep into `.landscape/<ticket-id>/`. Keep the old files until the human confirms the migration.
- Re-run setup and checks. The review UI reads `.landscape/`, not the old directories.
