import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ClientConfig } from "../shared/config";
import { BlockControls } from "./block-controls";
import { Bubble } from "./bubble";
import { slashItems } from "./commands";
import { CORNERS } from "./corner-drag";
import type { EditingHost } from "./page";
import { usePageClicks } from "./page-clicks";
import type { Run } from "./run";
import { type Draft, INITIAL_SESSION, Session } from "./session";
import { Slash } from "./slash";
import { OUTLINE_COLORS, Toolbar } from "./toolbar";
import { pageHasBlocks, watchBlocks } from "./watch-blocks";

const MODES = ["read", "edit"] as const;
type Mode = (typeof MODES)[number];

const MODE_KEY = "esqia:mode";
const OUTLINE_KEY = "esqia:outline";
const CORNER_KEY = "esqia:corner";
const OUTLINES: string[] = OUTLINE_COLORS.map((color) => color.value);
const unsubscribed = () => () => undefined;
const noSlash = () => null;

function readStored<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T
): T {
  try {
    const saved = localStorage.getItem(key);
    return allowed.find((value) => value === saved) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn("esqia: Could not save preference", key, error);
  }
}

function useStored<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T
) {
  const [value, setValue] = useState(() => readStored(key, allowed, fallback));
  useEffect(() => {
    writeStored(key, value);
  }, [key, value]);
  return [value, setValue] as const;
}

export function Chrome({
  editingHost,
  host,
  inline,
}: {
  editingHost: EditingHost;
  host: HTMLElement;
  inline: boolean;
}) {
  const [mode, setMode] = useStored(MODE_KEY, MODES, "read");
  const [outline, setOutline] = useStored(
    OUTLINE_KEY,
    OUTLINES,
    OUTLINE_COLORS[0].value
  );
  const [stored, setCorner] = useStored(CORNER_KEY, CORNERS, "top-left");
  const corner = inline ? "bottom-left" : stored;
  const [session] = useState(() => new Session(editingHost));
  const [page, setPage] = useState<HTMLDivElement | null>(null);
  const {
    canRevert,
    config,
    drafts,
    notice,
    redoable,
    run,
    undoable,
    writing,
  } = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    () => INITIAL_SESSION
  );
  const hasBlocks = useSyncExternalStore(
    watchBlocks,
    pageHasBlocks,
    () => false
  );
  const saving = useSyncExternalStore(
    run?.subscribe ?? unsubscribed,
    run?.getSnapshot ?? (() => false),
    () => false
  );

  useEffect(() => {
    session.load();
    return () => {
      void session.close();
    };
  }, [session]);

  useEffect(() => {
    document.documentElement.dataset.esqiaMode = mode;
    session.setEditable(mode === "edit");
    return () => {
      delete document.documentElement.dataset.esqiaMode;
    };
  }, [mode, session]);

  useEffect(() => {
    host.style.setProperty("--outline", outline);
    document.documentElement.style.setProperty("--esqia-outline", outline);
    return () => {
      document.documentElement.style.removeProperty("--esqia-outline");
    };
  }, [outline, host]);

  const onUndo = session.supportsHistory ? () => session.undo() : undefined;
  const onRedo = session.supportsHistory ? () => session.redo() : undefined;
  useShortcuts({
    editing: mode === "edit",
    hasRun: () => session.getSnapshot().run?.isClosing === false,
    onClose: () => {
      void session.close();
    },
    onLeave: () => setMode("read"),
    onRedo,
    onToggle: () => setMode(toggled),
    onUndo,
  });
  usePageClicks(host, session, mode === "edit");

  const [draft] = drafts;
  if (!config || !(hasBlocks || draft)) {
    return null;
  }

  const editing = mode === "edit";
  const busy = saving || writing;
  const toolbar = (
    <Toolbar
      busy={busy}
      canRevert={canRevert}
      corner={corner}
      editing={editing}
      inline={inline}
      onCorner={setCorner}
      onOpen={session.canOpen ? () => session.openInEditor() : undefined}
      onOutline={setOutline}
      onRedo={onRedo}
      onRevert={() => session.revert()}
      onToggle={() => setMode(toggled)}
      onUndo={onUndo}
      outline={outline}
      redoable={redoable}
      undoable={undoable}
    />
  );

  return (
    <>
      <div className="page" ref={setPage}>
        {editing && (
          <BlockControls
            canOpen={session.canOpen}
            host={host}
            inserts={slashItems(config, "")}
            onDelete={(block) => session.removeBlock(block)}
            onInsert={(block, item) =>
              session.insertAfter(block, item.insert ?? item.apply)
            }
            onMove={(block, target) => session.moveBlock(block, target)}
            pageOrigin={() =>
              page?.getBoundingClientRect() ?? { left: 0, top: 0 }
            }
          />
        )}
        {run && <RunMenu config={config} key={run.id} run={run} />}
      </div>
      <div className="layer">
        {!inline && toolbar}
        {(notice || draft) && (
          <div className="notice" data-corner={corner}>
            <div role="status">{notice}</div>
            {draft && (
              <DraftRecovery
                draft={draft}
                onDismiss={() => session.dismissDraft(draft)}
              />
            )}
          </div>
        )}
      </div>
      {inline && toolbar}
    </>
  );
}

function DraftRecovery({
  draft,
  onDismiss,
}: {
  draft: Draft;
  onDismiss: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draft.text);
      onDismiss();
    } catch {
      field.current?.focus();
      field.current?.select();
    }
  };

  return (
    <div className="draft">
      <label>
        Unsaved draft <span>{draft.file}</span>
        <textarea readOnly ref={field} rows={3} value={draft.text} />
      </label>
      <div>
        <button className="action" onClick={onDismiss} type="button">
          Discard
        </button>
        <button className="action" onClick={copy} type="button">
          Copy draft
        </button>
      </div>
    </div>
  );
}

function RunMenu({ config, run }: { config: ClientConfig; run: Run }) {
  const slash = useSyncExternalStore(
    run.slash.subscribe,
    run.slash.getSnapshot,
    noSlash
  );
  return slash ? (
    <Slash run={run} slash={slash} />
  ) : (
    <Bubble config={config} run={run} />
  );
}

const toggled = (mode: Mode): Mode => (mode === "edit" ? "read" : "edit");

function useShortcuts(options: {
  editing: boolean;
  hasRun: () => boolean;
  onClose: () => void;
  onLeave: () => void;
  onRedo?: () => void;
  onToggle: () => void;
  onUndo?: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key?.toLowerCase();
      if (mod && event.altKey && event.code === "KeyE") {
        event.preventDefault();
        options.onToggle();
        return;
      }
      if (
        event.key === "Escape" &&
        options.editing &&
        !(event.defaultPrevented || isTyping())
      ) {
        if (options.hasRun()) {
          options.onClose();
        } else {
          options.onLeave();
        }
        return;
      }
      const step = event.shiftKey ? options.onRedo : options.onUndo;
      if (
        !(options.editing && mod && step) ||
        key !== "z" ||
        options.hasRun() ||
        isTyping()
      ) {
        return;
      }
      event.preventDefault();
      step();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
}

function isTyping() {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return (
    active instanceof HTMLElement &&
    (active.isContentEditable ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))
  );
}
