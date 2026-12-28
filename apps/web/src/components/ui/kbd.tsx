import type { ReactNode } from "react";

export default function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5.5 min-w-5.5 flex-none select-none items-center justify-center border border-preview-border bg-subtle px-1 text-sm text-ink-primary leading-none">
      {children}
    </kbd>
  );
}
