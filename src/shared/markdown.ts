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
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import remarkSmartypants from "remark-smartypants";
import { unified } from "unified";
import type { Smartypants } from "./config";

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

export type Format = "md" | "mdx";

export function formatOf(file: string): Format {
  return file.endsWith(".md") ? "md" : "mdx";
}

const parsers = {
  md: unified().use(remarkParse).use(remarkGfm),
  mdx: unified().use(remarkParse).use(remarkMdx),
};

export function parseMdx(source: string, format: Format = "mdx"): Root {
  return parsers[format].parse(source.replace(/^\uFEFF/, "\n"));
}

const FRONTMATTER =
  /^(?:\uFEFF?|\s*\n)(---|\+\+\+)\r?\n[\s\S]*?\n\1[ \t]*(?=\r?\n|$)/;

export function parseFile(source: string, file: string): Root {
  const body = source.replace(FRONTMATTER, (matter) =>
    matter.replace(/[^\r\n]/g, " ")
  );
  return parseMdx(body, formatOf(file));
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
    const isTask = typeof item.checked === "boolean";
    if (isTask || !only || rest.length > 0 || only.type !== "paragraph") {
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
  emphasis: "*" | "_";
  format: Format;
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
    emphasis: counts.emphasis._ > counts.emphasis["*"] ? "_" : "*",
    format: "mdx",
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

const ESCAPED_FOOTNOTE = /\\\[(?=\^[^\s\]]+\])/g;
const ESCAPED_STRIKE = /(?<!\\)\\~(?!~~)/g;
const BARE_ADDRESS = /\b(?:https?:\/\/(?=[\p{L}\p{N}])|www\.)[^\s<]+/giu;
const ESCAPED_IN_ADDRESS = /\\(?=[*_[])/g;

const text: Handle = (node, parent, state, info) => {
  const value = defaultHandlers
    .text(node, parent, state, info)
    .replace(ESCAPED_FOOTNOTE, "[")
    .replace(ESCAPED_STRIKE, "~");
  return state.stack.includes("label")
    ? value
    : value.replace(BARE_ADDRESS, (address) =>
        address.replace(ESCAPED_IN_ADDRESS, "")
      );
};

export function stringifyBlock(
  node: RootContent,
  style: MarkdownStyle,
  markers: ListMarkers = {}
): string {
  if (node.type === "raw") {
    return node.value;
  }
  return toMarkdown({ children: [node], type: "root" } as Root, {
    ...markers,
    emphasis: style.emphasis,
    extensions: style.format === "mdx" ? [mdxToMarkdown()] : [],
    fence: "`",
    fences: true,
    handlers: { jsxWrap, linkReference, raw, text } as never,
    rule: "-",
    strong: style.strong,
  })
    .replace(/\n$/, "")

    .replace(/\\&(?![#a-zA-Z0-9]+;)/g, "&");
}
