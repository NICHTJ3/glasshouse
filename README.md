# 🌿 Glasshouse

> Glasshouse is a work in progress.

Glasshouse is a marketplace for agent plugins that help developers build and maintain software.

## 🌿 Landscape

Landscape provides workflows for building, reviewing, and writing. It moves work from an idea or ticket to pull requests, turns recurring mistakes into enforceable checks, and helps agents produce clear written output.

## Install

Add the marketplace and install Landscape with Copilot CLI:

```sh
copilot plugin marketplace add NICHTJ3/glasshouse
copilot plugin install landscape@glasshouse
```

## 🌱 Grow

Give Grow a ticket, epic, or idea. It coordinates agents through investigation, planning, implementation, and review. Grow asks for your approval before opening pull requests.

### Setup

Run setup before the first ticket to choose the models and reasoning levels for Grow's agents:

```text
/landscape:grow setup
```

### Build

Start Grow with a ticket or an idea:

```text
/landscape:grow Add dark mode to the settings page
```

Grow follows these phases:

1. **Investigate:** Read the request and affected repositories, then size up the work.
2. **Plan:** For larger changes, prepare designs and split the work into reviewable pieces.
3. **Build and review:** Implement and verify each piece, then have other agents review it.
4. **Ship:** Review the results and approve before Grow opens pull requests.

Grow asks for your approval along the way. Smaller changes skip the extra planning documents.

### UI

Start the optional ticket board with `/landscape:grow ui`. It shows active work, pending approvals, and feedback. Open a ticket to review documents and code, leave comments, or approve work. You can also do this in chat.

Other Grow commands:

| Command | Purpose |
| --- | --- |
| `/landscape:grow status` | Show active tickets and pending approvals. |
| `/landscape:grow learn <ticket-id>` | Propose reusable knowledge updates. |
| `/landscape:grow abort <ticket-id>` | Stop a ticket and clean up its local work. |

### Knowledge and voices

Landscape resolves Markdown files by relative path. The last matching file wins:

1. Bundled defaults in the Grow skill's `knowledge/` directory.
2. User-global files in `$XDG_CONFIG_HOME/landscape/knowledge/`, or `~/.config/landscape/knowledge/` if unset or relative.
3. Repository files in `.landscape/knowledge/`.

For example, add `domains/orders.md` for domain knowledge or `voices/reviewer.md` for a reviewer voice. Copy the bundled `templates/voice.template.md` to start a voice. Commit repository files when sharing them with contributors. Other files remain available from the lower-priority layers.

Customize bundled knowledge and voices in a fork. For a standard installation, use global or repository overrides.

If an earlier Landscape setup ignored all of `.landscape/`, rerun `node <plugin-root>/scripts/landscape.mjs setup <repo>` to allow repository knowledge to be tracked. Migrate any existing ticket named `knowledge` first; that ID is now reserved. Check repository or global Git ignore rules if the files remain ignored.

Agents use scoped lookups to avoid reading unrelated files. These commands list effective domain files and search them:

```sh
node <plugin-root>/scripts/knowledge.mjs list . domains
node <plugin-root>/scripts/knowledge.mjs search . domains 'orders|invoices'
```

Use `-` instead of `.` to exclude repository files. Search uses case-insensitive regular expressions and requires `rg`. Knowledge symlinks are not supported.

If you customized knowledge inside an older plugin installation, copy it to a user-global or repository path before updating. Check the destination first; existing files are not migrated automatically.

## ✂️ Tend

Every codebase needs someone to tend to it and stop agents from running amok. Tend investigates recurring agent mistakes, proposes executable fixes, and adds repository rules that prevent agents from ignoring project conventions.

```text
/landscape:tend <correction, finding, ticket, or repository>
```

Tend tests proposed rules and asks for approval before enabling them. In a configured repository, Landscape's Copilot hook can block commit, push, and pull request actions when a rule fails.

## ✍️ Writing Style

Writing Style guides agents to write clear, direct text without filler or stock AI phrasing. Grow uses it for written output, or you can invoke it directly:

```text
/landscape:writing-style <writing request>
```

The [skill definitions](landscape/skills/) have the full workflow details.
