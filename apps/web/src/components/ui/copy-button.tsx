"use client";

import { IconCircleCheck } from "central-icons/IconCircleCheck";
import { IconSquareBehindSquare1 } from "central-icons-outlined/IconSquareBehindSquare1";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const sizes = {
  md: { button: "size-9 rounded-lg", icon: "size-4.5" },
  sm: { button: "size-7 rounded-md", icon: "size-4" },
};

export default function CopyButton({
  className,
  duration = 1000,
  label,
  size,
  text,
}: {
  className?: string;
  duration?: number;
  label: string;
  size: keyof typeof sizes;
  text: string;
}) {
  const [result, setResult] = useState<"Copied" | "Copy failed" | null>(null);
  const copied = result === "Copied";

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
      className={cn(
        "interactive pressable group grid shrink-0 cursor-pointer place-items-center hover-hover:hover:bg-gray-300",
        sizes[size].button,
        className
      )}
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
      {result === "Copy failed" && (
        <span
          aria-hidden="true"
          className="col-start-1 row-start-1 text-red-600"
        >
          !
        </span>
      )}
      <IconSquareBehindSquare1
        className={cn(
          "col-start-1 row-start-1 text-gray-1000 transition-[opacity,scale,filter,color] duration-300 ease-standard group-hover:text-gray-1200",
          sizes[size].icon,
          result && "scale-25 opacity-0 blur-xs"
        )}
        mode="raw"
      />
      <IconCircleCheck
        className={cn(
          "col-start-1 row-start-1 text-gray-1000 transition-[opacity,scale,filter] duration-300 ease-standard",
          sizes[size].icon,
          !copied && "scale-25 opacity-0 blur-xs"
        )}
        mode="raw"
      />
    </button>
  );
}
