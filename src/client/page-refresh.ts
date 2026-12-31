import {
  BLOCK_SELECTOR,
  EDITOR_SELECTOR,
  SAMPLES,
  WRAPPER,
} from "../shared/wrapper";
import { patchPage } from "./patch-page";

const SCRIPTS =
  'script:not([type]), script[type="module"], script[type$="javascript"]';
const STYLES = 'link[rel="stylesheet"], style[data-vite-dev-id]';
const COMPONENTS = `[${WRAPPER.type}="block"]:not(:has(> :is(astro-island, blockquote, hr, ol, table, ul)))`;
const BEFORE_BLOCK = `:has(+ :is(br, ${BLOCK_SELECTOR}, [${SAMPLES}]))`;
const ERROR_OVERLAY = "vite-error-overlay";
const QUIET_FOR = 300;
const LEAVES_WITHIN = 10_000;

interface Browser {
  load: (url: string) => Promise<Document | null>;
  reload: () => void;
}

const browser: Browser = {
  load: loadPage,
  reload: () => location.reload(),
};

export class PageRefresh {
  private readonly browser: Browser;
  private readonly leaving = new Promise<void>((resolve) => {
    addEventListener("beforeunload", () => {
      this.leftAt = Date.now();
      resolve();
    });
  });
  private shown?: Promise<Document | null>;
  private url = location.href;
  private changed = false;
  private outdated = false;
  private refreshing = false;
  private again = false;
  private reloading = false;
  private leftAt = Number.NEGATIVE_INFINITY;

  constructor(host = browser) {
    this.browser = host;
  }

  prepare(): Promise<Document | null> {
    if (!this.shown) {
      this.url = location.href;
      this.shown = this.browser.load(this.url);
    }
    return this.shown;
  }

  readyToSave(): Promise<unknown> {
    return Promise.race([this.prepare(), this.leaving]);
  }

  navigating() {
    this.leftAt = Date.now();
    this.changed = false;
  }

  navigated(page: Document) {
    this.leftAt = Number.NEGATIVE_INFINITY;
    this.url = location.href;
    this.shown &&= Promise.resolve(page);
    if (this.changed) {
      void this.request();
    }
  }

  restored() {
    this.leftAt = Number.NEGATIVE_INFINITY;
    void this.request(true);
  }

  async request(codeChanged = false) {
    this.changed = true;
    this.outdated ||= codeChanged;
    if (this.refreshing) {
      this.again = true;
      return;
    }
    this.refreshing = true;
    try {
      do {
        this.again = false;
        await this.refresh();
      } while (this.again);
    } finally {
      this.refreshing = false;
    }
    if (this.outdated && !this.reloading) {
      await this.reload();
    }
  }

  private async refresh() {
    const { shown } = this;
    const before = await shown;
    const after = before && (await this.browser.load(this.url));
    if (shown !== this.shown) {
      return;
    }
    if (!after) {
      this.outdated ||= !(before && isEditing());
      return;
    }
    this.shown = Promise.resolve(after);
    const patched = patchPage(before, after);
    this.outdated ||= !patched || needsLoading(before, after);
    document.querySelector(ERROR_OVERLAY)?.remove();
  }

  private async reload() {
    this.reloading = true;
    while (this.isBusy()) {
      await pause();
      if (!this.isBusy()) {
        await pause();
      }
    }
    this.reloading = false;
    this.browser.reload();
  }

  private isBusy(): boolean {
    return (
      isEditing() ||
      document.querySelector(":active") !== null ||
      Date.now() - this.leftAt < LEAVES_WITHIN
    );
  }
}

function pause(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, QUIET_FOR);
  });
}

export async function loadPage(url: string): Promise<Document | null> {
  try {
    const response = await fetch(url, { cache: "reload" });
    return response.status < 500
      ? new DOMParser().parseFromString(await response.text(), "text/html")
      : null;
  } catch {
    return null;
  }
}

function isEditing(): boolean {
  return document.querySelector(EDITOR_SELECTOR) !== null;
}

function needsLoading(before: Document, after: Document): boolean {
  const loaded = new Set(assetsOf(before));
  const count = (page: Document) =>
    [...page.querySelectorAll(COMPONENTS)].filter(
      (el) => el.hasChildNodes() || !el.matches(BEFORE_BLOCK)
    ).length;
  return (
    count(after) > count(before) ||
    assetsOf(after).some((asset) => !loaded.has(asset))
  );
}

function assetsOf(page: Document): string[] {
  return [
    ...[...page.querySelectorAll(SCRIPTS)].map((el) => el.outerHTML),
    ...[...page.querySelectorAll<HTMLElement>(STYLES)].map(
      (el) => el.dataset.viteDevId ?? el.outerHTML
    ),
  ];
}
