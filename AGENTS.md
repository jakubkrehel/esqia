# AGENTS.md

Only what lint, types, tests and CI cannot check.

- **Look before you report.** For a visual or editing change, open the page with `agent-browser --session esqia` against the running dev server and screenshot it at 390 and 1280 wide.
- **Don't run builds or checks on routine changes.** A styling tweak or a copy edit needs no `pnpm build`, `pnpm lint` or `pnpm check`. Run one when the change is broad or touches config, types, the serializer or the package exports.
- **PR descriptions are plain prose or nothing.** Never a bulleted dump of the commit subjects.
- On a live page the rendered blocks are hidden, never edited. React owns that DOM and typing into it breaks the next Fast Refresh.
- `src/client/index.tsx` loads on every page of a site. Keep the editor and the MDX parser behind its `import("./mount")`.
- `tests/roundtrip.test.ts` runs the serializer over the real posts in sibling `jakub.kr` and `interfaces` checkouts and skips that part without them. CI and worktrees don't have them. Say whether it ran when you report a serializer change.
- The sidecar starts once per `next dev` or `astro dev`. Restart the dev server after changing `src/server/`, `src/shared/`, `src/next.ts`, `src/astro.ts` or `src/satteri.ts`.
