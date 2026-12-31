import { useEffect } from "react";
import type { EsqiaOptions } from "../shared/config";
import { pageHasBlocks, watchBlocks } from "./watch-blocks";

export interface EsqiaProps {
  demo?: EsqiaOptions & { sources: Record<string, string> };
  toolbar?: string;
}

const configured = Boolean(process.env.NEXT_PUBLIC_ESQIA_URL);

export function Esqia({ demo, toolbar }: EsqiaProps) {
  useEffect(() => {
    if (!(demo || configured)) {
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
        closing.signal.addEventListener("abort", mount({ demo, toolbar }));
      }
    };
    const unwatch = watchBlocks(load);
    closing.signal.addEventListener("abort", unwatch);
    load();

    return () => closing.abort();
  }, [demo, toolbar]);

  return null;
}
