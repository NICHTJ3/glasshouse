---
name: tend
description: Investigate recurring agent mistakes and corrections. Propose evidence-backed architecture, type, test, or lint fixes, and configure approved local checks. Use for /landscape:tend or repeated review feedback.
---

# Tend

Tend finds recurring mistakes and proposes changes to the environment that prevent them. Do NOT assume every problem needs a lint rule.

## Investigate

- Accept a correction, review finding, ticket ID, or a request to investigate a repository.
- Identify the repository and inspect its existing architecture, types, tests, lint configuration, and documented verification commands.
- Read relevant local ticket threads, human votes, and Git history. Use available review or conversation history only when accessible and relevant.
- Group repeated mistakes by underlying cause. Cite each example with a file, commit, thread, or other source. Report counts and the evidence examined. Do NOT invent a pattern when evidence is insufficient.
- Separate recurring defects from preferences and one-off findings. Note uncertainty and missing evidence.

## Design and Prototype

- Compare suitable remedies: architecture boundaries, stronger types, tests, existing analyzers, and deterministic lint checks.
- Prefer the simplest change that prevents the cause. Use the repository's existing language and tooling, including .NET analyzers where applicable.
- Answer practical open questions with small, reversible prototypes in a temporary directory or a dedicated worktree. Preserve existing workspace changes. Do NOT push, install dependencies, or modify project files during investigation.
- Verify each prototype with relevant passing and failing examples. For performance claims, measure a representative baseline and candidate under comparable conditions; report the commands and results.
- If a prototype cannot answer a question safely, state the blocker and its effect on the plan.

## Plan and Approval

- Before writing a report, follow the selected-repository checks section in `<plugin-root>/skills/grow/references/setup.md` if Tend is not set up. If the human declines setup, present the report without writing local state.
- Write a report under `.landscape/tend/reports/` in the repository. Include sources, observed patterns, counts, proposed fixes, prototype results, tradeoffs, verification steps, and remaining uncertainties.
- Present a prioritized plan with scope, affected files, and risks. Distinguish a prototype from a completed fix.
- Stop for human approval before changing repository files or enabling a rule. If the human approves implementation, use Landscape's existing workflow and execute only the approved scope.
- If evidence does not justify a change, report that result instead of inventing a rule.

## Local Checks

Landscape's plugin hook runs approved, mechanically checkable rules. Initialize each repository with:

```sh
node <plugin-root>/scripts/landscape.mjs setup <repo>
```

This creates `.landscape/tend/rules.json`, copies the runner into `.landscape/tend/`, and excludes local state while leaving `.landscape/knowledge/` trackable in `.git/info/exclude`. Enable the Landscape plugin, trust the workspace, and confirm the hook in `/env`. Stop before commit or push if the hook is missing.

For each proposed check:

- Prefer an existing deterministic tool. Use a structural rule when text matching is too broad.
- Show the human the rule and its argv array. Obtain approval before adding or enabling it.
- Test a passing case and a failing case. Enable the check only after both produce the expected results.
- Add the approved rule to `.landscape/tend/rules.json`. Do NOT write shell command strings.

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

Run checks explicitly with:

```sh
node <plugin-root>/scripts/landscape.mjs check <repo>
```

Each command runs from the repository root without a shell. A nonzero exit, missing executable, malformed config, or 10-second timeout fails the check. Zero active rules confirms configuration only; it does not verify behavior. Limit active rules to 10. Do NOT configure a check that cannot reliably finish within the timeout.

## Enforcement Limits

- Run checks during `build` before review and during `ship` before push or PR creation.
- The plugin's `preToolUse` hook checks recognized Copilot Git and PR actions and blocks recognized direct GitHub code writes for initialized repos.
- A failed check blocks the tool call. Fix the failure or ask the human to disable the rule.
- The hook does NOT install Git hooks or enforce checks outside Copilot. Disabling the plugin, missing hook coverage, or hook timeouts can bypass it. Do NOT treat it as a security boundary.
