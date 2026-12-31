import { fileURLToPath } from "node:url";
import { isSatteriProcessor } from "@astrojs/markdown-satteri";
import type { AstroIntegration } from "astro";
import type { MdastPluginDefinition, MdastPluginEntry } from "satteri";
import type { Address } from "./client/astro";
import { satteriEsqia } from "./satteri";
import {
  type EsqiaOptions,
  REMOTE_PATH,
  sidecarAddress,
  startSidecar,
} from "./server/server";
import { CONNECT_EVENT, RELOAD_EVENT, type Reload } from "./shared/events";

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
        if (command !== "dev" || process.env.VITEST) {
          return;
        }
        const { processor, smartypants } = config.markdown;
        if (!isSatteriProcessor(processor)) {
          logger.warn("Only the Sätteri Markdown processor is supported.");
          return;
        }
        const root = fileURLToPath(config.root).replace(/[\\/]$/, "");
        const { features, mdastPlugins } = processor.options;
        putFirst(mdastPlugins, satteriEsqia(root));

        const smart = features.smartPunctuation ?? smartypants !== false;
        const curls = smart && {
          ...(smart === true ? {} : smart),
          dashes: false,
        };
        try {
          await startSidecar(root, { smartypants: curls, ...options });
        } catch (error) {
          logger.error(error instanceof Error ? error.message : String(error));
          return;
        }
        const { token, url } = sidecarAddress(root);
        updateConfig({
          vite: {
            optimizeDeps: { include: ["esqia/astro/client"] },
            server: options.remote ? { proxy: remoteProxy(url) } : {},
          },
        });
        const address: Address = {
          root,
          token,
          url: options.remote ? REMOTE_PATH : url,
        };
        injectScript(
          "page",
          `import { start as startEsqia } from "esqia/astro/client"; startEsqia(${JSON.stringify(address)}, import.meta.hot);`
        );
      },
      "astro:server:setup": ({ server }) => sendReloadsToEditor(server),
    },
    name: "esqia",
  };
}

function putFirst(plugins: MdastPluginEntry[], own: MdastPluginDefinition) {
  const added = plugins.findIndex(
    (plugin) => plugin && "name" in plugin && plugin.name === own.name
  );
  if (added !== -1) {
    plugins.splice(added, 1);
  }
  plugins.unshift(own);
}

function remoteProxy(target: string) {
  return {
    [REMOTE_PATH]: {
      rewrite: (path: string) => path.slice(REMOTE_PATH.length),
      target,
      xfwd: true,
    },
  };
}

const RELOADS_WITHIN = 1000;

function sendReloadsToEditor(server: ViteDevServer) {
  const { depsOptimizer, hot } = server.environments.client;
  const packages = () => depsOptimizer?.metadata.browserHash;
  const editors = new WeakMap<object, string | undefined>();
  hot.on(CONNECT_EVENT, (_data, client) => editors.set(client, packages()));

  let codeChangedAt = Number.NEGATIVE_INFINITY;
  server.watcher.on("all", (_event, file) => {
    if (isCode(server, file)) {
      codeChangedAt = Date.now();
    }
  });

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
    if (server.ws.clients.size === 0) {
      send(...args);
    }
    const { triggeredBy = "" } = payload as { triggeredBy?: string };
    const code =
      isCode(server, triggeredBy) ||
      Date.now() - codeChangedAt < RELOADS_WITHIN;
    for (const client of server.ws.clients) {
      if (editors.has(client)) {
        const reload: Reload = {
          code: code || editors.get(client) !== packages(),
        };
        client.send(RELOAD_EVENT, reload);
      } else {
        client.send(payload as never);
      }
    }
  };
}

const UPDATES_IN_PLACE =
  /[\\/]\.astro[\\/]|\.(?:css|less|mdx?|pcss|sass|scss|styl|stylus)$/;

function isCode(server: ViteDevServer, file: string): boolean {
  const name = file.replaceAll("\\", "/");
  return (
    !UPDATES_IN_PLACE.test(name) &&
    Object.values(server.environments).some(
      ({ moduleGraph }) => moduleGraph.getModulesByFile(name)?.size
    )
  );
}
