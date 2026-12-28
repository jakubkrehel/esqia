import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RootContent } from "mdast";
import type { MdastPluginDefinition } from "satteri";
import { hashSource } from "./shared/hash";
import { blockFields } from "./shared/source-blocks";
import { SAMPLES, WRAPPER, wrapperAttributes } from "./shared/wrapper";

const div = (hProperties: Record<string, string>, children: unknown[] = []) =>
  ({
    children,
    data: { hName: "div", hProperties },
    type: "esqiaBlock",
  }) as never;

const text = (value: string) => ({ type: "text", value });
const sampleList = (ordered: boolean) => ({
  children: [
    {
      children: [{ children: [text("Item")], type: "paragraph" }],
      spread: false,
      type: "listItem",
    },
  ],
  ordered,
  spread: false,
  type: "list",
});
const samples = () =>
  div({ [SAMPLES]: "", hidden: "hidden" }, [
    sampleList(false),
    sampleList(true),
    { type: "code", value: "code" },
  ]);

export function bodyOffset(file: string, body: string): number | null {
  const trimmed = body.trimStart();
  const index = file.lastIndexOf(trimmed);
  return index < 0 ? null : index - (body.length - trimmed.length);
}

export function satteriEsqia(root: string): MdastPluginDefinition {
  return {
    before(tree, ctx) {
      if (!ctx.fileURL || tree.type !== "root") {
        return;
      }
      const file = fileURLToPath(ctx.fileURL);
      const source = readFileSync(file, "utf8");
      const offset = bodyOffset(source, ctx.source);
      if (offset === null) {
        return;
      }
      const relative = path.relative(root, file).split(path.sep).join("/");
      const version = hashSource(source);

      for (const node of tree.children) {
        const fields = blockFields(node as RootContent, relative, version);
        if (!fields) {
          continue;
        }
        const wrapper = div({
          ...Object.fromEntries(
            wrapperAttributes({
              ...fields,
              end: fields.end + offset,
              start: fields.start + offset,
            })
          ),
          [WRAPPER.line]: String(
            source.slice(0, fields.start + offset).split("\n").length
          ),
          style: "display: contents",
        });
        const mayLeaveTagOpen = node.type === "html";
        if (mayLeaveTagOpen) {
          ctx.replaceNode(node, [wrapper, node]);
        } else {
          ctx.wrapNode(node, wrapper);
        }
      }
      ctx.appendChild(tree, samples());
    },
    name: "esqia",
    options: { position: true },
  };
}
