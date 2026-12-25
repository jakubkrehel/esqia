import { setTimeout as sleep } from "node:timers/promises";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { createWrapper } from "../src/client/blocks";
import { Esqia } from "../src/client/index";
import "../src/client/mount";

const file = "page.mdx";
const demo = { sources: { [file]: "First.\n\nSecond.\n" } };

function render() {
  const root = createRoot(document.createElement("div"));
  flushSync(() => root.render(createElement(Esqia, { demo })));
  return root;
}

function addBlock(start: number, text: string) {
  const end = start + text.length;
  document.body.append(
    createWrapper(
      { end, file, start, type: "paragraph", version: "initial" },
      document.createTextNode(text)
    )
  );
}

const editors = () => document.querySelectorAll("esqia-ui").length;

async function settledEditors() {
  await import("../src/client/mount");
  await sleep(20);
  return editors();
}

async function unmount(root: ReturnType<typeof render>) {
  root.unmount();
  await vi.waitFor(() => expect(editors()).toBe(0));
}

afterEach(() => document.body.replaceChildren());

test("mounts the editor on a page that already has a block", async () => {
  addBlock(0, "First.");
  const root = render();
  await vi.waitFor(() => expect(editors()).toBe(1));
  await unmount(root);
});

test("mounts the editor once, when the first block appears", async () => {
  const root = render();

  await expect(settledEditors()).resolves.toBe(0);

  addBlock(0, "First.");
  await vi.waitFor(() => expect(editors()).toBe(1));
  addBlock(8, "Second.");

  await expect(settledEditors()).resolves.toBe(1);

  await unmount(root);
});

test("never mounts the editor after unmounting without a block", async () => {
  await unmount(render());
  addBlock(0, "First.");

  await expect(settledEditors()).resolves.toBe(0);
});
