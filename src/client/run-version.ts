import { parseFile } from "../shared/markdown";
import type { BlockRange, Path } from "../shared/ops";
import { sourceBlocks } from "../shared/source-blocks";

export interface RunVersion {
  hash: string;
  range: BlockRange;
  source: string;
}

export interface Separators {
  prefix: string;
  suffix: string;
}

interface FileVersion {
  hash: string;
  path: Path | null;
  source: string;
}

function blocksOf(file: string, { hash, source }: FileVersion | RunVersion) {
  return sourceBlocks(source, file, hash, parseFile(source, file));
}

function samePosition(
  file: string,
  previous: RunVersion,
  source: string,
  blocks: ReturnType<typeof blocksOf>,
  prefix: string
): BlockRange | null {
  const before = blocksOf(file, previous);
  if (
    blocks.length !== before.length ||
    blocks.some((block, i) => block.type !== before[i].type)
  ) {
    return null;
  }
  const { start, end } = previous.range;
  const index = before.findIndex(
    (block) => block.start === start + prefix.length
  );
  const target = blocks[index];
  if (!target) {
    return null;
  }
  const shift = target.start - before[index].start;
  if (
    previous.source.slice(0, start) !== source.slice(0, start + shift) &&
    previous.source.slice(end) !== source.slice(end + shift)
  ) {
    return null;
  }
  return { start: start + shift, end: end + shift };
}

export function rebaseRun(
  file: string,
  previous: RunVersion,
  next: FileVersion,
  { prefix, suffix }: Separators
): RunVersion | null {
  const { hash, path, source } = next;
  if (hash === previous.hash) {
    return previous;
  }
  const { start, end } = previous.range;
  if (start === end) {
    return null;
  }
  try {
    const blocks = blocksOf(file, next);
    const range = path
      ? path.map(previous.range)
      : samePosition(file, previous, source, blocks, prefix);
    if (
      !range ||
      previous.source.slice(start, end) !== source.slice(range.start, range.end)
    ) {
      return null;
    }
    if (
      !blocks.some((b) => b.start === range.start + prefix.length) ||
      !blocks.some((b) => b.end === range.end - suffix.length)
    ) {
      return null;
    }
    return { hash, source, range };
  } catch {
    return null;
  }
}
