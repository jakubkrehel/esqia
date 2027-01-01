import { describe, expect, it } from "vitest";
import { blockType, type Format, parseMdx } from "../src/shared/markdown";
import {
  applyOps,
  mapRange,
  mapSpan,
  moveOps,
  removeOps,
  spaceBelow,
} from "../src/shared/ops";

const source = "# Title\n\nFirst.\n\n<br />\n\nSecond.\n\n<Demo />\n";
const blocks = parseMdx(source).children.map((node) => ({
  end: node.position?.end.offset ?? 0,
  start: node.position?.start.offset ?? 0,
  type: blockType(node),
}));

const apply = (ops: Parameters<typeof applyOps>[1]) => {
  const result = applyOps(source, ops);
  if (!result.ok) {
    throw new Error(result.reason);
  }
  return result.source;
};

describe("ops", () => {
  it("classifies blocks", () => {
    expect(blocks.map((b) => b.type)).toEqual([
      "heading",
      "paragraph",
      "spacer",
      "paragraph",
      "block",
    ]);
  });

  it("replaces a range", () => {
    const [, first] = blocks;

    expect(
      apply([
        {
          end: first.end,
          expected: "First.",
          start: first.start,
          text: "**First.**",
        },
      ])
    ).toBe("# Title\n\n**First.**\n\n<br />\n\nSecond.\n\n<Demo />\n");
  });

  it("rejects a stale expectation", () => {
    const result = applyOps(source, [
      { end: 15, expected: "Other.", start: 9, text: "" },
    ]);

    expect(result.ok).toBe(false);
  });

  it("rejects overlapping ops", () => {
    const result = applyOps(source, [
      { end: 10, expected: source.slice(0, 10), start: 0, text: "" },
      { end: 12, expected: source.slice(5, 12), start: 5, text: "" },
    ]);

    expect(result.ok).toBe(false);
  });

  it("moves a block up", () => {
    expect(apply(moveOps(source, blocks, blocks[4], blocks[1]))).toBe(
      "# Title\n\n<Demo />\n\nFirst.\n\n<br />\n\nSecond.\n"
    );
  });

  it("moves a block to the end", () => {
    expect(apply(moveOps(source, blocks, blocks[1], null))).toBe(
      "# Title\n\n<br />\n\nSecond.\n\n<Demo />\n\nFirst.\n"
    );
  });

  it("moving onto itself is a no-op", () => {
    expect(moveOps(source, blocks, blocks[1], blocks[2])).toEqual([]);
  });

  it("deletes a block and one gap", () => {
    expect(apply(removeOps(source, blocks[2]))).toBe(
      "# Title\n\nFirst.\n\nSecond.\n\n<Demo />\n"
    );
    expect(apply(removeOps(source, blocks[4]))).toBe(
      "# Title\n\nFirst.\n\n<br />\n\nSecond.\n"
    );
  });

  it("refuses to delete a block whose text is not the one expected", () => {
    const [first, second] = [blocks[1], blocks[3]];

    expect(apply(removeOps(source, first, "First."))).toBe(
      "# Title\n\n<br />\n\nSecond.\n\n<Demo />\n"
    );
    expect(applyOps(source, removeOps(source, second, "Changed."))).toEqual({
      ok: false,
      reason: "The file changed on disk.",
    });
  });

  const blocksOf = (text: string, format?: Format) =>
    parseMdx(text, format).children.map(({ position }) => ({
      end: position?.end.offset ?? 0,
      start: position?.start.offset ?? 0,
    }));
  const written = (text: string, ops: Parameters<typeof applyOps>[1]) =>
    (applyOps(text, ops) as { source: string }).source;

  it.each(["  - One\n  - Two", "    code\n    more", "  ```js\n  code\n  ```"])(
    "keeps the indentation of %j when blocks move or go",
    (block) => {
      const text = `First.\n\n${block}\n\nLast.\n`;
      const ranges = blocksOf(text, "md");
      const [first, indented, last] = ranges;

      expect(written(text, removeOps(text, first))).toBe(`${block}\n\nLast.\n`);
      expect(written(text, moveOps(text, ranges, indented, first))).toBe(
        `${block}\n\nFirst.\n\nLast.\n`
      );
      expect(written(text, moveOps(text, ranges, last, indented))).toBe(
        `First.\n\nLast.\n\n${block}\n`
      );
    }
  );

  it("keeps an indented paragraph out of the list above it", () => {
    const list = "- One\n- Two";
    const text = `${list}\n\nMiddle.\n\n  Indented.\n\nLast.\n`;
    const ranges = blocksOf(text);
    const [, middle, indented, last] = ranges;

    expect(written(text, removeOps(text, middle))).toBe(
      `${list}\n\nIndented.\n\nLast.\n`
    );
    expect(written(text, moveOps(text, ranges, indented, middle))).toBe(
      `${list}\n\nIndented.\n\nMiddle.\n\nLast.\n`
    );
    expect(written(text, moveOps(text, ranges, last, indented))).toBe(
      `${list}\n\nMiddle.\n\nLast.\n\nIndented.\n`
    );
  });

  it("keeps a block apart from lines that touch where it lands", () => {
    const text = "# Title\nIntro.\n\nLast.\n";
    const ranges = blocksOf(text);
    const [, intro, last] = ranges;

    expect(written(text, moveOps(text, ranges, last, intro))).toBe(
      "# Title\n\nLast.\n\nIntro.\n"
    );
  });

  it("uses the line endings of the file", () => {
    const text = "One.\r\n\r\nTwo.\r\n\r\nThree.\r\n";
    const ranges = blocksOf(text);
    const [one, two, three] = ranges;

    expect(written(text, removeOps(text, two))).toBe("One.\r\n\r\nThree.\r\n");
    expect(written(text, moveOps(text, ranges, three, one))).toBe(
      "Three.\r\n\r\nOne.\r\n\r\nTwo.\r\n"
    );
  });

  it("leaves the wide spaces a paragraph starts with", () => {
    const text = "One.\n\n\u3000\u3000Two.\n";

    expect(written(text, removeOps(text, blocksOf(text)[0]))).toBe(
      "\u3000\u3000Two.\n"
    );
  });

  it("removes a span with the gap around it", () => {
    const remove = (text: string, start: number, end = start) => {
      const result = applyOps(text, removeOps(text, { end, start }));
      return result.ok ? result.source : result.reason;
    };

    expect(remove("A\n\n\n\nB", 3)).toBe("A\n\nB");
    expect(remove("\n\nB", 0)).toBe("B");
    expect(remove("A\n\n\n", 3)).toBe("A\n");
    expect(removeOps("A\n\nB", { end: 3, start: 3 })).toEqual([]);
    expect(remove("A\n\nMiddle.\n\nB", 3, 10)).toBe("A\n\nB");
    expect(remove("Only.\n", 0, 5)).toBe("\n");
  });
});

describe("mapping ranges through ops", () => {
  it("follows blocks around a move and drops the moved one", () => {
    const ops = moveOps(source, blocks, blocks[4], blocks[1]);
    const moved = apply(ops);
    const text = (from: string, range: { start: number; end: number } | null) =>
      range && from.slice(range.start, range.end);

    expect(mapRange(ops, blocks[4])).toBeNull();

    for (const block of blocks.slice(0, 4)) {
      expect(text(moved, mapRange(ops, block))).toBe(text(source, block));
    }
  });

  it("grows an open run with its own edits", () => {
    const run = { end: blocks[1].end, start: blocks[1].start };
    const ops = [
      {
        end: run.end,
        expected: "First.",
        start: run.start,
        text: "First line.",
      },
    ];

    expect(mapSpan(ops, run)).toEqual({ end: run.end + 5, start: run.start });

    const empty = { end: blocks[1].end, start: blocks[1].end };

    expect(
      mapSpan(
        [
          {
            end: empty.start,
            expected: "",
            start: empty.start,
            text: "\n\nNew.",
          },
        ],
        empty
      )
    ).toEqual({ end: empty.start + 6, start: empty.start });
  });
});

describe("whitespace next to an edit", () => {
  it.each(["\u3000", "\u00A0"])(
    "separates a new paragraph from one starting with %j",
    (space) => {
      expect(spaceBelow(`# x\n${space}b`, 3)).toBe("\n");
    }
  );

  it.each(["\n", "\r\n"])("keeps the previous line's spaces (%j)", (eol) => {
    const gap = eol.repeat(2);
    const text = `a  ${gap}x${gap}b`;
    const start = text.indexOf("x");

    expect(applyOps(text, removeOps(text, { end: start + 1, start }))).toEqual({
      ok: true,
      source: `a  ${gap}b`,
    });
  });
});
