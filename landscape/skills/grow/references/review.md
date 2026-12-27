# Landscape Review

Max 3 rounds per gate. Each reviewer MUST run on a different model family from the author and from every other reviewer in the round. Follow the family verification rule in `grow/SKILL.md` before launching reviewers.

Reviewers independently try to falsify the author's claims within their assigned scope. Support findings with concrete evidence and reproduce them when safe and practical; report uncertainty when a finding cannot be reproduced. Do not invent failures or suppress a plausible finding solely because it could not be run.

## Voting
- Docs vote directory: `.landscape/<ticket-id>/votes/`.
- Code vote directory: `.landscape/<ticket-id>/slices/<slice-id>/votes/`.
- A voice matches if its `knowledge/voices/*.md` `applies_to` matches (`any` matches all). Do not run an uncustomized placeholder voice with no actual preferences or rules. Run every matching voice with a substantive preference or rule.
- A vote covers only the artifacts the reviewer inspected. After any revision, invalidate all agent votes for that gate, reassess the required reviewer set, and rerun every required reviewer on the revised artifacts. Do not delete `human.json`; a human FAIL still blocks the gate. If a human had approved the prior artifacts, request a new human vote before advancing.
- Require the current human approval for each applicable review gate, whether given in chat or the UI. Follow the shared approval procedure in `grow/SKILL.md`; an old PASS is not enough. A revision requires a new approval.

## Document Board (tier 2 only)
- Run `board-domain`, `board-staff`, and each matching substantive voice agent in parallel on the docs.
- Advance ONLY if domain = PASS, staff = PASS, no voice = VETO, and `human.json` (if present) is not FAIL.
- Also require separate current PRD and engineering requirements and design approvals, and a current document review approval.

## Code Review Swarm (every slice)
- State the slice `intent` first. Reviewers judge whether the diff achieves it. Reviewers do NOT judge whether the intent is right.
- Use `git diff --numstat <base>...HEAD` and `git diff --name-only <base>...HEAD` to measure changed lines and files. Count additions plus deletions. Exclude lockfiles and snapshots from the size calculation, not from review or risk assessment. Treat binary changes as medium or large. If measurement fails, stop rather than assuming a small diff.
- Pick reviewers by size and risk. Add matching substantive voice agents.

| Size | Threshold | Reviewers |
| ---- | --------- | --------- |
| Small | < 50 lines, 1–2 files | `board-staff` |
| Medium or large | otherwise | `board-staff`, `board-security` |

- Tier 2 slices always add `board-security`.
- Also add `board-security` regardless of size or tier for changes affecting authentication, authorization, secrets, sensitive data, trust boundaries, or other security-sensitive behavior. When risk is unclear, include it.
- Add `board-domain` ONLY if the slice adds new domain symbols or endpoints.
- Record the selected reviewers and why each was selected with the review results.
- Run the selected reviewers in parallel when possible. Reviewers MUST read the diff, `04-verification.md`, and `checklist.json`. A missing, failed, or incomplete reviewer result blocks the gate.
- Advance ONLY if every reviewer = PASS, no voice = VETO, and `human.json` (if present) is not FAIL.
- Also require the current code review approval for this slice.
