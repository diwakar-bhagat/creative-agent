/**
 * Pollo's REST API (https://docs.pollo.ai): start a task, read its status.
 * Server only: reads POLLO_API_KEY. Mock when FAL_MODE=mock, so local runs spend nothing.
 */
import { randomUUID } from "node:crypto";
import { POLLO_MODELS, type PolloShot } from "../../src/shared/pollo-models.js";

export type PolloTask = {
  status: "processing" | "succeed" | "failed";
  url?: string;
  mimeType?: string;
  costUsd?: number;
  error?: string;
};

export interface PolloClient {
  readonly mode: "live" | "mock";
  submit(shot: PolloShot): Promise<string>;
  status(taskId: string): Promise<PolloTask>;
}

const BASE = "https://pollo.ai/api/platform";

function key(): string {
  const k = process.env.POLLO_API_KEY;
  if (!k) throw new Error("POLLO_API_KEY is not set");
  return k;
}

async function read(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

const MIME: Record<string, string> = { image: "image/png", video: "video/mp4" };

export function createLivePollo(f: typeof fetch = fetch): PolloClient {
  return {
    mode: "live",
    async submit(shot) {
      const model = POLLO_MODELS[shot.modelId];
      const res = await f(BASE + model.path, {
        method: "POST",
        headers: { "x-api-key": key(), "content-type": "application/json" },
        body: JSON.stringify({ input: { ...model.input, prompt: shot.prompt, aspectRatio: shot.aspect } }),
      });
      const b = await read(res);
      if (!res.ok || typeof b.taskId !== "string") {
        throw new Error(typeof b.message === "string" ? b.message : `Pollo answered ${res.status}`);
      }
      return b.taskId;
    },
    async status(taskId) {
      const res = await f(`${BASE}/v1/generation/${encodeURIComponent(taskId)}/status`, {
        headers: { "x-api-key": key() },
      });
      const b = await read(res);
      if (!res.ok) throw new Error(typeof b.message === "string" ? b.message : `Pollo answered ${res.status}`);
      const g = (Array.isArray(b.generations) ? b.generations[0] : undefined) as Record<string, unknown> | undefined;
      const s = g?.status;
      if (s === "succeed" && typeof g?.url === "string") {
        const t: PolloTask = { status: "succeed", url: g.url, mimeType: MIME[String(g.mediaType)] ?? "image/png" };
        if (typeof b.costUsd === "number") t.costUsd = b.costUsd;
        return t;
      }
      if (s === "failed") return { status: "failed", error: typeof g?.failMsg === "string" ? g.failMsg : undefined };
      return { status: "processing" };
    },
  };
}

/** Each task answers "processing" once, then the sample file. */
export function createMockPollo(): PolloClient {
  const tasks = new Map<string, { shot: PolloShot; polls: number }>();
  return {
    mode: "mock",
    async submit(shot) {
      const id = `mock-${randomUUID()}`;
      tasks.set(id, { shot, polls: 0 });
      return id;
    },
    async status(taskId) {
      const t = tasks.get(taskId);
      if (!t) return { status: "failed", error: "Unknown task" };
      t.polls += 1;
      if (t.polls < 2) return { status: "processing" };
      const model = POLLO_MODELS[t.shot.modelId];
      return model.kind === "video"
        ? { status: "succeed", url: "/fixtures/media/sample.mp4", mimeType: "video/mp4", costUsd: model.priceUsd }
        : { status: "succeed", url: "/fixtures/media/sample.jpg", mimeType: "image/jpeg", costUsd: model.priceUsd };
    },
  };
}

const g = globalThis as { __pollo?: PolloClient };

export function getPolloClient(): PolloClient {
  if (!g.__pollo) g.__pollo = process.env.FAL_MODE === "mock" ? createMockPollo() : createLivePollo();
  return g.__pollo;
}

/** Tests swap the client; production never calls this. */
export function setPolloClient(c: PolloClient | undefined): void {
  g.__pollo = c;
}
