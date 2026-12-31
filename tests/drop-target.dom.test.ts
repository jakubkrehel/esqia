import { describe, expect, it } from "vitest";
import { fileBlocks, hideBlock } from "../src/client/blocks";
import { dropTarget } from "../src/client/geometry";

const ROW = 20;
const shown = (top: number, bottom = top + 1) =>
  `<p data-rows="${top} ${bottom}"></p>`;

Range.prototype.getBoundingClientRect = function getBoundingClientRect() {
  const rows = [
    ...this.cloneContents().querySelectorAll<HTMLElement>("[data-rows]"),
  ]
    .flatMap(({ dataset }) => dataset.rows?.split(" ") ?? [])
    .map((row) => Number(row) * ROW);
  const top = Math.min(...rows);
  return rows.length > 0
    ? new DOMRect(0, top, 100, Math.max(...rows) - top)
    : new DOMRect();
};

function layOut(...contents: string[]) {
  document.body.innerHTML = contents
    .map(
      (html, start) =>
        `<div data-esqia-file="post.md" data-esqia-start="${start}">${html}</div>`
    )
    .join("");
  const blocks = fileBlocks("post.md");
  const [first] = blocks;
  const drop = (row: number) =>
    (first && dropTarget(first, row * ROW, blocks).target)?.start ?? null;
  return { blocks, drop };
}

describe("dropTarget", () => {
  it("drops before the block under the pointer, or at the end", () => {
    const { drop } = layOut(shown(0), shown(1), shown(2));

    expect(drop(0.2)).toBe(0);
    expect(drop(1.8)).toBe(2);
    expect(drop(9)).toBeNull();
  });

  it("goes around an HTML tag on the side the pointer is on", () => {
    const { blocks, drop } = layOut(shown(0), shown(1), "", shown(6));
    blocks[2]?.el.insertAdjacentHTML("afterend", shown(2, 6));

    expect(drop(3)).toBe(2);
    expect(drop(5)).toBe(3);
  });

  it("stays before what shows nothing at the end, like a closing tag", () => {
    const { drop } = layOut(shown(0), shown(1), "", "");

    expect(drop(1.8)).toBe(2);
    expect(drop(9)).toBe(2);
  });

  it("skips what shows nothing between two blocks", () => {
    const { drop } = layOut(shown(0), "", shown(1));

    expect(drop(1.2)).toBe(2);
    expect(drop(9)).toBeNull();
  });

  it("ignores blocks the open editor is hiding", () => {
    const { blocks, drop } = layOut(shown(0), shown(1), shown(2));
    hideBlock(blocks[2]?.el as HTMLElement);

    expect(drop(9)).toBeNull();
  });
});
