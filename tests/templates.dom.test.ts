import { expect, test } from "vitest";
import { createWrapper } from "../src/client/blocks";
import { sampleTemplates } from "../src/client/templates";
import { parseMdx } from "../src/shared/markdown";
import { Path } from "../src/shared/ops";

test("drops the whitespace around a loose list item's paragraph", () => {
  document.body.innerHTML =
    '<div data-esqia-file="post.md" data-esqia-type="list"><ol>\n<li>\n<p>One</p>\n</li>\n</ol></div>';
  const templates = sampleTemplates(
    "post.md",
    "",
    new Path("a", []),
    parseMdx("")
  );

  expect(templates.listItem().dom.outerHTML).toBe("<li><p></p></li>");
});

test("shows a tag in Markdown the way the page does", () => {
  const source = "Press <kbd>K</kbd> now";
  const paragraph = document.createElement("p");
  paragraph.innerHTML = 'Press <kbd class="key">K</kbd> now';
  document.body.replaceChildren(
    createWrapper(
      { end: 22, file: "post.md", start: 0, type: "paragraph", version: "a" },
      paragraph
    )
  );
  const templates = sampleTemplates(
    "post.md",
    source,
    new Path("a", []),
    parseMdx(source, "md")
  );

  expect(templates.componentMark("<kbd>")?.dom.outerHTML).toBe(
    '<kbd class="key"></kbd>'
  );
});
