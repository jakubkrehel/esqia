import { expect, test } from "vitest";
import { sampleTemplates } from "../src/client/templates";
import { parseMdx } from "../src/shared/markdown";
import { Path } from "../src/shared/ops";

test("drops the whitespace around a loose list item's paragraph", () => {
  document.body.innerHTML =
    '<div data-esqia-file="post.mdx" data-esqia-type="list"><ol>\n<li>\n<p>One</p>\n</li>\n</ol></div>';
  const templates = sampleTemplates(
    "post.mdx",
    "",
    new Path("a", []),
    parseMdx("")
  );

  expect(templates.listItem().dom.outerHTML).toBe("<li><p></p></li>");
});
