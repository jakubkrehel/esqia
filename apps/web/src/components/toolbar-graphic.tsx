import { IconArrowRedoDown } from "central-icons/IconArrowRedoDown";
import { IconArrowRotateCounterClockwise } from "central-icons/IconArrowRotateCounterClockwise";
import { IconArrowUndoUp } from "central-icons/IconArrowUndoUp";
import { IconCodeLines } from "central-icons/IconCodeLines";
import type { ReactNode } from "react";

import { EsqiaMarkIcon } from "@/components/icons";

function Action({ children }: { children: ReactNode }) {
  return (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-full text-ink-secondary">
      {children}
    </span>
  );
}

export default function ToolbarGraphic() {
  return (
    <div
      aria-hidden="true"
      className="flex w-max max-w-full select-none justify-center items-center gap-1 rounded-full bg-toolbar px-2 shadow-custom"
    >
      <Action>
        <IconArrowUndoUp className="size-6" mode="raw" />
      </Action>
      <Action>
        <IconArrowRedoDown className="size-6" mode="raw" />
      </Action>
      <span className="mx-1 h-6 w-px shrink-0 bg-emphasis" />
      <span className="grid size-15 shrink-0 place-items-center text-ink-primary">
        <EsqiaMarkIcon className="h-6 w-8.5" />
      </span>
      <span className="mx-1 h-6 w-px shrink-0 bg-emphasis" />
      <Action>
        <IconArrowRotateCounterClockwise className="size-6" mode="raw" />
      </Action>
      <Action>
        <IconCodeLines className="size-6" mode="raw" />
      </Action>
    </div>
  );
}
