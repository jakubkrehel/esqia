"use client";

import { IconClaudeai } from "central-icons/IconClaudeai";
import { IconGithub } from "central-icons/IconGithub";
import { IconNpm } from "central-icons/IconNpm";
import { IconOpenaiCodex } from "central-icons/IconOpenaiCodex";
import { Fragment, useState } from "react";
import CopyButton from "@/components/ui/copy-button";
import { cn } from "@/lib/utils";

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
  "Esqia edits the MDX that `@next/mdx` renders. If this project uses Astro, follow https://github.com/jakubkrehel/esqia#astro instead. If it uses neither, say so instead of adding it. Change nothing else, and finish by telling me to run the dev server and press ⌘⌥E on a page with MDX content.",
].join("\n");

const AGENTS = [
  { Icon: IconClaudeai, name: "Claude" },
  { Icon: IconOpenaiCodex, name: "Codex" },
];

const PROGRAM_COLOR = "text-syntax-program";
const ARG_COLOR = "text-syntax-argument";

const LINKS = [
  {
    href: "https://github.com/jakubkrehel/esqia",
    Icon: IconGithub,
    label: "GitHub",
  },
  {
    href: "https://www.npmjs.com/package/esqia",
    Icon: IconNpm,
    label: "npm",
  },
];

function ManagerSwitch({
  onChange,
  value,
}: {
  onChange: (manager: Manager) => void;
  value: Manager;
}) {
  return (
    <div
      aria-label="Package manager"
      className="relative grid h-11 select-none sm:flex-1 grid-cols-4 rounded-xl bg-preview-bg p-1 shadow-custom"
      role="radiogroup"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-1 inset-s-1 w-[calc((100%-0.5rem)/4)] rounded-lg bg-subtle shadow-custom transition-transform duration-300 ease-standard"
        style={{ translate: `${MANAGERS.indexOf(value) * 100}% 0` }}
      />
      {MANAGERS.map((manager) => (
        <label
          className={cn(
            "interactive relative flex cursor-pointer items-center justify-center rounded-lg font-medium text-sm has-focus-visible:outline-2 has-focus-visible:outline-ink-secondary hover-hover:hover:text-ink-primary",
            manager === value ? "text-ink-primary" : "text-ink-secondary"
          )}
          key={manager}
        >
          <input
            checked={manager === value}
            className="sr-only"
            name="manager"
            onChange={() => onChange(manager)}
            type="radio"
            value={manager}
          />
          {manager}
        </label>
      ))}
    </div>
  );
}

export default function InstallCard() {
  const [manager, setManager] = useState<Manager>("npm");
  const command = COMMANDS[manager];
  const [program, ...args] = command.split(" ");

  return (
    <div className="mb-6 flex w-full flex-col gap-1 rounded-2xl p-1 shadow-custom">
      <div className="flex w-full flex-col-reverse gap-1 sm:flex-row">
        <ManagerSwitch onChange={setManager} value={manager} />
        <div className="flex gap-1 sm:flex-1">
          {LINKS.map(({ href, Icon, label }) => (
            <a
              className="interactive flex h-11 flex-1 select-none items-center justify-center gap-1.5 rounded-xl bg-preview-bg px-5 font-medium text-ink-primary shadow-custom hover-hover:hover:bg-subtle"
              href={href}
              key={label}
              rel="noopener"
              target="_blank"
            >
              <Icon className="size-5 text-ink-secondary" mode="raw" />
              {label}
            </a>
          ))}
        </div>
      </div>
      <div className="flex h-11 items-center gap-2 overflow-hidden rounded-xl bg-preview-bg pe-1 ps-4 shadow-custom">
        <code className="flex-1 truncate bg-transparent font-mono text-sm">
          <span className={PROGRAM_COLOR}>{program}</span>
          <span className={ARG_COLOR}> {args.join(" ")}</span>
        </code>
        <CopyButton
          key={command}
          label="Copy command"
          size="md"
          text={command}
        />
      </div>
      <div className="flex h-11 items-center gap-2 overflow-hidden rounded-xl bg-preview-bg pe-1 ps-4 shadow-custom">
        <span className="flex-1 truncate font-mono text-ink-secondary text-sm">
          <span className="sm:hidden">
            or install with an
            {AGENTS.map(({ Icon, name }) => (
              <Icon
                className="mb-0.5 ms-1.5 inline-block size-4 text-ink-primary"
                key={name}
                mode="raw"
              />
            ))}{" "}
            agent.
          </span>
          <span className="max-sm:hidden">
            or install with{" "}
            {AGENTS.map(({ Icon, name }, index) => (
              <Fragment key={name}>
                {index > 0 && ", "}
                <span className="whitespace-nowrap font-medium text-ink-primary">
                  <Icon
                    className="me-1 mb-0.5 inline-block size-4"
                    mode="raw"
                  />
                  {name}
                </span>
              </Fragment>
            ))}{" "}
            and other agents.
          </span>
        </span>
        <CopyButton label="Copy prompt" size="md" text={PROMPT} />
      </div>
    </div>
  );
}
