import type { ReactNode } from "react";

export default function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5.5 min-w-5.5 flex-none -translate-y-px select-none items-center justify-center rounded-md border border-preview-bg bg-clip-padding bg-gray-200 px-1 align-middle font-book font-sans text-gray-1100 text-xs uppercase leading-4 tracking-wider shadow-custom inset-ring inset-ring-black/6 dark:inset-ring-white/8">
      {children}
    </kbd>
  );
}
