import type { ClientConfig } from "../shared/config";
import type { Changes } from "../shared/history";
import type { Intent, Op } from "../shared/ops";
import { isOutcome, settle } from "../shared/outcome";

export { ConflictError } from "../shared/outcome";

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export type HistoryState = Omit<Changes, "canRevert"> & { canRevert?: boolean };

interface MutationResult {
  changes?: Changes;
  hash: string;
}

export interface Backend {
  changes: () => Promise<HistoryState>;
  config: () => Promise<ClientConfig>;
  edit: (
    file: string,
    hash: string,
    intent: Intent,
    group?: string
  ) => Promise<MutationResult & { ops: Op[] }>;
  open?: (file: string, line: number) => Promise<void>;
  redo: (file: string) => Promise<MutationResult>;
  refresh?: () => void;
  revert: () => Promise<{ reverted: string[]; skipped: string[] }>;
  source: (file: string) => Promise<{ source: string; hash: string }>;
  undo: (file: string) => Promise<MutationResult>;
}

const post = (body: unknown): RequestInit => ({
  body: JSON.stringify(body),
  headers: { "content-type": "application/json" },
  method: "POST",
});

type OpenFile = NonNullable<Backend["open"]>;

const launch = async (file: string, request: string) => {
  const response = await fetch(request);
  if (!response.ok) {
    throw new Error(`Couldn't open ${file} in your editor.`);
  }
};

const openWithNext: OpenFile = (file, line) => {
  const params = new URLSearchParams({
    column1: "1",
    file,
    line1: String(line),
  });
  return launch(file, `/__nextjs_launch-editor?${params}`);
};

export const openWithVite =
  (root: string): OpenFile =>
  (file, line) => {
    const params = new URLSearchParams({ file: `${root}/${file}:${line}:1` });
    return launch(file, `/__open-in-editor?${params}`);
  };

export function sidecarBackend(
  address: string,
  token: string,
  open?: OpenFile
): Backend {
  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${address}${path}`, {
      ...init,
      headers: { "x-esqia-token": token, ...init.headers },
    });
    const body = (await response.json().catch(() => ({}))) as T & {
      error?: string;
    };
    if (isOutcome(body)) {
      settle(body);
    }
    if (!response.ok) {
      throw new Error(body.error ?? `esqia: ${response.status}`);
    }
    return body;
  }

  return {
    changes: () => request<HistoryState>("/changes"),
    config: () => request<ClientConfig>("/config"),
    edit: (file, hash, intent, group) =>
      request<MutationResult & { ops: Op[] }>(
        "/edit",
        post({ file, group, hash, intent })
      ),
    open,
    redo: (file) => request<MutationResult>("/redo", post({ file })),
    revert: () =>
      request<{ reverted: string[]; skipped: string[] }>("/revert", {
        method: "POST",
      }),
    source: (file) =>
      request<{ source: string; hash: string }>(
        `/source?file=${encodeURIComponent(file)}`
      ),
    undo: (file) => request<MutationResult>("/undo", post({ file })),
  };
}

export const nextBackend = () =>
  sidecarBackend(
    process.env.NEXT_PUBLIC_ESQIA_URL ?? "",
    process.env.NEXT_PUBLIC_ESQIA_TOKEN ?? "",
    openWithNext
  );
