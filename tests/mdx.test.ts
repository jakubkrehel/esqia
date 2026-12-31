import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { compileSync } from "@mdx-js/mdx";
import { getSchema } from "@tiptap/core";
import type { Image, Link, Nodes, RootContent } from "mdast";
import type { MdxJsxFlowElement, MdxJsxTextElement } from "mdast-util-mdx-jsx";
import remarkSmartypants from "remark-smartypants";
import type { VFile } from "vfile";
import { describe, expect, it } from "vitest";
import { createExtensions } from "../src/client/editor";
import { parseRun } from "../src/client/parse-run";
import { serializeRun } from "../src/client/serialize-run";
import type { Templates } from "../src/client/templates";
import remarkEsqia from "../src/remark";
import { blockType, detectStyle, parseMdx } from "../src/shared/markdown";
import { splitRuns } from "../src/shared/runs";
import { sourceBlocks } from "../src/shared/source-blocks";
import { WRAPPER } from "../src/shared/wrapper";

const ROOT = path.resolve(import.meta.dirname, "..");
const WEB = path.join(ROOT, "apps/web");
const CONTENT = path.join(WEB, "src/app/content.mdx");
const COMPONENTS = path.join(WEB, "mdx-components.tsx");
const POINT = path.join(WEB, "src/components/point.tsx");
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;
const SMARTYPANTS = { dashes: false } as const;
const COMPONENT_NAME = /^[A-Z]/;
const EXTERNAL_HREF = /^(?:https?:|mailto:)/i;

const schema = getSchema(
  createExtensions({
    config: { marks: [], smartypants: SMARTYPANTS, snippets: [] },
    slash: { onChange: () => undefined, onKeyDown: () => false },
    spacers: true,
    templates: {} as Templates,
  })
);

function mdxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (name === "node_modules" || name.startsWith(".")) {
      return [];
    }
    if (statSync(full).isDirectory()) {
      return mdxFiles(full);
    }
    return name.endsWith(".mdx") ? [full] : [];
  });
}

function visit(node: Nodes, fn: (node: Nodes) => void) {
  fn(node);
  if ("children" in node) {
    for (const child of node.children) {
      visit(child, fn);
    }
  }
}

function jsxElements(tree: Nodes): (MdxJsxFlowElement | MdxJsxTextElement)[] {
  const found: (MdxJsxFlowElement | MdxJsxTextElement)[] = [];
  visit(tree, (node) => {
    if (
      node.type === "mdxJsxFlowElement" ||
      node.type === "mdxJsxTextElement"
    ) {
      found.push(node);
    }
  });
  return found;
}

function stringAttr(
  node: MdxJsxFlowElement | MdxJsxTextElement,
  name: string
): string | null {
  for (const attr of node.attributes) {
    if (
      attr.type === "mdxJsxAttribute" &&
      attr.name === name &&
      typeof attr.value === "string"
    ) {
      return attr.value;
    }
  }
  return null;
}

function wrapperAttr(node: RootContent, name: string): string | null {
  if (node.type !== "mdxJsxFlowElement") {
    return null;
  }
  return stringAttr(node, name);
}

function registeredComponents(source: string): Set<string> {
  const start = source.indexOf("const components");
  const end = source.indexOf("export function useMDXComponents");
  const body = source.slice(start, end);
  const names = new Set<string>();
  for (const match of body.matchAll(
    /^\s{2}(?:([A-Za-z][\w]*)|([a-z][\w]*):)/gm
  )) {
    const name = match[1] ?? match[2];
    if (name) {
      names.add(name);
    }
  }
  return names;
}

function pointIcons(source: string): Set<string> {
  const block = source.slice(
    source.indexOf("const ICONS"),
    source.indexOf("export default function Point")
  );
  return new Set(
    [...block.matchAll(/^\s{2}([A-Za-z][\w]*):/gm)].map(
      (match) => match[1] ?? ""
    )
  );
}

function hrefsAndSrcs(tree: Nodes): string[] {
  const values: string[] = [];
  visit(tree, (node) => {
    if (node.type === "link") {
      values.push((node as Link).url);
    }
    if (node.type === "image") {
      values.push((node as Image).url);
    }
    if (
      node.type === "mdxJsxFlowElement" ||
      node.type === "mdxJsxTextElement"
    ) {
      for (const attr of node.attributes) {
        if (
          attr.type === "mdxJsxAttribute" &&
          (attr.name === "href" || attr.name === "src") &&
          typeof attr.value === "string"
        ) {
          values.push(attr.value);
        }
      }
    }
  });
  return values;
}

function sitePathExists(urlPath: string): boolean {
  const trimmed = urlPath.replace(/^\//, "");
  if (trimmed === "") {
    return existsSync(path.join(WEB, "src/app/page.tsx"));
  }
  const publicFile = path.join(WEB, "public", trimmed);
  if (existsSync(publicFile) && statSync(publicFile).isFile()) {
    return true;
  }
  const appPath = path.join(WEB, "src/app", trimmed);
  return (
    existsSync(path.join(appPath, "page.tsx")) ||
    existsSync(path.join(appPath, "route.ts")) ||
    existsSync(`${appPath}.tsx`) ||
    existsSync(`${appPath}.ts`)
  );
}

function targetExists(fromFile: string, href: string): boolean {
  const bare = href.split("#")[0]?.split("?")[0] ?? "";
  if (bare === "" || bare.startsWith("#")) {
    return true;
  }
  if (EXTERNAL_HREF.test(bare)) {
    return URL.canParse(bare);
  }
  if (bare.startsWith("/")) {
    return sitePathExists(bare);
  }
  return existsSync(path.resolve(path.dirname(fromFile), bare));
}

function compileSiteMdx(file: string, source: string) {
  return compileSync(
    { path: file, value: source },
    {
      remarkPlugins: [[remarkSmartypants, { dashes: false }], remarkEsqia],
    }
  );
}

function wrap(source: string, file: string) {
  const tree = parseMdx(source);
  remarkEsqia()(tree, { path: file, value: source } as VFile);
  return tree;
}

function runs(source: string): string[] {
  const blocks = parseMdx(source).children.map((node) => ({
    end: node.position?.end.offset ?? 0,
    start: node.position?.start.offset ?? 0,
    type: blockType(node),
  }));
  return splitRuns(blocks).map((run) =>
    source.slice(run[0]?.start ?? 0, run.at(-1)?.end ?? 0)
  );
}

const files = mdxFiles(WEB);

describe("site MDX", () => {
  it("finds the homepage content file", () => {
    expect(files).toContain(CONTENT);
  });

  it.each(files)("%s parses and compiles with the site plugins", (file) => {
    const source = readFileSync(file, "utf8");

    expect(() => parseMdx(source)).not.toThrow();

    const compiled = compileSiteMdx(file, source);

    expect(String(compiled)).toContain("data-esqia-file");
  });

  it.each(files)(
    "%s has no YAML frontmatter the pipeline would misread",
    (file) => {
      const source = readFileSync(file, "utf8");

      expect(FRONTMATTER.test(source)).toBe(false);
      expect(
        parseMdx(source).children.some((node) => node.type === "mdxjsEsm")
      ).toBe(false);
    }
  );

  it.each(files)("%s only uses registered MDX components", (file) => {
    const source = readFileSync(file, "utf8");
    const registered = registeredComponents(readFileSync(COMPONENTS, "utf8"));
    const used = jsxElements(parseMdx(source))
      .map((node) => node.name)
      .filter((name): name is string =>
        Boolean(name && COMPONENT_NAME.test(name))
      );

    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((name) => !registered.has(name))).toEqual([]);
  });

  it.each(files)("%s Point icons exist on the Point component", (file) => {
    const source = readFileSync(file, "utf8");
    const icons = pointIcons(readFileSync(POINT, "utf8"));
    const used = jsxElements(parseMdx(source))
      .filter((node) => node.name === "Point")
      .map((node) => stringAttr(node, "icon"));

    expect(icons.size).toBeGreaterThan(0);
    expect(used.every((icon) => icon !== null && icons.has(icon))).toBe(true);
  });

  it.each(files)("%s links and media resolve", (file) => {
    const source = readFileSync(file, "utf8");
    const missing = hrefsAndSrcs(parseMdx(source)).filter(
      (href) => !targetExists(file, href)
    );

    expect(missing).toEqual([]);
  });

  it("roundtrips homepage content through the editor", () => {
    const source = readFileSync(CONTENT, "utf8");
    const style = { ...detectStyle(source), smartypants: SMARTYPANTS };

    for (const slice of runs(source)) {
      const { doc, originals } = parseRun(slice, schema, SMARTYPANTS);

      expect(serializeRun(doc, originals, style)).toBe(slice);
    }
  });

  it("wraps homepage blocks with source offsets the editor can reopen", () => {
    const source = readFileSync(CONTENT, "utf8");
    const tree = wrap(source, CONTENT);
    const wrapped = tree.children.filter(
      (node) => wrapperAttr(node, WRAPPER.file) !== null
    );

    expect(wrapped).toHaveLength(sourceBlocks(source, CONTENT, "v").length);

    for (const node of wrapped) {
      const start = Number(wrapperAttr(node, WRAPPER.start));
      const end = Number(wrapperAttr(node, WRAPPER.end));
      const type = wrapperAttr(node, WRAPPER.type);
      const slice = source.slice(start, end);

      expect(slice.length).toBeGreaterThan(0);
      expect(type).toBe(blockType(parseMdx(slice).children[0] as RootContent));
    }
  });
});

describe("MDX pipeline fixtures", () => {
  it("treats YAML frontmatter as markdown because remark-frontmatter is absent", () => {
    const source = "---\ntitle: Hello\ndescription: x\n---\n\n# Hi\n";
    const tree = parseMdx(source);

    expect(tree.children.map((node) => node.type)).toEqual([
      "thematicBreak",
      "heading",
      "heading",
    ]);
  });

  it("skips ESM so imports are not wrapped as editable blocks", () => {
    const source = "import Demo from './demo'\n\nHello\n";
    const blocks = sourceBlocks(source, "a.mdx", "v");

    expect(parseMdx(source).children[0]?.type).toBe("mdxjsEsm");
    expect(blocks.map((block) => source.slice(block.start, block.end))).toEqual(
      ["Hello"]
    );
  });

  it.each([
    ["<br />\n", "spacer"],
    ["<br/>\n", "spacer"],
    ["![Chart](/og.png)\n", "media"],
    ["<Diff />\n", "block"],
    ["- one\n  - nested\n", "block"],
    ["- [ ] task\n- [x] done\n", "block"],
    ['<Point icon="cursor" />Click\n', "paragraph"],
  ] as const)("classifies %j as %s", (source, type) => {
    const [node] = parseMdx(source).children;

    expect(node && blockType(node)).toBe(type);
  });

  it.each([
    ["unclosed flow component", "<Diff>\n"],
    ["unclosed inline component", '<Point icon="cursor"'],
    ["broken expression", "Hello {1 +}\n"],
    ["unclosed expression", "Hello {name\n"],
    ["unclosed MDX comment", "{/* hidden\n"],
    ["unquoted JSX attribute", "<Point icon=cursor />\n"],
  ])("rejects %s", (_label, source) => {
    expect(() => parseMdx(source)).toThrow(Error);
    expect(() => compileSync(source)).toThrow(Error);
  });

  it("leaves the tree unchanged when the remark plugin has no file path", () => {
    const source = "# Title\n\nHello\n";
    const tree = parseMdx(source);
    const before = tree.children.map((node) => node.type);
    remarkEsqia()(tree, { value: source } as VFile);

    expect(tree.children.map((node) => node.type)).toEqual(before);
  });
});

describe("the wrappers around blocks", () => {
  const compile = (source: string) =>
    String(
      compileSync(
        { path: path.join(process.cwd(), "post.mdx"), value: source },
        { remarkPlugins: [remarkEsqia] }
      )
    );

  it("stay plain elements on a site with its own div component", () => {
    expect(compile("Text")).not.toContain("_components.div");
  });

  it("have the same version with and without a byte order mark", () => {
    const version = (source: string) =>
      new RegExp(`"${WRAPPER.version}": "(\\w+)"`).exec(compile(source))?.[1];

    expect(version("\uFEFFText")).toBe(version("Text"));
  });
});
