Keep the README focused on what the plugins do and how users use them. Put contributor and agent guidance in this file.

Glasshouse changes never require a ticket or POC designation. Always use concise semantic commit subjects, such as `feat: ...`, `fix: ...`, or `chore: ...`, without a ticket prefix. This repository convention overrides the default ticket requirements in git-workflow.

For Glasshouse only, write short, developer-focused PR descriptions. State the problem and concrete changes. Use at most one lightly themed heading or emoji, but do not use poetic language or metaphors to explain technical behavior. PRs #2 and #9 show the visual theme, not the desired level of detail. Describe changes to existing features as improvements, not new concepts. Include screenshots for UI changes. Keep validation details in the handoff, not the PR description. Do not apply this style to other repositories.

When a local PR draft references screenshots, attach those files with `gh pr create --attach` after shipping approval. Check that GitHub replaced every local image path with a hosted attachment URL.

For Landscape development, run `npm ci` from `landscape` before running the tests. Run `node --test landscape/scripts/*.test.mjs` from the repository root.

The Markdown UI test uses jsdom. Run it on Node.js 20.19–20.x, 22.12–22.x, or 24 or newer. Other versions skip this test.

When changing Markdown dependencies, run `npm run vendor:markdown` from `landscape`. Include the generated browser assets and licenses in the change. The installed plugin must not need an npm install to render Markdown.
