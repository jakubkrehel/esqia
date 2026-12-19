import type { Root } from "mdast";
import type { Changes } from "../shared/history";
import { parseMdx } from "../shared/markdown";
import {
  type BlockRange,
  type Intent,
  type Op,
  Path,
  type Step,
} from "../shared/ops";
import type { Backend } from "./api";
import type { PageSync, RunPage } from "./page";
import { RunSave } from "./run-save";

export interface RunOpening {
  at: "run" | "after";
  body: () => string;
  file: string;
  onFailed: (message: string) => void;
  onSaving: (saving: boolean) => void;
  page: RunPage;
  range: BlockRange;
  source: string;
  version: string;
}

export interface Closing<Closed> {
  closed: Promise<Closed>;
  saved: Promise<void>;
}

export interface RunEdits {
  close: () => Closing<boolean>;
  follow: () => Promise<void>;
  schedule: () => void;
}

export type Read = (file: string) => Promise<{ hash: string; source: string }>;

export type Write = (
  file: string,
  hash: string,
  intent: Intent,
  group?: string
) => Promise<{ hash: string; ops: Op[] } | null>;

interface Written extends Step {
  before: string;
}

const WRITTEN_LIMIT = 50;

export class FileEdits {
  private readonly backend: Backend;
  private readonly sync: PageSync;
  private readonly written = new Map<string, Written[]>();
  private readonly onChanges?: (changes?: Changes) => void;
  private parsed?: { source: string; tree: Root };

  constructor(
    backend: Backend,
    sync: PageSync,
    onChanges?: (changes?: Changes) => void
  ) {
    this.onChanges = onChanges;
    this.backend = backend;
    this.sync = sync;
  }

  async read(file: string, version: string) {
    const { hash, source } = await this.backend.source(file);
    return {
      getTree: () => this.treeFor(source),
      hash,
      path: this.pathBetween(file, version, hash),
      source,
    };
  }

  private treeFor(source: string): Root {
    if (this.parsed?.source !== source) {
      this.parsed = { source, tree: parseMdx(source) };
    }
    return this.parsed.tree;
  }

  pathBetween(file: string, version: string, hash: string): Path | null {
    const steps: Step[] = [];
    let at = hash;
    for (const { before, ops, version: after } of (
      this.written.get(file) ?? []
    ).toReversed()) {
      if (at === version || after !== at) {
        break;
      }
      steps.unshift({ ops, version: after });
      at = before;
    }
    return at === version ? new Path(version, steps) : null;
  }

  async apply(file: string, hash: string, intent: Intent) {
    const written = await this.write(file, hash, intent);
    if (written) {
      this.sync.applied({ file, ...written });
    }
    return written !== null;
  }

  openRun(opening: RunOpening): RunEdits {
    return new RunSave(opening, this.sync, this.write, this.backend.source);
  }

  private readonly write: Write = async (file, hash, intent, group) => {
    const written = await this.backend.edit(file, hash, intent, group);
    this.onChanges?.(written.changes);
    if (written.hash === hash) {
      return null;
    }
    const log = this.written.get(file) ?? [];
    log.push({ before: hash, ops: written.ops, version: written.hash });
    this.written.set(file, log.slice(-WRITTEN_LIMIT));
    return written;
  };
}
