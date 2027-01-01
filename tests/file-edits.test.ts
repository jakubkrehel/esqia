import { afterEach, describe, expect, it, test, vi } from "vitest";
import { FileEdits } from "../src/client/file-edits";
import { memoryBackend } from "../src/client/memory-backend";
import type {
  AppliedEdit,
  PageClosing,
  PageSync,
  RunPage,
} from "../src/client/page";
import { Session } from "../src/client/session";
import { clientConfig } from "../src/shared/config";
import { memoryStore } from "../src/shared/history";
import type { BlockRange } from "../src/shared/ops";

const source = "# Title\n\nFirst.\n\nSecond.\n";

const setup = ({
  at = "run",
  hash = "initial",
  range = { end: 15, start: 9 },
  source: content = source,
}: {
  at?: "run" | "after";
  hash?: string;
  range?: BlockRange;
  source?: string;
} = {}) => {
  const store = memoryStore(() => ({ hash: "initial", source: content }));
  const backend = memoryBackend(store, clientConfig({}));
  const applied: AppliedEdit[] = [];
  const closed: PageClosing[] = [];
  const page: RunPage = {
    close: (closing) => {
      closed.push(closing);
      return Promise.resolve(true);
    },
    track: () => undefined,
  };
  const sync: PageSync = {
    applied: (edit) => applied.push(edit),
    moving: () => () => undefined,
    open: () => page,
    refreshes: true,
    removing: () => () => undefined,
    reverted: () => undefined,
  };
  const failures: string[] = [];
  let body = content.slice(range.start, range.end);
  const edits = new FileEdits(backend, sync);
  const run = edits.openRun({
    at,
    body: () => body,
    file: "a.mdx",
    onFailed: (message) => failures.push(message),
    onSaving: () => undefined,
    page,
    range,
    source: content,
    version: hash,
  });
  return {
    applied,
    backend,
    sync,
    close: () => run.close().closed,
    closed,
    edits,
    external: (text: string) => store.write("a.mdx", text),
    failures,
    file: async () => (await backend.source("a.mdx")).source,
    page,
    type: (text: string) => {
      body = text;
      run.schedule();
    },
  };
};

afterEach(() => {
  vi.useRealTimers();
});

describe("run edits", () => {
  it("skips a write when the text is unchanged", async () => {
    const { applied, close, closed, file } = setup();

    await expect(close()).resolves.toBe(true);
    expect(applied).toHaveLength(0);
    expect(closed).toEqual([
      { discard: false, version: "initial", wrote: false },
    ]);
    await expect(file()).resolves.toBe(source);
  });

  it("replaces its range and follows the new length", async () => {
    vi.useFakeTimers();
    const { applied, close, closed, file, page, type } = setup();
    type("Longer first.");
    await vi.advanceTimersByTimeAsync(800);
    type("Short.");
    await close();

    await expect(file()).resolves.toBe("# Title\n\nShort.\n\nSecond.\n");
    expect(applied.map((edit) => edit.run)).toEqual([
      { page, range: { end: 22, start: 9 } },
      { page, range: { end: 15, start: 9 } },
    ]);
    expect(closed[0]).toMatchObject({ discard: false, wrote: true });
    expect(closed[0]?.version).toBe(applied.at(-1)?.hash);
  });

  it("writes once the typing pauses", async () => {
    vi.useFakeTimers();
    const { file, type } = setup();
    type("Fir");
    type("Firm.");
    await vi.advanceTimersByTimeAsync(800);

    await expect(file()).resolves.toBe("# Title\n\nFirm.\n\nSecond.\n");
  });

  it("removes the run when it is emptied on close, not while typing", async () => {
    vi.useFakeTimers();
    const typing = setup();
    typing.type("");
    await vi.advanceTimersByTimeAsync(800);

    await expect(typing.file()).resolves.toBe("# Title\n\n\n\nSecond.\n");

    const closing = setup();
    closing.type("");
    await closing.close();

    await expect(closing.file()).resolves.toBe("# Title\n\nSecond.\n");
    expect(closing.applied[0]?.run?.range).toEqual({ end: 9, start: 9 });
  });

  it("separates a new block from the one it follows", async () => {
    const { close, file, type } = setup({
      at: "after",
      range: { end: 15, start: 15 },
    });
    type("Inserted.");
    await close();

    await expect(file()).resolves.toBe(
      "# Title\n\nFirst.\n\nInserted.\n\nSecond.\n"
    );
  });

  it("follows an inserted block after its first autosave", async () => {
    vi.useFakeTimers();
    const { backend, close, failures, file, type } = setup({
      at: "after",
      range: { end: 15, start: 15 },
    });
    type("Inserted.");
    await vi.advanceTimersByTimeAsync(800);
    const { hash } = await backend.source("a.mdx");
    await backend.edit("a.mdx", hash, {
      kind: "replace",
      op: { end: 7, expected: "# Title", start: 0, text: "# New title" },
    });

    type("Finished.");
    await close();

    expect(failures).toEqual([]);
    await expect(file()).resolves.toBe(
      "# New title\n\nFirst.\n\nFinished.\n\nSecond.\n"
    );
  });

  it("follows its text when the file changed somewhere else", async () => {
    vi.useFakeTimers();
    const { backend, close, closed, failures, file, type } = setup();
    await backend.edit("a.mdx", "initial", {
      kind: "replace",
      op: { end: 7, expected: "# Title", start: 0, text: "# A longer title" },
    });
    type("Changed.");
    await close();

    expect(failures).toEqual([]);
    expect(closed[0]).toMatchObject({ discard: false, wrote: true });
    await expect(file()).resolves.toBe(
      "# A longer title\n\nChanged.\n\nSecond.\n"
    );
  });

  it("stops writing when its own text changed in the file", async () => {
    vi.useFakeTimers();
    const { backend, close, closed, failures, file, type } = setup();
    await backend.edit("a.mdx", "initial", {
      kind: "replace",
      op: { end: 15, expected: "First.", start: 9, text: "Rewritten." },
    });
    type("Changed.");
    await vi.advanceTimersByTimeAsync(800);
    type("Changed again.");
    await close();

    expect(failures).toHaveLength(1);
    expect(closed[0]).toMatchObject({ discard: true, wrote: false });
    await expect(file()).resolves.toBe("# Title\n\nRewritten.\n\nSecond.\n");
  });
});

const second = { end: 24, start: 17 };

describe("reading a file the page is behind", () => {
  it("is not ahead when the page is current", async () => {
    const { edits } = setup();
    const { path } = await edits.read("a.mdx", "initial");

    expect(path?.ahead).toBe(false);
    expect(path?.map(second)).toEqual(second);
  });

  it("passes every version written since the one the page shows", async () => {
    vi.useFakeTimers();
    const { applied, close, edits, type } = setup();
    type("Longer first.");
    await vi.advanceTimersByTimeAsync(800);
    const middle = applied[0]?.hash ?? "";
    type("Short.");
    await close();
    const last = applied[1]?.hash ?? "";
    const { path } = await edits.read("a.mdx", "initial");

    expect(path?.along(second)).toEqual([
      { range: second, version: "initial" },
      { range: { end: 31, start: 24 }, version: middle },
      { range: second, version: last },
    ]);

    const later = await edits.read("a.mdx", middle);

    expect(later.path?.along({ end: 31, start: 24 })).toEqual([
      { range: { end: 31, start: 24 }, version: middle },
      { range: second, version: last },
    ]);
  });

  it("leads to a version that newer ones followed", async () => {
    vi.useFakeTimers();
    const { applied, close, edits, type } = setup();
    type("Longer first.");
    await vi.advanceTimersByTimeAsync(800);
    type("Short.");
    await close();
    const path = edits.pathBetween("a.mdx", "initial", applied[0]?.hash ?? "");

    expect(path?.map(second)).toEqual({ end: 31, start: 24 });
  });

  it("has no path from a version it never wrote", async () => {
    const { close, edits, type } = setup();
    type("Changed.");
    await close();

    await expect(edits.read("a.mdx", "elsewhere")).resolves.toMatchObject({
      path: null,
    });
  });
});

describe("a path after the file went back to an earlier version", () => {
  it("starts from the latest write, not the first", async () => {
    let text = source;
    const backend = memoryBackend(
      {
        read: () => Promise.resolve({ hash: text, source: text }),
        write: (_file, written) => {
          text = written;
          return Promise.resolve(written);
        },
      },
      clientConfig({})
    );
    const edits = new FileEdits(backend, {
      applied: () => undefined,
      moving: () => () => undefined,
      open: () => {
        throw new Error("No run opens here.");
      },
      refreshes: true,
      removing: () => () => undefined,
      reverted: () => undefined,
    });
    const first = (replacement: string) =>
      edits.apply("a.mdx", source, {
        kind: "replace",
        op: { end: 15, expected: "First.", start: 9, text: replacement },
      });
    await first("Longer first.");
    await backend.undo("a.mdx");
    await first("Again.");
    const { path } = await edits.read("a.mdx", source);

    expect(path?.along(second)).toHaveLength(2);
    expect(path?.map(second)).toEqual(second);
  });
});

test("redoes the most recent undo across files after reload", async () => {
  const { backend, sync } = setup();
  const change = {
    kind: "replace" as const,
    op: { start: 9, end: 15, expected: "First.", text: "Edited." },
  };
  await backend.edit("a.mdx", "initial", change);
  await backend.edit("b.mdx", "initial", change);
  const session = new Session({ backend, sync });
  session.load();
  await vi.waitFor(() => expect(session.getSnapshot().undoable).toBe(true));
  await session.undo();
  await session.undo();
  const resumed = new Session({ backend, sync });
  resumed.load();
  await vi.waitFor(() => expect(resumed.getSnapshot().redoable).toBe(true));
  await resumed.redo();

  expect((await backend.source("a.mdx")).source).toContain("Edited.");
  expect((await backend.source("b.mdx")).source).toBe(source);
});

test("refreshes history when a running sidecar omits mutation changes", async () => {
  const { backend, sync } = setup();
  const { undo, redo, changes } = backend;
  backend.undo = async (file) => ({ hash: (await undo(file)).hash });
  backend.redo = async (file) => ({ hash: (await redo(file)).hash });
  backend.changes = async () => {
    const { canRevert, ...legacy } = await changes();
    return legacy;
  };
  await backend.edit("a.mdx", "initial", {
    kind: "replace",
    op: { start: 9, end: 15, expected: "First.", text: "Edited." },
  });
  const session = new Session({ backend, sync });
  session.load();
  await vi.waitFor(() => expect(session.getSnapshot().canRevert).toBe(true));
  await session.undo();
  await vi.waitFor(() => expect(session.getSnapshot().redoable).toBe(true));
  await session.redo();
  await vi.waitFor(() => expect(session.getSnapshot().undoable).toBe(true));

  expect(session.getSnapshot().notice).toBeNull();
});

describe("saving a stale run", () => {
  it.each([
    ["x\n\n```\nx\n```", "z\n\n```\nx\n```"],
    ["x\n\n> a\n\nx", "z\n\n> a\n\nx"],
    ["x", "> x"],
    ["x", "prefix x"],
    ["> A\n\nx\n\n> B", "> C\n\nx\n\n> D"],
    ["> A\n\nx\n", "> A\n\nz\n\n> B\n\nx\n"],
    ["> A\n\nx\n\n> End", "> A\n\nz\n\n> B\n\nx\n\n> End"],
    ["x\n\n> A", "x\n\n> B\n\nz\n\n> A"],
    ["x", "x\n\n> B\n\nx"],
  ])("leaves a different copy in %j alone", async (initial, changed) => {
    const start = initial.indexOf("x");
    const { close, external, failures, file, type } = setup({
      range: { end: start + 1, start },
      source: initial,
    });
    type("y");
    await external(changed);
    await close();

    await expect(file()).resolves.toBe(changed);
    expect(failures).toHaveLength(1);
  });

  it("uses recorded edits when an identical block moves down", async () => {
    const { close, edits, failures, file, type } = setup({
      range: { end: 1, start: 0 },
      source: "x\n\n> A\n\nx",
    });
    await edits.apply("a.mdx", "initial", {
      kind: "replace",
      op: { start: 0, end: 0, expected: "", text: "> Intro\n\n" },
    });
    type("y");
    await close();

    expect(failures).toEqual([]);
    await expect(file()).resolves.toBe("> Intro\n\ny\n\n> A\n\nx");
  });

  it("refuses a recorded replacement even if another block matches", async () => {
    const { close, edits, failures, file, type } = setup({
      range: { end: 1, start: 0 },
      source: "x\n\n> A\n\nx",
    });
    await edits.apply("a.mdx", "initial", {
      kind: "replace",
      op: { start: 0, end: 1, expected: "x", text: "z" },
    });
    type("y");
    await close();

    expect(failures).toHaveLength(1);
    await expect(file()).resolves.toBe("z\n\n> A\n\nx");
  });

  it("ignores an identical word in a changed quote", async () => {
    const { close, external, failures, file, type } = setup({
      range: { end: 1, start: 0 },
      source: "x\n\n> First x",
    });
    await external("x\n\n> Released");
    type("y");
    await close();

    expect(failures).toEqual([]);
    await expect(file()).resolves.toBe("y\n\n> Released");
  });
});
