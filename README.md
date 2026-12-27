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

Setup proposes role-appropriate models from those available in your runtime. It shows known costs and asks for approval before changing settings. At the first ticket of each session, you can also approve per-task reasoning adjustments. Code reviewers use a different model family from the builder.

Global choices apply across repositories. To change models or effort for one local repository without changing global settings, run:

```text
/landscape:grow setup --repo <repo>
```

Overrides are private to your user account. Worktrees of that repository share them; separate clones have their own overrides. Landscape applies them per agent invocation when supported by the runtime.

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

Grow asks for your approval along the way. Smaller changes skip the extra planning documents and use a smaller review set. Security-sensitive changes receive security review regardless of size. Grow uses CLI tools for mechanical work and delegates independent work as needed.

### UI

Start the optional ticket board with `/landscape:grow ui`. It shows active work, pending approvals, and feedback. Open a ticket to review documents and code, leave comments, or approve work. You can also do this in chat.

Other Grow commands:

| Command | Purpose |
| --- | --- |
| `/landscape:grow status` | Show active tickets and pending approvals. |
| `/landscape:grow learn <ticket-id>` | Propose reusable knowledge updates. |
| `/landscape:grow abort <ticket-id>` | Stop a ticket and clean up its local work. |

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
