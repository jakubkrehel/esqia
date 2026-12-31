export type Smartypants =
  | false
  | {
      dashes?: boolean | "oldschool" | "inverted";
      ellipses?: boolean;
      quotes?: boolean;
      backticks?: boolean | "all";
    };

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
  remote?: boolean;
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
