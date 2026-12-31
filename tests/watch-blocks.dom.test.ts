import { describe, expect, it } from "vitest";
import { watchBlocks } from "../src/client/watch-blocks";

describe("watchBlocks", () => {
  it("notices the blocks of the next page after its body moves in", async () => {
    let unwatch = () => {};
    const noticed = new Promise<void>((resolve) => {
      unwatch = watchBlocks(resolve);
    });
    const next = document.createElement("body");
    next.innerHTML = '<div data-esqia-file="post.md"></div>';
    document.body.replaceWith(next);

    await expect(noticed).resolves.toBeUndefined();

    unwatch();
  });
});
