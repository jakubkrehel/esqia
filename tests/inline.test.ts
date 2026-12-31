import { getSchema } from "@tiptap/core";
import { EditorState, Selection, type Transaction } from "@tiptap/pm/state";
import { describe, expect, it, test } from "vitest";
import {
  createExtensions,
  type EditorOptions,
  markOpen,
} from "../src/client/editor";
import { parseRun } from "../src/client/parse-run";
import { serializeRun } from "../src/client/serialize-run";
import type { Templates } from "../src/client/templates";
import {
  blockType,
  definitionSource,
  detectStyle,
  formatOf,
  parseFile,
} from "../src/shared/markdown";

const options: EditorOptions = {
  config: { marks: [], smartypants: false, snippets: [] },
  slash: { onChange: () => undefined, onKeyDown: () => false },
  spacers: false,
  templates: {} as Templates,
};
const schema = getSchema(createExtensions(options));

function openFirstBlock(source: string, file: string) {
  const tree = parseFile(source, file);
  const format = formatOf(file);
  const end = tree.children[0]?.position?.end.offset ?? 0;
  const { doc, originals } = parseRun(
    source.slice(0, end),
    schema,
    false,
    format,
    definitionSource(source, tree)
  );
  const style = {
    ...detectStyle(source, tree),
    format,
    smartypants: false as const,
  };
  const save = (change: (tr: Transaction) => Transaction) => {
    const state = EditorState.create({ doc });
    const edited = state.apply(change(state.tr)).doc;
    return serializeRun(edited, originals, style) + source.slice(end);
  };
  return { doc, save };
}

const type = (text: string) => (tr: Transaction) =>
  tr.insertText(text, Selection.atEnd(tr.doc).from);

const replace = (before: string, after: string) => (tr: Transaction) => {
  const start = tr.doc.textContent.indexOf(before) + 1;
  return tr.insertText(after, start, start + before.length);
};

const DOCS = "\n\n[docs]: https://example.com/docs";

describe.each(["post.md", "post.mdx"])("references in %s", (file) => {
  it.each([
    "See [the docs][docs]",
    "See [Docs][]",
    "See [docs]",
    "See [the **bold** docs][docs]",
    "See [docs][docs][docs]",
    "See [![Badge](badge.png)][docs]",
    "See ![Diagram][docs]",
    "- See [docs]\n- Two",
  ])("keeps %j when the text around it changes", (source) => {
    expect(openFirstBlock(source + DOCS, file).save(type("!"))).toBe(
      `${source}!${DOCS}`
    );
  });

  it.each([
    ["[a\\]b]", "[a\\]b]", "[a\\]b]"],
    ["[the\n`docs`][]", "[the `docs`]", "[the\n`docs`][]"],
    ["[the&nbsp;docs][]", "[the&nbsp;docs]", "[the\u00A0docs][the&nbsp;docs]"],
  ])("keeps %j on its definition", (reference, label, saved) => {
    const definition = `\n\n${label}: /docs`;
    const { save } = openFirstBlock(`See ${reference} now${definition}`, file);

    expect(save(type("!"))).toBe(`See ${saved} now!${definition}`);
  });

  it("shows a reference as a link to the address it's defined with", () => {
    const { doc } = openFirstBlock(`See [docs]${DOCS}`, file);

    expect(doc.nodeAt(5)?.text).toBe("docs");
    expect(doc.nodeAt(5)?.marks[0]?.attrs.href).toBe(
      "https://example.com/docs"
    );
  });

  it("uses a definition from anywhere in the file, the first one winning", () => {
    const { doc } = openFirstBlock(
      "See [docs]\n\n> [docs]:\n> /quoted\n> 'Title'\n\n[docs]: /last",
      file
    );

    expect(doc.nodeAt(5)?.marks[0]?.attrs.href).toBe("/quoted");
  });

  it("writes a changed address into the link and leaves the definition", () => {
    const { doc, save } = openFirstBlock(`See [docs]${DOCS}`, file);
    const link = schema.marks.link.create({
      ...doc.nodeAt(5)?.marks[0]?.attrs,
      href: "/guide",
    });

    expect(save((tr) => tr.addMark(5, 9, link))).toBe(
      `See [docs](/guide)${DOCS}`
    );
  });

  it("treats an image reference on its own as an image", () => {
    const { children } = parseFile(`![Diagram][docs]${DOCS}`, file);

    expect(children.map(blockType)).toEqual(["media", "block"]);
  });

  it("keeps footnotes, and lets you type new ones", () => {
    const notes = "\n\n[^1]: One.\n\n[^long-note]: A longer one.";
    const { save } = openFirstBlock(`A claim[^1]${notes}`, file);

    expect(save(type(" and another[^long-note]"))).toBe(
      `A claim[^1] and another[^long-note]${notes}`
    );
  });

  it("keeps a footnote in the text of a link", () => {
    const { save } = openFirstBlock(
      "Read [the study[^1]](https://a.com/study) first\n\n[^1]: One.",
      file
    );

    expect(save(type("!"))).toBe(
      "Read [the study[^1]](https://a.com/study) first!\n\n[^1]: One."
    );
  });

  it("still escapes brackets that would turn into a link", () => {
    const { save } = openFirstBlock(`See${DOCS}`, file);

    expect(save(type(" [docs]"))).toBe(`See \\[docs]${DOCS}`);
  });

  it("leaves brackets in code alone", () => {
    const { save } = openFirstBlock("Match `\\[^a]` here", file);

    expect(save(type("!"))).toBe("Match `\\[^a]` here!");
  });
});

describe.each(["post.md", "post.mdx"])("web addresses in %s", (file) => {
  it.each([
    "Read https://en.wikipedia.org/wiki/Rust_(programming_language) first",
    "- https://github.com/me/blog/tree/main/_posts first\n- Two",
    "See www.example.com/_next/*/[slug] first",
    "Clone git@github.com:org/repo.git first",
    "Allow https://\\*.example.com/\\* and HTTPS://EXAMPLE.COM/_a_/ first",
    "Allow www.*.example.com/* and https://$HOST/\\*/\\* first",
    "See [https://example.com/a\\[b](https://example.com/c) first",
    "See [https://example.com/a\\]b](https://example.com/c) first",
    "See [Rust](https://en.wikipedia.org/wiki/Rust_(programming_language)) too",
    "_https://example.com/[slug]_ first",
    "Read https://example.com/\\*draft\\* first",
    "- Read https://example.com/\\_\\_init\\_\\_ first\n- Two",
    "Read https://example.com/\\{slug} first",
    "Read https://example.com/\\*draft\\* or https://example.com/_posts first",
    'Read <a href="https://example.com/_a">https://example.com/_a</a> first',
    "Read `https://example.com/\\*a\\*` and https://example.com/_a first",
    'Read <a href="https://example.com/\\*a\\*">https://example.com/_a</a> first',
    "Read ![A](https://example.com/\\_a) and https://example.com/_a first",
    "Read https://example.com/~user/_a or https://example.com/#:~:text=b first",
    "~~https://example.com/_a~~ and ~https://example.com/_b~ first",
    "~~https://example.com/_posts~~: gone",
    "It takes ~5 minutes: https://vercel.com/[team]/~/settings first",
    "Read https://vercel.com/[team]/~/a or https://vercel.com/[team]/~/b first",
  ])("keeps %j when the text around it changes", (source) => {
    expect(openFirstBlock(source, file).save(type("!"))).toBe(`${source}!`);
  });

  it("keeps a bracket from turning into a link", () => {
    const { save } = openFirstBlock(
      `Read https://a.com/\\[docs] now${DOCS}`,
      file
    );

    expect(save(type("!"))).toBe(`Read https://a.com/\\[docs] now!${DOCS}`);
  });

  it("follows the text when an address is corrected", () => {
    const { save } = openFirstBlock("Read https://exmaple.com/docs", file);

    expect(save(replace("exmaple", "example"))).toBe(
      "Read https://example.com/docs"
    );
  });

  it("still escapes the same characters outside of an address", () => {
    const { save } = openFirstBlock("See https://example.com/_a", file);

    expect(save(type(" and _b_"))).toBe(
      "See https://example.com/_a and \\_b\\_"
    );
  });
});

describe("an address typed into the editor", () => {
  it.each([
    ["post.md", "See https://example.com/*draft* now"],
    ["post.mdx", "See https://example.com/\\*draft\\* now"],
    ["post.md", "See https://a_b.c_d/\\*draft\\* now"],
    ["post.md", "See https://a.com/*, https\\://b.com/\\*"],
    ["post.md", "See https\\://a.com/\\<id> now"],
    ["post.md", "See www\\.a.com/\\<id> now"],
  ])("reads the same in %s as %j", (file, written) => {
    const { save } = openFirstBlock("See", file);

    expect(save(type(written.replaceAll("\\", "").slice(3)))).toBe(written);
  });
});

test.each([
  "Read https://example.com/?a=1&amp;b=2 first",
  "Read https://example.com/_a_ or https://example.com/_b_, not both",
  "Read **https://example.com/*** first",
  "Allow <https://example.com/*> and https://example.org/* first",
  "Compare https://a.com/_posts->https://b.com/_posts first",
])("keeps %j in a .md file when the text around it changes", (source) => {
  expect(openFirstBlock(source, "post.md").save(type("!"))).toBe(`${source}!`);
});

describe.each(["post.md", "post.mdx"])("struck text in %s", (file) => {
  it.each([
    "~~Old plan~~ New plan",
    "- ~~Milk~~ done\n- ~~Bread~~ done",
    "Not \\\\~ a strike",
    "\\~~~ not a fence",
  ])("keeps %j when the text around it changes", (source) => {
    expect(openFirstBlock(source, file).save(type("!"))).toBe(`${source}!`);
  });

  it("can be edited like any other text", () => {
    const { save } = openFirstBlock("Old ~~feature name~~ here.", file);

    expect(save(replace("feature", "option"))).toBe(
      "Old ~~option name~~ here."
    );
  });
});

describe.each(["post.md", "post.mdx"])("inline tags in %s", (file) => {
  it.each([
    "Press <kbd>⌘</kbd><kbd>K</kbd> now",
    "An <span></span> empty tag",
    "A line<br />break",
  ])("keeps %j when the text around it changes", (source) => {
    expect(openFirstBlock(source, file).save(type("!"))).toBe(`${source}!`);
  });

  it("lets you edit the text inside", () => {
    const { save } = openFirstBlock("Press <kbd>Ctrl</kbd> now", file);

    expect(save(replace("tr", "ontro"))).toBe("Press <kbd>Control</kbd> now");
  });

  it("closes the nearest of two tags with the same name", () => {
    const { doc } = openFirstBlock("a <b>b <b>c</b> d</b> e", file);
    const tags = [1, 3, 5, 6, 8].map((at) => doc.nodeAt(at)?.marks.length);

    expect(tags).toEqual([0, 1, 2, 1, 0]);
  });
});

test("leaves HTML tags that don't pair up as they are", () => {
  const source = "One <b>two <i>three</b> four</i> </u> five";

  expect(openFirstBlock(source, "post.md").save(type("!"))).toBe(`${source}!`);
});

test.each([
  ["md", '<span class="accent">'],
  ["mdx", '<span className="accent">'],
] as const)("writes and shows a toolbar mark in .%s", (format, open) => {
  const accent = { className: "accent", name: "Accent", tag: "span" };
  const config = { ...options.config, marks: [accent] };
  const { jsx } = getSchema(
    createExtensions({ ...options, config, format })
  ).marks;

  expect(markOpen(accent, format)).toBe(open);
  expect(jsx.spec.toDOM?.(jsx.create({ open }), true)).toEqual([
    "span",
    { class: "accent" },
    0,
  ]);
});
