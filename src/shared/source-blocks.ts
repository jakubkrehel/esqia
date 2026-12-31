import type { Code, List, RootContent } from "mdast";
import { blockType, formatOf, parseMdx } from "./markdown";
import type { WrapperFields } from "./wrapper";

export function blockFields(
  node: RootContent,
  file: string,
  version: string
): WrapperFields | null {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  if (start === undefined || end === undefined || node.type === "mdxjsEsm") {
    return null;
  }
  return { end, file, start, type: blockType(node), version };
}

export function sourceBlocks(
  source: string,
  file: string,
  version: string,
  tree = parseMdx(source, formatOf(file))
): WrapperFields[] {
  return tree.children.flatMap(
    (node) => blockFields(node, file, version) ?? []
  );
}

const sampleList = (ordered: boolean): List => ({
  children: [
    {
      children: [
        { children: [{ type: "text", value: "Item" }], type: "paragraph" },
      ],
      spread: false,
      type: "listItem",
    },
  ],
  ordered,
  spread: false,
  type: "list",
});

export const sampleBlocks = (): (Code | List)[] => [
  sampleList(false),
  sampleList(true),
  { type: "code", value: "code" },
];
