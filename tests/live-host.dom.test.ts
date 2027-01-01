import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, test, vi } from "vitest";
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
import { usePageClicks } from "../src/client/page-clicks";
import { PageRefresh } from "../src/client/page-refresh";
import { Session } from "../src/client/session";
import { pageHasBlocks } from "../src/client/watch-blocks";
import { clientConfig } from "../src/shared/config";
import { sourceBlocks } from "../src/shared/source-blocks";
import { EDITOR_SELECTOR, PREVIEW, SAMPLES } from "../src/shared/wrapper";

const file = "page.mdx";
const source = "First.\n\nSecond.\n\nThird.\n";

function render(text: string, version: string) {
  const page = document.implementation.createHTMLDocument();
  for (const fields of sourceBlocks(text, file, version)) {
    const block = document.createElement("p");
    if (fields.type === "heading") {
      block.id = `heading-${page.querySelectorAll("[id]").length}`;
    }
    block.textContent = text.slice(fields.start, fields.end);
    page.body.append(createWrapper(fields, block));
  }
  return page;
}

function setup(connect = (backend: Backend) => backend, text = source) {
  document.body.replaceChildren(...render(text, "initial").body.children);
  const { backend } = demoHost({ [file]: text }, clientConfig({}));
  const blocks = fileBlocks(file);
  const [first, second, third] = blocks;
  const read = async () => (await backend.source(file)).source;
  const session = new Session(liveHost(connect(backend)));
  return { backend, blocks, first, read, second, session, third };
}

function updatesInPlace(backend: Backend): Backend {
  const refresh = new PageRefresh({
    load: async () => {
      const { hash, source: text } = await backend.source(file);
      return render(text, hash);
    },
    reload: () => undefined,
  });
  void refresh.prepare();
  return {
    ...backend,
    refresh: () => {
      void refresh.request();
    },
  };
}

function reusesElements(backend: Backend): Backend {
  return {
    ...backend,
    edit: async (...change) => {
      const written = await backend.edit(...change);
      const { hash, source: text } = await backend.source(file);
      const blocks = sourceBlocks(text, file, hash);
      for (const [index, el] of fileWrappers(file).entries()) {
        const fields = blocks[index];
        if (fields) {
          stampWrapper(el, fields);
          el.textContent = text.slice(fields.start, fields.end);
        } else {
          el.remove();
        }
      }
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
      const { first, session } = setup();
      await session.removeBlock(first);

      expect(shown()).toEqual(["Second.", "Third."]);

      await session[takeBack]();

      expect(shown()).toEqual(["First.", "Second.", "Third."]);
    });

    it("puts a moved block back", async () => {
      const { first, session } = setup();
      await session.moveBlock(first, null);

      expect(shown()).toEqual(["Second.", "Third.", "First."]);

      await session[takeBack]();

      expect(shown()).toEqual(["First.", "Second.", "Third."]);
      expect(document.querySelector(`[${PREVIEW}]`)).toBeNull();
    });
  }
);

describe("a second change before the page has refreshed", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("is made once a page that updates in place has caught up", async () => {
    const { first, read, second, session, third } = setup(updatesInPlace);
    await session.removeBlock(first);
    await session.moveBlock(third, second);

    await expect(read()).resolves.toBe("Third.\n\nSecond.\n");

    await session.removeBlock(second);

    await expect(read()).resolves.toBe("Third.\n");
    expect(shown()).toEqual(["Third."]);
  });

  it("is refused at once where the block may turn into another one", async () => {
    const { first, read, second, session } = setup();
    await session.removeBlock(first);
    await session.removeBlock(second);

    await expect(read()).resolves.toBe("Second.\n\nThird.\n");
    expect(shown()).toEqual(["Second.", "Third."]);
  });

  it("is refused when the page doesn't catch up", async () => {
    const { first, read, second, session } = setup((backend) => ({
      ...backend,
      refresh: () => undefined,
    }));
    await session.removeBlock(first);
    const removed = session.removeBlock(second);
    await vi.advanceTimersByTimeAsync(2900);

    expect(shown()).toEqual(["Third."]);

    await vi.advanceTimersByTimeAsync(100);
    await removed;

    await expect(read()).resolves.toBe("Second.\n\nThird.\n");
    expect(shown()).toEqual(["Second.", "Third."]);
  });

  it("doesn't wait for the page after any other error", async () => {
    const { second, session } = setup((backend) => ({
      ...backend,
      edit: () => Promise.reject(new Error("The file is gone.")),
      refresh: () => undefined,
    }));
    await session.removeBlock(second);

    expect(session.getSnapshot().notice).toBe("The file is gone.");
  });

  it("is refused when somebody has changed the block", async () => {
    const { backend, read, second, session } = setup(updatesInPlace);
    const op = { end: 15, expected: "Second.", start: 8, text: "Edited." };
    await backend.edit(file, "initial", { kind: "replace", op });
    await session.removeBlock(second);

    await expect(read()).resolves.toBe("First.\n\nEdited.\n\nThird.\n");
    expect(shown()).toEqual(["First.", "Edited.", "Third."]);
  });
});

const repeated = "## Added\n\nA.\n\n## Added\n\nB.\n\n## Added\n\nC.\n";

describe.each([
  ["reuses its elements for other blocks", reusesElements],
  ["updates in place", updatesInPlace],
])("two quick changes on a page that %s", (_name, connect) => {
  it("remove the blocks you pressed", async () => {
    const { blocks, read, session } = setup(connect, repeated);
    await Promise.all([
      session.removeBlock(blocks[0]),
      session.removeBlock(blocks[2]),
    ]);

    await expect(read()).resolves.toBe("A.\n\nB.\n\n## Added\n\nC.\n");
  });

  it("move the block you dragged to where you dropped it", async () => {
    const { blocks, read, session } = setup(connect, repeated);
    await Promise.all([
      session.removeBlock(blocks[0]),
      session.moveBlock(blocks[5], blocks[2]),
    ]);

    await expect(read()).resolves.toBe(
      "A.\n\nC.\n\n## Added\n\nB.\n\n## Added\n"
    );
  });
});

describe("a change right after an undo or redo", () => {
  it("is made to the block you pressed", async () => {
    const { first, read, session } = setup(updatesInPlace);
    await session.removeBlock(first);
    await session.removeBlock(fileBlocks(file)[1]);
    await session.undo();
    await session.undo();
    const [, third] = fileBlocks(file);
    await session.removeBlock(third);

    await expect(read()).resolves.toBe("First.\n\nSecond.\n");
  });

  it("is refused when another block looks the same", async () => {
    const { blocks, read, session } = setup(updatesInPlace, repeated);
    await session.removeBlock(blocks[1]);
    await session.removeBlock(blocks[3]);
    await session.undo();
    await session.removeBlock(fileBlocks(file)[1]);

    await expect(read()).resolves.toBe(
      "## Added\n\n## Added\n\nB.\n\n## Added\n\nC.\n"
    );
    expect(session.getSnapshot().notice).toContain("try again");
  });

  it("leaves the last of two equal blocks when you press the other", async () => {
    const text = "## Added\n\nA.\n\n## Added\n";
    const { first, read, session } = setup(updatesInPlace, text);
    await session.removeBlock(first);
    await session.undo();
    await session.redo();
    await session.removeBlock(first);

    await expect(read()).resolves.toBe("A.\n\n## Added\n");
  });
});

describe("a block you click while the page is behind", () => {
  const root = createRoot(document.createElement("div"));
  const elsewhere = new PointerEvent("pointerdown", { bubbles: true });
  const behind =
    "The page is behind the file. Wait for it to refresh, then try again.";

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    flushSync(() => root.render(null));
    vi.useRealTimers();
  });

  it.each([
    ["opens once the page has caught up", [1, null], source],
    ["is refused when another one looks the same", [0, behind], repeated],
    ["is left alone when you press elsewhere", [0, null], source, elsewhere],
  ])("%s", async (_name, expected, text, then?: Event) => {
    const { backend, session, third } = setup(updatesInPlace, text);
    const op = { end: 0, expected: "", start: 0, text: "New.\n\n" };
    await backend.edit(file, "initial", { kind: "replace", op });
    session.load();
    session.setEditable(true);
    await vi.advanceTimersByTimeAsync(0);
    const Clicks = () => {
      usePageClicks(document.createElement("div"), session, true);
      return null;
    };
    flushSync(() => root.render(createElement(Clicks)));
    third.el.click();
    if (then) {
      document.body.dispatchEvent(then);
    }
    await vi.advanceTimersByTimeAsync(3000);
    const editors = document.querySelectorAll(EDITOR_SELECTOR).length;
    await session.close();

    expect([editors, session.getSnapshot().notice]).toEqual(expected);
  });
});

test("refuses a change where the pressed block could be one of two", async () => {
  const { backend, blocks, read, session } = setup(undefined, "Text.\n");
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
    const { blocks } = setup(undefined, "Only.\n");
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

describe("recovering unsaved Markdown", () => {
  it.each(["close", "autosave"])(
    "keeps a draft after a conflict on %s",
    async (when) => {
      vi.useFakeTimers();
      try {
        const { backend, first, read, session } = setup(
          undefined,
          "Draft.\n\n```\nDraft.\n```\n"
        );
        session.load();
        session.setEditable(true);
        await vi.advanceTimersByTimeAsync(0);
        const run = await session.open({ at: "run", block: first });
        if (!run) {
          throw new Error("Missing editor");
        }
        run.editor.commands.setTextSelection({ from: 1, to: 6 });
        run.editor.commands.insertContent("Revised");
        await backend.edit(file, "initial", {
          kind: "replace",
          op: { start: 0, end: 6, expected: "Draft.", text: "Reviewed." },
        });
        if (when === "autosave") {
          await vi.advanceTimersByTimeAsync(800);
        }
        await session.close();
        session.setEditable(false);
        await vi.advanceTimersByTimeAsync(6500);

        await expect(read()).resolves.toBe("Reviewed.\n\n```\nDraft.\n```\n");
        expect(session.getSnapshot().drafts).toEqual([
          { file, text: "Revised." },
        ]);

        session.dismissDraft(session.getSnapshot().drafts[0]);

        expect(session.getSnapshot().drafts).toEqual([]);
      } finally {
        vi.useRealTimers();
      }
    }
  );
});
