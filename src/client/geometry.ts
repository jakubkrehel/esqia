import {
  BLOCK_SELECTOR,
  EDITOR_SELECTOR,
  SAMPLES,
  WRAPPER,
} from "../shared/wrapper";
import {
  type Block,
  blockAt,
  isHidden,
  pageWrappers,
  readBlock,
} from "./blocks";

export interface Rect {
  height: number;
  left: number;
  top: number;
  width: number;
}

export interface Geometry {
  handleTop: number;
  radius: number;
  rect: Rect;
}
export const PAD = 4;
export const HANDLE = 28;
const HANDLE_GAP = 10;
const HIT_SLOP = { bottom: 4, left: 64, right: 16, top: 4 };
const DROP_LINE = 2;
const DROP_EDGE_GAP = 6;
const FIRST_LINE_REACH = 64;
const SCROLL_EDGE = 80;
const SCROLL_SPEED = 18;
const TAG_HEIGHT = 24;
const TAG_GAP = 8;
const PAGE_CONTENT_ENDS = `${BLOCK_SELECTOR}, ${EDITOR_SELECTOR}, [${SAMPLES}]`;

export function hitTest(x: number, y: number): Block | null {
  const target = document.elementFromPoint(x, y);
  const direct = target && blockAt(target);
  if (direct) {
    return direct;
  }
  let best: { block: Block; area: number } | null = null;
  for (const el of pageWrappers()) {
    const rect = blockRect(el);
    if (!rect) {
      continue;
    }
    if (
      y < rect.top - HIT_SLOP.top ||
      y > rect.bottom + HIT_SLOP.bottom ||
      x < rect.left - HIT_SLOP.left ||
      x > rect.right + HIT_SLOP.right
    ) {
      continue;
    }
    const area = rect.width * rect.height;
    if (!best || area < best.area) {
      best = { area, block: readBlock(el) };
    }
  }
  return best?.block ?? null;
}

export function dropTarget(
  block: Block,
  y: number,
  siblings: Block[]
): { line: Rect | null; target: Block | null } {
  const own = blockRect(block.el);
  const left = own?.left ?? 0;
  const width = own?.width ?? 0;
  let previousBottom: number | null = null;
  let closing: Block | null = null;

  for (const sibling of siblings) {
    const rect = blockRect(sibling.el) ?? htmlRect(sibling.el);
    if (!rect) {
      closing = isHidden(sibling.el) ? null : (closing ?? sibling);
      continue;
    }
    if (y < rect.top + rect.height / 2) {
      const top =
        previousBottom === null
          ? rect.top - DROP_EDGE_GAP
          : (previousBottom + rect.top - DROP_LINE) / 2;
      return { line: { height: DROP_LINE, left, top, width }, target: sibling };
    }
    previousBottom = rect.bottom;
    closing = null;
  }
  return {
    line:
      previousBottom === null
        ? null
        : {
            height: DROP_LINE,
            left,
            top: previousBottom + DROP_EDGE_GAP,
            width,
          },
    target: closing,
  };
}

export function edgeScroll(y: number): number {
  const speed = (distance: number) =>
    Math.ceil(SCROLL_SPEED * (1 - Math.max(distance, 0) / SCROLL_EDGE));
  const fromBottom = window.innerHeight - y;
  if (y < SCROLL_EDGE) {
    return -speed(y);
  }
  return fromBottom < SCROLL_EDGE ? speed(fromBottom) : 0;
}

export function measureBlock(block: Block): Geometry | null {
  const rect = blockRect(block.el);
  if (!rect) {
    return null;
  }
  const radius = outerRadius(block.el, rect);
  const line = firstLineRect(block.el);

  let center = rect.top + HANDLE / 2;
  if (line && line.top - rect.top < FIRST_LINE_REACH) {
    center = line.top + line.height / 2;
  } else if (!line && rect.height < FIRST_LINE_REACH) {
    center = rect.top + rect.height / 2;
  }
  return { handleTop: center - HANDLE / 2, radius, rect: toRect(rect) };
}

function outerRadius(el: HTMLElement, rect: DOMRect): number {
  let node = el.firstElementChild;
  while (node) {
    const radius = Number.parseFloat(
      getComputedStyle(node).borderTopLeftRadius
    );
    if (radius) {
      return radius;
    }
    node = [...node.children].find((child) => fills(child, rect)) ?? null;
  }
  return 0;
}

function fills(el: Element, rect: DOMRect): boolean {
  const own = el.getBoundingClientRect();
  return (
    Math.abs(own.top - rect.top) < 1 &&
    Math.abs(own.left - rect.left) < 1 &&
    Math.abs(own.width - rect.width) < 1 &&
    Math.abs(own.height - rect.height) < 1
  );
}

function firstLineRect(el: HTMLElement): DOMRect | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.textContent?.trim()
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP,
  });
  const text = walker.nextNode();
  if (!text?.textContent) {
    return null;
  }
  const start = text.textContent.search(/\S/);
  const range = document.createRange();
  range.setStart(text, start);
  range.setEnd(text, start + 1);
  return range.getClientRects()[0] ?? null;
}

function lastLineRect(el: HTMLElement): DOMRect | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let text: Node | null = null;
  while (walker.nextNode()) {
    if (walker.currentNode.textContent?.trim()) {
      text = walker.currentNode;
    }
  }
  if (!text?.textContent) {
    return null;
  }
  const end = text.textContent.trimEnd().length;
  const range = document.createRange();
  range.setStart(text, end - 1);
  range.setEnd(text, end);
  return range.getClientRects()[0] ?? null;
}

export function edgePoint(
  el: HTMLElement,
  direction: -1 | 1,
  x: number
): { x: number; y: number } | undefined {
  const line = direction > 0 ? firstLineRect(el) : lastLineRect(el);
  const bounds = blockRect(el);
  if (!(line && bounds)) {
    return;
  }
  return {
    x: Math.min(Math.max(x, bounds.left + 1), bounds.right - 1),
    y: line.top + line.height / 2,
  };
}

export function gutterPosition(geometry: Geometry) {
  return {
    left: geometry.rect.left - PAD - HANDLE_GAP,
    top: geometry.handleTop,
    transform: "translateX(-100%)",
  };
}

export function tagPosition(geometry: Geometry) {
  return {
    left: geometry.rect.left - PAD,
    top: Math.max(TAG_GAP, geometry.rect.top - PAD - TAG_GAP - TAG_HEIGHT),
  };
}

function toRect(rect: DOMRect): Rect {
  return {
    height: rect.height,
    left: rect.left,
    top: rect.top,
    width: rect.width,
  };
}

export function onPage<T extends { left: number; top: number }>(
  position: T,
  origin: { left: number; top: number }
): T {
  return {
    ...position,
    left: position.left - origin.left,
    top: position.top - origin.top,
  };
}

export function blockRect(el: HTMLElement): DOMRect | null {
  if (isHidden(el)) {
    return null;
  }
  const range = document.createRange();
  range.selectNodeContents(el);
  const rect = range.getBoundingClientRect();
  if (el.getAttribute(WRAPPER.type) === "spacer") {
    return spacerRect(el, rect);
  }
  return rect.width === 0 && rect.height === 0 ? null : rect;
}

function htmlRect(marker: HTMLElement): DOMRect | null {
  let end = marker.nextElementSibling;
  while (end && !end.matches(PAGE_CONTENT_ENDS)) {
    end = end.nextElementSibling;
  }
  const last = end ? end.previousSibling : marker.parentNode?.lastChild;
  if (!last || isHidden(marker)) {
    return null;
  }
  const range = document.createRange();
  range.setStartAfter(marker);
  range.setEndAfter(last);
  const rect = range.getBoundingClientRect();
  return rect.width === 0 && rect.height === 0 ? null : rect;
}

function spacerRect(el: HTMLElement, line: DOMRect): DOMRect | null {
  const column = el.parentElement;
  if (!column || line.height === 0) {
    return null;
  }
  const bounds = column.getBoundingClientRect();
  const style = getComputedStyle(column);
  const left = bounds.left + Number.parseFloat(style.paddingLeft);
  const right = bounds.right - Number.parseFloat(style.paddingRight);
  return new DOMRect(left, line.top, right - left, line.height);
}

export function firstVisibleBlock(): Block | null {
  for (const el of pageWrappers()) {
    const rect = blockRect(el);
    if (rect && rect.bottom > 0) {
      return readBlock(el);
    }
  }
  return null;
}
