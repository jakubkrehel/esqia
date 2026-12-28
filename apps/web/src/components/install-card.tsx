"use client";

import { useState } from "react";
import CopyButton from "@/components/ui/copy-button";

const COMMANDS = {
  npm: "npm install -D esqia",
  pnpm: "pnpm add -D esqia",
  yarn: "yarn add -D esqia",
  bun: "bun add -d esqia",
} as const;

type Manager = keyof typeof COMMANDS;

const MANAGERS = Object.keys(COMMANDS) as Manager[];

const PROMPT = [
  "Set up esqia, an inline MDX editor for Next.js, in this project. Its docs are at https://esqia.jakub.kr/llms.txt.",
  "",
  "1. Install `esqia` as a dev dependency with the package manager this project uses.",
  '2. In the Next.js config, add `"esqia/remark"` as the last remark plugin of the `@next/mdx` setup, only when `process.env.NODE_ENV === "development"`, and wrap the exported config with `withEsqia` from `esqia/next`: `export default withEsqia(withMDX(nextConfig))`.',
  '3. In the root layout, render `<Esqia />` from `esqia` in development only: `{process.env.NODE_ENV === "development" && <Esqia />}`.',
  "4. If the site uses `remark-smartypants`, pass the same settings as `smartypants` in the second argument of `withEsqia`.",
  "",
  "Esqia edits the MDX that `@next/mdx` renders. If this project does not use it, say so instead of adding it. Change nothing else, and finish by telling me to run the dev server and press ⌘⌥E on a page with MDX content.",
].join("\n");

export default function InstallCard() {
  const [manager, setManager] = useState<Manager>("npm");
  const command = COMMANDS[manager];

  return (
    <section className="mt-9 text-small leading-5.5 sm:mt-10 sm:text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-heading">Install</h2>
        <div
          aria-label="Package manager"
          className="-me-[1ch] flex gap-0.75 sm:gap-2"
          role="radiogroup"
        >
          {MANAGERS.map((name) => (
            <label className="manager" key={name}>
              <input
                checked={manager === name}
                className="sr-only"
                name="manager"
                onChange={() => setManager(name)}
                type="radio"
                value={name}
              />
              {name}
            </label>
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border border-preview-border bg-preview-bg px-3 py-2 sm:px-3.5">
        <code>
          <span
            aria-hidden="true"
            className="me-0.5 select-none text-ink-secondary"
          >
            $
          </span>{" "}
          {command}
        </code>
        <CopyButton key={command} label="Copy command" text={command} />
      </div>
      <div className="mt-2.25 flex items-center justify-between gap-2 text-ink-secondary max-[375px]:text-xs">
        Using Claude or Codex?
        <CopyButton label="Copy prompt" text={PROMPT}>
          Copy prompt
        </CopyButton>
      </div>
    </section>
  );
}
