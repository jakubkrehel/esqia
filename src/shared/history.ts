import { applyOps, type Intent, intentOps, type Op } from "./ops";
import type { Failure, Outcome } from "./outcome";

export interface FileStore {
  read: (file: string) => Promise<{ hash: string; source: string }>;
  write: (file: string, source: string) => Promise<string>;
}

export interface Changes {
  canRevert: boolean;
  edits: number;
  files: string[];
  redoFiles: string[];
  redos: number;
}

interface Snapshot {
  group?: string;
  order: number;
  source: string;
}

interface FileHistory {
  baseline?: string;
  hash: string;
  redo: Snapshot[];
  undo: Snapshot[];
}

const HISTORY_LIMIT = 100;

export class EditHistory {
  private readonly store: FileStore;
  private readonly files = new Map<string, FileHistory>();
  private order = 0;
  private pending = Promise.resolve();

  constructor(store: FileStore) {
    this.store = store;
  }

  private enqueue<T>(action: () => Promise<T>): Promise<T> {
    const result = this.pending.then(action);
    this.pending = result.then(() => undefined).catch(() => undefined);
    return result;
  }

  source(file: string) {
    return this.pending.then(() => this.store.read(file));
  }

  edit(file: string, hash: string, intent: Intent, group?: string) {
    return this.enqueue<Outcome<{ ops: Op[]; changes: Changes }>>(async () => {
      const current = await this.store.read(file);
      if (current.hash !== hash) {
        return conflict("The file changed on disk.", current.hash);
      }
      const ops = intentOps(current.source, intent);
      const result = applyOps(current.source, ops);
      if (!result.ok) {
        return conflict(result.reason, current.hash);
      }
      if (result.source === current.source) {
        return { hash, ok: true, ops, changes: this.changes() };
      }
      const after = await this.store.write(file, result.source);
      let history = this.files.get(file);
      if (history?.hash !== hash) {
        history = { hash, undo: [], redo: [] };
        this.files.set(file, history);
      }
      const last = history.undo.at(-1);
      const order = ++this.order;
      if (group && last?.group === group) {
        last.order = order;
      } else {
        history.undo.push({ source: current.source, group, order });
        if (history.undo.length > HISTORY_LIMIT) {
          history.baseline ??= history.undo[0].source;
          history.undo.shift();
        }
      }
      history.hash = after;
      history.redo.length = 0;
      return { hash: after, ok: true, ops, changes: this.changes() };
    });
  }

  undo(file: string) {
    return this.step(file, "undo");
  }

  redo(file: string) {
    return this.step(file, "redo");
  }

  private step(file: string, direction: "undo" | "redo") {
    return this.enqueue<Outcome<{ changes: Changes }>>(async () => {
      const history = this.files.get(file);
      const undo = direction === "undo";
      const target = history?.[direction].at(-1);
      if (!history || target === undefined) {
        return {
          error: `Nothing to ${direction}.`,
          ok: false,
          reason: "nothing",
        };
      }
      const current = await this.store.read(file);
      if (current.hash !== history.hash) {
        this.files.delete(file);
        return conflict(
          "The file changed in your editor since the last edit here."
        );
      }
      const hash = await this.store.write(file, target.source);
      history.hash = hash;
      history[direction].pop();
      history[undo ? "redo" : "undo"].push({
        source: current.source,
        order: ++this.order,
      });
      return { hash, ok: true, changes: this.changes() };
    });
  }

  changes(): Changes {
    const undo: [string, number][] = [];
    const redo: [string, number][] = [];
    let edits = 0;
    let redos = 0;
    let canRevert = false;
    for (const [file, history] of this.files) {
      const edit = history.undo.at(-1);
      const undone = history.redo.at(-1);
      if (edit) {
        undo.push([file, edit.order]);
        edits += history.undo.length;
      }
      if (undone) {
        redo.push([file, undone.order]);
        redos += history.redo.length;
      }
      canRevert ||= edit !== undefined || history.baseline !== undefined;
    }
    return {
      canRevert,
      edits,
      redos,
      files: byOrder(undo),
      redoFiles: byOrder(redo),
    };
  }

  revertAll() {
    return this.enqueue(async () => {
      const reverted: string[] = [];
      const skipped: string[] = [];
      for (const [file, history] of this.files) {
        const original = history.baseline ?? history.undo[0]?.source;
        if (original !== undefined) {
          const current = await this.store.read(file);
          if (current.hash === history.hash) {
            await this.store.write(file, original);
            reverted.push(file);
          } else {
            skipped.push(file);
          }
        }
        this.files.delete(file);
      }
      return { reverted, skipped };
    });
  }
}

function byOrder(files: [string, number][]) {
  return files.sort((a, b) => a[1] - b[1]).map(([file]) => file);
}

function conflict(error: string, hash?: string): Failure {
  return { error, hash, ok: false, reason: "conflict" };
}

export interface MemoryStore extends FileStore {
  previous: (file: string) => string;
  text: (file: string) => string;
}

export function memoryStore(
  initial: (file: string) => { hash: string; source: string }
): MemoryStore {
  const files = new Map<string, { hash: string; source: string }>();
  const previous = new Map<string, string>();
  let writes = 0;
  const current = (file: string) => {
    const existing = files.get(file);
    if (existing) {
      return existing;
    }
    const created = initial(file);
    files.set(file, created);
    return created;
  };
  return {
    previous: (file) => previous.get(file) ?? current(file).source,
    read: (file) => Promise.resolve({ ...current(file) }),
    text: (file) => current(file).source,
    write: (file, source) => {
      previous.set(file, current(file).source);
      writes += 1;
      const hash = `memory-${writes}`;
      files.set(file, { hash, source });
      return Promise.resolve(hash);
    },
  };
}
