import type { Editor } from "@tiptap/core";
import type { ClientConfig } from "../shared/config";
import type { Intent } from "../shared/ops";
import {
  type Backend,
  ConflictError,
  errorText,
  type HistoryState,
} from "./api";
import {
  type Block,
  editableBeside,
  editableBlockAt,
  firstFile,
  moveIntent,
  removeIntent,
} from "./blocks";
import { textRangeIn } from "./caret";
import { EditSequence, type Settle } from "./edit-sequence";
import { FileEdits } from "./file-edits";
import { edgePoint, firstVisibleBlock } from "./geometry";
import {
  follow,
  type Located,
  OpeningLocator,
  type OpenTarget,
  pressed,
  type Selected,
} from "./opening";
import type { EditingHost, PageSync, Preview } from "./page";
import { Run } from "./run";
import { Store } from "./store";

export type { OpenTarget } from "./opening";

const PAGE_BEHIND =
  "The page is behind the file. Wait for it to refresh, then try again.";

const BLOCK_GONE = "The block left the page. Reopen it to keep going.";

const NOTICE_FOR = 6000;

export interface Draft {
  file: string;
  text: string;
}

export interface SessionSnapshot {
  canRevert: boolean;
  config: ClientConfig | null;
  drafts: Draft[];
  notice: string | null;
  redoable: boolean;
  run: Run | null;
  undoable: boolean;
  writing: boolean;
}

export const INITIAL_SESSION: SessionSnapshot = {
  canRevert: false,
  undoable: false,
  config: null,
  drafts: [],
  notice: null,
  redoable: false,
  run: null,
  writing: false,
};

function lineAt(source: string, offset: number) {
  return source.slice(0, offset).split("\n").length;
}

interface Asked {
  selected: Selected;
  target: OpenTarget;
}

function ask(target: OpenTarget): Asked {
  const { block } = target;
  return {
    selected: target.at === "run" ? textRangeIn(block.el, target.caret) : null,
    target: { ...target, block: pressed(block) },
  };
}

function files(count: number) {
  return `${count} ${count === 1 ? "file" : "files"}`;
}

export class Session extends Store<SessionSnapshot> {
  private readonly openings = new OpeningLocator();
  private readonly runs = new Set<Run>();
  private readonly sequence = new EditSequence((writing) =>
    this.update({ writing })
  );
  private changesRequest = 0;
  private editable = false;
  private lastFile: string | null = null;
  private undoFiles: string[] = [];
  private redoFiles: string[] = [];
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly backend: Backend;
  private readonly edits: FileEdits;
  private readonly sync: PageSync;

  constructor({ backend, sync }: EditingHost) {
    super(INITIAL_SESSION);
    this.backend = backend;
    this.sync = sync;
    this.edits = new FileEdits(backend, sync, this.receiveChanges);
  }

  get supportsHistory() {
    return this.sync.refreshes;
  }

  get canOpen() {
    return this.backend.open !== undefined;
  }

  load() {
    this.backend
      .config()
      .then((config) => this.update({ config }))
      .catch(() =>
        console.error(
          "esqia: Can't reach the esqia sidecar. Restart the dev server, or set `remote: true` in the esqia options if it runs on another device."
        )
      );
    this.refreshChanges();
  }

  private readonly receiveChanges = (changes?: HistoryState) => {
    if (!changes) {
      this.refreshChanges();
      return;
    }
    this.changesRequest++;
    this.undoFiles = changes.files;
    this.redoFiles = changes.redoFiles;
    const undoable = changes.edits > 0;
    const canRevert = changes.canRevert ?? undoable;
    const redoable = changes.redos > 0;
    if (
      this.snapshot.canRevert !== canRevert ||
      this.snapshot.undoable !== undoable ||
      this.snapshot.redoable !== redoable
    ) {
      this.update({ canRevert, undoable, redoable });
    }
  };

  private refreshChanges() {
    const request = ++this.changesRequest;
    this.backend
      .changes()
      .then((changes) => {
        if (request !== this.changesRequest) {
          return;
        }
        this.receiveChanges(changes);
      })
      .catch((error: unknown) =>
        console.warn("esqia: Could not refresh history", error)
      );
  }

  private readonly fail = (text: string) => {
    clearTimeout(this.noticeTimer);
    this.update({ notice: text });
    this.noticeTimer = setTimeout(
      () => this.update({ notice: null }),
      NOTICE_FOR
    );
  };

  dismissDraft(draft: Draft) {
    this.update({
      drafts: this.snapshot.drafts.filter((item) => item !== draft),
    });
  }

  setEditable(editable: boolean) {
    this.editable = editable;
    if (!editable) {
      void this.close();
    }
    for (const parked of this.runs) {
      if (parked.editor.isDestroyed) {
        this.runs.delete(parked);
      } else {
        parked.setEditable(editable);
      }
    }
  }

  close(): Promise<void> {
    this.sequence.supersede();
    return this.snapshot.run?.close().closed ?? Promise.resolve();
  }

  private readonly runClosed: Settle = async () => {
    await Promise.all([...this.runs].map((run) => run.close().closed));
    return true;
  };

  private readonly runSaved: Settle = async () => {
    await this.snapshot.run?.close().saved;
    return true;
  };

  open(target: OpenTarget): Promise<Run | undefined> {
    const asked = ask(target);
    return this.openWhen(this.runSaved, () => asked);
  }

  openAt(x: number, y: number): Promise<Run | undefined> {
    return this.openWhen(this.runClosed, () => {
      const under = document.elementFromPoint(x, y);
      const block = under && editableBlockAt(under);
      return block && ask({ at: "run", block, caret: { x, y } });
    });
  }

  private async openWhen(
    settle: Settle,
    resolve: () => Asked | null
  ): Promise<Run | undefined> {
    const { config } = this.snapshot;
    if (!(config && this.editable)) {
      return;
    }
    const newest = await this.sequence.open(settle);
    if (!(newest && this.editable)) {
      return;
    }
    const asked = resolve();
    if (!asked) {
      return;
    }

    try {
      const located = await this.locate(asked);
      if (!(this.editable && newest()) || located.state === "gone") {
        return;
      }
      if (located.state === "behind") {
        this.fail(PAGE_BEHIND);
        return;
      }
      const next = new Run({
        ...located.opening,
        config,
        edits: this.edits,
        onClose: () => {
          if (next.editor.isDestroyed) {
            this.runs.delete(next);
          }
          if (this.snapshot.run === next) {
            this.update({ run: null });
          }
        },
        onError: (message, text) => {
          if (text) {
            const draft = { file: located.opening.file, text };
            this.update({ drafts: [...this.snapshot.drafts, draft] });
          }
          this.fail(message);
        },
        onFocus: (focused) => {
          if (this.editable) {
            this.update({ run: focused });
          }
        },
        onLeave: (direction, x) => this.leave(next, direction, x),
        sync: this.sync,
      });
      this.runs.add(next);
      this.lastFile = next.file;
      this.update({ run: next });
      return next;
    } catch (error) {
      if (newest()) {
        this.fail(errorText(error));
      }
    }
  }

  private async locate({ selected, target }: Asked): Promise<Located> {
    const located = await this.openings.locate(this.edits, target, selected);
    if (located.state !== "behind") {
      return located;
    }
    await this.runClosed();
    await this.sync.caughtUp?.(located.block);
    return this.openings.locate(this.edits, target, selected);
  }

  private leave(run: Run, direction: -1 | 1, x: number): boolean {
    const block = editableBeside(run.root, run.file, direction);
    if (!block) {
      return false;
    }
    (block.el.firstElementChild ?? block.el).scrollIntoView({
      block: "nearest",
    });
    void this.open({
      at: "run",
      block,
      caret: edgePoint(block.el, direction, x),
    });
    return true;
  }

  async insertAfter(block: Block, apply: (editor: Editor) => void) {
    const run = await this.open({ at: "after", block });
    if (run) {
      apply(run.editor);
    }
  }

  removeBlock(block: Block) {
    return this.editShown(
      pressed(block),
      removeIntent,
      this.sync.removing(block)
    );
  }

  moveBlock(block: Block, target: Block | null) {
    const before = target && pressed(target);
    return this.editShown(
      pressed(block),
      (fresh) => moveIntent(fresh, before && this.follow(before)),
      this.sync.moving(block, target)
    );
  }

  private async editShown(
    block: Block,
    intent: (block: Block) => Intent,
    shown: Preview
  ): Promise<boolean> {
    const version = await this.edit(block, intent);
    shown(version);
    return version !== null;
  }

  private async edit(
    block: Block,
    intent: (block: Block) => Intent
  ): Promise<string | null> {
    try {
      const written = await this.sequence.write(
        () => this.write(block, intent),
        this.runClosed
      );
      return written ?? null;
    } catch (error) {
      this.fail(errorText(error));
      return null;
    }
  }

  private follow(block: Block): Block {
    const shown = follow(this.edits, block);
    if (!shown) {
      throw new Error(block.el.isConnected ? PAGE_BEHIND : BLOCK_GONE);
    }
    return shown;
  }

  private async write(
    asked: Block,
    intent: (block: Block) => Intent
  ): Promise<string | null> {
    const block = this.follow(asked);
    try {
      const changed = await this.edits.apply(
        block.file,
        block.version,
        intent(block)
      );
      this.lastFile = block.file;
      return changed ? block.version : null;
    } catch (error) {
      if (
        error instanceof ConflictError &&
        (await this.sync.caughtUp?.(block))
      ) {
        return this.write(asked, intent);
      }
      throw error;
    }
  }

  undo() {
    return this.step(this.backend.undo, () => this.undoFiles);
  }

  redo() {
    return this.step(this.backend.redo, () => this.redoFiles);
  }

  private async step(apply: Backend["undo"], pending: () => string[]) {
    if (!this.sync.refreshes) {
      return;
    }
    try {
      await this.sequence.write(async () => {
        const file = pending().at(-1) ?? this.lastFile ?? firstFile();
        if (file) {
          const { changes } = await apply(file);
          this.sync.reverted();
          this.receiveChanges(changes);
        }
      }, this.runClosed);
    } catch (error) {
      this.fail(errorText(error));
      this.refreshChanges();
    }
  }

  async openInEditor(block = firstVisibleBlock()) {
    const { open } = this.backend;
    if (!(open && block)) {
      return;
    }
    try {
      const { source } = await this.backend.source(block.file);
      await open(block.file, lineAt(source, block.start));
    } catch (error) {
      this.fail(errorText(error));
    }
  }

  async revert(): Promise<boolean> {
    try {
      const done = await this.sequence.write(async () => {
        const { reverted, skipped } = await this.backend.revert();
        this.sync.reverted();
        this.receiveChanges({
          canRevert: false,
          files: [],
          redoFiles: [],
          edits: 0,
          redos: 0,
        });
        if (skipped.length === 0) {
          return true;
        }
        this.fail(
          `Reverted ${files(reverted.length)}. Skipped ${skipped.join(", ")}, changed in your editor since.`
        );
        return false;
      }, this.runClosed);
      return done ?? false;
    } catch (error) {
      this.refreshChanges();
      this.fail(errorText(error));
      return false;
    }
  }
}
