import { afterEach, describe, expect, it, test } from "vitest";
import type { Backend } from "../src/client/api";
import {
  createWrapper,
  fileBlocks,
  fileWrappers,
  hideBlock,
  isHidden,
  showBlock,
  stampWrapper,
} from "../src/client/blocks";
import { demoHost } from "../src/client/demo-page";
import { liveHost } from "../src/client/live-host";
import { Session } from "../src/client/session";
import { pageHasBlocks } from "../src/client/watch-blocks";
import { clientConfig } from "../src/shared/config";
import { sourceBlocks } from "../src/shared/source-blocks";
import { SAMPLES } from "../src/shared/wrapper";

const file = "page.mdx";
const source = "First.\n\nSecond.\n\nThird.\n";
const repeated = "## Added\n\nA.\n\n## Added\n\nB.\n\n## Added\n\nC.\n";

function setup(text = source, connect = (backend: Backend) => backend) {
  document.body.replaceChildren(
    ...sourceBlocks(text, file, "initial").map((fields) => {
      const block = document.createElement("p");
      block.textContent = text.slice(fields.start, fields.end);
      return createWrapper(fields, block);
    })
  );
  const { backend } = demoHost({ [file]: text }, clientConfig({}));
  const read = async () => (await backend.source(file)).source;
  const session = new Session({ ...liveHost, backend: connect(backend) });
  return { backend, blocks: fileBlocks(file), read, session };
}

function rerender(text: string, version: string) {
  const blocks = sourceBlocks(text, file, version);
  for (const [index, el] of fileWrappers(file).entries()) {
    const fields = blocks[index];
    if (fields) {
      stampWrapper(el, fields);
      el.textContent = text.slice(fields.start, fields.end);
    } else {
      el.remove();
    }
  }
}

function reusesElements(backend: Backend): Backend {
  return {
    ...backend,
    edit: async (...change) => {
      const written = await backend.edit(...change);
      const { hash, source: text } = await backend.source(file);
      rerender(text, hash);
      return written;
    },
  };
}

const shown = () =>
  [...document.body.children]
    .filter((el) => !isHidden(el as HTMLElement))
    .map((el) => el.textContent);

afterEach(() => document.body.replaceChildren());

describe.each(["undo", "revert"] as const)(
  "%s before the page has refreshed",
  (takeBack) => {
    it("shows a removed block again", async () => {
      const { blocks, session } = setup();
      await session.removeBlock(blocks[0]);

      expect(shown()).toEqual(["Second.", "Third."]);

      await session[takeBack]();

      expect(shown()).toEqual(["First.", "Second.", "Third."]);
    });

    it("puts a moved block back", async () => {
      const { blocks, session } = setup();
      await session.moveBlock(blocks[0], null);

      expect(shown()).toEqual(["Second.", "Third.", "First."]);

      await session[takeBack]();

      expect(shown()).toEqual(["First.", "Second.", "Third."]);
    });
  }
);

describe("two quick changes on a page that reuses its elements", () => {
  it("remove the blocks you pressed", async () => {
    const { blocks, read, session } = setup(repeated, reusesElements);
    await Promise.all([
      session.removeBlock(blocks[0]),
      session.removeBlock(blocks[2]),
    ]);

    await expect(read()).resolves.toBe("A.\n\nB.\n\n## Added\n\nC.\n");
  });

  it("move the block you dragged to where you dropped it", async () => {
    const { blocks, read, session } = setup(repeated, reusesElements);
    await Promise.all([
      session.removeBlock(blocks[0]),
      session.moveBlock(blocks[5], blocks[2]),
    ]);

    await expect(read()).resolves.toBe(
      "A.\n\nC.\n\n## Added\n\nB.\n\n## Added\n"
    );
  });
});

test("refuses a change where the pressed block could be one of two", async () => {
  const { backend, blocks, read, session } = setup("Text.\n");
  const op = { end: 0, expected: "", start: 0, text: "Text.\n\n" };
  await backend.edit(file, "initial", { kind: "replace", op });
  const { hash, source: text } = await backend.source(file);
  const [first, second] = sourceBlocks(text, file, hash);
  document.body.append(
    createWrapper(second ?? first, document.createTextNode("Text."))
  );
  stampWrapper(blocks[0].el, first);
  await session.removeBlock(blocks[0]);

  await expect(read()).resolves.toBe("Text.\n\nText.\n");
  expect(session.getSnapshot().notice).toContain("try again");
});

describe("the samples at the end of a post", () => {
  it("stay hidden in the element of a block that was removed", () => {
    const { blocks } = setup("Only.\n");
    const { el } = blocks[0];
    hideBlock(el);
    for (const name of el.getAttributeNames()) {
      if (name !== "style") {
        el.removeAttribute(name);
      }
    }
    el.setAttribute(SAMPLES, "");
    showBlock(el);

    expect(el.style.display).toBe("");
  });

  it("keep the toolbar on the page once the post is empty", () => {
    const samples = document.createElement("div");
    samples.setAttribute(SAMPLES, "");
    document.body.replaceChildren(samples);

    expect(pageHasBlocks()).toBe(true);
  });
});
