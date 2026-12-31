import { expect, test, vi } from "vitest";
import { type Block, createWrapper, fileBlocks } from "../src/client/blocks";
import { demoHost } from "../src/client/demo-page";
import { FileEdits } from "../src/client/file-edits";
import { OpeningLocator } from "../src/client/opening";
import { clientConfig } from "../src/shared/config";
import * as markdown from "../src/shared/markdown";
import { sourceBlocks } from "../src/shared/source-blocks";

const file = "page.mdx";
const source = "First.\n\n<Demo />\n\nSecond.\n";

function render(content: string, version: string) {
  const wrappers = sourceBlocks(content, file, version).map((fields) =>
    createWrapper(
      fields,
      document.createTextNode(content.slice(fields.start, fields.end))
    )
  );
  document.body.replaceChildren(...wrappers);
  const blocks = fileBlocks(file);
  return { first: blocks[0], second: blocks.at(-1) as Block };
}

function setup(content = source) {
  const blocks = render(content, "initial");
  const { backend, sync } = demoHost({ [file]: content }, clientConfig({}));
  const edits = new FileEdits(backend, sync);
  const openings = new OpeningLocator();
  const open = (block: Block) =>
    openings.locate(edits, { at: "run", block }, null);
  const replace = (text: string) =>
    backend.edit(file, "initial", {
      kind: "replace",
      op: { start: 0, end: 6, expected: "First.", text },
    });
  return { ...blocks, edits, open, replace };
}

test("parses the file once across two different runs", async () => {
  const { first, open, second } = setup();
  using parse = vi.spyOn(markdown, "parseFile");

  await expect(open(first)).resolves.toMatchObject({ state: "ready" });
  await expect(open(second)).resolves.toMatchObject({ state: "ready" });
  expect(parse).toHaveBeenCalledExactlyOnceWith(source, file);
});

test("reparses after a same-length edit outside the current run", async () => {
  const { open, replace, second } = setup();

  await expect(open(second)).resolves.toMatchObject({ state: "ready" });

  const { hash } = await replace("Other.");
  const changed = source.replace("First.", "Other.");
  const updated = render(changed, hash);

  await expect(open(updated.second)).resolves.toMatchObject({
    opening: { tree: markdown.parseFile(changed, file) },
    state: "ready",
  });
});

test("waits for the page to catch up before parsing invalid MDX", async () => {
  const { first, open, replace } = setup();

  await expect(open(first)).resolves.toMatchObject({ state: "ready" });

  await replace("<Broken");

  await expect(open(first)).resolves.toEqual({ block: first, state: "behind" });
});

test("finds a block again in text that was saved as a whole", async () => {
  const text = "First.\n\nSecond.\n";
  const { edits, open, second } = setup(text);
  const op = { end: 15, expected: text.trim(), start: 0 };
  await edits.apply(file, "initial", {
    kind: "replace",
    op: { ...op, text: "Edited.\n\nSecond." },
  });
  const { hash, source: saved } = await edits.read(file, "initial");
  render(saved, hash);

  await expect(open(second)).resolves.toMatchObject({
    opening: { caret: { index: 1 }, range: { end: 16, start: 0 } },
    state: "ready",
  });
});

test("skips parsing when the block disappears during the read", async () => {
  const { first, open } = setup();
  using parse = vi.spyOn(markdown, "parseFile");
  const pending = open(first);
  first.el.remove();

  await expect(pending).resolves.toEqual({ state: "gone" });
  expect(parse).not.toHaveBeenCalled();
});
