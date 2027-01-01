import {
  applyOps,
  type BlockRange,
  type Intent,
  lineEnding,
  type Op,
  spaceBelow,
} from "../shared/ops";
import { ConflictError, errorText } from "./api";
import type {
  Closing,
  Refresh,
  RunEdits,
  RunOpening,
  Write,
} from "./file-edits";
import type { PageSync, RunPage } from "./page";
import type { RunVersion, Separators } from "./run-version";

const SAVE_DELAY = 800;
const CHANGED = "The file changed on disk. Reopen this block to keep editing.";

export class RunSave implements RunEdits {
  private readonly opening: RunOpening;
  private readonly sync: PageSync;
  private readonly write: Write;
  private readonly refresh: Refresh;
  private readonly page: RunPage;
  private readonly separators: Separators;
  private readonly replacing: boolean;
  private readonly group = Math.random().toString(36).slice(2);
  private version: RunVersion;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private saving: Promise<void> | null = null;
  private closing = false;
  private failed = false;
  private wrote = false;

  constructor(
    opening: RunOpening,
    sync: PageSync,
    write: Write,
    refresh: Refresh
  ) {
    const { at, range, source, version } = opening;
    this.opening = opening;
    this.sync = sync;
    this.write = write;
    this.refresh = refresh;
    this.page = opening.page;
    this.replacing = at === "run";
    this.separators = {
      prefix: this.replacing ? "" : lineEnding(source).repeat(2),
      suffix: this.replacing ? "" : spaceBelow(source, range.end),
    };
    this.version = { hash: version, source, range };
  }

  private get current(): string {
    const { source, range } = this.version;
    return source.slice(range.start, range.end);
  }

  schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(false), SAVE_DELAY);
  }

  close(): Closing<boolean> {
    this.closing = true;
    const saved = this.save(true);
    const closed = saved.then(() =>
      this.page.close({
        discard: this.failed,
        version: this.version.hash,
        wrote: this.wrote,
      })
    );
    return { closed, saved };
  }

  private async save(closing: boolean): Promise<void> {
    clearTimeout(this.timer);
    if (this.saving) {
      await this.saving;
      return this.save(closing);
    }
    if (this.failed) {
      return;
    }
    const intent = this.next(this.opening.body(), closing);
    if (!intent) {
      return;
    }

    this.opening.onSaving(true);
    this.saving = this.persist(intent)
      .catch(async (error: unknown) => {
        if (!(error instanceof ConflictError)) {
          throw error;
        }
        await this.rebase();
        const again = this.next(this.opening.body(), closing);
        if (again) {
          await this.persist(again);
        }
      })
      .catch((error: unknown) => this.fail(error))
      .finally(() => {
        this.saving = null;
        this.opening.onSaving(false);
      });
    return this.saving;
  }

  async follow(): Promise<void> {
    while (this.saving) {
      await this.saving;
    }
    if (this.failed || this.closing) {
      return;
    }
    this.saving = this.rebase()
      .catch((error: unknown) => this.fail(error))
      .finally(() => {
        this.saving = null;
      });
    return this.saving;
  }

  private fail(error: unknown) {
    if (!this.failed) {
      this.failed = true;
      const body = this.opening.body();
      this.opening.onFailed(
        error instanceof ConflictError ? CHANGED : errorText(error),
        body && this.next(body, false) ? body : null
      );
    }
  }

  private async rebase(): Promise<void> {
    const next = await this.refresh(this.version, this.separators);
    if (!next) {
      throw new ConflictError(CHANGED);
    }
    this.version = next;
    this.page.track(next.hash, next.range);
  }

  private next(body: string, closing: boolean): Intent | null {
    const { prefix, suffix } = this.separators;
    const text = body && prefix + body + suffix;
    if (closing && this.replacing && text === "") {
      return {
        expected: this.current,
        kind: "remove",
        range: this.version.range,
      };
    }
    if (text === this.current) {
      return null;
    }
    const { end, start } = this.version.range;
    return {
      kind: "replace",
      op: { end, expected: this.current, start, text },
    };
  }

  private async persist(intent: Intent) {
    const { file } = this.opening;
    const written = await this.write(
      file,
      this.version.hash,
      intent,
      this.group
    );
    if (!written) {
      return;
    }
    const applied = applyOps(this.version.source, written.ops);
    if (!applied.ok) {
      throw new Error(applied.reason);
    }
    const range = spanAfter(intent, written.ops);
    this.version = { hash: written.hash, range, source: applied.source };
    this.wrote = true;
    this.sync.applied({ file, ...written, run: { page: this.page, range } });
  }
}

function spanAfter(intent: Intent, ops: Op[]): BlockRange {
  if (intent.kind === "replace") {
    const { start, text } = intent.op;
    return { end: start + text.length, start };
  }
  const [op] = ops;
  const collapsed = op ? op.start + op.text.length : intent.range.start;
  return { end: collapsed, start: collapsed };
}
