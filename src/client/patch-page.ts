import { BLOCK_SELECTOR, EDITOR_SELECTOR } from "../shared/wrapper";
import { contentOf, matchServer, matchShown, stampsIn } from "./match-nodes";

const ISLAND = "astro-island";
const RENDER_TIME = "server-render-time";
const IGNORED = "noscript, script[data-island-id]";

export function patchPage(before: Document, after: Document): boolean {
  normalize(before);
  normalize(after);
  const current = stampsIn(document) === stampsIn(before);
  const islands = document.querySelectorAll(ISLAND);
  if (before.title !== after.title) {
    document.title = after.title;
  }
  patchAttributes(
    document.documentElement,
    before.documentElement,
    after.documentElement
  );
  const patched = patchElement(document.body, before.body, after.body);
  for (const island of islands) {
    if (!island.isConnected) {
      island.dispatchEvent(new CustomEvent("astro:unmount"));
    }
  }
  return patched && current && stampsIn(document) === stampsIn(after);
}

function normalize(page: Document) {
  for (const island of page.querySelectorAll(`${ISLAND}[${RENDER_TIME}]`)) {
    island.removeAttribute(RENDER_TIME);
  }
  for (const ignored of page.querySelectorAll(IGNORED)) {
    ignored.remove();
  }
}

function patchElement(live: Element, before: Element, after: Element): boolean {
  if (before.outerHTML === after.outerHTML) {
    return true;
  }
  if (changesWhole(live)) {
    live.replaceWith(document.importNode(after, true));
    return true;
  }
  patchAttributes(live, before, after);
  if (
    before.innerHTML === after.innerHTML ||
    patchChildren(live, before, after)
  ) {
    return before.getAttribute("props") === after.getAttribute("props");
  }
  if (live.matches(BLOCK_SELECTOR) && !live.querySelector(EDITOR_SELECTOR)) {
    live.replaceChildren(...document.importNode(after, true).childNodes);
  }
  return false;
}

function changesWhole(live: Element): boolean {
  return (
    live.localName === "template" ||
    (live.localName === ISLAND &&
      !live.querySelector(`${BLOCK_SELECTOR}, ${EDITOR_SELECTOR}`))
  );
}

function patchAttributes(live: Element, before: Element, after: Element) {
  for (const { name } of [...before.attributes, ...after.attributes]) {
    const attribute = after.getAttributeNode(name);
    if (attribute?.value === before.getAttributeNode(name)?.value) {
      continue;
    }
    if (attribute) {
      live.setAttributeNode(attribute.cloneNode() as Attr);
    } else {
      live.removeAttribute(name);
    }
  }
}

function patchChildren(
  live: Element,
  before: Element,
  after: Element
): boolean {
  const shown = matchShown(live, before);
  const matches = matchServer(before, after);
  const stays = new Set(matches.values());
  const kept = new Set([...stays].map((node) => shown.get(node)));
  const order = [...before.childNodes].filter((node) => stays.has(node));
  const inOrder = [...after.childNodes]
    .flatMap((node) => matches.get(node) ?? [])
    .every((node, index) => node === order[index]);
  let complete = true;
  for (const old of before.childNodes) {
    const node = shown.get(old);
    if (stays.has(old)) {
      continue;
    }
    if (node && !holdsEditor(node)) {
      node.remove();
    } else {
      complete = false;
    }
  }

  let place = live.firstChild;
  let passed = false;
  let guessed = false;
  const insert = (node: Node) => {
    guessed ||= passed;
    if (place) {
      place.before(node);
    } else {
      live.append(node);
    }
  };
  for (const next of after.childNodes) {
    passed = false;
    while (place && !kept.has(place)) {
      passed = true;
      place = place.nextSibling;
    }
    const old = matches.get(next);
    const node = old && shown.get(old);
    if (!old) {
      insert(document.importNode(next, true));
    } else if (node) {
      if (inOrder || node === place || holdsEditor(node)) {
        place = node.nextSibling;
      } else {
        insert(node);
      }
      complete = patchNode(node, old, next) && complete;
    } else {
      complete &&= !guessed && contentOf(old) === contentOf(next);
    }
  }
  return complete;
}

function patchNode(live: Node, before: Node, after: Node): boolean {
  if (
    live instanceof Element &&
    before instanceof Element &&
    after instanceof Element
  ) {
    return patchElement(live, before, after);
  }
  if (before.nodeValue !== after.nodeValue) {
    live.nodeValue = after.nodeValue;
  }
  return true;
}

function holdsEditor(node: Node): boolean {
  return (
    node instanceof Element && node.querySelector(EDITOR_SELECTOR) !== null
  );
}
