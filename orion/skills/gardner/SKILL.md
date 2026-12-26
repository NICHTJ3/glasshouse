---
name: gardner
description: Turn a repeated, approved agent correction into a deterministic local lint rule and enforce it with the Orion plugin hook. Use for /orion:gardner or recurring code-review findings.
---

# Gardner

Gardner turns approved, mechanically checkable rules into local checks. Rules live in `.orion/gardner/`, not in the repository.

## Setup

Run once in each repo:

```sh
node <plugin-root>/scripts/gardner.mjs setup .
```

This creates `.orion/gardner/rules.json`, copies the runner into `.orion/gardner/`, and excludes `.orion/` in `.git/info/exclude`. The Copilot hook ships with the Orion plugin.

Enable the Orion plugin, trust the workspace, and restart Copilot CLI to load its hook. Confirm the hook appears in `/env`. Stop before any commit or push if the hook is missing.

Check rules with:

```sh
node <plugin-root>/scripts/gardner.mjs check <repo>
```

## Add a Rule

- Start from a repeated correction in a thread, review vote, or human feedback.
- Propose a check that a tool can decide without model judgment.
- Prefer an existing deterministic linter. Use a structural AST rule when text matching is too broad.
- Add the rule to `.orion/gardner/rules.json` as an argv array. Do NOT write shell command strings.
- Ask the human to approve the rule before enabling it.
- Test one passing case and one failing case. Keep fixtures outside the repository.
- Enable the rule only after both cases produce the expected results.

Rule schema:

```json
{
  "version": 1,
  "rules": [
    {
      "id": "rule-id",
      "description": "Short, checkable behavior",
      "command": ["tool", "arg1", "arg2"],
      "enabled": true
    }
  ]
}
```

Each command runs from the repository root without a shell. A nonzero exit, missing executable, malformed config, or 10-second timeout fails the check. Limit active rules to 10 so the Copilot hook finishes before its 180-second timeout.

## Enforcement

- Run Gardner during `build` before the review swarm.
- The plugin's Copilot `preToolUse` hook checks before Git commit/push and PR tools.
- It blocks direct GitHub code writes because they bypass the local diff checks.
- A failed check blocks the tool call. Fix the rule failure or ask the human to disable the rule.
- The hook checks Copilot tool calls. Gardner does NOT install Git hooks or user-level hooks.
- Never silently skip Gardner. If the hook is not loaded, stop and ask the human to enable the plugin or trust the workspace.

## Limits

The hook covers Copilot tool calls. It does NOT enforce rules for other programs or a user who bypasses hooks. The explicit Orion build check remains required.
