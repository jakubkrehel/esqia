import { Editor, getSchema } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { fileBlocks } from "../src/client/blocks";
import { placeCaret, textRangeIn } from "../src/client/caret";
import { renderClosedRun } from "../src/client/demo-render";
import { createExtensions } from "../src/client/editor";
import { parseRun } from "../src/client/parse-run";
import { sampleTemplates } from "../src/client/templates";
import { definitionSource, formatOf, parseFile } from "../src/shared/markdown";
import { Path } from "../src/shared/ops";

const opened: Editor[] = [];

afterEach(() => {
  for (const editor of opened.splice(0)) {
    editor.destroy();
  }
});

function open(source: string, file = "post.md"): Editor {
  const tree = parseFile(source, file);
  const format = formatOf(file);
  const extensions = createExtensions({
    config: { marks: [], smartypants: false, snippets: [] },
    format,
    slash: { onChange: () => undefined, onKeyDown: () => false },
    spacers: false,
    templates: sampleTemplates(file, source, new Path("a", []), tree),
  });
  const { doc } = parseRun(
    source,
    getSchema(extensions),
    false,
    format,
    definitionSource(source, tree)
  );
  const editor = new Editor({
    content: doc.toJSON(),
    element: document.createElement("div"),
    extensions,
  });
  opened.push(editor);
  return editor;
}

function select(word: string) {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    const at = text.data.indexOf(word);
    if (at !== -1) {
      const end = at + word.length;
      document.getSelection()?.setBaseAndExtent(text, at, text, end);
      return;
    }
  }
}

describe("a selection on the page", () => {
  it.each([
    ["- One\n- Two", "<ul>\n<li>One</li>\n<li>Two</li>\n</ul>"],
    [
      "- One\n\n- Two",
      "<ul>\n<li>\n<p>One</p>\n</li>\n<li>\n<p>Two</p>\n</li>\n</ul>",
    ],
    ["One ![Icon](/a.svg) Two", '<p>One <img src="/a.svg" alt="Icon"> Two</p>'],
    ["One<br>Two", "<p>One<br>Two</p>"],
    ["One  \nTwo", "<p>One<br>\nTwo</p>"],
    ['One{" "}Two', "<p>One Two</p>", "post.mdx"],
    ["One{/* and */} Two", "<p>One Two</p>", "post.mdx"],
  ])("is selected in the editor of %j", (source, html, file?: string) => {
    document.body.innerHTML = html;
    const block = document.body.firstElementChild as HTMLElement;
    const editor = open(source, file);
    for (const word of ["One", "Two"]) {
      select(word);
      const range = textRangeIn(block);
      placeCaret(editor, range ? { ...range, index: 0 } : undefined);
      const { from, to } = editor.state.selection;

      expect(editor.state.doc.textBetween(from, to, "|", "?")).toBe(word);
    }
  });

  it("may run from the end of one list item into the next", () => {
    const editor = open("- One\n- Two");
    placeCaret(editor, { anchor: 4, head: 8, index: 0 });
    const { from, to } = editor.state.selection;

    expect(editor.state.doc.textBetween(from, to, "|")).toBe("|Two");
  });
});

describe("a click on the page", () => {
  it.each([
    ["behind a line break", "One  \nTwo", 4, "One?XTwo"],
    [
      "on an image alone in its list item",
      "- One\n- ![](/a.svg)\n- Two",
      5,
      "One|X?|Two",
    ],
    ["on the last image of a list", "- One\n- ![](/a.svg)", 5, "One|X?"],
  ])("puts the caret where it landed %s", (_name, source, offset, typed) => {
    const editor = open(source);
    placeCaret(editor, { anchor: offset, head: offset, index: 0 });
    editor.commands.insertContent("X");
    const { doc } = editor.state;

    expect(doc.textBetween(0, doc.content.size, "|", "?")).toBe(typed);
  });
});

describe("typing over a selection", () => {
  it.each([
    ["See [x](/guide) now", "link"],
    ["See <kbd>x</kbd> now", "jsx"],
  ])("keeps the wrapper in %j for the replacement", (source, name) => {
    const editor = open(source);
    editor.commands.setTextSelection({ from: 5, to: 6 });
    for (const letter of "the handbook") {
      editor.view.dispatch(editor.state.tr.insertText(letter));
    }

    expect(editor.state.doc.nodeAt(5)?.marks[0]?.type.name).toBe(name);
    expect(editor.state.doc.nodeAt(16)?.marks[0]?.type.name).toBe(name);
    expect(editor.state.doc.nodeAt(17)?.marks).toEqual([]);
  });

  it("does not extend a link over a mixed selection", () => {
    const editor = open("See [x](/guide) now");
    editor.commands.setTextSelection({ from: 5, to: 8 });
    editor.view.dispatch(editor.state.tr.insertText("a"));

    expect(editor.state.doc.nodeAt(5)?.marks).toEqual([]);
  });

  it("leaves typing just outside a link unlinked", () => {
    const editor = open("See [x](/guide) now");
    editor.commands.setTextSelection(6);
    editor.view.dispatch(editor.state.tr.insertText("a"));

    expect(editor.state.doc.nodeAt(6)?.marks).toEqual([]);
  });
});

describe("closing the demo editor", () => {
  it.each([
    ["First.\n\n##\n\nLast.", "h2"],
    ["```\n```", "pre"],
  ])("keeps the empty block in %j", (source, tag) => {
    const file = "post.md";
    const editor = open(source, file);
    const root = document.createElement("div");
    document.body.replaceChildren(root);

    renderClosedRun({
      editor,
      file,
      range: { end: source.length, start: 0 },
      root,
      text: source,
      version: "initial",
    });

    const blocks = fileBlocks(file);

    expect(blocks.map(({ start, end }) => source.slice(start, end))).toEqual(
      source.split("\n\n")
    );
    expect(document.body.querySelector(tag)).not.toBeNull();
  });
});
