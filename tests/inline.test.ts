import { getSchema } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { EditorState, Selection, type Transaction } from "@tiptap/pm/state";
import { describe, expect, it, test } from "vitest";
import { createExtensions } from "../src/client/editor";
import { parseRun } from "../src/client/parse-run";
import { serializeRun } from "../src/client/serialize-run";
import type { Templates } from "../src/client/templates";
import {
  blockType,
  definitionSource,
  detectStyle,
  parseMdx,
} from "../src/shared/markdown";

const schema = getSchema(
  createExtensions({
    config: { marks: [], smartypants: false, snippets: [] },
    slash: { onChange: () => undefined, onKeyDown: () => false },
    spacers: false,
    templates: {} as Templates,
  })
);

type Change = (tr: Transaction) => Transaction;

function open(source: string, end = source.length) {
  const tree = parseMdx(source);
  const { doc, originals } = parseRun(
    source.slice(0, end),
    schema,
    false,
    definitionSource(source, tree)
  );
  const style = { ...detectStyle(source, tree), smartypants: false as const };
  const save = (change: Change) => {
    const state = EditorState.create({ doc });
    const edited = state.apply(change(state.tr)).doc;
    return serializeRun(edited, originals, style) + source.slice(end);
  };
  return { doc, save };
}

function openFirstBlock(source: string) {
  return open(source, parseMdx(source).children[0]?.position?.end.offset);
}

const type =
  (text: string): Change =>
  (tr) =>
    tr.insertText(text, Selection.atEnd(tr.doc).from);

function placeOf(doc: PMNode, text: string): number {
  let place = -1;
  doc.descendants((node, pos) => {
    const at = node.isTextblock ? node.textContent.indexOf(text) : -1;
    if (at >= 0 && place < 0) {
      place = pos + 1 + at;
    }
  });
  return place;
}

const replace =
  (before: string, after: string): Change =>
  (tr) => {
    const start = placeOf(tr.doc, before);
    return tr.insertText(after, start, start + before.length);
  };

const DOCS = "\n\n[docs]: https://example.com/docs";

describe("references", () => {
  it.each([
    "See [the docs][docs]",
    "See [Docs][]",
    "See [docs]",
    "See [the **bold** docs][docs]",
    "See [![Badge](badge.png)][docs]",
    "See ![Diagram][docs]",
    "- See [docs]\n- Two",
  ])("keeps %j when the text around it changes", (source) => {
    expect(openFirstBlock(source + DOCS).save(type("!"))).toBe(
      `${source}!${DOCS}`
    );
  });

  it("shows a reference as a link to the address it's defined with", () => {
    const { doc } = openFirstBlock(`See [docs]${DOCS}`);

    expect(doc.nodeAt(5)?.marks[0]?.attrs.href).toBe(
      "https://example.com/docs"
    );
  });

  it("writes a changed address into the link and leaves the definition", () => {
    const { doc, save } = openFirstBlock(`See [docs]${DOCS}`);
    const link = schema.marks.link.create({
      ...doc.nodeAt(5)?.marks[0]?.attrs,
      href: "/guide",
    });

    expect(save((tr) => tr.addMark(5, 9, link))).toBe(
      `See [docs](/guide)${DOCS}`
    );
  });

  it("treats an image reference on its own as an image", () => {
    const { children } = parseMdx(`![Diagram][docs]${DOCS}`);

    expect(children.map(blockType)).toEqual(["media", "block"]);
  });

  it("still escapes brackets that would turn into a link", () => {
    const { save } = openFirstBlock(`See${DOCS}`);

    expect(save(type(" [docs]"))).toBe(`See \\[docs]${DOCS}`);
  });
});

describe("text around an edit", () => {
  it.each([
    "A claim[^1] here",
    "Read [the study[^1]](https://example.com/study) first",
    "~~Old plan~~ New plan",
    "Press <kbd>⌘</kbd><kbd>K</kbd> now",
    "\u3000\u3000Two wide spaces",
    "\u00A0A fixed space",
    'R&D, `a \\& b`, \\\\& and [Q&A](/search?q=a&page=2 "Q&A")',
  ])("stays as it is in %j", (source) => {
    expect(openFirstBlock(source).save(type("!"))).toBe(`${source}!`);
  });

  it("stays as it is in a code block", () => {
    const { save } = openFirstBlock('```sh title="a&b"\nsed "s/a/\\&b/"\n```');

    expect(save(type("!"))).toBe('```sh title="a&b"\nsed "s/a/\\&b/"!\n```');
  });
});

describe("web addresses", () => {
  it.each([
    "Read https://en.wikipedia.org/wiki/Rust_(programming_language) first",
    "- https://github.com/me/blog/tree/main/_posts first\n- Two",
    "See www.example.com/_next/*/[slug] first",
    "_https://example.com/[slug]_ first",
    "See [Rust](https://en.wikipedia.org/wiki/Rust_(programming_language)) too",
  ])("get no backslashes in %j", (source) => {
    expect(openFirstBlock(source).save(type("!"))).toBe(`${source}!`);
  });

  it.each([
    "Read https://example.com/\\*draft\\* now",
    "- Read https://example.com/\\_\\_init\\_\\_ now\n- Two",
    "Read **https://example.com/\\*** now",
    "Read https://example.com/\\{slug} now",
    "Read https://example.com/\\*draft\\* or https://example.com/_posts now",
    'Read <a href="https://example.com/_a">https://example.com/_a</a> now',
    "Read `https://example.com/\\*a\\*` and https://example.com/_a now",
    'Read <a href="https://example.com/\\*a\\*">https://example.com/_a</a> now',
  ])("keep the backslashes they need in %j", (source) => {
    expect(openFirstBlock(source).save(type("!"))).toBe(`${source}!`);
  });

  it("keep a bracket from turning into a link", () => {
    const { save } = openFirstBlock(`Read https://a.com/\\[docs] now${DOCS}`);

    expect(save(type("!"))).toBe(`Read https://a.com/\\[docs] now!${DOCS}`);
  });

  it("don't turn into formatting together", () => {
    const { save } = openFirstBlock("See https://a.com/*a");

    expect(save(type(" and https://a.com/b*"))).toBe(
      "See https://a.com/*a and https://a.com/b\\*"
    );
  });

  it("don't change how the text next to them is written", () => {
    expect(openFirstBlock("See https://a.com/_a").save(type(" _b_"))).toBe(
      "See https://a.com/_a \\_b\\_"
    );
  });
});

describe("tags, links and bold inside each other", () => {
  it.each([
    "See **[the docs](/docs)** now",
    "See [**the docs**](/docs) now",
    "See **all [the docs](/docs) here** now",
    "See <u>[the docs](/docs)</u> now",
    "See [<u>the docs</u>](/docs) now",
    "See <u>all [the docs](/docs) here</u> now",
    "Press **the <kbd>K</kbd> key** now",
    "Press **<kbd>K</kbd>** now",
    "Press <u>the **big** key</u> now",
    "Press <u>a <u>nested</u> key</u> now",
    "See **all **the** docs** now",
    "See _all _the_ docs_ now",
    "See _**all _the_** docs_ now",
    "_Photo: https://example.com/_jane_/ by Jane_ now",
  ])("stay in one piece in %j", (source) => {
    expect(openFirstBlock(source).save(type("!"))).toBe(`${source}!`);
  });

  it("keeps a tag whole when bold ends in the middle of it", () => {
    const { save } = openFirstBlock("One <u>two three</u> four");
    const bold = schema.marks.bold.create();

    expect(save((tr) => tr.addMark(1, 8, bold))).toBe(
      "**One** <u>**two** three</u> four"
    );
  });
});

describe("blocks that touch", () => {
  const above = (tr: Transaction) =>
    tr.insert(0, schema.nodes.paragraph.create(null, schema.text("New")));

  it("keeps a new paragraph apart from the first block below it", () => {
    expect(open("## Title\n\nText").save(above)).toBe(
      "New\n\n## Title\n\nText"
    );
  });

  it("keeps two blocks without a blank line between them", () => {
    expect(open("# Title\nText").save(type("!"))).toBe("# Title\nText!");
  });

  it("adds a blank line where they would turn into one", () => {
    const { paragraph } = schema.nodes;

    expect(
      open("# Title\nText").save((tr) => tr.setNodeMarkup(0, paragraph))
    ).toBe("Title\n\nText");
  });
});

describe("Windows line endings", () => {
  it("are one character in the editor, like on the page", () => {
    const { doc } = open("One\r\ntwo\r\n\r\n```\r\na\r\nb\r\n```");

    expect(doc.textBetween(0, doc.content.size, "|")).toBe("One\ntwo|a\nb");
  });

  it.each([
    ["b", "c", "```\r\na\r\nc\r\n```"],
    ["b", "b\nc", "```\r\na\r\nb\r\nc\r\n```"],
  ])("are kept when %j becomes %j in a code block", (before, after, saved) => {
    expect(open("```\r\na\r\nb\r\n```").save(replace(before, after))).toBe(
      saved
    );
  });

  it("are used for lines the editor adds", () => {
    const text = schema.text("Three");
    const third = schema.nodes.paragraph.create(null, text);

    expect(
      open("One\r\n\r\nTwo").save((tr) => tr.insert(tr.doc.content.size, third))
    ).toBe("One\r\n\r\nTwo\r\n\r\nThree");
  });
});

test("gives a copied block its original source", () => {
  const { save } = open("*   Odd   spacing\n\nText");

  expect(save((tr) => tr.insert(tr.doc.content.size, tr.doc.child(0)))).toBe(
    "*   Odd   spacing\n\nText\n\n*   Odd   spacing"
  );
});
