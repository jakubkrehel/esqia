import type { JSONContent } from "@tiptap/core";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import type { Heading, Link, PhrasingContent, Root, RootContent } from "mdast";
import type { MdxJsxTextElement } from "mdast-util-mdx-jsx";
import { decodeString } from "micromark-util-decode-string";
import type { Smartypants } from "../shared/config";
import {
  blockType,
  curl,
  definitionsIn,
  type FlatList,
  type Format,
  isBareLink,
  parseMdx,
  visit,
} from "../shared/markdown";
import type { BulletMarker, ListAttrs, OrderedMarker } from "./lists";
import { fingerprint, type Original, orderOf } from "./serialize-run";

export interface ParsedRun {
  doc: PMNode;
  originals: Map<string, Original>;
}

export function parseRun(
  slice: string,
  schema: Schema,
  smartypants: Smartypants = false,
  format: Format = "mdx",
  definitions = ""
): ParsedRun {
  const source = definitions + slice;
  const tree = curl(resolveReferences(parseMdx(source, format)), smartypants);
  const blocks = tree.children.filter(
    (node) => (node.position?.start.offset ?? 0) >= definitions.length
  );
  const originals = new Map<string, Original>();
  const content: JSONContent[] = [];
  let previous: { id: string; end: number } | null = null;

  for (const [index, node] of blocks.entries()) {
    const start = node.position?.start.offset ?? 0;
    const end = node.position?.end.offset ?? source.length;
    const id = `b${index}`;
    const json = blockToJson(node, source);
    content.push({ ...json, attrs: { ...json.attrs, id } });
    originals.set(id, {
      fingerprint: "",
      gapBefore: previous ? source.slice(previous.end, start) : "",
      previousId: previous?.id ?? null,
      source: source.slice(start, end),
    });
    previous = { end, id };
  }

  if (content.length === 0) {
    content.push({ type: "paragraph" });
  }
  const doc = schema.nodeFromJSON({ content, type: "doc" });
  doc.forEach((node) => {
    const original = originals.get(node.attrs.id);
    if (original) {
      original.fingerprint = fingerprint(node);
    }
  });
  return { doc, originals };
}

function resolveReferences(tree: Root): Root {
  const definitions = definitionsIn(tree);
  visit(tree, (node) => {
    if (node.type !== "linkReference") {
      return;
    }
    const { identifier, label, referenceType } = node;
    const definition = definitions.find((d) => d.identifier === identifier);
    if (definition) {
      const { title, url } = definition;
      const reference = { identifier, label, referenceType, url };
      Object.assign(node, { data: { reference }, title, type: "link", url });
    }
  });
  return tree;
}

function blockToJson(node: RootContent, source: string): JSONContent {
  const raw = () => sliceOf(node, source);
  switch (blockType(node)) {
    case "paragraph":
      return {
        content: inlineToJson(
          (node as { children: PhrasingContent[] }).children,
          source,
          []
        ),
        type: "paragraph",
      };
    case "heading": {
      const heading = node as Heading;
      return {
        attrs: {
          keepEmpty: heading.children.length === 0,
          level: heading.depth,
        },
        content: inlineToJson(heading.children, source, []),
        type: "heading",
      };
    }
    case "code": {
      const code = node as {
        lang?: string | null;
        meta?: string | null;
        value: string;
      };
      return {
        attrs: {
          keepEmpty: code.value === "",
          language: code.lang ?? null,
          meta: code.meta ?? null,
        },
        content: code.value
          ? [{ text: withoutReturns(code.value), type: "text" }]
          : undefined,
        type: "codeBlock",
      };
    }
    case "list":
      return listToJson(node as FlatList, source);
    case "spacer":
      return { attrs: { raw: raw() }, type: "spacer" };
    default:
      return { attrs: { raw: raw() }, type: "jsxBlock" };
  }
}

function withoutReturns(text: string): string {
  return text.replaceAll("\r\n", "\n");
}

const ORDERED_NUMBER = /^\d+/;

function listToJson(list: FlatList, source: string): JSONContent {
  return {
    attrs: listAttrs(list, source),
    content: list.children.map((item) => ({
      content: inlineToJson(item.children[0].children, source, []),
      type: "listItem",
    })),
    type: "list",
  };
}

function listAttrs(list: FlatList, source: string): ListAttrs {
  const [first, second] = list.children
    .slice(0, 2)
    .map((item) => sliceOf(item, source));
  const spread = Boolean(list.spread);
  if (!list.ordered) {
    return { marker: first.charAt(0) as BulletMarker, ordered: false, spread };
  }
  const number = (marker: string) => ORDERED_NUMBER.exec(marker)?.[0];
  return {
    increment: second === undefined || number(second) !== number(first),
    marker: first.replace(ORDERED_NUMBER, "").charAt(0) as OrderedMarker,
    ordered: true,
    spread,
    start: list.start ?? 1,
  };
}

const CLOSING_TAG = /^<\/([\w-]+)\s*>$/;

export function pairTags(nodes: PhrasingContent[]): PhrasingContent[] {
  const paired: PhrasingContent[] = [];
  for (const node of nodes) {
    const at = node.type === "html" ? openingTag(paired, node.value) : -1;
    const open = paired[at];
    if (node.type === "html" && open?.type === "html") {
      paired.push({
        children: paired.splice(at).slice(1),
        close: node.value,
        open: open.value,
        type: "jsxWrap",
      });
    } else {
      paired.push(node);
    }
  }
  return paired;
}

function openingTag(nodes: PhrasingContent[], closing: string): number {
  const name = CLOSING_TAG.exec(closing)?.[1];
  if (!name) {
    return -1;
  }
  const opening = new RegExp(`^<${name}[\\s>]`, "i");
  const at = nodes.findLastIndex(
    (node) => node.type === "html" && opening.test(node.value)
  );
  return at < nodes.length - 1 ? at : -1;
}

type JsonMark = NonNullable<JSONContent["marks"]>[number];

const AFTER_TILDES = /[^~].*/s;
const TAG_NAME = /^<([\w.:-]+)/;

function orderInside(marks: JsonMark[]): number {
  const outer = marks.map(({ attrs, type }) => orderOf(type, attrs));
  return Math.max(-1, ...outer) + 0.1;
}

function tagMark(
  open: string,
  close: string,
  marks: JsonMark[],
  previous: JSONContent | undefined
): JsonMark {
  const beside = previous?.marks?.[marks.length];
  const keys = marks
    .concat(beside ?? [])
    .flatMap(({ attrs }) => (attrs?.open === open ? [attrs.key] : []));
  return {
    attrs: {
      close,
      key: Math.max(-1, ...keys) + 1,
      name: TAG_NAME.exec(open)?.[1] ?? "",
      open,
      order: orderInside(marks),
    },
    type: "jsx",
  };
}

function linkMark(node: Link, marks: JsonMark[]): JsonMark {
  return {
    attrs: {
      href: node.url,
      key: node.position?.start.offset ?? 0,
      order: orderInside(marks),
      reference: node.data?.reference ?? null,
      title: node.title ?? null,
    },
    type: "link",
  };
}

const SPELLING =
  /\\[!-/:-@[-`{-~]|&(?:#(?:\d+|x[\da-f]+)|[a-z][\da-z]+);|[~[&]/gi;
const SIGN = /^[~[&]$/;

function literalText(
  value: string,
  raw: string,
  text: (part: string, extra?: JsonMark[]) => void
) {
  if (raw === value) {
    text(value);
    return;
  }
  let start = 0;
  let cursor = 0;
  let shift = 0;
  for (const { index, 0: spelling } of raw.matchAll(SPELLING)) {
    const decoded = decodeString(spelling);
    const at = SIGN.test(decoded)
      ? value.indexOf(decoded, cursor)
      : index + shift;
    shift += decoded.length - spelling.length;
    if (at < cursor || !value.startsWith(decoded, at)) {
      continue;
    }
    cursor = at + decoded.length;
    shift = cursor - index - spelling.length;
    if (
      spelling === decoded ||
      !(spelling.startsWith("&") || SIGN.test(decoded))
    ) {
      continue;
    }
    text(value.slice(start, at));
    text(decoded, [
      { attrs: { raw: spelling, value: decoded }, type: "literal" },
    ]);
    start = cursor;
  }
  text(value.slice(start));
}

function inlineToJson(
  nodes: PhrasingContent[],
  source: string,
  marks: JsonMark[]
): JSONContent[] {
  const out: JSONContent[] = [];
  const text = (value: string, extra: JsonMark[] = []) => {
    if (value) {
      out.push({
        marks: marks.concat(extra).length ? marks.concat(extra) : undefined,
        text: withoutReturns(value),
        type: "text",
      });
    }
  };
  const wrap = (children: PhrasingContent[], open: string, close: string) => {
    const mark = tagMark(open, close, marks, out.at(-1));
    out.push(...inlineToJson(children, source, [...marks, mark]));
  };

  const atom = (node: PhrasingContent): JSONContent => ({
    attrs: { raw: sliceOf(node, source) },
    marks: marks.length ? marks : undefined,
    type: "jsxInline",
  });

  for (const node of pairTags(nodes)) {
    switch (node.type) {
      case "text":
        literalText(node.value, sliceOf(node, source), text);
        break;
      case "inlineCode":
        text(node.value, [{ type: "code" }]);
        break;
      case "strong":
        out.push(
          ...inlineToJson(node.children, source, [...marks, { type: "bold" }])
        );
        break;
      case "emphasis":
        out.push(
          ...inlineToJson(node.children, source, [...marks, { type: "italic" }])
        );
        break;
      case "delete": {
        const tildes = sliceOf(node, source).replace(AFTER_TILDES, "");
        text(tildes);
        out.push(...inlineToJson(node.children, source, marks));
        text(tildes);
        break;
      }
      case "link": {
        if (node.children.length === 0) {
          out.push({
            attrs: {
              href: node.url,
              raw: sliceOf(node, source),
              title: node.title ?? null,
            },
            marks,
            type: "emptyLink",
          });
          break;
        }
        const link = linkMark(node, marks);
        out.push(
          ...inlineToJson(
            node.children,
            source,
            isBareLink(node) ? marks : [...marks, link]
          )
        );
        break;
      }
      case "jsxWrap":
        wrap(node.children as PhrasingContent[], node.open, node.close);
        break;
      case "mdxJsxTextElement": {
        const element = node as MdxJsxTextElement;
        const first = element.children[0]?.position?.start.offset;
        const last = element.children.at(-1)?.position?.end.offset;
        const start = element.position?.start.offset;
        const end = element.position?.end.offset;
        if (
          first === undefined ||
          last === undefined ||
          start === undefined ||
          end === undefined
        ) {
          out.push(atom(node));
          break;
        }
        wrap(
          element.children as PhrasingContent[],
          source.slice(start, first),
          source.slice(last, end)
        );
        break;
      }
      default:
        out.push(atom(node));
    }
  }
  return out;
}

export function sliceOf(
  node: { position?: { start: { offset?: number }; end: { offset?: number } } },
  source: string
) {
  return source.slice(
    node.position?.start.offset ?? 0,
    node.position?.end.offset ?? 0
  );
}
