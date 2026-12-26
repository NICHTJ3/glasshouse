---
name: review
description: Run the document board (tier 2) or the code review swarm (every slice). Use after specs are written or after a slice is built.
---

# Gardner Review

Max 3 rounds per gate. Reviewers MUST run on a different model family than the author.

## Voting
- Docs vote directory: `.gardner/<ticket-id>/votes/`.
- Code vote directory: `.gardner/<ticket-id>/slices/<slice-id>/votes/`.
- A voice matches if its `knowledge/voices/*.md` `applies_to` matches (`any` matches all).
- Sticky PASS: On round 2+, after the author revises, delete and re-run ONLY the FAIL/VETO reviewers.

## Document Board (tier 2 only)
- Run `board-domain`, `board-staff`, and each matching voice agent in parallel on the docs.
- Advance ONLY if domain = PASS, staff = PASS, no voice = VETO, and `human.json` (if present) is not FAIL.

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
