import { CONNECT_EVENT, RELOAD_EVENT } from "../shared/events";
import { type Backend, openWithVite, sidecarBackend } from "./api";
import { PageRefresh } from "./page-refresh";
import { pageHasBlocks } from "./watch-blocks";

interface Hot {
  on: (event: string, listener: () => void) => void;
  send: (event: string) => void;
}

export function start(address: { token: string; url: string }, hot?: Hot) {
  const refresh = new PageRefresh();
  const backend = recording(
    sidecarBackend(address.url, address.token, openWithVite),
    (hash) => refresh.wrote(hash)
  );
  hot?.on(RELOAD_EVENT, () => refresh.request());
  hot?.send(CONNECT_EVENT);

  let unmount: (() => void) | undefined;
  const load = async () => {
    unmount?.();
    unmount = undefined;
    if (pageHasBlocks()) {
      const { mount } = await import("./mount");
      unmount = mount({ backend });
    }
  };
  document.addEventListener("astro:after-swap", load);
  void load();
}

function recording(backend: Backend, wrote: (hash: string) => void): Backend {
  const record = async <T extends { hash: string }>(result: Promise<T>) => {
    const settled = await result;
    wrote(settled.hash);
    return settled;
  };
  return {
    ...backend,
    edit: (...args) => record(backend.edit(...args)),
    redo: (file) => record(backend.redo(file)),
    undo: (file) => record(backend.undo(file)),
  };
}
