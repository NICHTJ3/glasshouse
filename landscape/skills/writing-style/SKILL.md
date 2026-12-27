---
name: writing-style
description: Draft, revise, or review clear, direct writing for a specified audience and purpose.
---

# Writing Style

Use this skill for prose, including specifications, tickets, documentation, and PR descriptions.

## Reference

- Before drafting or editing, prepare the verified local copy of ASD-STE100 Issue 9 as shown below. The [maintenance group](https://www.asd-ste100.org/about_STE.html) identifies the official edition.
- Read the applicable writing rules and look up the words in the finished text in the local dictionary. Check each word's meaning and part of speech. Apply the standard's rules for technical terms. The standard takes precedence over the guidance below.
- Do not rely on a partial local word list or memory of the dictionary. If the reference cannot be downloaded, verified, or read, stop and report the blocker.
- Do not send the user's text to an external service to perform these checks. Do not claim conformance without verification against the full standard.

This prepares a persistent cache using `curl`, `sha256sum`, and `pdftotext`. It downloads the official PDF only when the cached PDF is missing. It verifies the PDF and regenerates the searchable text from that PDF on every use. The edition, URL, and digest must be updated together when the plugin adopts a new edition.

```sh
(
  set -eu
  umask 077
  reference_dir="${XDG_CACHE_HOME:-$HOME/.cache}/glasshouse/writing-style"
  pdf="$reference_dir/asd-ste100-issue9.pdf"
  digest=d1f4ea9e7cd6e46b47aa9057209f99e78c0e9cfc4e27a5b07895b05c1a166431
  download=
  text_tmp=
  trap 'if [ -n "$download" ]; then rm -f -- "$download"; fi; if [ -n "$text_tmp" ]; then rm -f -- "$text_tmp"; fi' EXIT
  mkdir -p "$reference_dir"
  if [ ! -e "$pdf" ]; then
    download=$(mktemp "$reference_dir/.download.XXXXXXXX")
    curl -fL 'https://zenodo.org/records/23666006/files/ASD-STE100_ISSUE9.pdf?download=1' -o "$download"
    printf '%s  %s\n' "$digest" "$download" | sha256sum -c -
    mv -f -- "$download" "$pdf"
    download=
  fi
  printf '%s  %s\n' "$digest" "$pdf" | sha256sum -c -
  text_tmp=$(mktemp "$reference_dir/.text.XXXXXXXX")
  pdftotext -layout "$pdf" "$text_tmp"
  mv -f -- "$text_tmp" "$reference_dir/asd-ste100-issue9.txt"
  text_tmp=
  printf 'Reference directory: %s\n' "$reference_dir"
)
```

For each word, search the generated `asd-ste100-issue9.txt` locally, for example `grep -niF -- 'word' "$reference_dir/asd-ste100-issue9.txt"`. Set `reference_dir` to the printed path before searching. Inspect the full dictionary entry and the applicable rules in the PDF or text, including entries that continue on another page. Search results are pointers, not approval of a word. Account for inflections and technical terms. If verification, extraction, or lookup fails, stop and report the blocker. Do not use an old text file after a failure.

## Draft

- Identify the audience, purpose, format, and constraints. Ask only for details that would materially change the result.
- Preserve the author's meaning, facts, technical terms, and requested voice. Do not invent details.
- Use familiar, precise words. Use the same term for the same concept.
- Prefer short, direct sentences and active voice. Make the actor and action clear.
- Give instructions in a clear sequence. Keep each instruction focused on one action.
- Use headings and lists when they help readers find and understand information.

## Edit

- Remove filler, repetition, empty transitions, and generic claims.
- Omit rollout history and implementation decisions unless readers need them to understand or use the result.
- Replace inflated or promotional language with specific, verifiable statements.
- Name the source of a claim or remove the unsupported attribution.
- Replace vague verbs and abstract metaphors with the action, mechanism, or result.
- Remove stock AI phrasing, forced enthusiasm, formulaic contrasts, and generic conclusions.
- Avoid decorative formatting, repetitive lead-ins, and lists forced into a fixed number of items.
- Remove unnecessary hedges and qualifiers without changing the certainty of the claim.
- Vary sentence structure naturally. Do not use a fixed list of banned words or remove useful context just to make text shorter.
- Keep the requested tone. Do not add a gardening theme unless the user asks for it.
- Return the requested writing without process notes or unsolicited commentary.
