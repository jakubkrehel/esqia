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
          "me-3 w-6 text-end text-ink-secondary sm:me-4 sm:w-8",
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
      <figcaption className="flex items-center justify-between gap-2 border-preview-border border-b px-4 py-3 text-small text-ink-secondary">
        content.mdx
        <span className="flex gap-2">
          <span className="text-diff-removed">−1</span>
          <span className="text-diff-added">+1</span>
        </span>
      </figcaption>
      <pre className="scrollbar-thin overflow-x-auto overscroll-x-contain py-3 font-mono text-ink-secondary text-small leading-6 [scrollbar-color:var(--color-gray-600)_transparent]">
        <span className="grid w-max min-w-full">
          <Line number={1}>Make this page yours.</Line>
          <Line number={2} />
          <Line kind="removed" number={3}>
            Drag a block to move it.
          </Line>
          <Line kind="added" number={3}>
            Drag <span className="bg-diff-added-mark">any</span> block to move
            it.
          </Line>
          <Line number={4} />
          <Line number={5}>{"<Demo />"}</Line>
        </span>
      </pre>
    </figure>
  );
}
