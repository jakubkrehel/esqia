import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { satteri } from "@astrojs/markdown-satteri";
import type { AstroUserConfig } from "astro";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import esqia, { type EsqiaOptions } from "../src/astro";
import { sidecarAddress } from "../src/server/server";
import { CONNECT_EVENT, RELOAD_EVENT } from "../src/shared/events";

interface Markdown {
  processor?: ReturnType<typeof satteri> | { name: string };
  smartypants?: boolean;
}

const root = mkdtempSync(path.join(tmpdir(), "esqia-astro-"));

async function setup(
  markdown: Markdown = {},
  options: EsqiaOptions = {},
  command = "dev"
) {
  const scripts: string[] = [];
  const updates: AstroUserConfig[] = [];
  const warnings: string[] = [];
  const config = {
    markdown: { processor: satteri(), ...markdown },
    root: pathToFileURL(`${root}/`),
  };
  await esqia(options).hooks["astro:config:setup"]?.({
    command,
    config,
    injectScript: (stage: string, script: string) => {
      scripts.push(`${stage}: ${script}`);
    },
    logger: { warn: (message: string) => warnings.push(message) },
    updateConfig: (update: AstroUserConfig) => updates.push(update),
  } as never);
  const sidecar = sidecarAddress(root);
  const saved = async () => {
    const response = await fetch(`${sidecar.url}/config`, {
      headers: { "x-esqia-token": sidecar.token },
    });
    return response.json();
  };
  return { config, saved, scripts, sidecar, updates, warnings };
}

beforeAll(() => {
  vi.stubEnv("VITEST", "");
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("setup", () => {
  it.each([
    [{}, { dashes: false }],
    [{ smartypants: false }, false],
    [{ processor: satteri({ features: { smartPunctuation: false } }) }, false],
    [
      { processor: satteri({ features: { smartPunctuation: true } }) },
      { dashes: false },
    ],
    [
      {
        processor: satteri({
          features: { smartPunctuation: { ellipses: false } },
        }),
      },
      { dashes: false, ellipses: false },
    ],
  ] satisfies [Markdown, unknown][])(
    "shows quotes the way the site renders them (%#)",
    async (markdown, smartypants) => {
      const { saved } = await setup(markdown);

      await expect(saved()).resolves.toMatchObject({ smartypants });
    }
  );

  it("lets the esqia options decide about quotes", async () => {
    const { saved } = await setup({}, { smartypants: false });

    await expect(saved()).resolves.toMatchObject({ smartypants: false });
  });

  it("marks blocks once, before other plugins, when the config loads again", async () => {
    const plugin = (name: string) => ({ name, text: () => undefined });
    const processor = satteri({
      mdastPlugins: [null, [plugin("nested")], plugin("other")],
    });
    await setup({ processor });
    processor.options.mdastPlugins.unshift(plugin("first"));
    await setup({ processor });

    expect(processor.options.mdastPlugins).toMatchObject([
      { name: "esqia" },
      { name: "first" },
      null,
      [{ name: "nested" }],
      { name: "other" },
    ]);
  });

  it("starts the editor with the address of the sidecar", async () => {
    const { scripts, sidecar } = await setup();
    const address = JSON.stringify({ root, ...sidecar });

    expect(scripts).toEqual([
      `page: import { start as startEsqia } from "esqia/astro/client"; startEsqia(${address}, import.meta.hot);`,
    ]);
  });

  it("forwards the sidecar for other devices with `remote`", async () => {
    const { scripts, sidecar, updates } = await setup({}, { remote: true });
    const forwarded = updates[0]?.vite?.server?.proxy?.["/__esqia"];

    expect(scripts[0]).toContain('"url":"/__esqia"');
    expect(forwarded).toMatchObject({ target: sidecar.url, xfwd: true });
    expect(
      typeof forwarded === "object" &&
        forwarded.rewrite?.("/__esqia/source?file=a.md")
    ).toBe("/source?file=a.md");
  });

  it("does nothing in a build, in tests or with another Markdown processor", async () => {
    const built = await setup({}, {}, "build");
    vi.stubEnv("VITEST", "true");
    const tested = await setup();
    vi.stubEnv("VITEST", "");
    const other = await setup({ processor: { name: "unified" } });

    for (const { config, scripts } of [built, tested]) {
      expect(scripts).toEqual([]);
      expect(config.markdown.processor).toMatchObject({
        options: { mdastPlugins: [] },
      });
    }

    expect(other.scripts).toEqual([]);
    expect(other.warnings).toHaveLength(1);
  });
});

describe("reloads", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  type Listener = (...args: unknown[]) => void;

  function serve() {
    const listeners = new Map<string, Listener>();
    const on = (event: string, listener: Listener) =>
      listeners.set(event, listener);
    const sent = {
      editor: [] as unknown[],
      everyone: [] as unknown[],
      other: [] as unknown[],
    };
    const editor = { send: (...args: unknown[]) => sent.editor.push(args) };
    const other = { send: (...args: unknown[]) => sent.other.push(args) };
    const clients = new Set([editor, other]);
    const metadata = { browserHash: "a" };
    const hot = {
      on,
      send: (...args: unknown[]) => sent.everyone.push(args),
    };
    const imported = /\.(?:astro|css|mjs)$/;
    const moduleGraph = {
      getModulesByFile: (file: string) =>
        file.startsWith("/site/") && imported.test(file)
          ? new Set([file])
          : undefined,
    };
    esqia().hooks["astro:server:setup"]?.({
      server: {
        environments: {
          client: { depsOptimizer: { metadata }, hot, moduleGraph },
        },
        watcher: { on },
        ws: { clients },
      },
    } as never);
    listeners.get(CONNECT_EVENT)?.(undefined, editor);
    const change = (file: string) => listeners.get("all")?.("change", file);
    return { change, clients, hot, metadata, sent };
  }

  const reload = { path: "*", type: "full-reload" };
  const update = { type: "update", updates: [] };

  it("lets pages with the editor update themselves", () => {
    const { hot, sent } = serve();
    hot.send(reload);
    hot.send(update);

    expect(sent).toEqual({
      editor: [[RELOAD_EVENT, { code: false }]],
      everyone: [[update]],
      other: [[reload]],
    });
  });

  it("has the page load again once Vite has bundled other packages", () => {
    const { hot, metadata, sent } = serve();
    metadata.browserHash = "b";
    hot.send(reload);

    expect(sent.editor).toEqual([[RELOAD_EVENT, { code: true }]]);
  });

  it("leaves a reload to Vite while no page is connected", () => {
    const { clients, hot, sent } = serve();
    clients.clear();
    hot.send(reload);

    expect(sent.everyone).toEqual([[reload]]);
  });

  it.each([
    ["/site/src/post.md", false],
    ["/site/.astro/content-modules.mjs", false],
    ["/site/src/site.css", false],
    ["/site/notes.txt", false],
    ["/site/src/page.astro", true],
    ["\\site\\src\\page.astro", true],
  ])("knows whether %s is code the page has to load again", (file, code) => {
    const { change, hot, sent } = serve();
    change(file);
    vi.advanceTimersByTime(500);
    hot.send(reload);

    expect(sent.editor).toEqual([[RELOAD_EVENT, { code }]]);
  });

  it("loads the page again for code that Vite answers late", () => {
    const { change, hot, sent } = serve();
    change("/site/src/page.astro");
    vi.advanceTimersByTime(6000);
    hot.send({ ...reload, triggeredBy: "/site/src/page.astro" });
    hot.send({ ...reload, triggeredBy: "/site/src/post.md" });

    expect(sent.editor).toEqual([
      [RELOAD_EVENT, { code: true }],
      [RELOAD_EVENT, { code: false }],
    ]);
  });

  it("updates in place for text saved after code that Vite updated itself", () => {
    const { change, hot, sent } = serve();
    change("/site/src/page.astro");
    hot.send(update);
    vi.advanceTimersByTime(1000);
    change("/site/src/post.md");
    hot.send(reload);

    expect(sent.editor).toEqual([[RELOAD_EVENT, { code: false }]]);
  });

  it("loads the page again when text and code are saved together", () => {
    const { change, hot, sent } = serve();
    change("/site/src/page.astro");
    change("/site/src/post.md");
    hot.send(reload);
    hot.send(reload);

    expect(sent.editor).toEqual([
      [RELOAD_EVENT, { code: true }],
      [RELOAD_EVENT, { code: true }],
    ]);
  });
});
