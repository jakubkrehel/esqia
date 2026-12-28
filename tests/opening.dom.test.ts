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

function render(text: string, version: string) {
  const wrappers = sourceBlocks(text, file, version).map((fields) =>
    createWrapper(
      fields,
      document.createTextNode(text.slice(fields.start, fields.end))
    )
  );
  document.body.replaceChildren(...wrappers);
  const [first, , second] = fileBlocks(file);
  return { first, second };
}

function setup() {
  const blocks = render(source, "initial");
  const { backend, sync } = demoHost({ [file]: source }, clientConfig({}));
  const edits = new FileEdits(backend, sync);
  const openings = new OpeningLocator();
  const open = (block: Block) =>
    openings.locate(edits, { at: "run", block }, null);
  const replace = (text: string) =>
    backend.edit(file, "initial", {
      kind: "replace",
      op: { start: 0, end: 6, expected: "First.", text },
    });
  return { ...blocks, open, replace };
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

  await expect(open(first)).resolves.toEqual({ state: "behind" });
});

test("skips parsing when the block disappears during the read", async () => {
  const { first, open } = setup();
  using parse = vi.spyOn(markdown, "parseFile");
  const pending = open(first);
  first.el.remove();

  await expect(pending).resolves.toEqual({ state: "gone" });
  expect(parse).not.toHaveBeenCalled();
});
