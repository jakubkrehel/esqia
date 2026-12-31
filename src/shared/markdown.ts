import type {
  Definition,
  LinkReference,
  List,
  ListItem,
  Literal,
  Nodes,
  Paragraph,
  Parent,
  Root,
  RootContent,
} from "mdast";
import { mdxToMarkdown } from "mdast-util-mdx";
import {
  defaultHandlers,
  type Handle,
  type Options,
  toMarkdown,
} from "mdast-util-to-markdown";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import remarkSmartypants from "remark-smartypants";
import { unified } from "unified";
import type { Smartypants } from "./config";
import { lineEnding } from "./ops";

export const LINE_BREAK = "<br />";

export type BlockType =
  "paragraph" | "heading" | "code" | "list" | "spacer" | "media" | "block";

export const EDITABLE: ReadonlySet<BlockType> = new Set([
  "paragraph",
  "heading",
  "code",
  "list",
  "spacer",
]);

const parser = unified().use(remarkParse).use(remarkMdx);

export function parseMdx(source: string): Root {
  return parser.parse(source);
}

export function visit(node: Nodes, onNode: (node: Nodes) => void) {
  onNode(node);
  if ("children" in node) {
    for (const child of node.children) {
      visit(child, onNode);
    }
  }
}

export function definitionsIn(tree: Root): Definition[] {
  const definitions: Definition[] = [];
  visit(tree, (node) => {
    if (node.type === "definition" && !node.identifier.startsWith("^")) {
      definitions.push(node);
    }
  });
  return definitions;
}

const LINE_IN_CONTAINER = /\n[ \t>]*/g;

export function definitionSource(source: string, tree: Root): string {
  return definitionsIn(tree)
    .map(({ position }) =>
      source.slice(position?.start.offset, position?.end.offset)
    )
    .map((text) => `${text.replaceAll(LINE_IN_CONTAINER, "\n")}\n\n`)
    .join("");
}

export function blockType(node: RootContent): BlockType {
  switch (node.type) {
    case "heading":
      return "heading";
    case "code":
      return "code";
    case "paragraph": {
      const visible = node.children.filter(
        (child) => !(child.type === "text" && child.value.trim() === "")
      );
      return visible.length > 0 &&
        visible.every(
          (child) => child.type === "image" || child.type === "imageReference"
        )
        ? "media"
        : "paragraph";
    }
    case "list":
      return isFlatList(node) ? "list" : "block";
    case "mdxJsxFlowElement":
      return node.name === "br" && node.children.length === 0
        ? "spacer"
        : "block";
    default:
      return "block";
  }
}

const TASK_MARKER = /^\[[ xX]\]\s/;

export type FlatList = Omit<List, "children"> & {
  children: [FlatListItem, ...FlatListItem[]];
};
type FlatListItem = Omit<ListItem, "children"> & { children: [Paragraph] };

function isFlatList(list: List): list is FlatList {
  return list.children.every((item) => {
    const [only, ...rest] = item.children;
    if (!only || rest.length > 0 || only.type !== "paragraph") {
      return false;
    }
    const first = only.children[0];
    return !(first?.type === "text" && TASK_MARKER.test(first.value));
  });
}

export type ListMarkers = Pick<
  Options,
  "bullet" | "bulletOrdered" | "incrementListMarker"
>;

export interface MarkdownStyle {
  definitions: string;
  emphasis: "*" | "_";
  lineEnding: string;
  smartypants: Smartypants;
  spacers: boolean;
  strong: "*" | "_";
}

export function curl(tree: Root, smartypants: Smartypants): Root {
  if (smartypants === false) {
    return tree;
  }
  return unified().use(remarkSmartypants, smartypants).runSync(tree) as Root;
}

export function straighten(text: string, smartypants: Smartypants): string {
  if (smartypants === false) {
    return text;
  }
  let value = text;
  if (smartypants.quotes !== false) {
    value = value.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  }
  if (smartypants.ellipses !== false) {
    value = value.replaceAll("…", "...");
  }
  const dashes = smartypants.dashes ?? true;
  if (dashes === true) {
    value = value.replaceAll("—", "--");
  }
  if (dashes === "oldschool") {
    value = value.replaceAll("—", "---").replaceAll("–", "--");
  }
  if (dashes === "inverted") {
    value = value.replaceAll("–", "---").replaceAll("—", "--");
  }
  return value;
}

export function detectStyle(
  source: string,
  tree: Root = parseMdx(source)
): MarkdownStyle {
  const counts = { emphasis: { _: 0, "*": 0 }, strong: { _: 0, "*": 0 } };
  visit(tree, (node) => {
    if ((node.type === "emphasis" || node.type === "strong") && node.position) {
      const marker = source[node.position.start.offset ?? 0];
      if (marker === "*" || marker === "_") {
        counts[node.type][marker]++;
      }
    }
  });
  return {
    definitions: definitionSource(source, tree),
    emphasis: counts.emphasis._ > counts.emphasis["*"] ? "_" : "*",
    lineEnding: lineEnding(source),
    smartypants: false,
    spacers: tree.children.some((node) => blockType(node) === "spacer"),
    strong: counts.strong._ > counts.strong["*"] ? "_" : "*",
  };
}

export interface RawNode extends Literal {
  type: "raw";
}

export interface JsxWrapNode extends Parent {
  close: string;
  open: string;
  type: "jsxWrap";
}

declare module "mdast" {
  interface LinkData {
    reference?: Reference & Pick<Definition, "url">;
  }
  interface RootContentMap {
    jsxWrap: JsxWrapNode;
    raw: RawNode;
  }
  interface PhrasingContentMap {
    jsxWrap: JsxWrapNode;
    raw: RawNode;
  }
}

const raw: Handle = (node: RawNode) => node.value;

const jsxWrap: Handle = (node: JsxWrapNode, _parent, state, info) => {
  const tracker = state.createTracker(info);
  let value = tracker.move(node.open);
  value += tracker.move(
    state.containerPhrasing(node as never, {
      ...tracker.current(),
      after: node.close.charAt(0),
      before: value.slice(-1),
    })
  );
  value += tracker.move(node.close);
  return value;
};

const linkReference: Handle = (node: LinkReference, _parent, state, info) => {
  const exit = state.enter("label");
  const text = state.containerPhrasing(node, {
    ...info,
    after: "]",
    before: "[",
  });
  exit();
  const matches = (label: string) => identifierOf(label) === node.identifier;
  if (node.referenceType === "full" || !matches(text)) {
    const label = node.label ?? "";
    return `[${text}][${matches(label) ? label : node.identifier}]`;
  }
  return node.referenceType === "shortcut" ? `[${text}]` : `[${text}][]`;
};

function identifierOf(label: string): string {
  return label
    .replaceAll(/[\t\n\r ]+/g, " ")
    .replaceAll(/^ | $/g, "")
    .toLowerCase()
    .toUpperCase()
    .toLowerCase();
}

const ESCAPED_AMPERSAND = /(?<!\\)\\&(?![#a-zA-Z0-9]+;)/g;

const root: Handle = (node, parent, state, info) => {
  const { safe } = state;
  state.safe = (value, config) =>
    safe.call(state, value, config).replace(ESCAPED_AMPERSAND, "&");
  return defaultHandlers.root(node, parent, state, info);
};

const ESCAPED_FOOTNOTE = /\\\[(\^[^\s\]]+?)\\?\]/g;
const ESCAPED_STRIKE = /(?<!\\)\\~(?!~~)/g;

const text: Handle = (node, parent, state, info) =>
  defaultHandlers
    .text(node, parent, state, info)
    .replace(ESCAPED_FOOTNOTE, "[$1]")
    .replace(ESCAPED_STRIKE, "~");

const ADDRESS = /((?<![a-z])(?:https?:\/\/(?=[\p{L}\p{N}])|www\.)[^\s"<]+)/iu;
const ESCAPE = /\\([!-/:-@[-`{-~])/g;
const ESCAPED_BRACKET = /\\[[\]]/;

function withBareAddresses(source: string, definitions: string): string {
  const written = source.split(ADDRESS);
  const bare = written.map((part, index) =>
    index % 2 ? part.replace(ESCAPE, "$1") : part
  );
  const defined = ESCAPED_BRACKET.test(source) ? definitions : "";
  const read = (parts: string[]) => meaningOf(defined + parts.join(""));
  const meaning = bare.join("") === source ? null : read(written);
  if (meaning === null) {
    return source;
  }
  for (const [index, part] of bare.entries()) {
    if (
      part !== written[index] &&
      read(written.with(index, part)) === meaning
    ) {
      written[index] = part;
    }
  }
  return written.join("");
}

function meaningOf(source: string): string | null {
  try {
    return JSON.stringify(parseMdx(source), (key, value) =>
      key === "position" || key === "data" ? undefined : value
    );
  } catch {
    return null;
  }
}

export function stringifyBlock(
  node: RootContent,
  style: MarkdownStyle,
  markers: ListMarkers = {}
): string {
  if (node.type === "raw") {
    return node.value;
  }
  const bare =
    (handle: Handle): Handle =>
    (...args) =>
      withBareAddresses(handle(...args), style.definitions);
  return toMarkdown({ children: [node], type: "root" } as Root, {
    ...markers,
    emphasis: style.emphasis,
    extensions: [mdxToMarkdown()],
    fence: "`",
    fences: true,
    handlers: {
      heading: bare(defaultHandlers.heading),
      jsxWrap,
      linkReference,
      paragraph: bare(defaultHandlers.paragraph),
      raw,
      root,
      text,
    } as never,
    rule: "-",
    strong: style.strong,
  })
    .replace(/\n$/, "")
    .replace(/\r?\n/g, style.lineEnding);
}
