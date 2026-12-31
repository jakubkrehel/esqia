import { CONNECT_EVENT, RELOAD_EVENT, type Reload } from "../shared/events";
import { type Backend, openWithVite, sidecarBackend } from "./api";
import { PageRefresh } from "./page-refresh";
import { pageHasBlocks, watchBlocks } from "./watch-blocks";

interface Hot {
  on: (event: string, listener: (reload: Reload) => void) => void;
  send: (event: string) => void;
}

export interface Address {
  root: string;
  token: string;
  url: string;
}

export function start(
  { root, token, url }: Address,
  hot?: Hot,
  refresh = new PageRefresh()
) {
  const backend = remembering(
    refresh,
    sidecarBackend(url, token, openWithVite(root))
  );
  hot?.on(RELOAD_EVENT, ({ code }) => {
    void refresh.request(code);
  });
  hot?.send(CONNECT_EVENT);
  addEventListener("pageshow", ({ persisted }) => {
    if (persisted && pageHasBlocks()) {
      refresh.restored();
    }
  });

  let unmount: (() => void) | undefined;
  const load = async () => {
    unmount?.();
    unmount = undefined;
    if (!pageHasBlocks()) {
      unmount = watchBlocks(load);
      return;
    }
    const { mount } = await import("./mount");
    unmount ??= mount({ backend });
  };
  let next: Document;
  document.addEventListener("astro:before-preparation", () =>
    refresh.navigating()
  );
  document.addEventListener(
    "astro:before-swap",
    (event) => {
      const { newDocument } = event as Event & { newDocument: Document };
      next = newDocument.cloneNode(true) as Document;
    },
    { capture: true }
  );
  document.addEventListener("astro:after-swap", () => {
    refresh.navigated(next);
    void load();
  });
  void load();
}

function remembering(refresh: PageRefresh, backend: Backend): Backend {
  const whenReady =
    <Args extends unknown[], Result>(
      call: (...args: Args) => Promise<Result>
    ) =>
    async (...args: Args) => {
      await refresh.readyToSave();
      return call(...args);
    };
  return {
    ...backend,
    edit: whenReady(backend.edit),
    redo: whenReady(backend.redo),
    refresh: () => {
      void refresh.request();
    },
    revert: whenReady(backend.revert),
    source: (file) => {
      void refresh.prepare();
      return backend.source(file);
    },
    undo: whenReady(backend.undo),
  };
}
