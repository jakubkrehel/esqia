import { defineConfig } from "vitest/config";

const dom = ["tests/**/*.dom.test.ts"];

export default defineConfig({
  test: {
    projects: [
      { test: { name: "node", include: ["tests/**/*.test.ts"], exclude: dom } },
      { test: { name: "dom", include: dom, environment: "happy-dom" } },
    ],
  },
});
