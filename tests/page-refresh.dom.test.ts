import { beforeEach, expect, test } from "vitest";
import { fileBlocks } from "../src/client/blocks";
import { swapBlocks } from "../src/client/page-refresh";

const file = "post.md";
const block = (version: string, start: number, text: string) =>
  `<div data-esqia-file="${file}" data-esqia-v="${version}" data-esqia-start="${start}" data-esqia-end="${start + 1}" data-esqia-type="paragraph"><p>${text}</p></div>`;
const page = (...blocks: string[]) =>
  new DOMParser().parseFromString(
    `<html><body><main>${blocks.join("")}</main></body></html>`,
    "text/html"
  );
const shown = () => fileBlocks(file).map(({ el }) => el.textContent);

beforeEach(() => {
  document.body.innerHTML = `<main>${block("a", 0, "One")}${block("a", 5, "Two")}</main>`;
});

test("replaces what changed and keeps the rest", () => {
  const [one] = fileBlocks(file);

  expect(
    swapBlocks(
      document,
      page(block("b", 0, "One"), block("b", 5, "New"), block("b", 9, "Two"))
    )
  ).toBe(true);

  expect(shown()).toEqual(["One", "New", "Two"]);

  const after = fileBlocks(file);

  expect(after[0]?.el).toBe(one?.el);
  expect(after.map(({ version }) => version)).toEqual(["b", "b", "b"]);
});

test("reorders and removes blocks", () => {
  swapBlocks(document, page(block("b", 0, "Two"), block("b", 5, "One")));

  expect(shown()).toEqual(["Two", "One"]);

  swapBlocks(document, page(block("c", 0, "One")));

  expect(shown()).toEqual(["One"]);
});

test("keeps the order when a block moves up", () => {
  const texts = ["A", "B", "C", "D"];
  const render = (version: string, order: string[]) =>
    page(...order.map((text, index) => block(version, index * 5, text)));
  swapBlocks(document, render("b", texts));
  swapBlocks(document, render("c", ["C", "A", "B", "D"]));

  expect(shown()).toEqual(["C", "A", "B", "D"]);

  swapBlocks(document, render("d", ["A", "C", "D", "B"]));

  expect([...document.querySelectorAll("p")].map((p) => p.textContent)).toEqual(
    ["A", "C", "D", "B"]
  );
});

test("leaves the open editor in place", () => {
  const editor = document.createElement("div");
  editor.className = "esqia-editor";
  document.querySelector("main")?.prepend(editor);

  swapBlocks(document, page(block("b", 0, "Edited"), block("b", 7, "Two")));

  expect(document.querySelector("main")?.firstChild).toBe(editor);
  expect(shown()).toEqual(["Edited", "Two"]);
});

test("asks for a reload when an update would drop the editor", () => {
  document
    .querySelector("main")
    ?.insertAdjacentHTML(
      "beforeend",
      '<section><div class="esqia-editor"></div></section>'
    );

  expect(swapBlocks(document, page(block("b", 0, "One")))).toBe(false);
});
