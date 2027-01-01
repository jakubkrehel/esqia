export interface Op {
  end: number;
  expected: string;
  start: number;
  text: string;
}

export type OpsResult =
  { ok: true; source: string } | { ok: false; reason: string };

export function applyOps(source: string, ops: Op[]): OpsResult {
  const sorted = [...ops].sort((a, b) => b.start - a.start);
  let result = source;
  let floor = Number.POSITIVE_INFINITY;

  for (const op of sorted) {
    if (op.start < 0 || op.end < op.start || op.end > source.length) {
      return {
        ok: false,
        reason: `Range ${op.start}–${op.end} is outside the file.`,
      };
    }
    if (op.end > floor) {
      return { ok: false, reason: "Edits overlap." };
    }
    if (source.slice(op.start, op.end) !== op.expected) {
      return { ok: false, reason: "The file changed on disk." };
    }
    result = result.slice(0, op.start) + op.text + result.slice(op.end);
    floor = op.start;
  }

  return { ok: true, source: result };
}

export interface BlockRange {
  end: number;
  start: number;
}

export type Intent =
  | { kind: "replace"; op: Op }
  | { kind: "remove"; range: BlockRange; expected: string | null }
  | {
      kind: "move";
      range: BlockRange;
      target: BlockRange | null;
      blocks: BlockRange[];
    };

export function intentOps(source: string, intent: Intent): Op[] {
  switch (intent.kind) {
    case "replace":
      return [intent.op];
    case "remove":
      return removeOps(source, intent.range, intent.expected ?? undefined);
    case "move":
      return moveOps(source, intent.blocks, intent.range, intent.target);
    default:
      return [];
  }
}

export function lineEnding(source: string): string {
  return /\r?\n/.exec(source)?.[0] ?? "\n";
}

const TEXT_ON_NEXT_LINE = /^[ \t]*\r?\n[ \t]*[^ \t\r\n]/;
const TEXT_ON_LAST_LINE = /[^ \t\r\n][ \t]*\r?\n$/;

export function spaceBelow(source: string, end: number): string {
  return TEXT_ON_NEXT_LINE.test(source.slice(end)) ? lineEnding(source) : "";
}

function spaceAbove(source: string, start: number): string {
  return TEXT_ON_LAST_LINE.test(source.slice(0, start))
    ? lineEnding(source)
    : "";
}

export function moveOps(
  source: string,
  blocks: BlockRange[],
  block: BlockRange,
  target: BlockRange | null
): Op[] {
  const text = source.slice(indentStart(source, block.start), block.end);
  const blankLine = lineEnding(source).repeat(2);
  const [removal] = removeOps(source, block);
  const last = blocks.at(-1)?.end ?? source.length;
  const start = target ? lineStart(source, target.start) : last;
  const end = target ? indentStart(source, target.start) : last;
  if (!removal || (start >= removal.start && start <= removal.end)) {
    return [];
  }

  return [
    removal,
    {
      end,
      expected: source.slice(start, end),
      start,
      text: target
        ? spaceAbove(source, start) + text + blankLine
        : blankLine + text + spaceBelow(source, end),
    },
  ];
}

const BLANK = /[ \t\r\n]/;

export function removeOps(
  source: string,
  range: BlockRange,
  block = source.slice(range.start, range.end)
): Op[] {
  let { start, end } = range;
  while (start > 0 && BLANK.test(source[start - 1] ?? "")) {
    start--;
  }
  const newline = source.indexOf("\n", start);
  if (start > 0 && newline >= 0 && newline < range.start) {
    start = source[newline - 1] === "\r" ? newline - 1 : newline;
  }
  while (end < source.length && BLANK.test(source[end] ?? "")) {
    end++;
  }
  let text = lineEnding(source);
  if (end < source.length) {
    end = indentStart(source, end);
    text = start === 0 ? "" : text.repeat(2);
  }
  const expected =
    source.slice(start, range.start) + block + source.slice(range.end, end);
  return expected === text ? [] : [{ end, expected, start, text }];
}

function lineStart(source: string, start: number): number {
  const line = source.lastIndexOf("\n", start - 1) + 1;
  return source.slice(line, start).trim() === "" ? line : start;
}

const INDENT_MATTERS = /^(?: {4}|\t|\s*(?:(?:[-*+]|\d+[.)])\s|`{3}|~{3}))/;

function indentStart(source: string, start: number): number {
  const line = lineStart(source, start);
  return INDENT_MATTERS.test(source.slice(line)) ? line : start;
}

export function mapRange(ops: Op[], range: BlockRange): BlockRange | null {
  let delta = 0;
  for (const op of ops) {
    const insertion = op.start === op.end;
    const inside = insertion
      ? op.start > range.start && op.start < range.end
      : op.start < range.end && op.end > range.start;
    if (inside) {
      return null;
    }
    if (op.end <= range.start) {
      delta += op.text.length - (op.end - op.start);
    }
  }
  return { end: range.end + delta, start: range.start + delta };
}

export interface Step {
  ops: Op[];
  version: string;
}

export interface Shown {
  range: BlockRange;
  version: string;
}

export class Path {
  readonly from: string;
  private readonly steps: Step[];

  constructor(from: string, steps: Step[] = []) {
    this.from = from;
    this.steps = steps;
  }

  get ahead(): boolean {
    return this.steps.length > 0;
  }

  map(range: BlockRange): BlockRange | null {
    return this.along(range)[this.steps.length]?.range ?? null;
  }

  along(range: BlockRange): Shown[] {
    const shown: Shown[] = [{ range, version: this.from }];
    let at: BlockRange | null = range;
    for (const { ops, version } of this.steps) {
      at = mapRange(ops, at);
      if (!at) {
        break;
      }
      shown.push({ range: at, version });
    }
    return shown;
  }
}

export function mapSpan(ops: Op[], range: BlockRange): BlockRange {
  let { start, end } = range;
  for (const op of ops) {
    const delta = op.text.length - (op.end - op.start);
    if (op.start >= range.start && op.start <= range.end) {
      end += delta;
    } else if (op.end <= range.start) {
      start += delta;
      end += delta;
    }
  }
  return { end, start };
}
