import { fileURLToPath } from "node:url";
import { isSatteriProcessor } from "@astrojs/markdown-satteri";
import type { AstroIntegration } from "astro";
import { satteriEsqia } from "./satteri";
import {
  type EsqiaOptions,
  sidecarAddress,
  startSidecar,
} from "./server/server";
import { CONNECT_EVENT, RELOAD_EVENT } from "./shared/events";

export type { EsqiaOptions } from "./server/server";

type ViteDevServer = Parameters<
  NonNullable<AstroIntegration["hooks"]["astro:server:setup"]>
>[0]["server"];

export default function esqia(options: EsqiaOptions = {}): AstroIntegration {
  return {
    hooks: {
      "astro:config:setup": async ({
        command,
        config,
        injectScript,
        logger,
        updateConfig,
      }) => {
        if (command !== "dev") {
          return;
        }
        const { processor, smartypants } = config.markdown;
        if (!isSatteriProcessor(processor)) {
          logger.warn("Only the Sätteri Markdown processor is supported.");
          return;
        }
        const root = fileURLToPath(config.root).replace(/[\\/]$/, "");
        processor.options.mdastPlugins.unshift(satteriEsqia(root));

        const curls = smartypants === false ? false : { dashes: false };
        try {
          await startSidecar(root, { smartypants: curls, ...options });
        } catch (error) {
          logger.error(error instanceof Error ? error.message : String(error));
          return;
        }
        updateConfig({
          vite: { optimizeDeps: { include: ["esqia/astro/client"] } },
        });
        const address = JSON.stringify(sidecarAddress(root));
        injectScript(
          "page",
          `import { start } from "esqia/astro/client"; start(${address}, import.meta.hot);`
        );
      },
      "astro:server:setup": ({ server }) => sendReloadsToEditor(server),
    },
    name: "esqia",
  };
}

function sendReloadsToEditor(server: ViteDevServer) {
  const { hot } = server.environments.client;
  const editors = new WeakSet<object>();
  hot.on(CONNECT_EVENT, (_data, client) => editors.add(client));

  const send = hot.send.bind(hot) as (...args: unknown[]) => void;
  hot.send = (...args: unknown[]) => {
    const [payload] = args;
    if (
      typeof payload !== "object" ||
      (payload as { type?: string }).type !== "full-reload"
    ) {
      send(...args);
      return;
    }
    for (const client of server.ws.clients) {
      if (editors.has(client)) {
        client.send(RELOAD_EVENT);
      } else {
        client.send(payload as never);
      }
    }
  };
}
