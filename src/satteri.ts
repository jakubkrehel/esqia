import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RootContent } from "mdast";
import type { MdastPluginDefinition } from "satteri";
import { canEdit } from "./server/server";
import { hashSource } from "./shared/hash";
import { blockFields, sampleBlocks } from "./shared/source-blocks";
import { SAMPLES, WRAPPER, wrapperAttributes } from "./shared/wrapper";

const div = (hProperties: Record<string, string>, children: unknown[] = []) =>
  ({
    children,
    data: { hName: "div", hProperties },
    type: "esqiaBlock",
  }) as never;

export function bodyOffset(file: string, body: string): number | null {
  const trimmed = body.trimStart();
  const index = file.lastIndexOf(trimmed);
  return index < 0 ? null : index - (body.length - trimmed.length);
}

export function satteriEsqia(root: string): MdastPluginDefinition {
  return {
    before(tree, ctx) {
      if (ctx.fileURL?.protocol !== "file:" || tree.type !== "root") {
        return;
      }
      const file = fileURLToPath(ctx.fileURL);
      if (!(canEdit(root, file) && existsSync(file))) {
        return;
      }
      const source = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
      const offset = bodyOffset(source, ctx.source);
      if (offset === null) {
        return;
      }
      const linesBefore = source.slice(0, offset).split("\n").length - 1;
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
            linesBefore + (node.position?.start.line ?? 1)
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
      ctx.appendChild(
        tree,
        div({ [SAMPLES]: "", hidden: "hidden" }, sampleBlocks())
      );
    },
    name: "esqia",
    options: { position: true },
  };
}
