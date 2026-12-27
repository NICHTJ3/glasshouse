# Landscape Review

Max 3 rounds per gate. Reviewers MUST run on a different model family than the author.

## Voting
- Docs vote directory: `.landscape/<ticket-id>/votes/`.
- Code vote directory: `.landscape/<ticket-id>/slices/<slice-id>/votes/`.
- A voice matches if its `knowledge/voices/*.md` `applies_to` matches (`any` matches all).
- A vote covers only the artifacts the reviewer inspected. After any revision, invalidate all agent votes for that gate and rerun every required reviewer on the revised artifacts. Do not delete `human.json`; a human FAIL still blocks the gate. If a human had approved the prior artifacts, request a new human vote before advancing.
- Require the current human approval for each applicable review gate, whether given in chat or the UI. Follow the shared approval procedure in `grow/SKILL.md`; an old PASS is not enough. A revision requires a new approval.

## Document Board (tier 2 only)
- Run `board-domain`, `board-staff`, and each matching voice agent in parallel on the docs.
- Advance ONLY if domain = PASS, staff = PASS, no voice = VETO, and `human.json` (if present) is not FAIL.
- Also require separate current PRD and engineering requirements and design approvals, and a current document review approval.

## Code Review Swarm (every slice)
- State the slice `intent` first. Reviewers judge whether the diff achieves it. Reviewers do NOT judge whether the intent is right.
- Measure the diff with `git diff --stat <base>...HEAD` (skip lockfiles and snapshots).
- Pick reviewers by size. Always add matching voice agents.

| Size | Threshold | Reviewers |
| ---- | --------- | --------- |
| Small | < 50 lines, 1–2 files | `board-staff` |
| Medium or large | otherwise | `board-staff`, `board-security` |

- Tier 2 slices always add `board-security`.
- Add `board-domain` ONLY if the slice adds new domain symbols or endpoints.
- Run reviewers in parallel. Reviewers MUST read the diff, `04-verification.md`, and `checklist.json`.
- Advance ONLY if every reviewer = PASS, no voice = VETO, and `human.json` (if present) is not FAIL.
- Also require the current code review approval for this slice.
