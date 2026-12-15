// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createLivePollo, createMockPollo, getPolloClient, setPolloClient } from "./pollo.js";

const shot = { modelId: "nano-banana-2" as const, prompt: "a red chair", aspect: "16:9" };

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("live pollo", () => {
  beforeEach(() => {
    process.env.POLLO_API_KEY = "test-key";
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.POLLO_API_KEY;
  });

  test("submit sends the model path, the key and the merged input", async () => {
    const f = vi.fn(async () => reply(200, { taskId: "t1", status: "waiting" }));
    const id = await createLivePollo(f as typeof fetch).submit(shot);
    expect(id).toBe("t1");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://pollo.ai/api/platform/v1/generation/google/nano-banana-2/image");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("test-key");
    expect(JSON.parse(String(init.body))).toEqual({ input: { resolution: "1K", prompt: "a red chair", aspectRatio: "16:9" } });
  });

  test("a refused submit throws Pollo's message", async () => {
    const f = vi.fn(async () => reply(402, { message: "CREDITS_INSUFFICIENT", code: "REJECTED" }));
    await expect(createLivePollo(f as typeof fetch).submit(shot)).rejects.toThrow("CREDITS_INSUFFICIENT");
  });

  test("a reply without a task id throws", async () => {
    const f = vi.fn(async () => reply(200, {}));
    await expect(createLivePollo(f as typeof fetch).submit(shot)).rejects.toThrow();
  });

  test("status maps Pollo's states", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(reply(200, { taskId: "t1", generations: [{ status: "waiting" }] }))
      .mockResolvedValueOnce(
        reply(200, { taskId: "t1", costUsd: 0.067, generations: [{ status: "succeed", url: "https://x/y.png", mediaType: "image" }] }),
      )
      .mockResolvedValueOnce(reply(200, { taskId: "t1", generations: [{ status: "failed", failMsg: "nsfw" }] }));
    const p = createLivePollo(f as typeof fetch);
    expect(await p.status("t1")).toEqual({ status: "processing" });
    expect(await p.status("t1")).toEqual({ status: "succeed", url: "https://x/y.png", mimeType: "image/png", costUsd: 0.067 });
    expect(await p.status("t1")).toEqual({ status: "failed", error: "nsfw" });
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe("https://pollo.ai/api/platform/v1/generation/t1/status");
  });

  test("no key: says so", async () => {
    delete process.env.POLLO_API_KEY;
    await expect(createLivePollo(vi.fn() as unknown as typeof fetch).submit(shot)).rejects.toThrow("POLLO_API_KEY is not set");
  });
});

describe("mock pollo", () => {
  test("processing first, then the sample file and the table's price", async () => {
    const p = createMockPollo();
    const id = await p.submit({ modelId: "seedance-2-0-fast", prompt: "spin", aspect: "16:9" });
    expect(await p.status(id)).toEqual({ status: "processing" });
    expect(await p.status(id)).toEqual({ status: "succeed", url: "/fixtures/media/sample.mp4", mimeType: "video/mp4", costUsd: 0.2232 });
  });

  test("an unknown task fails", async () => {
    expect((await createMockPollo().status("nope")).status).toBe("failed");
  });
});

test("mock mode follows FAL_MODE", () => {
  process.env.FAL_MODE = "mock";
  setPolloClient(undefined);
  expect(getPolloClient().mode).toBe("mock");
  setPolloClient(undefined);
  delete process.env.FAL_MODE;
});
