import {
  BLOCK_SELECTOR,
  EDITOR_SELECTOR,
  PREVIEW,
  SAMPLES,
  WRAPPER,
} from "../shared/wrapper";

type Matches = Map<Node, ChildNode>;
type Key = (node: Node) => string;

const OWN = `${EDITOR_SELECTOR}, [${PREVIEW}]`;
const STAMPS = Object.values(WRAPPER);
const SOURCES = / data-astro-source-(?:file|loc)="[^"]*"/g;
const MOVING_STAMPS = / data-esqia-(?:end|line|start|v)="[^"]*"/g;

export function matchShown(live: Element, server: Element): Matches {
  const shown = [...live.childNodes].filter(
    (node) => !(node instanceof Element && node.matches(OWN))
  );
  return matchNodes(shown, [...server.childNodes], htmlOf, true);
}

export function matchServer(before: Element, after: Element): Matches {
  return matchNodes(
    [...before.childNodes],
    [...after.childNodes],
    contentOf,
    false
  );
}

function matchNodes(
  from: ChildNode[],
  to: ChildNode[],
  sameBy: Key,
  onlySure: boolean
): Matches {
  const matches: Matches = new Map();
  for (let last = -1; ; last--) {
    const a = from.at(last);
    const b = to.at(last);
    if (!(a && b && sameBy(a) === sameBy(b))) {
      break;
    }
    matches.set(b, a);
  }

  const pairUp = (keyOf: Key, sameCount: boolean) => {
    const matched = new Set(matches.values());
    const left = groupBy(
      from.filter((node) => !matched.has(node)),
      keyOf
    );
    const wanted = groupBy(
      to.filter((node) => !matches.has(node)),
      keyOf
    );
    for (const [key, nodes] of wanted) {
      const found = left.get(key) ?? [];
      if (sameCount && found.length !== nodes.length) {
        continue;
      }
      for (const node of nodes) {
        const match = found.shift();
        if (match) {
          matches.set(node, match);
        }
      }
    }
  };
  pairUp(sameBy, false);
  pairUp(closeKindOf, true);
  pairUp(kindOf, onlySure);
  return matches;
}

function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) {
      group.push(item);
    } else {
      groups.set(key, [item]);
    }
  }
  return groups;
}

export function contentOf(node: Node): string {
  return htmlOf(node).replace(MOVING_STAMPS, "");
}

function htmlOf(node: Node): string {
  return node instanceof Element
    ? node.outerHTML.replace(SOURCES, "")
    : `${node.nodeName} ${node.nodeValue}`;
}

function closeKindOf(node: Node): string {
  if (!(node instanceof Element)) {
    return kindOf(node);
  }
  const holdsBlocks = node.querySelector(BLOCK_SELECTOR) !== null;
  return [kindOf(node), node.id, holdsBlocks].join(" ");
}

function kindOf(node: Node): string {
  return node instanceof Element
    ? [
        node.localName,
        node.getAttribute(WRAPPER.type),
        node.hasAttribute(SAMPLES),
      ].join(" ")
    : [
        node.nodeName,
        node.previousSibling?.nodeName,
        node.nextSibling?.nodeName,
      ].join(" ");
}

export function stampsIn(page: Document): string {
  return [...page.querySelectorAll(BLOCK_SELECTOR)]
    .map((el) => STAMPS.map((name) => el.getAttribute(name)).join(" "))
    .join("\n");
}
