import { useEffect } from "react";
import type { EsqiaOptions } from "../shared/config";
import { openWithNext, sidecarBackend } from "./api";
import { pageHasBlocks, watchBlocks } from "./watch-blocks";

export interface EsqiaProps {
  demo?: EsqiaOptions & { sources: Record<string, string> };
  toolbar?: string;
}

const url = process.env.NEXT_PUBLIC_ESQIA_URL;
const token = process.env.NEXT_PUBLIC_ESQIA_TOKEN ?? "";
const sidecar = url ? sidecarBackend(url, token, openWithNext) : undefined;

export function Esqia({ demo, toolbar }: EsqiaProps) {
  useEffect(() => {
    const source = demo ? { demo } : sidecar && { backend: sidecar };
    if (!source) {
      return;
    }
    const closing = new AbortController();
    const load = async () => {
      if (!pageHasBlocks()) {
        return;
      }
      unwatch();
      const { mount } = await import("./mount");
      if (!closing.signal.aborted) {
        closing.signal.addEventListener("abort", mount({ ...source, toolbar }));
      }
    };
    const unwatch = watchBlocks(load);
    closing.signal.addEventListener("abort", unwatch);
    load();

    return () => closing.abort();
  }, [demo, toolbar]);

  return null;
}
