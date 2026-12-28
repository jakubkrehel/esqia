"use client";

import { useEffect, useState } from "react";

export default function CopyButton({
  children = "Copy",
  duration = 1000,
  label,
  text,
}: {
  children?: string;
  duration?: number;
  label: string;
  text: string;
}) {
  const [result, setResult] = useState<"Copied" | "Copy failed" | null>(null);

  useEffect(() => {
    if (!result) {
      return;
    }
    const timer = setTimeout(() => setResult(null), duration);
    return () => clearTimeout(timer);
  }, [result, duration]);

  return (
    <button
      aria-label={result ?? label}
      className="bracket-action"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setResult("Copied");
        } catch {
          setResult("Copy failed");
        }
      }}
      type="button"
    >
      <span className="sr-only" role="status">
        {result}
      </span>
      {result ?? children}
    </button>
  );
}
