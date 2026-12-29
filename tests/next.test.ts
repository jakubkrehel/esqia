import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { NextConfig } from "next";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { withEsqia } from "../src/next";
import { sidecarAddress } from "../src/server/server";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "esqia-next-")));
const previous = process.cwd();
const { url } = sidecarAddress(root);
const own = { destination: "/b", source: "/a" };
const route = {
  basePath: false,
  destination: `${url}/:path*`,
  source: "/__esqia/:path*",
};

beforeAll(() => {
  vi.stubEnv("NODE_ENV", "development");
  process.chdir(root);
});

afterAll(() => {
  vi.unstubAllEnvs();
  process.chdir(previous);
});

describe("withEsqia", () => {
  it("leaves rewrites alone and talks to the sidecar directly by default", () => {
    const config = withEsqia<NextConfig>({});

    expect(config.rewrites).toBeUndefined();
    expect(config.env?.NEXT_PUBLIC_ESQIA_URL).toBe(url);
  });

  it("goes through the dev server when remote, keeping a list of rewrites", async () => {
    const config = withEsqia<NextConfig>(
      { rewrites: () => Promise.resolve([own]) },
      { remote: true }
    );

    expect(config.env?.NEXT_PUBLIC_ESQIA_URL).toBe("/__esqia");
    await expect(config.rewrites?.()).resolves.toEqual({
      afterFiles: [own],
      beforeFiles: [route],
      fallback: [],
    });
  });

  it("keeps grouped rewrites and the base path", async () => {
    const config = withEsqia<NextConfig>(
      {
        basePath: "/docs",
        rewrites: () =>
          Promise.resolve({ afterFiles: [], beforeFiles: [own], fallback: [] }),
      },
      { remote: true }
    );

    expect(config.env?.NEXT_PUBLIC_ESQIA_URL).toBe("/docs/__esqia");
    await expect(config.rewrites?.()).resolves.toEqual({
      afterFiles: [],
      beforeFiles: [{ ...route, source: "/docs/__esqia/:path*" }, own],
      fallback: [],
    });
  });
});
