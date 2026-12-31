import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Editor } from "@tiptap/core";
import { expect, test, vi } from "vitest";
import { start } from "../src/client/astro";
import { createWrapper } from "../src/client/blocks";
import "../src/client/mount";
import { PageRefresh } from "../src/client/page-refresh";
import { sidecarAddress, startSidecar } from "../src/server/server";
import { CONNECT_EVENT, RELOAD_EVENT, type Reload } from "../src/shared/events";
import { hashSource } from "../src/shared/hash";
import { sourceBlocks } from "../src/shared/source-blocks";
import { EDITOR_SELECTOR, LIVE_SELECTOR } from "../src/shared/wrapper";

const root = mkdtempSync(path.join(tmpdir(), "esqia-astro-client-"));
const post = path.join(root, "post.md");
const read = () => readFileSync(post, "utf8");
writeFileSync(post, "First.");
const accent = { className: "accent", name: "Accent", tag: "span" };
await startSidecar(root, { marks: [accent] });

function serverPage() {
  const source = read();
  const page = document.implementation.createHTMLDocument();
  page.body.append(
    ...sourceBlocks(source, "post.md", hashSource(source)).map((fields) =>
      createWrapper(
        fields,
        document.createTextNode(source.slice(fields.start, fields.end))
      )
    )
  );
  return page;
}

document.addEventListener("astro:before-swap", (event) => {
  const { newDocument } = event as Event & { newDocument: Document };
  newDocument.documentElement.dataset.theme = "dark";
});

async function navigate(newDocument = serverPage()) {
  document.dispatchEvent(
    Object.assign(new Event("astro:before-swap"), { newDocument })
  );
  const { theme } = newDocument.documentElement.dataset;
  document.documentElement.dataset.theme = theme;
  document.body.replaceWith(newDocument.body);
  await Promise.resolve();
  document.dispatchEvent(new Event("astro:after-swap"));
}

const listeners = new Map<string, (reload: Reload) => unknown>();
const sent: string[] = [];
let reloads = 0;
const refresh = new PageRefresh({
  load: () => Promise.resolve(serverPage()),
  reload: () => {
    reloads++;
  },
});
const hot = {
  on: (event: string, listener: (reload: Reload) => void) =>
    listeners.set(event, listener),
  send: (event: string) => sent.push(event),
};
start({ root, ...sidecarAddress(root) }, hot, refresh);

const toolbars = () =>
  [...document.querySelectorAll("esqia-ui")].map(
    ({ shadowRoot }) => shadowRoot?.querySelector(".bar") !== null
  );
const block = () => document.querySelector<HTMLElement>(LIVE_SELECTOR);
const editor = () => document.querySelector<HTMLElement>(EDITOR_SELECTOR);
const text = () =>
  editor()?.querySelector<HTMLElement & { editor: Editor }>(".ProseMirror");
const press = (key: KeyboardEventInit, on: EventTarget = window) =>
  on.dispatchEvent(new KeyboardEvent("keydown", { cancelable: true, ...key }));

document.elementFromPoint = block;

test("starts once the page has a block", async () => {
  expect(sent).toEqual([CONNECT_EVENT]);

  document.body.replaceWith(serverPage().body);

  await vi.waitFor(() => expect(toolbars()).toEqual([true]));
});

test("starts once when you go to a post from a page without one", async () => {
  await navigate(document.implementation.createHTMLDocument());

  await vi.waitFor(() => expect(toolbars()).toEqual([]));

  await navigate();

  await vi.waitFor(() => expect(toolbars()).toEqual([true]));
});

test("starts once on the page you end up on and keeps its theme", async () => {
  await refresh.prepare();
  await navigate();
  await navigate();

  expect(toolbars()).toEqual([]);

  await vi.waitFor(() => expect(toolbars()).toEqual([true]));
  await refresh.request();

  expect(document.documentElement.dataset.theme).toBe("dark");
});

test("opens a block that was behind the file once the page caught up", async () => {
  writeFileSync(post, 'First,<br><span class="accent">saved</span> elsewhere.');
  press({ altKey: true, code: "KeyE", metaKey: true });
  await vi.waitFor(() =>
    expect(document.documentElement.dataset.esqiaMode).toBe("edit")
  );
  block()?.click();

  await vi.waitFor(() =>
    expect(text()?.querySelector(".accent")?.textContent).toBe("saved")
  );
});

test("opens the text again when you click an editor that is closing", async () => {
  text()?.editor.commands.insertContentAt(1, "Typed. ");
  press({ key: "Escape" }, text() ?? window);
  await vi.waitFor(() => expect(read()).toContain("Typed. First,<br>"));
  const closing = editor();
  closing?.click();
  await refresh.request();

  await vi.waitFor(() => {
    expect(editor()).not.toBe(closing);
    expect(text()?.textContent).toContain("Typed. First,");
  });
});

test("undoes while an editor is closing", async () => {
  text()?.editor.commands.insertContentAt(1, "More. ");
  press({ key: "Escape" }, text() ?? window);
  await vi.waitFor(() => expect(read()).toContain("More. Typed."));
  press({ key: "z", metaKey: true });
  await refresh.request();

  await vi.waitFor(() => expect(read()).not.toContain("More."));

  expect(read()).toContain("Typed. First,<br>");
});

test("reloads for changed code without holding up Vite's next message", async () => {
  expect(listeners.get(RELOAD_EVENT)?.({ code: true })).toBeUndefined();

  await vi.waitFor(() => expect(reloads).toBe(1));
});

test("reloads when Back brings the page from memory", async () => {
  dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));

  await vi.waitFor(() => expect(reloads).toBe(2));
});
