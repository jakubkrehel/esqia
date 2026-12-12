import { IconCodeLarge } from "central-icons/IconCodeLarge";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Kind = "added" | "removed" | "same";

function Line({
  children,
  kind = "same",
  number,
}: {
  children?: ReactNode;
  kind?: Kind;
  number: number;
}) {
  return (
    <span
      className={cn(
        "flex whitespace-pre",
        kind === "added" && "bg-diff-added-tint text-ink-primary",
        kind === "removed" && "bg-diff-removed-tint text-ink-primary"
      )}
    >
      <span
        className={cn(
          "w-1",
          kind === "added" && "bg-diff-added",
          kind === "removed" && "bg-diff-removed"
        )}
      />
      <span
        className={cn(
          "me-4 w-8 text-end text-ink-decorative",
          kind === "added" && "text-diff-added",
          kind === "removed" && "text-diff-removed"
        )}
      >
        {number}
      </span>
      <span className="pe-3">{children}</span>
    </span>
  );
}

export default function Diff() {
  return (
    <figure
      aria-hidden="true"
      className="preview-code select-none overflow-hidden"
      data-media-block=""
    >
      <figcaption className="mx-1 mt-1 flex items-center justify-between rounded-xl bg-raised py-2 pe-3 ps-3 shadow-custom">
        <span className="flex items-center gap-2">
          <IconCodeLarge className="size-4 text-ink-tertiary" mode="raw" />
          <span className="font-mono text-ink-secondary text-small">
            content.mdx
          </span>
        </span>
        <span className="flex gap-2 font-mono text-small">
          <span className="text-diff-removed">-1</span>
          <span className="text-diff-added">+1</span>
        </span>
      </figcaption>
      <pre className="scrollbar-thin overflow-x-auto overscroll-x-contain py-3 font-mono text-ink-secondary text-small leading-6 [scrollbar-color:var(--color-gray-600)_transparent] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-scrollbar [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:h-1">
        <span className="grid w-max min-w-full">
          <Line number={1}>## How It Works</Line>
          <Line number={2} />
          <Line number={3}>
            Click into any markdown on the page and edit it.
          </Line>
          <Line number={4} />
          <Line kind="removed" number={5}>
            Drag any block to move it.
          </Line>
          <Line kind="added" number={5}>
            Drag any block to move it
            <span className="rounded-sm bg-diff-added-mark">
              , including examples
            </span>
            .
          </Line>
          <Line number={6} />
          <Line number={7}>
            Select text to apply **bold**, *italic* or `code`.
          </Line>
          <Line number={8} />
        </span>
      </pre>
    </figure>
  );
}
