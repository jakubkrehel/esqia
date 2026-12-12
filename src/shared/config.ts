import type { Smartypants } from "./markdown";

interface ToolbarMark {
  className: string;
  name: string;
  tag: string;
}

interface SlashMenuSnippet {
  name: string;
  source: string;
}

export interface EsqiaOptions {
  marks?: ToolbarMark[];
  smartypants?: Smartypants;
  snippets?: SlashMenuSnippet[];
}

export interface ClientConfig {
  marks: NonNullable<EsqiaOptions["marks"]>;
  smartypants: Smartypants;
  snippets: NonNullable<EsqiaOptions["snippets"]>;
}

export function clientConfig(options: EsqiaOptions): ClientConfig {
  return {
    marks: options.marks ?? [],
    smartypants: options.smartypants ?? false,
    snippets: options.snippets ?? [],
  };
}
