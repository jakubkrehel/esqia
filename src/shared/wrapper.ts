import type { BlockType } from "./markdown";

export const WRAPPER = {
  end: "data-esqia-end",
  file: "data-esqia-file",
  line: "data-esqia-line",
  removed: "data-esqia-removed",
  start: "data-esqia-start",
  type: "data-esqia-type",
  version: "data-esqia-v",
} as const;

export const BLOCK_SELECTOR = `[${WRAPPER.file}]`;
export const LIVE_SELECTOR = `${BLOCK_SELECTOR}:not([${WRAPPER.removed}])`;
export const EDITOR_SELECTOR = ".esqia-editor";
export const PREVIEW = "data-esqia-preview";
export const SAMPLES = "data-esqia-samples";

export interface WrapperFields {
  end: number;
  file: string;
  start: number;
  type: BlockType;
  version: string;
}

export function wrapperAttributes(fields: WrapperFields): [string, string][] {
  return [
    [WRAPPER.file, fields.file],
    [WRAPPER.start, String(fields.start)],
    [WRAPPER.end, String(fields.end)],
    [WRAPPER.type, fields.type],
    [WRAPPER.version, fields.version],
  ];
}
