import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { loadPage, PageRefresh } from "../src/client/page-refresh";

const page = (text: string, head = "") =>
  `<html><head>${head}</head><body><p>${text}</p></body></html>`;
const parse = (html: string) =>
  new DOMParser().parseFromString(html, "text/html");
const shown = () => document.querySelector("p")?.textContent;

let served: string | null;
let loaded: string[];
let reloads: number;
let refresh: PageRefresh;

function openEditor() {
  const editor = document.createElement("div");
  editor.className = "esqia-editor";
  document.body.append(editor);
  return editor;
}

function navigate(text: string) {
  refresh.navigated(parse(page(text)));
  document.body.innerHTML = `<p>${text}</p>`;
}

beforeEach(() => {
  vi.useFakeTimers();
  served = page("One");
  loaded = [];
  reloads = 0;
  document.body.innerHTML = "<p>One</p>";
  refresh = new PageRefresh({
    load: (url) => {
      loaded.push(url);
      return Promise.resolve(served === null ? null : parse(served));
    },
    reload: () => {
      reloads++;
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

test("reloads the page while esqia isn't in use", async () => {
  served = page("Two");
  await refresh.request();

  expect(reloads).toBe(1);
});

test("updates the page in place once esqia is in use", async () => {
  await refresh.prepare();
  for (const text of ["Two", "Three"]) {
    served = page(text);
    await refresh.request();

    expect(shown()).toBe(text);
  }

  expect(reloads).toBe(0);
});

test("saves once the page has loaded, or right away when you leave", async () => {
  const saved: string[] = [];
  let finish: (page: Document) => void = () => undefined;
  const load = () =>
    new Promise<Document>((resolve) => {
      finish = resolve;
    });
  const save = async (name: string) => {
    await new PageRefresh({ load, reload: () => undefined }).readyToSave();
    saved.push(name);
  };

  void save("after loading");
  await vi.advanceTimersByTimeAsync(1000);

  expect(saved).toEqual([]);

  finish(parse(page("One")));
  await vi.advanceTimersByTimeAsync(0);

  expect(saved).toEqual(["after loading"]);

  void save("before leaving");
  dispatchEvent(new Event("beforeunload"));
  await vi.advanceTimersByTimeAsync(0);

  expect(saved).toEqual(["after loading", "before leaving"]);
});

test("reloads for changed code, after the open editor closes", async () => {
  await refresh.prepare();
  const editor = openEditor();
  served = page("Two");
  const requested = refresh.request(true);
  await vi.advanceTimersByTimeAsync(1000);

  expect(shown()).toBe("Two");
  expect(reloads).toBe(0);

  editor.remove();
  await vi.advanceTimersByTimeAsync(600);
  await requested;

  expect(reloads).toBe(1);
});

test.each([
  ["by a link", () => dispatchEvent(new Event("beforeunload"))],
  ["on the same page", () => refresh.navigating()],
])("holds a reload back while you move on %s", async (_name, leave) => {
  await refresh.prepare();
  const editor = openEditor();
  const requested = refresh.request(true);
  await vi.advanceTimersByTimeAsync(0);
  editor.remove();
  await vi.advanceTimersByTimeAsync(400);
  const next = openEditor();
  await vi.advanceTimersByTimeAsync(1000);
  next.remove();
  leave();
  await vi.advanceTimersByTimeAsync(9000);

  expect(reloads).toBe(0);

  await vi.advanceTimersByTimeAsync(2000);
  await requested;

  expect(reloads).toBe(1);
});

test("reloads a page that Back brings from memory, once its editor closes", async () => {
  await refresh.prepare();
  const editor = openEditor();
  dispatchEvent(new Event("beforeunload"));
  refresh.restored();
  await vi.advanceTimersByTimeAsync(1000);

  expect(reloads).toBe(0);

  editor.remove();
  await vi.advanceTimersByTimeAsync(600);

  expect(reloads).toBe(1);
});

test.each([
  '<script type="module" src="/new.js"></script>',
  "<script>start()</script>",
  '<style data-vite-dev-id="/new.css">p { color: red }</style>',
])("reloads to load %s", async (asset) => {
  await refresh.prepare();
  served = page("Two", asset);
  await refresh.request();

  expect(reloads).toBe(1);
});

const block = (html = "") =>
  `<div data-esqia-file="post.md" data-esqia-type="block">${html}</div>`;

test.each([
  [1, "a component", block("<tab-list></tab-list>")],
  [1, "raw HTML", `${block()}<div class="tabs"></div>`],
  [
    1,
    "a server island",
    block("<!--[if astro]>server-island-start<![endif]-->"),
  ],
  [0, "a table", block("<table></table>")],
  [0, "an island", block("<astro-island></astro-island>")],
  [0, "footnotes", `${block()}${block()}`],
  [0, "a line break", `${block()}<br>`],
])("reloads %i times to show %s", async (count, _name, added) => {
  const tabs = block("<tab-list></tab-list>");
  const samples = "<div data-esqia-samples hidden></div>";
  document.body.innerHTML = `<p>One</p>${tabs}${samples}`;
  served = page(`One</p>${tabs}${samples}<p>`);
  await refresh.prepare();
  served = page(`Two</p>${tabs}${added}${samples}<p>`);
  await refresh.request();

  expect(shown()).toBe("Two");
  expect(reloads).toBe(count);
});

test("doesn't reload for data or for styles the page already has", async () => {
  const head = (css: string, data: string) =>
    `<style data-vite-dev-id="/site.css">${css}</style><script type="application/json">${data}</script>`;
  served = page("One", head("p { color: red }", "1"));
  await refresh.prepare();
  served = page("Two", head("p { color: blue }", "2"));
  await refresh.request();

  expect(reloads).toBe(0);
});

test("keeps the editor while the page is broken and catches up after", async () => {
  await refresh.prepare();
  openEditor();
  document.body.append(document.createElement("vite-error-overlay"));
  served = null;
  await refresh.request();

  expect(reloads).toBe(0);
  expect(document.querySelector("vite-error-overlay")).not.toBeNull();

  served = page("Two");
  await refresh.request();

  expect(shown()).toBe("Two");
  expect(document.querySelector("vite-error-overlay")).toBeNull();
  expect(reloads).toBe(0);
});

test("shows a broken page when nothing is being edited", async () => {
  await refresh.prepare();
  served = null;
  await refresh.request();

  expect(reloads).toBe(1);
});

test("carries on from the page a client-side navigation brought", async () => {
  await refresh.prepare();
  history.pushState(null, "", "/next");
  const url = location.href;
  navigate("Next");
  served = page("Next, edited");
  await refresh.request();
  history.back();

  expect(loaded.at(-1)).toBe(url);
  expect(shown()).toBe("Next, edited");
  expect(reloads).toBe(0);
});

test("leaves the next page alone when it loaded after the change", async () => {
  await refresh.prepare();
  served = page("Two");
  const requested = refresh.request();
  refresh.navigating();
  navigate("Next");
  await requested;

  expect(shown()).toBe("Next");
  expect(reloads).toBe(0);
});

test("updates the next page when a change arrives while it loads", async () => {
  await refresh.prepare();
  refresh.navigating();
  served = page("Two");
  await refresh.request();
  served = page("Next, edited");
  navigate("Next");
  await vi.advanceTimersByTimeAsync(0);

  expect(shown()).toBe("Next, edited");
  expect(reloads).toBe(0);
});

test("still reloads for changed code after a navigation", async () => {
  await refresh.prepare();
  const editor = openEditor();
  const requested = refresh.request(true);
  await vi.advanceTimersByTimeAsync(50);
  refresh.navigating();
  editor.remove();
  navigate("Next");
  await vi.advanceTimersByTimeAsync(600);
  await requested;

  expect(reloads).toBe(1);
});

test("asks for the page it shows once the address has moved on", async () => {
  await refresh.prepare();
  const url = location.href;
  history.pushState(null, "", "/next");
  await refresh.request();
  history.back();

  expect(loaded).toEqual([url, url]);
});

test("tells a page that is broken from one that is only missing", async () => {
  vi.useRealTimers();
  const server = createServer(({ method, url }, response) => {
    const status = method === "OPTIONS" ? 200 : Number(url?.slice(1));
    response.writeHead(status, {
      "access-control-allow-headers": "*",
      "access-control-allow-origin": "*",
      "content-type": "text/html",
    });
    response.end(page("Served"));
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  const load = async (status: number) => {
    const found = await loadPage(`http://127.0.0.1:${port}/${status}`);
    return found?.body.textContent ?? null;
  };

  await expect(load(200)).resolves.toBe("Served");
  await expect(load(404)).resolves.toBe("Served");
  await expect(load(500)).resolves.toBeNull();

  server.close();
});
