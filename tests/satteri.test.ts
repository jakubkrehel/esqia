import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { markdownToHtml, mdxToJs } from "satteri";
import { describe, expect, it } from "vitest";
import { bodyOffset, satteriEsqia } from "../src/satteri";

const root = mkdtempSync(path.join(tmpdir(), "esqia-satteri-"));
const matter = "---\ntitle: Ünï 😀\n---\n\n";
const body = "# Héllo 😀\n\nFirst.\n\n<div>\n\nSecond.\n\n</div>\n";

function render(source: string, rendered: string, name = "post.md") {
  const file = path.join(root, name);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, source);
  const { html } = markdownToHtml(rendered, {
    fileURL: pathToFileURL(file),
    mdastPlugins: [satteriEsqia(root)],
  }) as { html: string };
  return html;
}

function marked(html: string, source: string) {
  return [...html.matchAll(/<div data-esqia-file[^>]*>/g)].map(([tag]) => {
    const read = (name: string) =>
      new RegExp(`data-esqia-${name}="([^"]*)"`).exec(tag)?.[1];
    return {
      line: Number(read("line")),
      text: source.slice(Number(read("start")), Number(read("end"))),
      type: read("type"),
    };
  });
}

describe("satteriEsqia", () => {
  it.each(["\n", "\r\n"])(
    "marks blocks by their place in the file (%j)",
    (eol) => {
      const source = (matter + body).replaceAll("\n", eol);
      const html = render(source, body.replaceAll("\n", eol).trim());

      expect(marked(html, source)).toEqual([
        { line: 5, text: "# Héllo 😀", type: "heading" },
        { line: 7, text: "First.", type: "paragraph" },
        { line: 9, text: "<div>", type: "block" },
        { line: 11, text: "Second.", type: "paragraph" },
        { line: 13, text: "</div>", type: "block" },
      ]);
    }
  );

  it("reads a file with a byte order mark like one without it", () => {
    const html = render(`\uFEFF${matter}${body}`, body);

    expect(html).toBe(render(matter + body, body));
  });

  it("leaves tags that span blocks intact", () => {
    const html = render(body, body).replaceAll(/\s+/g, " ");

    expect(html).toMatch(/<\/div> ?<div> ?<div data-esqia-file/);
  });

  it("keeps its own tags apart from the site's components in MDX", () => {
    const file = path.join(root, "post.mdx");
    const source = `${matter}First.\n\n<div>own</div>\n\n<Box>\n\nInner.\n\n</Box>\n`;
    writeFileSync(file, source);
    const { code } = mdxToJs(source.slice(matter.length), {
      fileURL: pathToFileURL(file),
      mdastPlugins: [satteriEsqia(root)],
    }) as { code: string };

    expect(code.match(/\("div", \{\s*"data-esqia-file"/g)).toHaveLength(3);
    expect(code).toMatch(/\("div", \{\s*"data-esqia-samples"/);
    expect(code).not.toMatch(/_components\.div, \{\s*"data-esqia/);
  });

  it("marks nothing when the file no longer matches", () => {
    expect(render("Changed.\n", body)).not.toContain("data-esqia-file");
  });

  it.each([
    "https://example.com/post.md",
    pathToFileURL(path.join(root, "missing.md")).href,
  ])("marks nothing in text that isn't from a file (%s)", (href) => {
    const { html } = markdownToHtml(body, {
      fileURL: new URL(href),
      mdastPlugins: [satteriEsqia(root)],
    }) as { html: string };

    expect(html).toContain("First.");
    expect(html).not.toContain("data-esqia");
  });

  it.each([
    `../${path.basename(root)}-beside/post.md`,
    "node_modules/theme/post.md",
    "post.markdown",
  ])("marks nothing in %s, which can't be saved", (name) => {
    expect(render(body, body, name)).not.toContain("data-esqia");
  });
});

describe("bodyOffset", () => {
  it("handles stripped and blanked frontmatter", () => {
    const blanked = matter.replaceAll(/[^\n]/g, " ") + body;

    expect(bodyOffset(matter + body, body)).toBe(matter.length);
    expect(bodyOffset(matter + body, blanked)).toBe(0);
  });
});
