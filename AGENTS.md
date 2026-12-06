# AGENTS.md

`CLAUDE.md` imports this file. It holds only what lint, types, tests and CI cannot check.

- **Look before you report.** For a visual or editing change, open the page with `agent-browser --session esqia` against the running dev server and screenshot it at 390 and 1280 wide.
- **Don't run builds or checks on routine changes.** A styling tweak or a copy edit needs no `pnpm build`, `pnpm lint` or `pnpm check`. Run one when the change is broad or touches config, types, the serializer or the package exports.
- **PR descriptions are plain prose or nothing.** Never a bulleted dump of the commit subjects.
- The rendered blocks are hidden, never edited: React owns that DOM, and typing into it breaks the next Fast Refresh.
- Biome is pinned to the version `ultracite` targets; a newer Biome rejects its preset.
