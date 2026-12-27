---
name: setup
description: Configure Landscape agent models, reasoning, runtime tools, and repository checks. Use for /landscape:setup or /landscape:grow setup.
---

# Landscape Setup

Configure global agent models and reasoning once per user. Re-run to change them. Optional private overrides apply to one local repository. Discover repository tools only when a task or the human needs checks.

## Choose Scope

- When the human runs `/landscape:setup` or `/landscape:grow setup`, ask whether to configure global settings or a private repository override.
- For global settings, follow Model and Reasoning Budget and Optional Credit Limit below. Configure checks only when the human selects a repository.
- For a repository override, offer the current repository when identifiable, or ask the human to select one. Follow Private Repository Model Overrides below, then stop. Do not change global settings or configure Tend checks.
- Do not ask for a scope during ordinary tickets. Use the existing global settings and any applicable repository overrides.

## Model and Reasoning Budget

- Detect the models and reasoning levels available to subagents in the current runtime. Never invent a model ID or assume entitlement.
- Read the existing settings for `architect`, `builder`, `investigator`, `packager`, `bug-analyst`, `board-domain`, `board-security`, `board-staff`, and `voice`. Keep existing choices unless the human approves changes.
- Ask the human to choose a reasoning budget. Offer `small`, `medium`, and `large`.
- Use the following Copilot model candidates as starting points, only if the runtime exposes them for the role. They are not claims of entitlement or measured superiority. For other clients, propose available models suited to the same jobs.

| Roles | Starting candidate | Alternative candidate |
| --- | --- | --- |
| architect, builder | `claude-sonnet-5.6` | `gpt-6.1-terra` |
| board-staff | `gpt-6.1-terra` | `claude-sonnet-5.6` |
| board-security | `gemini-4-hydrogen` | `gpt-6.1-terra` |
| investigator, packager, bug-analyst | `gpt-6-luna` | `claude-haiku-5.5` |
| board-domain, voice | `grok-4.7` | `gemini-4-hydrogen` |

- If a candidate is unavailable, choose from the detected models using role suitability and current published pricing. If cost or capability is unknown, say so instead of claiming a saving or a best model.
- Start with these `large` targets: `xhigh` for architect and builder; `high` for board-security and board-staff; `medium` for investigator, packager, bug-analyst, board-domain, and voice.
- For `medium`, lower each target one step. For `small`, lower each target two steps. Use the ladder `xhigh`, `high`, `medium`, `low`; never go below `low`.
- The preset adjusts reasoning, not the required reviewers or their gates. It is NOT a spending limit.
- If a model does not offer a target level, show the available levels and ask the human to choose. Offer `inherit` when supported.
- Show a role-by-role table of model IDs and effort levels. Allow the human to change individual roles. Require a different model family for the builder and each code reviewer; reviewers may share a family. If a family cannot be determined, ask for a verifiable choice.
- Show known relative costs and unknowns alongside the table. An inherited or automatic selection is not evidence of a different family; verify the builder and code reviewers' effective families before code review. Revisit choices when availability, prices, or observed results change.
- When usage and task outcomes are available, compare like-for-like work, including retries and review findings, before claiming a configuration saves tokens or maintains quality.
- Obtain approval before writing settings. On a re-run, preserve choices not explicitly changed.
- In Copilot CLI, merge only the approved agent entries into `subagents.agents` in `${COPILOT_HOME:-~/.copilot}/settings.json`, or guide the human through `/subagents`. These user settings apply beyond Landscape. Preserve unrelated settings and JSONC comments.
- For another client, use its supported per-agent settings. If it cannot apply a selection, report that limitation instead of claiming the choice took effect.
- Confirm the effective settings through the runtime. If they cannot be confirmed, report that verification is pending.
- If the project has no documented way to verify real behavior, record that gap. During a build, use the verification procedure in `build.md`; obtain approval before adding a permanent harness or installing dependencies.

## Private Repository Model Overrides

Run this section when the human selects a private repository override in setup. It changes model selections, not Tend checks.

- Resolve `<repo>` to the selected Git repository. Read its overrides with `node <plugin-root>/scripts/models.mjs read <repo>`. The script stores them under `${COPILOT_HOME:-~/.copilot}/landscape/repositories/`, keyed by the local Git common directory. Worktrees share overrides; separate clones do not. The file is private to the user and is not committed.
- Show the global choices, existing overrides, and resulting per-role model and effort. Ask which fields to change or remove. Missing fields use the global choice. Do not copy global values into the override file.
- Check requested models and effort levels against the current runtime. Check that the resulting builder and code reviewers use different model families. Obtain approval for the exact resulting settings before writing.
- Write the complete approved override as JSON on stdin to `node <plugin-root>/scripts/models.mjs write <repo>`. Preserve unrelated existing overrides. To remove an override, omit the field; omit a role with no fields. An empty `agents` object removes all effective overrides for this repository.

```json
{"version":1,"agents":{"builder":{"model":"<available-model>","effortLevel":"high"}}}
```

- Overrides are applied per agent invocation, not written to global Copilot settings. Confirm the effective selections when the runtime permits it. If per-invocation selection is unsupported or cannot be verified, report that limitation; do not claim the override took effect.
- A malformed file or failed read blocks use of the override. Report the error rather than silently falling back to global choices.

## Optional Credit Limit

- Ask whether the human wants a session AI-credit limit. Do NOT infer a monetary amount from the reasoning budget.
- In Copilot CLI, the human can use `/limits set max-ai-credits <credits>` or start a session with `--max-ai-credits <credits>`. Explain that the limit is session-wide, has a minimum of 30 credits, and is a post-call soft limit.
- Confirm a limit only if the runtime reports it. Do NOT claim Landscape enforces a hard spending cap.

## Checks for a Selected Repository

- Run this section only when the human requests checks or Grow or Tend needs a specific repository. Do NOT scan the workspace during model setup.
- Confirm the Landscape plugin is enabled, the workspace is trusted, and `/env` lists its `preToolUse` hook.
- Inspect that repository's existing manifests, toolchains, lint configuration, and verification commands. A repo can contain multiple languages. For .NET, consider project and solution files, `global.json`, and existing analyzers.
- Propose existing checks as argv arrays. Ask the human which checks to enable. Do NOT install repository dependencies or invent rules during setup.
- For the selected repo, run `node <plugin-root>/scripts/landscape.mjs setup <repo-root>`. Add only approved checks to `.landscape/tend/rules.json`.
- Run `node <plugin-root>/scripts/landscape.mjs check <repo-root>`. Stop if setup, a check, or hook verification fails.
- Report the selected repo, active checks, and hook status. If no checks are active, say that setup is complete but no behavior was verified. Rules apply only to that repository.

## Earlier Local State

- If an existing ticket uses the ID `knowledge`, ask the human to migrate its state before updating local exclusions. Never overwrite or delete it.
- Rerun repository setup to replace an earlier `/.landscape/` local exclusion. If knowledge remains ignored, inspect repository and global Git ignore rules.
- Before updating a customized older plugin installation, ask the human to copy its knowledge to a global or repository path. Check destinations before copying.
- If a repo contains `.gardner/` or `.orion/` but no `.landscape/tend/rules.json`, setup and checks stop rather than silently dropping old rules.
- Inspect the old state and the destination. Do NOT overwrite existing files.
- Copy `.gardner/tend/rules.json` or `.orion/gardner/rules.json` to `.landscape/tend/rules.json`. If both exist, ask the human which rules to retain. If neither exists, create an empty `{"version":1,"rules":[]}` file after human approval.
- Copy any ticket state that the human wants to keep into `.landscape/<ticket-id>/`. Keep the old files until the human confirms the migration.
- Re-run setup and checks. The review UI reads `.landscape/`, not the old directories.

## Runtime Dependencies

Run this section before model or repository configuration during setup, and before selected-repository checks if not already checked in the session.

- Run `node --version`, `git --version`, `rg --version`, and `bun --version` separately. Report each version or failure. Node.js 18 or newer and Git support the core workflow; ripgrep supports targeted searches; Bun runs the optional UI.
- For each missing, unusable, or unsupported tool, explain the affected features. Check the operating system and available package managers; propose an exact install or upgrade command and its scope. Ask for approval before each command. Do not execute downloaded install scripts.
- Run only approved commands, then repeat the version check in the environment Landscape will use. Report failures or unavailable package managers; do not claim a tool was installed until verified.
- If an essential tool remains unavailable, stop operations that require it. Missing Bun must not block the rest of Grow. If the plugin hook prevents commands because Node is unavailable, ask the human to install or expose Node and restart the session.
