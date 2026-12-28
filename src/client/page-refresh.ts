import { BLOCK_SELECTOR, WRAPPER } from "../shared/wrapper";

const EDITOR = ".esqia-editor";
const STAMPS = Object.values(WRAPPER);

export class PageRefresh {
  private readonly written = new Set<string>();
  private running = false;
  private again = false;

  wrote(hash: string) {
    this.written.add(hash);
  }

  async request() {
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    try {
      do {
        this.again = false;
        if (!(await this.refresh())) {
          location.reload();
          return;
        }
      } while (this.again);
    } finally {
      this.running = false;
    }
  }

  private async refresh(): Promise<boolean> {
    const response = await fetch(location.href, { cache: "no-store" });
    if (!response.ok) {
      return false;
    }
    const next = new DOMParser().parseFromString(
      await response.text(),
      "text/html"
    );
    const version = next
      .querySelector(BLOCK_SELECTOR)
      ?.getAttribute(WRAPPER.version);
    const ours =
      document.querySelector(EDITOR) !== null ||
      (version && this.written.has(version));
    return Boolean(ours) && swapBlocks(document, next);
  }
}

export function swapBlocks(page: Document, next: Document): boolean {
  const from = blockContainer(page);
  const to = blockContainer(next);
  if (!(from && to)) {
    return false;
  }

  const current = [...from.childNodes].filter((node) => !isEditor(node));
  const reusable = new Map<string, ChildNode[]>();
  for (const node of current) {
    const key = contentKey(node);
    reusable.set(key, [...(reusable.get(key) ?? []), node]);
  }
  const children = [...to.childNodes].map((node) => {
    const kept = reusable.get(contentKey(node))?.shift();
    if (!kept) {
      return page.importNode(node, true);
    }
    copyStamps(node, kept);
    return kept;
  });

  const kept = new Set<Node>(children);
  const stale = current.filter((node) => !kept.has(node));
  if (stale.some((n) => n instanceof Element && n.querySelector(EDITOR))) {
    return false;
  }

  for (const node of stale) {
    node.remove();
  }
  let place = skipEditor(from.firstChild);
  for (const child of children) {
    if (child === place) {
      place = skipEditor(child.nextSibling);
    } else if (place) {
      place.before(child);
    } else {
      from.append(child);
    }
  }
  return true;
}

function isEditor(node: Node): boolean {
  return node instanceof Element && node.matches(EDITOR);
}

function skipEditor(from: ChildNode | null): ChildNode | null {
  let node = from;
  while (node && isEditor(node)) {
    node = node.nextSibling;
  }
  return node;
}

function blockContainer(page: Document): Element | null {
  const blocks = [...page.querySelectorAll(BLOCK_SELECTOR)];
  let container = blocks[0]?.parentElement ?? null;
  while (container && !blocks.every((block) => container?.contains(block))) {
    container = container.parentElement;
  }
  return container;
}

function contentKey(node: Node): string {
  if (!(node instanceof Element)) {
    return `${node.nodeType}:${node.nodeValue}`;
  }
  return node.matches(BLOCK_SELECTOR)
    ? `${node.getAttribute(WRAPPER.type)}:${node.innerHTML}`
    : node.outerHTML;
}

function copyStamps(from: Node, to: Node) {
  if (from instanceof Element && to instanceof Element) {
    for (const name of STAMPS) {
      const value = from.getAttribute(name);
      if (value !== null) {
        to.setAttribute(name, value);
      }
    }
  }
}
