import { beforeEach, describe, expect, it, test } from "vitest";
import { fileBlocks } from "../src/client/blocks";
import { patchPage } from "../src/client/patch-page";

const file = "post.md";
const block = (version: string, start: number, html: string, from = file) =>
  `<div data-esqia-file="${from}" data-esqia-start="${start}" data-esqia-end="${start + 1}" data-esqia-type="paragraph" data-esqia-v="${version}">${html}</div>`;
const paragraphs = (version: string, ...texts: string[]) =>
  texts
    .map((text, index) => block(version, index * 5, `<p>${text}</p>`))
    .join("\n");
const parse = (body: string, title = "Post") =>
  new DOMParser().parseFromString(
    `<html><head><title>${title}</title></head><body>${body}</body></html>`,
    "text/html"
  );
const find = (selector: string) =>
  document.querySelector(selector) as HTMLElement;
const texts = (selector = "p") =>
  [...document.querySelectorAll(selector)].map((el) => el.textContent);

let served: Document;

function serve(body: string) {
  served = parse(body);
  document.body.innerHTML = body;
}

function refresh(body: string, title?: string) {
  const before = served;
  served = parse(body, title);
  return patchPage(before, served);
}

function openEditor(inside: HTMLElement) {
  const editor = document.createElement("div");
  editor.className = "esqia-editor";
  inside.prepend(editor);
  return editor;
}

beforeEach(() => serve(`<main>${paragraphs("a", "One", "Two")}</main>`));

test("changes what the server changed and keeps every element", () => {
  const before = [...document.querySelectorAll("main, div, p")];

  expect(refresh(`<main>${paragraphs("b", "One", "New")}</main>`)).toBe(true);

  expect(texts()).toEqual(["One", "New"]);
  expect([...document.querySelectorAll("main, div, p")]).toEqual(before);
  expect(fileBlocks(file).map(({ version }) => version)).toEqual(["b", "b"]);
});

test("adds, removes and reorders blocks", () => {
  for (const [version, ...order] of [
    ["b", "One", "New", "Two"],
    ["c", "New", "Two"],
    ["d", "A", "B", "New", "C"],
    ["e", "C", "A", "New", "B"],
    ["f", "New", "B", "C", "A"],
    ["g"],
    ["h", "Back"],
  ]) {
    const body = `<main>${paragraphs(version ?? "", ...order)}</main>`;

    expect(refresh(body)).toBe(true);
    expect(texts()).toEqual(order);
  }
});

test("doesn't touch the blocks around one that was added or removed", () => {
  serve(`<main>${paragraphs("a", "One", "Two", "Three", "Four")}</main>`);
  const observer = new MutationObserver(() => undefined);
  observer.observe(document.body, { childList: true, subtree: true });
  const moved = () =>
    observer
      .takeRecords()
      .flatMap(({ addedNodes, removedNodes }) => [
        ...addedNodes,
        ...removedNodes,
      ])
      .map((node) => node.textContent?.trim())
      .filter(Boolean);

  refresh(`<main>${paragraphs("b", "One", "Three", "Four")}</main>`);

  expect(moved()).toEqual(["Two"]);

  refresh(`<main>${paragraphs("c", "One", "Three", "New", "Four")}</main>`);

  expect(moved()).toEqual(["New"]);
});

test("keeps an element between two that changed", () => {
  serve("<p>One</p><p>Same</p><p>Two</p>");
  const [, same] = document.querySelectorAll("p");

  expect(refresh("<p>New</p><p>Added</p><p>Same</p><p>Edited</p>")).toBe(true);

  expect(texts()).toEqual(["New", "Added", "Same", "Edited"]);
  expect(document.querySelectorAll("p")[2]).toBe(same);
});

test("tells identical blocks apart", () => {
  serve(paragraphs("a", "Same", "Same", "Other"));
  const before = fileBlocks(file).map(({ el }) => el);
  before[0]?.setAttribute("style", "display: none");

  expect(refresh(paragraphs("b", "Same", "Same", "New"))).toBe(true);

  expect(fileBlocks(file).map(({ el }) => el)).toEqual(before);
});

test("updates every place the server changed", () => {
  const page = (version: string, heading: string, second: string) => `
    <nav><a href="#${heading}">${heading}</a></nav>
    <article>${paragraphs(version, heading, "Text")}</article>
    <article>${block(version, 0, `<p>${second}</p>`, "other.md")}</article>`;
  serve(page("a", "Old", "First"));
  const link = find("a");

  expect(refresh(page("b", "New", "Second"), "New title")).toBe(true);

  expect(texts("a, p")).toEqual(["New", "New", "Text", "Second"]);
  expect(find("a")).toBe(link);
  expect(link.getAttribute("href")).toBe("#New");
  expect(document.title).toBe("New title");
});

test("updates the attributes of the html and body tags", () => {
  const before = served;
  const after = parse(before.body.innerHTML);
  after.documentElement.lang = "cs";
  after.body.className = "wide";

  patchPage(before, after);

  expect(document.documentElement.lang).toBe("cs");
  expect(document.body.className).toBe("wide");

  patchPage(after, before);

  expect(document.documentElement.hasAttribute("lang")).toBe(false);
  expect(document.body.hasAttribute("class")).toBe(false);
});

describe("the element with the open editor", () => {
  it("is never moved", () => {
    const main = (version: string) =>
      `<main>${paragraphs(version, "One")}</main>`;
    serve(`<aside>About</aside>${main("a")}`);
    openEditor(find("main"));
    const observer = new MutationObserver(() => undefined);
    observer.observe(document.body, { childList: true });

    expect(refresh(`${main("b")}<aside>About</aside>`)).toBe(true);

    expect(texts("main, aside")).toEqual(["One", "About"]);
    expect(
      observer.takeRecords().flatMap(({ removedNodes }) => [...removedNodes])
    ).toEqual([find("aside")]);
  });

  it("doesn't get in the way of an element beside it", () => {
    const page = (version: string, minutes: number) =>
      `<div class="time">${minutes} min</div>${paragraphs(version, "One")}`;
    serve(page("a", 3));
    openEditor(document.body);
    find(".time").title = "Set by a script";

    expect(refresh(page("b", 4))).toBe(true);

    expect(texts(".time")).toEqual(["4 min"]);
  });

  it("stays when its last block goes away", () => {
    const page = (blocks: string, words: number) =>
      `<div class="post">${blocks}</div><div class="count">${words}</div>`;
    serve(page(paragraphs("a", "One"), 1));
    const editor = openEditor(find(".post"));

    expect(refresh(page("", 0))).toBe(true);

    expect(find(".post").firstElementChild).toBe(editor);
    expect(texts(".post, .count")).toEqual(["", "0"]);
  });

  it("stays in a component that has no blocks left", () => {
    const page = (blocks: string) =>
      `<astro-island><div>${blocks}</div></astro-island>`;
    serve(page(paragraphs("a", "One")));
    const editor = openEditor(find("astro-island div"));
    refresh(page(""));

    expect(refresh(page(paragraphs("c", "Back")))).toBe(true);

    expect(editor.isConnected).toBe(true);
    expect(texts()).toEqual(["Back"]);
  });
});

describe("things the server didn't send", () => {
  it("keeps the open editor, the toolbar and what scripts added", () => {
    const aside = (text: string) => `<div><p>${text}</p></div>`;
    serve(aside("Aside") + paragraphs("a", "One", "Two"));
    const editor = openEditor(document.body);
    const [, two] = fileBlocks(file);
    two?.el.insertAdjacentHTML(
      "beforebegin",
      '<div data-esqia-preview=""><p>Two</p></div>'
    );
    document.body.insertAdjacentHTML("beforeend", "<esqia-ui></esqia-ui>");

    expect(
      refresh(aside("Changed") + paragraphs("b", "New", "Edited", "Two"))
    ).toBe(true);

    expect(texts()).toEqual(["Changed", "New", "Edited", "Two", "Two"]);
    expect(document.body.firstElementChild).toBe(editor);
    expect(editor.childElementCount).toBe(0);
    expect(document.body.lastElementChild?.localName).toBe("esqia-ui");
  });

  it("ignores what scripts removed or replaced", () => {
    const page = (version: string, text: string) =>
      `<div class="loader">Loading</div><blockquote>Tweet</blockquote>
      <astro-island><div>${paragraphs(version, text)}</div><!--astro:end--></astro-island>`;
    serve(page("a", "One"));
    find(".loader").remove();
    find("blockquote").outerHTML = "<section>Rendered tweet</section>";
    find("astro-island").lastChild?.remove();

    expect(refresh(page("b", "New"))).toBe(true);

    expect(texts("section, p, .loader, blockquote")).toEqual([
      "Rendered tweet",
      "New",
    ]);
  });

  it("doesn't mix up what scripts removed and what they added", () => {
    const div = (text: string, line: number) =>
      `<div data-astro-source-loc="${line}:1">${text}</div>`;
    const page = (version: string, text: string, footer: string) =>
      `${div("Banner", 1)}${div("Header", 2)}<main>${paragraphs(version, text)}</main>${div(footer, 4)}`;
    serve(page("a", "One", "Footer"));
    for (const el of document.querySelectorAll("div")) {
      delete el.dataset.astroSourceLoc;
    }
    find("div").remove();
    document.body.insertAdjacentHTML("beforeend", "<div>Back to top</div>");

    expect(refresh(page("b", "New", "Edited"))).toBe(true);

    expect(texts("body > *")).toEqual([
      "Header",
      "New",
      "Edited",
      "Back to top",
    ]);
  });

  it("finds what scripts changed by its id or by its blocks", () => {
    const page = (version: string, heading: string) =>
      `<div>Loading</div><div id="toc"><b>${heading}</b></div>
      <div class="post">${paragraphs(version, heading)}</div>`;
    serve(page("a", "One"));
    find("div").remove();
    find("#toc").title = "Set by a script";
    find(".post").title = "Set by a script";

    expect(refresh(page("b", "New"))).toBe(true);

    expect(texts("b, p")).toEqual(["New", "New"]);
  });

  it("keeps a button a script added to a block in that block", () => {
    const code = (version: string, start: number, text: string) =>
      block(version, start, `<pre>${text}</pre>`).replace("paragraph", "code");
    serve(code("a", 0, "old"));
    find("pre").insertAdjacentHTML("beforebegin", "<button>Copy</button>");

    refresh(paragraphs("b", "New") + code("b", 5, "new"));

    expect(find("button").nextElementSibling?.textContent).toBe("new");
  });

  it("keeps a server island that has loaded", () => {
    const page = (version: string) =>
      `<header><!--server-island-start--><p>Loading</p><script type="module" data-island-id="${version}"></script></header>
      <main>${paragraphs(version, version)}</main>`;
    serve(page("a"));
    find("header").innerHTML = "<p>Hello Ada</p>";

    expect(refresh(page("b"))).toBe(true);

    expect(texts()).toEqual(["Hello Ada", "b"]);
  });

  it("adds a last block above what scripts put under the content", () => {
    const page = (version: string, ...blocks: string[]) =>
      `<main>${paragraphs(version, ...blocks)}<div data-esqia-samples=""><pre>code</pre></div></main>`;
    serve(page("a", "One"));
    find("pre").append(document.createElement("button"));
    find("main").insertAdjacentHTML("beforeend", "<div><p>Share</p></div>");

    expect(refresh(page("b", "One", "New"))).toBe(true);

    expect(texts()).toEqual(["One", "New", "Share"]);
  });

  it("keeps attributes a script set", () => {
    serve(`<main class="page">${paragraphs("a", "One")}</main>`);
    find("main").className = "page visible";
    find("main").dataset.width = "10";

    refresh(`<main class="page" lang="en">${paragraphs("b", "One")}</main>`);

    expect(find("main").className).toBe("page visible");
    expect(find("main").dataset.width).toBe("10");
    expect(find("main").lang).toBe("en");
  });

  it("keeps a component's state until the server renders it differently", () => {
    const page = (version: string, took: number, props: string) =>
      block(
        version,
        0,
        `<astro-island ssr="" props="${props}" server-render-time="${took}"><button>Count 0</button></astro-island>`
      ) + block(version, 9, `<p>${version}</p>`);
    serve(page("a", 1, "{}"));
    const island = find("astro-island");
    island.removeAttribute("ssr");
    find("button").textContent = "Count 3";

    expect(refresh(page("b", 2, "{}"))).toBe(true);
    expect(find("astro-island")).toBe(island);
    expect(texts("button, p")).toEqual(["Count 3", "b"]);

    expect(refresh(page("c", 3, "{start:1}"))).toBe(true);
    expect(find("astro-island")).not.toBe(island);
    expect(find("astro-island").hasAttribute("ssr")).toBe(true);
    expect(texts("button, p")).toEqual(["Count 0", "c"]);
  });

  it("updates blocks inside a component", () => {
    const page = (version: string, text: string) =>
      `<astro-island ssr=""><astro-slot>${paragraphs(version, text)}</astro-slot></astro-island>`;
    serve(page("a", "One"));
    const island = find("astro-island");
    island.removeAttribute("ssr");

    expect(refresh(page("b", "New"))).toBe(true);

    expect(find("astro-island")).toBe(island);
    expect(island.hasAttribute("ssr")).toBe(false);
    expect(texts()).toEqual(["New"]);
  });

  it("tells a component when it leaves the page", () => {
    const island = "<astro-island><p>Toast</p></astro-island>";
    serve(block("a", 0, island) + block("a", 5, "<p>One</p>"));
    let unmounts = 0;
    find("astro-island").addEventListener("astro:unmount", () => {
      unmounts++;
    });
    refresh(block("b", 0, island) + block("b", 5, "<p>New</p>"));

    expect(unmounts).toBe(0);

    refresh(block("c", 0, "<p>New</p>"));

    expect(unmounts).toBe(1);
  });
});

describe("what's different every time the server renders", () => {
  it("keeps an element with a random id", () => {
    const page = (version: string, id: number) =>
      block(
        version,
        0,
        `<details id="tabs-${id}"><button aria-controls="tabs-${id}">Open</button></details>`
      );
    serve(page("a", 1));
    served = parse(page("a", 2));
    const button = find("button");

    expect(refresh(page("b", 3))).toBe(true);

    expect(find("button")).toBe(button);
    expect(button.getAttribute("aria-controls")).toBe("tabs-3");
    expect(find("details").id).toBe("tabs-3");
  });

  it("updates the time", () => {
    const page = (version: string, time: string) =>
      `<main>${paragraphs(version, "One")}</main><footer>Rendered at ${time}</footer>`;
    serve(page("a", "10:01"));
    served = parse(page("a", "10:02"));

    expect(refresh(page("b", "10:03"))).toBe(true);

    expect(texts("footer")).toEqual(["Rendered at 10:03"]);
  });
});

describe("what needs a reload", () => {
  it("a block that a script had rebuilt, once the server changes it", () => {
    const code = (version: string, text: string) =>
      block(version, 0, `<pre><code>${text}</code></pre>`);
    serve(code("a", "old") + block("a", 9, "<p>One</p>"));
    find("pre").innerHTML = "<span>o</span><span>ld</span>";
    const pre = find("pre");

    expect(refresh(code("b", "old") + block("b", 9, "<p>New</p>"))).toBe(true);
    expect(find("pre")).toBe(pre);

    expect(refresh(code("c", "new") + block("c", 9, "<p>New</p>"))).toBe(false);
    expect(document.body.innerHTML).toContain("<pre><code>new</code></pre>");
  });

  it("a component around blocks that gets other props", () => {
    const page = (version: string, props: string) =>
      `<astro-island props="${props}">${paragraphs(version, version)}</astro-island>`;
    serve(page("a", "{}"));

    expect(refresh(page("b", "{}"))).toBe(true);
    expect(refresh(page("c", "{start:1}"))).toBe(false);
    expect(texts()).toEqual(["c"]);
  });

  it("a change where a script had rebuilt the page", () => {
    serve(
      `<ul><li>One</li><li>Two</li></ul><main>${paragraphs("a", "One")}</main>`
    );
    find("ul").innerHTML = "<li>1. One</li>";

    expect(
      refresh(
        `<ul><li>New</li><li>Two</li></ul><main>${paragraphs("b", "New")}</main>`
      )
    ).toBe(false);
    expect(texts()).toEqual(["New"]);
  });

  it("an element that a script had replaced", () => {
    for (const next of ["<blockquote>Edited</blockquote>", ""]) {
      serve(`<blockquote>Tweet</blockquote>${paragraphs("a", "One")}`);
      find("blockquote").outerHTML = "<section>Rendered tweet</section>";

      expect(refresh(next + paragraphs("b", "One"))).toBe(false);
    }
  });

  it("an element that looks like one a script added", () => {
    serve(`<aside>One</aside>${paragraphs("a", "One")}`);
    find("aside").className = "open";
    find("aside").insertAdjacentHTML("beforebegin", "<aside>Added</aside>");

    expect(refresh(`<aside>New</aside>${paragraphs("b", "One")}`)).toBe(false);
    expect(texts("aside")).toEqual(["Added", "One"]);
  });

  it("something new next to an element a script had replaced", () => {
    const page = (version: string, ...blocks: string[]) =>
      `${paragraphs(version, ...blocks)}<blockquote>Tweet</blockquote>`;
    serve(page("a", "One"));
    find("blockquote").outerHTML = "<section>Rendered tweet</section>";

    expect(refresh(page("b", "One", "New"))).toBe(false);
  });

  it("a block that a script had put in another element", () => {
    serve(paragraphs("a", "One", "Two"));
    const zoom = document.createElement("figure");
    fileBlocks(file)[1]?.el.replaceWith(zoom);
    zoom.innerHTML = block("a", 5, "<p>Two</p>");

    expect(refresh(paragraphs("b", "New", "Two"))).toBe(false);
    expect(texts()).toEqual(["New", "Two"]);
  });

  it("text that a script had split up", () => {
    serve(`<code>let a = 1</code>${paragraphs("a", "One")}`);
    find("code").innerHTML = "<b>let</b> a = 1";

    expect(refresh(`<code>let a = 2</code>${paragraphs("b", "One")}`)).toBe(
      false
    );
    expect(texts("code")).toEqual(["let a = 1"]);
  });

  it("a page that was behind the server from the start", () => {
    document.body.innerHTML = `<main>${paragraphs("old", "Old", "Two")}</main>`;

    expect(refresh(`<main>${paragraphs("b", "One", "New")}</main>`)).toBe(
      false
    );
    expect(texts()).toEqual(["Old", "New"]);
  });

  it("a block that a script changed around the open editor", () => {
    const page = (version: string, note: string) =>
      block(
        version,
        0,
        `<i>${note}</i>${block(version, 0, "<p>Included</p>", "other.md")}`
      );
    serve(page("a", "Note"));
    find("i").outerHTML = "<b>Note</b>";
    const editor = openEditor(find("div"));

    expect(refresh(page("b", "New"))).toBe(false);
    expect(editor.isConnected).toBe(true);
  });

  it("a tag that goes away around the open editor", () => {
    serve(`<section>${paragraphs("a", "One")}</section>`);
    const editor = openEditor(find("section"));

    expect(refresh(paragraphs("b", "One"))).toBe(false);
    expect(editor.isConnected).toBe(true);
  });
});

test("updates the content of a template", () => {
  const body = (text: string) =>
    `<main><p>${text}</p><template><p>${text}</p></template></main>`;
  serve(body("One"));

  expect(refresh(body("Two"))).toBe(true);

  expect(find("template").innerHTML).toBe("<p>Two</p>");
});

test("never adds the content of a noscript", () => {
  const body = (text: string) =>
    `<main><p>${text}</p><noscript><img src="/pixel.png"></noscript></main>`;
  served = parse(`<main><p>One</p></main>`);
  document.body.innerHTML = body("One");

  expect(refresh(body("Two"))).toBe(true);

  expect(texts()).toEqual(["Two"]);
  expect(document.querySelectorAll("img")).toHaveLength(1);
});
