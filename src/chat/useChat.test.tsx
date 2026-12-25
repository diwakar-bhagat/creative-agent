import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { chatReducer, flattenTurns, initialChat, useChat, type Turn } from "./useChat";
import { getChat, upsertChat } from "./history";
import type { StreamEvent, ThreadItem } from "../shared/types";

const snap = (responseId: string, items: ThreadItem[], phase: "running" | "finished" = "running"): StreamEvent => ({
  type: "snapshot",
  responseId,
  items,
  phase,
  status: phase === "finished" ? "completed" : "in_progress",
});
const text = (id: string, t: string): ThreadItem => ({ kind: "text", id, text: t });

function sse(events: StreamEvent[], hang = false): Response {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        events.forEach((e) => c.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`)));
        if (!hang) c.close();
      },
    }),
    { headers: { "content-type": "text/event-stream" } },
  );
}
const jsonRes = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

type Route = (url: string, init?: RequestInit) => Response | Promise<Response>;
function mockFetch(route: Route) {
  const f = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => route(String(input), init));
  vi.stubGlobal("fetch", f);
  return f;
}
const calls = (f: ReturnType<typeof mockFetch>, part: string, method?: string) =>
  f.mock.calls.filter(([u, i]) => String(u).includes(part) && (!method || (i?.method ?? "GET") === method));

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("chatReducer", () => {
  test("snapshot replaces same-response items", () => {
    let s = chatReducer(initialChat, { type: "user", key: "k1", text: "first", attachments: [] });
    s = chatReducer(s, { type: "event", event: snap("r1", [text("a", "one")]) });
    s = chatReducer(s, { type: "event", event: snap("r1", [text("a", "one"), text("b", "two")]) });
    expect(s.turns).toHaveLength(1);
    expect(s.turns[0].items.map((i) => i.id)).toEqual(["a", "b"]);
    s = chatReducer(s, { type: "event", event: snap("r1", [text("a", "one"), text("b", "two")], "finished") });
    s = chatReducer(s, { type: "user", key: "k2", text: "second", attachments: [] });
    s = chatReducer(s, { type: "event", event: snap("r2", [text("c", "three")]) });
    expect(s.turns[0].items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(s.turns[1].items.map((i) => i.id)).toEqual(["c"]);
    expect(s.turns[0].user).toMatchObject({ kind: "user", text: "first" });
  });
});

describe("useChat", () => {
  test("posts guided only when asked", async () => {
    const f = mockFetch((u) => {
      if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
      if (u.endsWith("/messages")) return sse([snap("r1", [text("a", "x")], "finished")]);
      return jsonRes({}, 404);
    });
    const { result } = renderHook(() => useChat(undefined, { backoffMs: [0, 0, 0] }));
    await act(async () => {
      await result.current.send("a cup", [], { guided: true });
    });
    await act(async () => {
      await result.current.send("a mug", []);
    });
    const bodies = calls(f, "/messages", "POST").map(([, init]) => JSON.parse(String((init as RequestInit).body)));
    expect(bodies.map((b) => b.guided)).toEqual([true, false]);
  });

  test("a Guided message carries the brand line; the chat's title leaves it out", async () => {
    const f = mockFetch((u) => {
      if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
      if (u.endsWith("/messages")) return sse([snap("r1", [text("a", "x")], "finished")]);
      return jsonRes({}, 404);
    });
    const { result } = renderHook(() => useChat(undefined, { backoffMs: [0, 0, 0] }));
    await act(async () => {
      await result.current.send("a cup", [], { guided: true, brand: "Avoid: neon." });
    });
    await act(async () => {
      await result.current.send("a mug", [], { brand: "Avoid: neon." });
    });
    const title = JSON.parse(String((calls(f, "/api/chats", "POST")[0][1] as RequestInit).body)).title;
    expect(title).toBe("a cup");
    const bodies = calls(f, "/messages", "POST").map(([, init]) => JSON.parse(String((init as RequestInit).body)));
    expect(bodies.map((b) => b.text)).toEqual(["a cup\n\nAvoid: neon.", "a mug"]);
  });

  test("send while running is ignored", async () => {
    const f = mockFetch((u) => {
      if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
      if (u.endsWith("/messages")) return sse([snap("r1", [text("a", "x")])], true);
      return jsonRes({}, 404);
    });
    const { result } = renderHook(() => useChat(undefined, { backoffMs: [0, 0, 0] }));
    await act(async () => {
      void result.current.send("a cup", []);
      void result.current.send("a cup", []);
    });
    await waitFor(() => expect(result.current.status).toBe("running"));
    await act(async () => {
      await result.current.send("again", []);
    });
    expect(calls(f, "/messages", "POST")).toHaveLength(1);
    expect(f.mock.calls.filter(([u]) => String(u) === "/api/chats")).toHaveLength(1);
    expect(getChat("c1")).toMatchObject({ title: "a cup", activeResponseId: "r1" });
  });

  test("reattaches with stored responseId, never re-POSTs", async () => {
    upsertChat({ id: "c1", token: "t1", title: "x", updatedAt: 1, activeResponseId: "r1" });
    const f = mockFetch((u) => {
      if (u.startsWith("/api/chats/c1?")) return jsonRes({ turns: [{ responseId: "r1", user: { kind: "user", id: "u", text: "hi", attachments: [] }, items: [] }], activeResponseId: "r1", spentUsd: 0.42 });
      if (u.startsWith("/api/responses/r1/stream")) return sse([snap("r1", [text("a", "done")], "finished")]);
      return jsonRes({}, 404);
    });
    const { result } = renderHook(() => useChat("c1", { backoffMs: [0, 0, 0] }));
    await waitFor(() => expect(result.current.status).toBe("idle"));
    await waitFor(() => expect(result.current.items.some((i) => i.id.endsWith(":a"))).toBe(true));
    expect(calls(f, "/messages")).toHaveLength(0);
    expect(calls(f, "/api/responses/r1/stream").length).toBeGreaterThanOrEqual(1);
    expect(String(calls(f, "/api/responses/r1/stream")[0][0])).toContain("chat=c1&token=t1");
    expect(result.current.spentUsd).toBe(0.42);
    expect(getChat("c1")?.activeResponseId).toBeUndefined();
  });

  test("stores the chat's cost and what it made for the history rail", async () => {
    upsertChat({ id: "c1", token: "t1", title: "x", updatedAt: 1 });
    const image: ThreadItem = { kind: "image", id: "i", artifactId: "a_i", url: "/i.jpg", mimeType: "image/jpeg" };
    mockFetch((u) => {
      if (u.startsWith("/api/chats/c1?")) return jsonRes({ turns: [{ responseId: "r1", user: { kind: "user", id: "u", text: "hi", attachments: [] }, items: [image] }], spentUsd: 0.42 });
      return jsonRes({}, 404);
    });
    renderHook(() => useChat("c1", { backoffMs: [0, 0, 0] }));
    await waitFor(() => expect(getChat("c1")?.spentUsd).toBe(0.42));
    expect(getChat("c1")?.summary).toBe("1 image");
  });

  test("the rail counts Pollo results and their cost too", async () => {
    upsertChat({ id: "c1", token: "t1", title: "x", updatedAt: 1 });
    const image: ThreadItem = { kind: "image", id: "i", artifactId: "a_i", url: "/i.jpg", mimeType: "image/jpeg" };
    const pollo: ThreadItem = { kind: "video", id: "pollo:t2", artifactId: "pollo:t2", url: "/v.mp4", mimeType: "video/mp4", source: "pollo" };
    mockFetch((u) => {
      if (u.startsWith("/api/chats/c1?")) return jsonRes({ turns: [{ responseId: "r1", user: { kind: "user", id: "u", text: "hi", attachments: [] }, items: [image] }], spentUsd: 0.42 });
      return jsonRes({}, 404);
    });
    const extra = { items: [pollo], spentUsd: 0.2232 };
    renderHook(() => useChat("c1", { backoffMs: [0, 0, 0], extra }));
    await waitFor(() => expect(getChat("c1")?.spentUsd).toBeCloseTo(0.6432, 4));
    expect(getChat("c1")?.summary).toBe("1 image · 1 video");
  });

  test("detached event triggers reattach", async () => {
    const f = mockFetch((u) => {
      if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
      if (u.endsWith("/messages")) return sse([snap("r1", [text("a", "1")]), { type: "detached", responseId: "r1" }]);
      if (u.startsWith("/api/responses/r1/stream")) return sse([snap("r1", [text("a", "1"), text("b", "2")], "finished")]);
      return jsonRes({}, 404);
    });
    const { result } = renderHook(() => useChat(undefined, { backoffMs: [0, 0, 0] }));
    await act(async () => {
      await result.current.send("video", []);
    });
    await waitFor(() => expect(result.current.status).toBe("idle"));
    expect(calls(f, "/api/responses/r1/stream")).toHaveLength(1);
    expect(result.current.items.some((i) => i.id.endsWith(":b"))).toBe(true);
  });

  test("three failed reattaches yield retry notice", async () => {
    const f = mockFetch((u) => {
      if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
      if (u.endsWith("/messages")) return sse([snap("r1", [text("a", "1")]), { type: "detached", responseId: "r1" }]);
      if (u.startsWith("/api/responses/r1/stream")) throw new TypeError("network");
      return jsonRes({}, 404);
    });
    const { result } = renderHook(() => useChat(undefined, { backoffMs: [0, 0, 0] }));
    await act(async () => {
      await result.current.send("video", []);
    });
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(calls(f, "/api/responses/r1/stream")).toHaveLength(3);
    expect(result.current.items.at(-1)).toMatchObject({ kind: "notice", tone: "error", action: "retry" });
  });

  test("ensureChat creates one chat for parallel uploads, and send reuses it", async () => {
    const f = mockFetch((u) => {
      if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
      if (u.endsWith("/messages")) return sse([snap("r1", [text("a", "x")], "finished")]);
      return jsonRes({}, 404);
    });
    const created = vi.fn();
    const { result } = renderHook(() => useChat(undefined, { backoffMs: [0, 0, 0], onCreated: created }));
    let a!: { chat: string }, b!: { chat: string };
    await act(async () => {
      [a, b] = await Promise.all([result.current.ensureChat(), result.current.ensureChat()]);
    });
    expect(a.chat).toBe("c1");
    expect(b.chat).toBe("c1");
    await act(async () => {
      await result.current.send("make it", []);
    });
    expect(f.mock.calls.filter(([u]) => String(u) === "/api/chats")).toHaveLength(1);
    expect(created).toHaveBeenCalledTimes(1);
  });

  test("moving to the new chat's URL keeps the running stream", async () => {
    let push!: (e: StreamEvent) => void;
    let end!: () => void;
    const enc = new TextEncoder();
    mockFetch((u) => {
      if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
      if (u.endsWith("/messages"))
        return new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              push = (e) => c.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
              end = () => c.close();
            },
          }),
        );
      return jsonRes({}, 404);
    });
    let id: string | undefined;
    const { result, rerender } = renderHook(() => useChat(id, { backoffMs: [0, 0, 0], onCreated: (c) => (id = c) }));
    await act(async () => {
      void result.current.send("a cup", []);
    });
    await waitFor(() => expect(id).toBe("c1"));
    rerender();
    await act(async () => {
      push(snap("r1", [text("a", "x")], "finished"));
      end();
    });
    await waitFor(() => expect(result.current.items.some((i) => i.id.endsWith(":a"))).toBe(true));
    expect(result.current.status).toBe("idle");
  });

  test("daily limit shows a notice with the demo action", async () => {
    mockFetch((u) => {
      if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
      if (u.endsWith("/messages")) return jsonRes({ code: "daily-limit" }, 429);
      return jsonRes({}, 404);
    });
    const { result } = renderHook(() => useChat(undefined, { backoffMs: [0, 0, 0] }));
    await act(async () => {
      await result.current.send("a cup", []);
    });
    expect(result.current.status).toBe("error");
    expect(result.current.items.at(-1)).toMatchObject({ kind: "notice", action: "demo" });
  });
});

test("flattenTurns keeps ids unique when two runs reuse operation ids", () => {
  const media = (key: string): Turn => ({
    key,
    responseId: key,
    user: { kind: "user", id: `${key}:user`, text: "x", attachments: [] },
    items: [
      { kind: "text", id: "msg_1", text: "hi" },
      { kind: "image", id: "op_1", layoutId: "op_1", artifactId: "art_1", url: "/a.jpg", mimeType: "image/jpeg" },
    ],
  });
  const flat = flattenTurns([media("r1"), media("r2")]);
  const ids = flat.map((i) => i.id);
  expect(new Set(ids).size).toBe(ids.length);
  const layoutIds = flat.flatMap((i) => ("layoutId" in i ? [i.layoutId] : []));
  expect(new Set(layoutIds).size).toBe(2);
  expect(flat.find((i) => i.kind === "image")).toMatchObject({ artifactId: "art_1" });
});

describe("review fixes", () => {
  test("a send that drops before its first snapshot re-attaches to the run fal started, never re-POSTs", async () => {
    const f = mockFetch((u) => {
      if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
      if (u.endsWith("/messages")) throw new TypeError("network");
      if (u.startsWith("/api/chats/c1?")) return jsonRes({ turns: [], activeResponseId: "r9", spentUsd: 0 });
      if (u.startsWith("/api/responses/r9/stream")) return sse([snap("r9", [text("z", "done")], "finished")]);
      return jsonRes({}, 404);
    });
    const { result } = renderHook(() => useChat(undefined, { backoffMs: [0, 0, 0] }));
    await act(async () => {
      await result.current.send("a cup", []);
    });
    await waitFor(() => expect(result.current.items.some((i) => i.id.endsWith(":z"))).toBe(true));
    expect(calls(f, "/messages", "POST")).toHaveLength(1);
    expect(result.current.items.some((i) => i.kind === "notice")).toBe(false);
  });

  test("retry after a pre-snapshot drop re-attaches if fal shows the run, instead of sending again", async () => {
    let active: string | undefined;
    const f = mockFetch((u) => {
      if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
      if (u.endsWith("/messages")) throw new TypeError("network");
      if (u.startsWith("/api/chats/c1?")) return jsonRes({ turns: [], activeResponseId: active, spentUsd: 0 });
      if (u.startsWith("/api/responses/r9/stream")) return sse([snap("r9", [text("z", "done")], "finished")]);
      return jsonRes({}, 404);
    });
    const { result } = renderHook(() => useChat(undefined, { backoffMs: [0, 0, 0] }));
    await act(async () => {
      await result.current.send("a cup", []);
    });
    await waitFor(() => expect(result.current.items.some((i) => i.kind === "notice")).toBe(true));
    active = "r9"; // fal had it after all
    await act(async () => {
      await result.current.retry();
    });
    await waitFor(() => expect(result.current.items.some((i) => i.id.endsWith(":z"))).toBe(true));
    expect(calls(f, "/messages", "POST")).toHaveLength(1);
  });

  test("a failed second send does not re-attach to the first, finished run", async () => {
    let n = 0;
    const f = mockFetch((u) => {
      if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
      if (u.endsWith("/messages")) {
        if (n++ === 0) return sse([snap("r1", [text("a", "one")], "finished")]);
        throw new TypeError("network");
      }
      if (u.startsWith("/api/chats/c1?")) return jsonRes({ turns: [], spentUsd: 0 });
      if (u.startsWith("/api/responses/r1/stream")) return sse([snap("r1", [text("a", "one")], "finished")]);
      return jsonRes({}, 404);
    });
    const { result } = renderHook(() => useChat(undefined, { backoffMs: [0, 0, 0] }));
    await act(async () => {
      await result.current.send("one", []);
    });
    await act(async () => {
      await result.current.send("two", []);
    });
    expect(calls(f, "/api/responses/r1/stream")).toHaveLength(0);
    await waitFor(() => expect(result.current.items.at(-1)?.kind).toBe("notice"));
  });

  test("Stop before the first snapshot cancels the new run once its id arrives, not the old one", async () => {
    let push!: (e: StreamEvent) => void;
    const enc = new TextEncoder();
    let n = 0;
    const f = mockFetch((u) => {
      if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
      if (u.endsWith("/messages")) {
        if (n++ === 0) return sse([snap("r1", [text("a", "one")], "finished")]);
        return new Response(new ReadableStream<Uint8Array>({ start: (c) => void (push = (e) => c.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`))) }));
      }
      if (u.includes("/cancel")) return new Response(null, { status: 204 });
      return jsonRes({}, 404);
    });
    const { result } = renderHook(() => useChat(undefined, { backoffMs: [0, 0, 0] }));
    await act(async () => {
      await result.current.send("one", []);
    });
    await act(async () => {
      void result.current.send("two", []);
    });
    await act(async () => {
      await result.current.stop();
    });
    expect(calls(f, "/api/responses/r1/cancel")).toHaveLength(0);
    await act(async () => {
      push(snap("r2", [text("b", "two")]));
    });
    await waitFor(() => expect(calls(f, "/api/responses/r2/cancel")).toHaveLength(1));
  });
});

test("a run's cost reaches the history rail once it finishes, and an unknown cost is never shown as $0.00", async () => {
  let finished = false;
  mockFetch((u) => {
    if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
    if (u.endsWith("/messages")) {
      finished = true;
      return sse([snap("r1", [text("a", "x")], "finished")]);
    }
    if (u.startsWith("/api/chats/c1")) return jsonRes({ turns: [], spentUsd: 0.31 });
    return jsonRes({}, 404);
  });
  const { result } = renderHook(() => useChat(undefined, { backoffMs: [0, 0, 0] }));
  await act(async () => {
    await result.current.ensureChat();
  });
  expect(getChat("c1")?.spentUsd).toBeUndefined();
  await act(async () => {
    await result.current.send("make it", []);
  });
  expect(finished).toBe(true);
  await waitFor(() => expect(getChat("c1")?.spentUsd).toBe(0.31));
});

test("opening a chat does not rewrite its history row while it loads", async () => {
  upsertChat({ id: "c1", token: "t1", title: "x", updatedAt: 1, spentUsd: 0.42, summary: "1 image" });
  mockFetch(() => new Promise<Response>(() => {}));
  const writes = vi.fn();
  window.addEventListener("ca-chats", writes);
  renderHook(() => useChat("c1", { backoffMs: [0, 0, 0] }));
  await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  window.removeEventListener("ca-chats", writes);
  expect(writes).not.toHaveBeenCalled();
});

test("a chat the server forgot opens from this browser's copy, and one with no copy is missing", async () => {
  upsertChat({ id: "c1", token: "t1", title: "x", updatedAt: 1, spentUsd: 0.08 });
  let gone = false;
  mockFetch((u) => {
    if (gone) return jsonRes({ code: "not-found" }, 404);
    if (u.startsWith("/api/chats/c1?")) return jsonRes({ turns: [{ responseId: "r1", user: { kind: "user", id: "u", text: "a cup", attachments: [] }, items: [text("a", "here")] }], spentUsd: 0.08 });
    return jsonRes({}, 404);
  });
  const first = renderHook(() => useChat("c1"));
  await waitFor(() => expect(first.result.current.items).toHaveLength(2));
  first.unmount();

  gone = true;
  const onMissing = vi.fn();
  const onSavedCopy = vi.fn();
  const again = renderHook(() => useChat("c1", { onMissing, onSavedCopy }));
  await waitFor(() => expect(again.result.current.items).toHaveLength(2));
  expect(onSavedCopy).toHaveBeenCalled();
  expect(onMissing).not.toHaveBeenCalled();
  expect(getChat("c1")?.spentUsd).toBe(0.08);

  upsertChat({ id: "c2", token: "t", title: "y", updatedAt: 1 });
  renderHook(() => useChat("c2", { onMissing }));
  await waitFor(() => expect(onMissing).toHaveBeenCalled());
});

test("a server hiccup on load is retried, and never forgets a running response", async () => {
  upsertChat({ id: "c1", token: "t1", title: "x", updatedAt: 1, activeResponseId: "r2" });
  localStorage.setItem("ca_turns_v1:c1", JSON.stringify({ at: 1, turns: [{ key: "r1", responseId: "r1", user: { kind: "user", id: "u", text: "a cup", attachments: [] }, items: [] }] }));
  const f = mockFetch(() => jsonRes({}, 502));
  const onSavedCopy = vi.fn();
  renderHook(() => useChat("c1", { onSavedCopy, backoffMs: [0, 0, 0] }));
  await waitFor(() => expect(onSavedCopy).toHaveBeenCalled());
  expect(calls(f, "/api/chats/c1?")).toHaveLength(4);
  expect(getChat("c1")?.activeResponseId).toBe("r2");
});

test("leaving the screen drops the stream of a chat created here", async () => {
  let signal: AbortSignal | null | undefined;
  mockFetch((u, i) => {
    if (u === "/api/chats") return jsonRes({ id: "c1", token: "t1" });
    signal = i?.signal;
    return sse([snap("r1", [text("a", "x")])], true);
  });
  const h = renderHook(() => useChat(undefined));
  await act(async () => void h.result.current.send("a cup", []));
  await waitFor(() => expect(signal).toBeDefined());
  h.unmount();
  expect(signal?.aborted).toBe(true);
});

test("a chat that began with an upload takes its name from the first message", async () => {
  mockFetch((u) => (u === "/api/chats" ? jsonRes({ id: "c1", token: "t1" }) : u.endsWith("/messages") ? sse([snap("r1", [text("a", "x")], "finished")]) : jsonRes({}, 404)));
  const { result } = renderHook(() => useChat(undefined));
  await act(async () => void (await result.current.ensureChat()));
  expect(getChat("c1")?.title).toBe("New chat");
  await act(async () => void (await result.current.send("paint my photo", [])));
  expect(getChat("c1")?.title).toBe("paint my photo");
  await act(async () => void (await result.current.send("warmer", [])));
  expect(getChat("c1")?.title).toBe("paint my photo");
});
