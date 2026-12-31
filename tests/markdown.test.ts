import { expect, test } from "vitest";
import {
  detectStyle,
  formatOf,
  parseFile,
  parseMdx,
  stringifyBlock,
} from "../src/shared/markdown";

test("reads plain Markdown that isn't valid MDX", () => {
  const source = "See <https://a.b/c_d>, {this and a < b.";

  expect(formatOf("post.md")).toBe("md");
  expect(() => parseMdx(source)).toThrow("Unexpected character");
  expect(parseMdx(source, "md").children).toHaveLength(1);
});

test("doesn't escape braces in plain Markdown", () => {
  const source = "A {brace}.";
  const [node] = parseMdx(source, "md").children;
  const style = { ...detectStyle(source), format: "md" as const };

  expect(node && stringifyBlock(node, style)).toBe(source);
});

test("counts frontmatter in offsets without parsing it", () => {
  const source = "---\r\ntitle: {x\r\n---\r\n\r\nText.\r\n";
  const { children } = parseFile(source, "post.mdx");

  expect(children).toHaveLength(1);
  expect(children[0]?.position?.start.offset).toBe(source.indexOf("Text."));
});

test.each([
  '+++\ntitle = "{x"\n+++\n\nText.',
  "\n---\ntitle: {x\n---\n\nText.",
  "\uFEFF---\ntitle: {x\n---\n\nText.",
])("skips every kind of frontmatter Astro reads: %j", (source) => {
  const { children } = parseFile(source, "post.mdx");

  expect(children).toHaveLength(1);
  expect(children[0]?.position?.start.offset).toBe(source.indexOf("Text."));
});

test("counts a byte order mark in offsets", () => {
  const source = "\uFEFFText.";
  const [node] = parseFile(source, "post.md").children;

  expect(node?.position?.start.offset).toBe(source.indexOf("Text."));
  expect(node?.position?.end.offset).toBe(source.length);
});

test("reads an export right after a byte order mark", () => {
  const source = '\uFEFFexport const meta = { title: "Hi" };\n\nText.';
  const { children } = parseFile(source, "post.mdx");

  expect(children.map(({ type }) => type)).toEqual(["mdxjsEsm", "paragraph"]);
});
