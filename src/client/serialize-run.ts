import type { JSONContent } from "@tiptap/core";
import type { Mark, Node as PMNode } from "@tiptap/pm/model";
import type { ListItem, PhrasingContent } from "mdast";
import {
  type Format,
  LINE_BREAK,
  type MarkdownStyle,
  parseMdx,
  straighten,
  stringifyBlock,
} from "../shared/markdown";
import type { ListAttrs } from "./lists";

export interface Original {
  fingerprint: string;
  gapBefore: string;
  previousId: string | null;
  source: string;
}

export function fingerprint(node: PMNode): string {
  const json = node.toJSON() as JSONContent;
  const { id: _id, ...attrs } = json.attrs ?? {};
  const links = new Map<number, number>();
  return JSON.stringify({ ...json, attrs }, (_key, value) => {
    if (value?.type !== "link" || !value.attrs) {
      return value;
    }
    const key = value.attrs.key;
    if (!links.has(key)) {
      links.set(key, links.size);
    }
    return { ...value, attrs: { ...value.attrs, key: links.get(key) } };
  });
}

export function serializeBlock(node: PMNode, style: MarkdownStyle): string {
  switch (node.type.name) {
    case "paragraph":
      return stringifyBlock(
        { children: inlineToMdast(node, style), type: "paragraph" },
        style
      );
    case "heading":
      return stringifyBlock(
        {
          children: inlineToMdast(node, style),
          depth: node.attrs.level,
          type: "heading",
        },
        style
      );
    case "codeBlock":
      return stringifyBlock(
        {
          lang: node.attrs.language || null,
          meta: node.attrs.meta || null,
          type: "code",
          value: node.textContent,
        },
        style
      );
    case "list":
      return serializeList(node, style);
    case "spacer":
      return node.attrs.raw || LINE_BREAK;
    default:
      return node.attrs.raw;
  }
}

function serializeList(list: PMNode, style: MarkdownStyle): string {
  const attrs = list.attrs as ListAttrs;
  const children: ListItem[] = [];
  list.forEach((item) => {
    if (item.content.size > 0) {
      children.push({
        children: [{ children: inlineToMdast(item, style), type: "paragraph" }],
        spread: attrs.spread,
        type: "listItem",
      });
    }
  });
  return stringifyBlock(
    {
      children,
      ordered: attrs.ordered,
      spread: attrs.spread,
      start: attrs.ordered ? attrs.start : null,
      type: "list",
    },
    style,
    attrs.ordered
      ? { bulletOrdered: attrs.marker, incrementListMarker: attrs.increment }
      : { bullet: attrs.marker }
  );
}

function hasInline(node: PMNode): boolean {
  let found = false;
  node.descendants((child) => {
    found ||= child.isInline;
    return !found;
  });
  return found;
}

const STYLES: Record<string, number | undefined> = { bold: 1, italic: 2 };

export function orderOf(type: string, attrs?: Record<string, unknown>): number {
  return STYLES[type] ?? Number(attrs?.order ?? 0);
}

interface Layer {
  depth: number;
  mark: Mark;
}

function layersOf(marks: readonly Mark[]): Layer[] {
  return marks.map((mark, index) => ({
    depth: timesIn(marks.slice(0, index + 1), mark),
    mark,
  }));
}

function marksOf(layers: Layer[]): Mark[] {
  return layers.map(({ mark }) => mark);
}

function timesIn(marks: readonly Mark[], mark: Mark): number {
  return marks.filter((other) => other.eq(mark)).length;
}

function canSplit({ mark }: Layer): boolean {
  return mark.type.name in STYLES;
}

function reach({ depth, mark }: Layer, nodes: PMNode[]): number {
  const end = nodes.findIndex((node) => timesIn(node.marks, mark) < depth);
  return end < 0 ? nodes.length : end;
}

function appendText(
  parent: PhrasingContent[],
  node: PMNode,
  style: MarkdownStyle
) {
  const text = node.text ?? "";
  if (node.marks.some((mark) => mark.type.name === "code")) {
    parent.push({ type: "inlineCode", value: text });
    return;
  }
  const literal = node.marks.find((mark) => mark.type.name === "literal");
  const parts = literal ? text.split(literal.attrs.value) : [text];
  for (const [index, part] of parts.entries()) {
    if (index && literal) {
      parent.push({ type: "raw", value: literal.attrs.raw });
    }
    if (part) {
      parent.push({ type: "text", value: straighten(part, style.smartypants) });
    }
  }
}

function inlineToMdast(block: PMNode, style: MarkdownStyle): PhrasingContent[] {
  const root: PhrasingContent[] = [];
  const stack: (Layer & { children: PhrasingContent[] })[] = [];

  const nodes: PMNode[] = [];
  block.forEach((child) => nodes.push(child));

  for (const [index, child] of nodes.entries()) {
    const rest = nodes.slice(index);
    const closed = ({ depth, mark }: Layer) =>
      depth > timesIn(marksOf(stack), mark);
    const layers = layersOf(
      child.marks.filter(
        (mark) => mark.type.name !== "code" && mark.type.name !== "literal"
      )
    );
    const whole = layers
      .filter((layer) => closed(layer) && !canSplit(layer))
      .map((layer) => reach(layer, rest));
    const needed = Math.max(1, ...whole);
    const ended = stack.findIndex(
      (layer) => reach(layer, rest) < (canSplit(layer) ? needed : 1)
    );
    if (ended >= 0) {
      stack.length = ended;
    }

    const started = layers
      .filter(closed)
      .sort(
        (a, b) =>
          reach(b, rest) - reach(a, rest) ||
          orderOf(a.mark.type.name, a.mark.attrs) -
            orderOf(b.mark.type.name, b.mark.attrs)
      );
    for (const layer of started) {
      const container = markToMdast(layer.mark);
      (stack.at(-1)?.children ?? root).push(container);
      stack.push({
        ...layer,
        children: (container as { children: PhrasingContent[] }).children,
      });
    }

    const parent = stack.at(-1)?.children ?? root;
    if (child.isText) {
      appendText(parent, child, style);
    } else {
      parent.push({ type: "raw", value: child.attrs.raw ?? "" });
    }
  }

  const children = hoistWhitespace(root);
  trimEdges(children, "[ \\t\\r\\n]");
  return children.filter(
    (child) => child.type !== "text" || child.value !== ""
  );
}

function trimEdges(
  children: PhrasingContent[],
  space: string
): { lead: string; trail: string } {
  const first = children[0];
  const last = children.at(-1);
  let lead = "";
  let trail = "";
  if (first?.type === "text") {
    lead = new RegExp(`^${space}+`).exec(first.value)?.[0] ?? "";
    first.value = first.value.slice(lead.length);
  }
  if (last?.type === "text") {
    trail = new RegExp(`${space}+$`).exec(last.value)?.[0] ?? "";
    last.value = last.value.slice(0, last.value.length - trail.length);
  }
  return { lead, trail };
}

function hoistWhitespace(nodes: PhrasingContent[]): PhrasingContent[] {
  return nodes.flatMap((node): PhrasingContent[] => {
    if (!("children" in node)) {
      return [node];
    }
    node.children = hoistWhitespace(
      node.children as PhrasingContent[]
    ) as never;
    if (node.type !== "strong" && node.type !== "emphasis") {
      return [node];
    }

    const { lead, trail } = trimEdges(
      node.children as PhrasingContent[],
      "\\s"
    );
    node.children = node.children.filter(
      (child) => child.type !== "text" || child.value !== ""
    );

    return [
      ...(lead ? [{ type: "text" as const, value: lead }] : []),
      ...(node.children.length ? [node] : []),
      ...(trail ? [{ type: "text" as const, value: trail }] : []),
    ];
  });
}

function markToMdast(mark: Mark): PhrasingContent {
  switch (mark.type.name) {
    case "bold":
      return { children: [], type: "strong" };
    case "italic":
      return { children: [], type: "emphasis" };
    case "link": {
      const { href, reference, title } = mark.attrs;
      return reference?.url === href
        ? { ...reference, children: [], type: "linkReference" }
        : { children: [], title: title || null, type: "link", url: href };
    }
    default:
      return {
        children: [],
        close: mark.attrs.close,
        open: mark.attrs.open,
        type: "jsxWrap",
      };
  }
}

export function writtenBlocks(doc: PMNode): { node: PMNode; offset: number }[] {
  const children: { node: PMNode; offset: number }[] = [];
  doc.forEach((node, offset) => children.push({ node, offset }));
  const isParagraph = (entry: { node: PMNode } | undefined) =>
    entry?.node.type.name === "paragraph" && entry.node.content.size > 0;

  return children.filter(({ node }, index) => {
    if (!(node.isAtom || hasInline(node))) {
      return node.attrs.keepEmpty === true;
    }
    if (node.type.name !== "spacer" || node.attrs.id || !node.attrs.auto) {
      return true;
    }
    if (children[index - 1]?.node.type.name === "spacer") {
      return false;
    }
    let next = index + 1;
    while (children[next]?.node.type.name === "spacer") {
      next++;
    }
    return isParagraph(children[index - 1]) && isParagraph(children[next]);
  });
}

interface Written {
  id: string | null;
  kept: boolean;
  text: string;
}

const BLANK_LINE = /\n[ \t]*\r?\n/;

function gapBetween(
  above: Written,
  below: Written,
  original: Original | undefined,
  style: MarkdownStyle
): string {
  const blankLine = style.lineEnding.repeat(2);
  if (!original || above.id === null || original.previousId !== above.id) {
    return blankLine;
  }
  const { gapBefore } = original;
  return (above.kept && below.kept) ||
    BLANK_LINE.test(gapBefore) ||
    staysApart(above.text + gapBefore + below.text, style.format)
    ? gapBefore
    : blankLine;
}

function staysApart(source: string, format: Format): boolean {
  try {
    return parseMdx(source, format).children.length === 2;
  } catch {
    return false;
  }
}

export function serializeRun(
  doc: PMNode,
  originals: Map<string, Original>,
  style: MarkdownStyle
): string {
  let source = "";
  let above: Written | null = null;

  for (const { node } of writtenBlocks(doc)) {
    const id: string | null = node.attrs.id ?? null;
    const original = id === null ? undefined : originals.get(id);
    const kept = original?.fingerprint === fingerprint(node);
    const text = kept ? original.source : serializeBlock(node, style);
    const below: Written = { id, kept, text };
    source += above ? gapBetween(above, below, original, style) + text : text;
    above = below;
  }

  return source;
}
