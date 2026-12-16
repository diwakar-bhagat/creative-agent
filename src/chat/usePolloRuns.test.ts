import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { upsertChat } from "./history";
import { POLL_MS, TIMEOUT_MS, polloErrorText, usePolloRuns, withPollo, type PolloRun } from "./usePolloRuns";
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
    expect(body).toEqual({ chatId: "c1", token: "tok", shots, shot: { responseId: "r1", inputRequestId: "ir_shot" } });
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

  test("Pollo's own failure text is never shown; the app's is", async () => {
    stubFetch((u) => (u.includes("/api/pollo/tasks/") ? jsonRes({ status: "failed", error: "upstream moderation code 4417" }) : undefined));
    const { result } = renderHook(() => usePolloRuns("c1"));
    await act(async () => {
      await result.current.start(shot, shots);
    });
    await waitFor(() => expect(result.current.items(shot)[0]).toMatchObject({ kind: "notice", text: COPY.failed }), { timeout: POLL_MS + 2000 });
  }, 10000);

  test("polls never overlap: a slow status reply holds the next poll", async () => {
    let inFlight = 0;
    let most = 0;
    stubFetch((u) => {
      if (!u.includes("/api/pollo/tasks/")) return undefined;
      inFlight++;
      most = Math.max(most, inFlight);
      return undefined;
    });
    type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    const slow = globalThis.fetch as unknown as ReturnType<typeof vi.fn<Fetch>>;
    const inner = slow.getMockImplementation()!;
    slow.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await inner(input, init);
      if (String(input).includes("/api/pollo/tasks/")) {
        await new Promise((r) => setTimeout(r, POLL_MS * 1.5));
        inFlight--;
      }
      return res;
    });
    const { result } = renderHook(() => usePolloRuns("c1"));
    await act(async () => {
      await result.current.start(shot, shots);
    });
    await new Promise((r) => setTimeout(r, POLL_MS * 3.2));
    expect(most).toBe(1);
  }, 15000);

  const three = [shots[0], shots[0], shots[0]];
  const threeLayout = [0, 1, 2].map((take) => ({ step: 0, take, of: 3 }));
  const threeTasks = (u: string) =>
    u === "/api/pollo/runs"
      ? jsonRes({ tasks: [1, 2, 3].map((n, index) => ({ index, taskId: `t${n}`, ticket: `k${n}` })), priceUsd: 0.201 })
      : u.includes("/api/pollo/tasks/")
        ? jsonRes({ status: "succeed", url: `/${u.split("/")[4].split("?")[0]}.jpg`, mimeType: "image/jpeg", costUsd: 0.067 })
        : undefined;

  test("takes of one step share a group and their index", async () => {
    stubFetch(threeTasks);
    const { result } = renderHook(() => usePolloRuns("c1"));
    await act(async () => {
      await result.current.start(shot, three, { layout: threeLayout });
    });
    await waitFor(() => expect(result.current.items(shot).every((i) => i.kind === "image")).toBe(true), { timeout: POLL_MS + 2000 });
    const takes = result.current.items(shot).map((i) => (i as { take?: { group: string; index: number; of: number; kept: boolean; taskId: string } }).take);
    expect(takes.map((x) => x?.index)).toEqual([0, 1, 2]);
    expect(new Set(takes.map((x) => x?.group)).size).toBe(1);
    expect(takes.every((x) => x?.of === 3 && x.kept === false)).toBe(true);
    expect(takes.map((x) => x?.taskId)).toEqual(["t1", "t2", "t3"]);
  }, 10000);

  test("keep marks one take and clears its siblings, and survives a reload", async () => {
    stubFetch(threeTasks);
    const first = renderHook(() => usePolloRuns("c1"));
    await act(async () => {
      await first.result.current.start(shot, three, { layout: threeLayout });
    });
    act(() => first.result.current.keep("t2"));
    act(() => first.result.current.keep("t1"));
    first.unmount();
    const again = renderHook(() => usePolloRuns("c1"));
    const kept = () => again.result.current.items(shot).map((i) => (i as { take?: { kept: boolean } }).take?.kept);
    expect(kept()).toEqual([true, false, false]);
  });

  test("new aspect sends no card and lands under the same card as a new step", async () => {
    const f = stubFetch((u) => (u.includes("/api/pollo/tasks/") ? jsonRes({ status: "succeed", url: "/i.jpg", mimeType: "image/jpeg" }) : undefined));
    const { result } = renderHook(() => usePolloRuns("c1"));
    await act(async () => {
      await result.current.start(shot, shots);
    });
    f.mockImplementationOnce(async () => jsonRes({ tasks: [{ index: 0, taskId: "t9", ticket: "k9" }], priceUsd: 0.067 }));
    await act(async () => {
      await result.current.newAspect("t1", "9:16");
    });
    const body = JSON.parse(String((f.mock.calls.at(-1)![1] as RequestInit).body));
    expect(body.shot).toBeUndefined();
    expect(body.shots).toEqual([{ modelId: "nano-banana-2", prompt: "a cup", aspect: "9:16" }]);
    expect(result.current.items(shot)).toHaveLength(3);
    expect(result.current.items(shot)[2]).toMatchObject({ kind: "operation", id: "pollo-op:t9" });
  });

  test("runs stored before takes existed still read", () => {
    const runs = [{ taskId: "t1", ticket: "k1", shotId: "r1:ir_shot", modelId: "nano-banana-2", prompt: "a", startedAt: 1, status: "succeed", url: "/i.jpg", mimeType: "image/jpeg" }];
    localStorage.setItem("ca_pollo_v1", JSON.stringify({ c1: runs }));
    const { result } = renderHook(() => usePolloRuns("c1"));
    const items = result.current.items(shot);
    expect(items).toHaveLength(1);
    expect((items[0] as { take?: unknown }).take).toBeUndefined();
  });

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

test("every refusal the server can give has its own words", () => {
  expect(polloErrorText("already-run")).toBe("This card already ran on Pollo.");
  expect(polloErrorText("bad-shot")).toBe("Check each prompt, then try again.");
});
