import type { Root } from "mdast";
import { parseFile } from "../shared/markdown";
import type { BlockRange, Path } from "../shared/ops";
import { blockAhead, runAhead, runAround } from "../shared/runs";
import { sourceBlocks } from "../shared/source-blocks";
import { type Block, fileBlocks, readBlock } from "./blocks";
import type { Caret } from "./caret";
import type { FileEdits } from "./file-edits";
import type { Placement } from "./run";

export type OpenTarget =
  | { at: "run"; block: Block; caret?: { x: number; y: number } }
  | { at: "after"; block: Block };

export type Selected = Pick<Caret, "anchor" | "head"> | null;

export interface Opening {
  caret?: Caret;
  file: string;
  hash: string;
  path: Path;
  placement: Placement;
  range: BlockRange;
  source: string;
  tree: Root;
}

export type Located =
  | { state: "ready"; opening: Opening }
  | { state: "behind"; block: Block }
  | { state: "gone" };

const GONE: Located = { state: "gone" };

export class OpeningLocator {
  private parsed?: { source: string; tree: Root };

  async locate(
    edits: FileEdits,
    target: OpenTarget,
    selected: Selected
  ): Promise<Located> {
    const rendered = fileBlocks(target.block.file);
    const block =
      follow(edits, target.block, rendered) ?? inPlace(target.block, rendered);
    if (!block && target.block.el.isConnected) {
      return { block: target.block, state: "behind" };
    }
    const placed = block && place(target.at, block, rendered);
    if (!placed) {
      return GONE;
    }
    const { anchors, placement } = placed;
    const { file, version } = block;
    const { hash, path, source } = await edits.read(file, version);
    if (!block.el.isConnected) {
      return GONE;
    }
    if (!path || readBlock(block.el).version !== version) {
      return { block, state: "behind" };
    }
    if (this.parsed?.source !== source) {
      this.parsed = { source, tree: parseFile(source, file) };
    }
    const { tree } = this.parsed;
    const span = path.ahead
      ? runAhead(
          path,
          anchors,
          sourceBlocks(source, file, hash, tree),
          placement.at === "run"
        )
      : spanOf(anchors);
    if (!span) {
      return { block, state: "behind" };
    }
    const index = anchors.findIndex((anchor) => anchor.el === block.el);
    return {
      opening: {
        caret:
          placement.at === "run"
            ? { anchor: 0, head: 0, ...selected, index }
            : undefined,
        file,
        hash,
        path,
        placement,
        range: placedRange(placement.at, span),
        source,
        tree,
      },
      state: "ready",
    };
  }
}

export function pressed(block: Block): Block {
  return onlyBlock(fileBlocks(block.file), block.text)
    ? block
    : { ...block, text: null };
}

export function follow(
  edits: FileEdits,
  block: Block,
  rendered = fileBlocks(block.file)
): Block | null {
  const version = rendered[0]?.version;
  const path =
    version === undefined
      ? null
      : edits.pathBetween(block.file, block.version, version);
  return (
    (path && blockAhead(path, block, rendered)) ??
    onlyBlock(rendered, block.text)
  );
}

function onlyBlock(blocks: Block[], text: string | null): Block | null {
  const [block, twin] = blocks.filter((other) => other.text === text);
  return block && !twin ? block : null;
}

function inPlace({ el, text }: Block, rendered: Block[]): Block | undefined {
  const elsewhere = rendered.some((other) => other.text === text);
  return text === null || elsewhere
    ? undefined
    : rendered.find((other) => other.el === el);
}

function place(
  at: Placement["at"],
  block: Block,
  rendered: Block[]
): { anchors: Block[]; placement: Placement } | null {
  const anchors =
    at === "run"
      ? runAround(
          rendered,
          rendered.findIndex((b) => b.el === block.el)
        )
      : [block];
  const span = spanOf(anchors);
  const first = anchors[0];
  if (!(span && first)) {
    return null;
  }
  return {
    anchors,
    placement:
      at === "run"
        ? {
            at,
            blocks: anchors,
            mount: (root) => first.el.before(root),
            range: span,
          }
        : {
            at,
            blocks: [],
            mount: (root) => block.el.after(root),
            range: placedRange(at, span),
          },
  };
}

function spanOf(blocks: BlockRange[]): BlockRange | null {
  const first = blocks[0];
  const last = blocks.at(-1);
  return first && last ? { end: last.end, start: first.start } : null;
}

function placedRange(at: Placement["at"], span: BlockRange): BlockRange {
  return at === "run" ? span : { end: span.end, start: span.end };
}
