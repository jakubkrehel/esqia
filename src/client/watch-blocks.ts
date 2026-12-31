import { BLOCK_SELECTOR, LIVE_SELECTOR, WRAPPER } from "../shared/wrapper";

export function pageHasBlocks(): boolean {
  return document.querySelector(LIVE_SELECTOR) !== null;
}

function containsBlock(nodes: NodeList) {
  for (const node of nodes) {
    if (
      node instanceof Element &&
      (node.matches(BLOCK_SELECTOR) || node.querySelector(BLOCK_SELECTOR))
    ) {
      return true;
    }
  }
  return false;
}

export function watchBlocks(onChange: () => void): () => void {
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (
        record.type === "attributes" ||
        containsBlock(record.addedNodes) ||
        containsBlock(record.removedNodes)
      ) {
        onChange();
        return;
      }
    }
  });
  observer.observe(document.documentElement, {
    attributeFilter: [
      WRAPPER.version,
      WRAPPER.start,
      WRAPPER.file,
      WRAPPER.removed,
    ],
    attributes: true,
    childList: true,
    subtree: true,
  });
  return () => observer.disconnect();
}
