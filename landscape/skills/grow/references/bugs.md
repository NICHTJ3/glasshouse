# Repository Bug Register

Use the selected Git repository, not the workspace root. Worktrees share the register at the repository's `.landscape/bugs.jsonl`. The register is local and is not a remote ticket.

## Record a bug

1. Classify the report. Use `current-work` only when evidence shows the current uncommitted or unshipped work introduced it.
2. Use `existing` for a pre-existing bug. Use `unclear` when the origin is unknown.
3. Give the report a title, description, and evidence. A human report is evidence of a report, not proof of the cause.
4. Send JSON on stdin to `node <plugin-root>/scripts/bugs.mjs record <repo>`.
5. Fix a current-work regression as part of the current slice. Record other bugs even when they are also in the current ticket's scope.
6. Do not fix an unrelated bug inside the current slice. Tell the orchestrator about it.

```json
{"title":"Export fails for an empty list","description":"The export request returns an error when the list is empty.","evidence":"Reported by the human; not reproduced.","origin":"unclear"}
```

The command skips `current-work` reports. It also skips exact duplicates. Do not put credentials, personal data, or raw sensitive logs in the register.

## Review patterns

Run `node <plugin-root>/scripts/bugs.mjs status <repo>` after each report. If `patternReviewDue` is true, the orchestrator starts `bug-analyst`. The orchestrator can also start a review when a pattern is suspected. The threshold is five reports that no pattern review covered.

The analyst reads the bugs and prior reviews. Group reports only when the evidence supports a shared cause or boundary. Record uncertainty and cite the relevant bug IDs. Recommend a broader refactor only when the pattern warrants it. Do not start that refactor without the human's agreement.

Send the reviewed IDs and findings as JSON on stdin to `node <plugin-root>/scripts/bugs.mjs review <repo>`. Use an empty findings array if no pattern is supported. Include only IDs the analyst actually reviewed. Reports added during a review remain pending.

```json
{"bugIds":["<id>"],"findings":["<pattern and supporting bug IDs>"]}
```
