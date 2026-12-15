import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { upsertChat } from "./history";
import { POLL_MS, TIMEOUT_MS, usePolloRuns, withPollo, type PolloRun } from "./usePolloRuns";
import { COPY, type ThreadItem } from "../shared/types";

const shot: Extract<ThreadItem, { kind: "shot" }> = {
  kind: "shot",
  id: "blk_plan",
  responseId: "r1",
  inputRequestId: "ir_shot",
  state: "pending",
  steps: [],
};
const shots = [
  { modelId: "nano-banana-2" as const, prompt: "a cup", aspect: "1:1" },
  { modelId: "seedance-2-0-fast" as const, prompt: "a cup turning", aspect: "16:9" },
];
const jsonRes = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

let polls: Record<string, number>;
function stubFetch(over: (u: string, init?: RequestInit) => Response | undefined = () => undefined) {
  const f = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input);
    const o = over(u, init);
    if (o) return o;
    if (u === "/api/pollo/runs") {
      return jsonRes({ tasks: [{ index: 0, taskId: "t1", ticket: "k1" }, { index: 1, taskId: "t2", ticket: "k2" }], priceUsd: 0.29 });
    }
    const m = u.match(/^\/api\/pollo\/tasks\/(\w+)\?ticket=(\w+)$/);
    if (m) {
      polls[m[1]] = (polls[m[1]] ?? 0) + 1;
      if (polls[m[1]] < 2) return jsonRes({ status: "processing" });
      return m[1] === "t1"
        ? jsonRes({ status: "succeed", url: "/i.jpg", mimeType: "image/jpeg", costUsd: 0.067 })
        : jsonRes({ status: "succeed", url: "/v.mp4", mimeType: "video/mp4", costUsd: 0.2232 });
    }
    return jsonRes({}, 404);
  });
  vi.stubGlobal("fetch", f);
  return f;
}

beforeEach(() => {
  localStorage.clear();
  polls = {};
  upsertChat({ id: "c1", token: "tok", title: "x", updatedAt: 1 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("usePolloRuns", () => {
  test("starts the card's shots, polls them to results under their shot", async () => {
    const f = stubFetch();
    const { result } = renderHook(() => usePolloRuns("c1"));
    await act(async () => {
      await result.current.start(shot, shots);
    });
    const body = JSON.parse(String((f.mock.calls[0][1] as RequestInit).body));
    expect(body).toEqual({ chatId: "c1", token: "tok", shots });
    expect(result.current.items(shot).map((i) => i.kind)).toEqual(["operation", "operation"]);
    expect(result.current.live).toBe(true);
    await waitFor(() => expect(result.current.items(shot).map((i) => i.kind)).toEqual(["image", "video"]), { timeout: POLL_MS * 3 + 2000 });
    const [img, vid] = result.current.items(shot) as Extract<ThreadItem, { kind: "image" | "video" }>[];
    expect(img).toMatchObject({ url: "/i.jpg", label: "Pollo · Nano Banana 2", source: "pollo", layoutId: "pollo-op:t1" });
    expect(vid).toMatchObject({ url: "/v.mp4", label: "Pollo · Seedance 2.0 Fast" });
    expect(result.current.spentUsd).toBeCloseTo(0.2902, 4);
    expect(result.current.has(shot)).toBe(true);
    expect(result.current.has({ ...shot, inputRequestId: "other" })).toBe(false);
  }, 15000);

  test("a reload picks up where it was and keeps polling", async () => {
    stubFetch();
    const first = renderHook(() => usePolloRuns("c1"));
    await act(async () => {
      await first.result.current.start(shot, shots);
    });
    first.unmount();
    const again = renderHook(() => usePolloRuns("c1"));
    expect(again.result.current.items(shot)).toHaveLength(2);
    expect(again.result.current.live).toBe(false);
    await waitFor(() => expect(again.result.current.items(shot).every((i) => i.kind !== "operation")).toBe(true), {
      timeout: POLL_MS * 3 + 2000,
    });
  }, 15000);

  test("a refused ticket or a run past ten minutes fails with a notice", async () => {
    const now = Date.now();
    const runs: PolloRun[] = [
      { taskId: "t1", ticket: "bad", shotId: "r1:ir_shot", modelId: "nano-banana-2", prompt: "a", startedAt: now, status: "processing" },
      { taskId: "t2", ticket: "k2", shotId: "r1:ir_shot", modelId: "nano-banana-2", prompt: "b", startedAt: now - TIMEOUT_MS - 1, status: "processing" },
    ];
    localStorage.setItem("ca_pollo_v1", JSON.stringify({ c1: runs }));
    stubFetch((u) => (u.includes("ticket=bad") ? jsonRes({ code: "not-found" }, 404) : undefined));
    const { result } = renderHook(() => usePolloRuns("c1"));
    await waitFor(() => expect(result.current.items(shot).every((i) => i.kind === "notice")).toBe(true), { timeout: POLL_MS + 2000 });
    expect(result.current.items(shot)[1]).toMatchObject({ kind: "notice", tone: "error", text: COPY.failed });
  }, 10000);

  test("a run past ten minutes that Pollo finished still shows its result", async () => {
    const runs: PolloRun[] = [
      { taskId: "t3", ticket: "k3", shotId: "r1:ir_shot", modelId: "nano-banana-2", prompt: "a", startedAt: Date.now() - TIMEOUT_MS - 1, status: "processing" },
    ];
    localStorage.setItem("ca_pollo_v1", JSON.stringify({ c1: runs }));
    stubFetch((u) => (u.includes("/t3?") ? jsonRes({ status: "succeed", url: "/late.jpg", mimeType: "image/jpeg", costUsd: 0.067 }) : undefined));
    const { result } = renderHook(() => usePolloRuns("c1"));
    await waitFor(() => expect(result.current.items(shot)[0]).toMatchObject({ kind: "image", url: "/late.jpg" }), { timeout: POLL_MS + 2000 });
  }, 10000);

  test("a refused card throws its code and stores nothing", async () => {
    stubFetch((u) => (u === "/api/pollo/runs" ? jsonRes({ code: "daily-limit" }, 429) : undefined));
    const { result } = renderHook(() => usePolloRuns("c1"));
    await expect(result.current.start(shot, shots)).rejects.toThrow("daily-limit");
    expect(result.current.has(shot)).toBe(false);
  });

  test("a shot that failed to start shows why", async () => {
    stubFetch((u) => (u === "/api/pollo/runs" ? jsonRes({ tasks: [{ index: 0, taskId: "t1", ticket: "k1" }, { index: 1, error: "out-of-credit" }], priceUsd: 0.29 }) : undefined));
    const { result } = renderHook(() => usePolloRuns("c1"));
    await act(async () => {
      await result.current.start(shot, shots);
    });
    expect(result.current.items(shot)[1]).toMatchObject({ kind: "notice", text: COPY.outOfCredit });
  });
});

test("withPollo puts each shot's results right after it", () => {
  const items: ThreadItem[] = [{ kind: "text", id: "a", text: "hi" }, shot, { kind: "text", id: "b", text: "bye" }];
  const extra: ThreadItem = { kind: "notice", id: "n", tone: "error", text: "x" };
  expect(withPollo(items, (s) => (s.inputRequestId === "ir_shot" ? [extra] : [])).map((i) => i.id)).toEqual(["a", "blk_plan", "n", "b"]);
});

test("results stay with their shot when the shot's id changes after a reload", async () => {
  stubFetch();
  const live = { ...shot, id: "local-123:blk_plan" };
  const { result } = renderHook(() => usePolloRuns("c1"));
  await act(async () => {
    await result.current.start(live, shots);
  });
  const reloaded = { ...shot, id: "r1:blk_plan" };
  expect(result.current.has(reloaded)).toBe(true);
  expect(withPollo([reloaded], result.current.items).map((i) => i.kind)).toEqual(["shot", "operation", "operation"]);
});
