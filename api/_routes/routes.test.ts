// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { setAgentSource, type AgentSource } from "../_lib/agent-source.js";
import guidedFixture from "../../fixtures/runs/guided.json" with { type: "json" };
import { createMockSource } from "../_lib/mock-source.js";
import { hashPassword } from "../_lib/auth.js";
import { DELETE as deleteSession, GET as getSession, POST as postSession, resetAttempts } from "./session.js";
import { POST as postChat } from "./chats/index.js";
import { GET as getChat } from "./chats/[id].js";
import { POST as postMessage } from "./chats/[id]/messages.js";
import { GET as getStream } from "./responses/[id]/stream.js";
import { POST as postAnswer } from "./responses/[id]/answer.js";
import { POST as postCancel } from "./responses/[id]/cancel.js";
import { POST as postPolloRun } from "./pollo/runs.js";
import { GET as getPolloTask } from "./pollo/tasks/[id].js";
import { createMockPollo, setPolloClient, type PolloClient } from "../_lib/pollo.js";
import { COPY, type AgentSnapshot, type StreamEvent } from "../../src/shared/types.js";

const B = "http://localhost";
const GOOD = { login: "reviewer", password: "tram-42-window" };
const OTHER = { login: "diwakar", password: "coffee-7-linen" };
const LOGINS = (await Promise.all([GOOD, OTHER].map(async (l) => `${l.login}:${await hashPassword(l.password)}`))).join(",");

beforeEach(() => {
  process.env.SESSION_SECRET = "test-secret-0123456789abcdef0123456789abcdef";
  process.env.LOGINS = LOGINS;
  resetAttempts();
  setAgentSource(createMockSource({ delayMs: 0 }));
  setPolloClient(createMockPollo());
});

function post(path: string, body: unknown, cookie?: string) {
  return new Request(B + path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
}
const get = (path: string, cookie?: string) => new Request(B + path, { headers: cookie ? { cookie } : {} });
const sessionOf = (r: Response) => JSON.parse(Buffer.from(cookieOf(r).split("=")[1].split(".")[0], "base64url").toString());
const cookieOf = (r: Response) => (r.headers.get("set-cookie") ?? "").split(";")[0];

async function events(r: Response): Promise<StreamEvent[]> {
  const text = await r.text();
  return text
    .split("\n\n")
    .filter((b) => b.startsWith("data: "))
    .map((b) => JSON.parse(b.slice(6)) as StreamEvent);
}

async function login(as = GOOD) {
  const r = await postSession(post("/api/session", as));
  return cookieOf(r);
}
async function newChat(cookie: string) {
  const r = await postChat(post("/api/chats", { title: "t" }, cookie));
  return (await r.json()) as { id: string; token: string };
}
async function send(cookie: string, chat: { id: string; token: string }, text: string) {
  return postMessage(post(`/api/chats/${chat.id}/messages`, { token: chat.token, text, attachments: [] }, cookie));
}

describe("session", () => {
  test("login ID and password set the cookie", async () => {
    const r = await postSession(post("/api/session", GOOD));
    expect(r.status).toBe(204);
    expect(r.headers.get("set-cookie")).toMatch(/^ca_session=.+HttpOnly/);
    const who = await getSession(get("/api/session", cookieOf(r)));
    expect(await who.json()).toMatchObject({ login: "reviewer" });
  });

  test("a wrong password and an unknown login look the same", async () => {
    for (const bad of [{ ...GOOD, password: "nope" }, { login: "nobody", password: "nope" }, { code: "tram-42" }, {}]) {
      const r = await postSession(post("/api/session", bad));
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ code: "bad-login" });
    }
  });

  test("ten wrong tries lock that login out for a while, others still get in", async () => {
    const burst = await Promise.all(Array.from({ length: 12 }, () => postSession(post("/api/session", { ...GOOD, password: "nope" }))));
    expect(burst.map((r) => r.status).sort()).toEqual([...Array(10).fill(401), 429, 429]);
    const r = await postSession(post("/api/session", GOOD));
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ code: "too-many" });
    expect((await postSession(post("/api/session", OTHER))).status).toBe(204);
  });

  test("trying many login IDs from one address is limited too", async () => {
    const tries = await Promise.all(
      Array.from({ length: 42 }, (_, i) => postSession(post("/api/session", { login: `guess${i}`, password: "nope" }))),
    );
    expect(tries.filter((r) => r.status === 429)).toHaveLength(2);
  });

  test("signing out ends the session, and signing back in keeps the day's runs and the chats", async () => {
    let cookie = await login();
    const chat = await newChat(cookie);
    const r = await send(cookie, chat, "a cup");
    await r.text();
    cookie = cookieOf(r);
    const out = await deleteSession(new Request(`${B}/api/session`, { method: "DELETE", headers: { cookie } }));
    expect(out.status).toBe(204);
    const gone = cookieOf(out);
    expect((await getSession(get("/api/session", gone))).status).toBe(401);
    const again = await postSession(post("/api/session", GOOD, gone));
    expect(sessionOf(again).runs).toBe(1);
    expect((await getChat(get(`/api/chats/${chat.id}?token=${chat.token}`, cookieOf(again)))).status).toBe(200);
  });

  test("switching login on one browser doesn't carry the session over", async () => {
    const a = await login();
    const b = await postSession(post("/api/session", OTHER, a));
    expect(sessionOf(b)).toMatchObject({ login: "diwakar", runs: 0 });
    expect(sessionOf(b).ownerId).not.toBe(sessionOf(await postSession(post("/api/session", GOOD))).ownerId);
  });
});

describe("chats", () => {
  test("messages without session 401", async () => {
    const r = await postMessage(post("/api/chats/conv_x/messages", { token: "t", text: "hi", attachments: [] }));
    expect(r.status).toBe(401);
  });

  test("GET chat with foreign token → 404", async () => {
    const a = await login();
    const b = await login(OTHER);
    const chat = await newChat(a);
    expect((await getChat(get(`/api/chats/${chat.id}?token=${chat.token}`, a))).status).toBe(200);
    expect((await getChat(get(`/api/chats/${chat.id}?token=${chat.token}`, b))).status).toBe(404);
    expect((await getChat(get(`/api/chats/${chat.id}?token=wrong`, a))).status).toBe(404);
  });

  test("messages streams snapshot events then ends at finished", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    const r = await send(cookie, chat, "a ceramic cup");
    expect(r.headers.get("content-type")).toMatch(/text\/event-stream/);
    const ev = await events(r);
    expect(ev.every((e) => e.type === "snapshot")).toBe(true);
    const lastEv = ev.at(-1)!;
    expect(lastEv).toMatchObject({ type: "snapshot", phase: "finished", status: "completed" });
    const h = await (await getChat(get(`/api/chats/${chat.id}?token=${chat.token}`, cookieOf(r)))).json();
    expect(h.turns).toHaveLength(1);
    expect(h.turns[0].user).toMatchObject({ kind: "user", text: "a ceramic cup" });
    expect(h.turns[0].items.some((i: { kind: string }) => i.kind === "image")).toBe(true);
    expect(h.spentUsd).toBe(0);
  });

  test("auto-rejects cost approval and emits notice", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    const ev = await events(await send(cookie, chat, "something expensive"));
    const all = ev.flatMap((e) => (e.type === "snapshot" ? e.items : []));
    expect(all.some((i) => i.kind === "approval")).toBe(false);
    expect(all.some((i) => i.kind === "notice" && i.text === COPY.costCap)).toBe(true);
    expect(ev.at(-1)).toMatchObject({ phase: "finished", status: "completed" });
    expect((ev.at(-1) as Extract<StreamEvent, { type: "snapshot" }>).items.some((i) => i.kind === "video")).toBe(true);
  });

  test("sixth run in a day → 429 daily-limit", async () => {
    let cookie = await login();
    const chat = await newChat(cookie);
    for (let i = 0; i < 5; i++) {
      const r = await send(cookie, chat, "a cup");
      expect(r.status).toBe(200);
      await r.text();
      cookie = cookieOf(r);
    }
    const r = await send(cookie, chat, "a cup");
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ code: "daily-limit" });
  });

  test("second concurrent run → 409 busy", async () => {
    let cookie = await login();
    const chat = await newChat(cookie);
    const first = await send(cookie, chat, "drop this video");
    const ev = await events(first);
    expect(ev.at(-1)).toMatchObject({ type: "detached" });
    cookie = cookieOf(first);
    const second = await send(cookie, chat, "a cup");
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ code: "busy" });
  });
});

describe("responses", () => {
  test("stream route reattaches a dropped run", async () => {
    let cookie = await login();
    const chat = await newChat(cookie);
    const first = await send(cookie, chat, "drop this video");
    const ev = await events(first);
    cookie = cookieOf(first);
    const rid = (ev[0] as { responseId: string }).responseId;
    const again = await events(await getStream(get(`/api/responses/${rid}/stream?chat=${chat.id}&token=${chat.token}`, cookie)));
    expect(again.at(-1)).toMatchObject({ type: "snapshot", phase: "finished", status: "completed" });
    // Finished: the next message is no longer busy.
    const next = await send(cookie, chat, "a cup");
    expect(next.status).toBe(200);
  });

  test("stream route refuses a response from another chat", async () => {
    const cookie = await login();
    const a = await newChat(cookie);
    const b = await newChat(cookie);
    const ev = await events(await send(cookie, a, "a cup"));
    const rid = (ev[0] as { responseId: string }).responseId;
    const r = await getStream(get(`/api/responses/${rid}/stream?chat=${b.id}&token=${b.token}`, cookie));
    expect(r.status).toBe(404);
  });

  test("answer resumes a question", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    const ev = await events(await send(cookie, chat, "which style?"));
    expect(ev.at(-1)).toMatchObject({ phase: "waiting_for_input" });
    const rid = (ev[0] as { responseId: string }).responseId;
    const r = await postAnswer(
      post(`/api/responses/${rid}/answer`, {
        chat: chat.id,
        token: chat.token,
        inputRequestId: "ir_1",
        answer: { kind: "answers", answers: [{ question_id: "q_1", selected_option_ids: ["o_clean"] }] },
        idempotencyKey: "k1",
      }, cookie),
    );
    expect(r.status).toBe(204);
    const after = await events(await getStream(get(`/api/responses/${rid}/stream?chat=${chat.id}&token=${chat.token}`, cookie)));
    expect(after.at(-1)).toMatchObject({ phase: "finished", status: "completed" });
  });

  test("cancel returns 204", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    const ev = await events(await send(cookie, chat, "drop"));
    const rid = (ev[0] as { responseId: string }).responseId;
    const r = await postCancel(post(`/api/responses/${rid}/cancel`, { chat: chat.id, token: chat.token }, cookie));
    expect(r.status).toBe(204);
    const bad = await postCancel(post(`/api/responses/${rid}/cancel`, { chat: chat.id, token: "nope" }, cookie));
    expect(bad.status).toBe(404);
  });
});

describe("guided", () => {
  test("a guided message stops at the shot; reject ends it, approve makes the images", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    const r = await postMessage(post(`/api/chats/${chat.id}/messages`, { token: chat.token, text: "a ceramic cup", attachments: [], guided: true }, cookie));
    const ev = await events(r);
    const last = ev.at(-1) as Extract<StreamEvent, { type: "snapshot" }>;
    expect(last.phase).toBe("waiting_for_input");
    const shot = last.items.find((i) => i.kind === "shot");
    expect(shot).toMatchObject({ state: "pending" });
    const rid = last.responseId;
    const a = await postAnswer(
      post(`/api/responses/${rid}/answer`, {
        chat: chat.id,
        token: chat.token,
        inputRequestId: "ir_shot",
        answer: { kind: "approval", decision: "reject" },
        idempotencyKey: "k-reject",
      }, cookieOf(r)),
    );
    expect(a.status).toBe(204);
    const after = await events(await getStream(get(`/api/responses/${rid}/stream?chat=${chat.id}&token=${chat.token}`, cookieOf(r))));
    const end = after.at(-1) as Extract<StreamEvent, { type: "snapshot" }>;
    expect(end).toMatchObject({ phase: "finished" });
    expect(end.items.find((i) => i.kind === "shot")).toMatchObject({ state: "rejected" });
    expect(end.items.some((i) => i.kind === "image")).toBe(false);
  });

  test("approve makes the images", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    const r = await postMessage(post(`/api/chats/${chat.id}/messages`, { token: chat.token, text: "a ceramic cup", attachments: [], guided: true }, cookie));
    const rid = ((await events(r)).at(-1) as { responseId: string }).responseId;
    await postAnswer(post(`/api/responses/${rid}/answer`, { chat: chat.id, token: chat.token, inputRequestId: "ir_shot", answer: { kind: "approval", decision: "approve" }, idempotencyKey: "k-ok" }, cookieOf(r)));
    const after = await events(await getStream(get(`/api/responses/${rid}/stream?chat=${chat.id}&token=${chat.token}`, cookieOf(r))));
    const end = after.at(-1) as Extract<StreamEvent, { type: "snapshot" }>;
    expect(end.items.find((i) => i.kind === "shot")).toMatchObject({ state: "approved" });
    expect(end.items.some((i) => i.kind === "image")).toBe(true);
  });

  /** fal's plan from the guided fixture, its approval worded with a price, as `retrieve` returns it. */
  function pricedShot(chatId: string, estimated: number) {
    const s = structuredClone(guidedFixture.snapshots.at(-1)) as unknown as AgentSnapshot;
    s.fal.conversation_id = chatId;
    (s.output.find((o) => o.type === "fal.input_request") as { prompt: string }).prompt = "This will cost about $0.40. Go ahead?";
    s.usage = { cost: { estimated } };
    return s;
  }
  function approve(rid: string, chat: { id: string; token: string }, cookie: string) {
    return postAnswer(post(`/api/responses/${rid}/answer`, { chat: chat.id, token: chat.token, inputRequestId: "ir_shot", answer: { kind: "approval", decision: "approve" }, idempotencyKey: "k-cost" }, cookie));
  }
  function withRetrieve(snap: AgentSnapshot) {
    const answer = vi.fn(async () => {});
    setAgentSource({ ...createMockSource(), retrieve: async () => snap, answer } as AgentSource);
    return answer;
  }

  test("a priced approval outside a guided run can't be approved", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    const answer = withRetrieve(pricedShot(chat.id, 0.08));
    const a = await approve("resp_guided", chat, cookie);
    expect(a.status).toBe(400);
    expect(await a.json()).toEqual({ code: "over-cap" });
    expect(answer).not.toHaveBeenCalled();
  });

  test("a guided run's priced shot is approved only within the cap", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    const r = await postMessage(post(`/api/chats/${chat.id}/messages`, { token: chat.token, text: "a ceramic cup", attachments: [], guided: true }, cookie));
    const rid = ((await events(r)).at(-1) as { responseId: string }).responseId;
    const over = withRetrieve(pricedShot(chat.id, 0.4));
    expect((await approve(rid, chat, cookieOf(r))).status).toBe(400);
    expect(over).not.toHaveBeenCalled();
    const ok = withRetrieve(pricedShot(chat.id, 0.08));
    expect((await approve(rid, chat, cookieOf(r))).status).toBe(204);
    expect(ok).toHaveBeenCalled();
  });
});

describe("pollo", () => {
  const img = { modelId: "nano-banana-2", prompt: "a red chair", aspect: "1:1" };
  const vid = { modelId: "seedance-2-0-fast", prompt: "a red chair turning", aspect: "16:9" };
  type Run = { tasks: { index: number; taskId?: string; ticket?: string; error?: string }[]; priceUsd: number };

  function run(cookie: string, chat: { id: string; token: string }, shots: unknown[]) {
    return postPolloRun(post("/api/pollo/runs", { chatId: chat.id, token: chat.token, shots }, cookie));
  }
  const status = (id: string, ticket: string, cookie: string) =>
    getPolloTask(get(`/api/pollo/tasks/${id}?ticket=${encodeURIComponent(ticket)}`, cookie));

  test("starts every shot, prices the card and takes one run", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    const r = await run(cookie, chat, [img, img]);
    expect(r.status).toBe(200);
    const b = (await r.json()) as Run;
    expect(b.priceUsd).toBe(0.134);
    expect(b.tasks).toHaveLength(2);
    expect(b.tasks.every((t) => t.taskId && t.ticket)).toBe(true);
    const s = JSON.parse(Buffer.from(cookieOf(r).split("=")[1].split(".")[0], "base64url").toString());
    expect(s.runs).toBe(1);
  });


  test("a guided card's Pollo run uses the run its message already took, once", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    const m = await postMessage(post(`/api/chats/${chat.id}/messages`, { token: chat.token, text: "a ceramic cup", attachments: [], guided: true }, cookie));
    const rid = ((await events(m)).at(-1) as { responseId: string }).responseId;
    expect(sessionOf(m).runs).toBe(1);
    const shot = { responseId: rid, inputRequestId: "ir_shot" };
    const r = await postPolloRun(post("/api/pollo/runs", { chatId: chat.id, token: chat.token, shots: [img], shot }, cookieOf(m)));
    expect(r.status).toBe(200);
    expect(sessionOf(r).runs).toBe(1);
    const again = await postPolloRun(post("/api/pollo/runs", { chatId: chat.id, token: chat.token, shots: [img], shot }, cookieOf(r)));
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ code: "already-run" });
  });

  test("only one card per guided message rides on its run", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    const m = await postMessage(post(`/api/chats/${chat.id}/messages`, { token: chat.token, text: "a ceramic cup", attachments: [], guided: true }, cookie));
    const rid = ((await events(m)).at(-1) as { responseId: string }).responseId;
    const r1 = await postPolloRun(post("/api/pollo/runs", { chatId: chat.id, token: chat.token, shots: [img], shot: { responseId: rid, inputRequestId: "ir_shot" } }, cookieOf(m)));
    expect(sessionOf(r1).runs).toBe(1);
    const r2 = await postPolloRun(post("/api/pollo/runs", { chatId: chat.id, token: chat.token, shots: [img], shot: { responseId: rid, inputRequestId: "ir_made_up" } }, cookieOf(r1)));
    expect(r2.status).toBe(200);
    expect(sessionOf(r2).runs).toBe(2);
  });

  test("a card from a run this session didn't send guided still takes a run", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    const r = await postPolloRun(post("/api/pollo/runs", { chatId: chat.id, token: chat.token, shots: [img], shot: { responseId: "resp_other", inputRequestId: "ir_x" } }, cookie));
    expect(r.status).toBe(200);
    expect(sessionOf(r).runs).toBe(1);
  });

  test("status needs this session's ticket, then reports the result", async () => {
    const cookie = await login();
    const other = await login(OTHER);
    const chat = await newChat(cookie);
    const t = ((await (await run(cookie, chat, [img])).json()) as Run).tasks[0];
    expect((await status(t.taskId!, "forged", cookie)).status).toBe(404);
    expect((await status(t.taskId!, t.ticket!, other)).status).toBe(404);
    expect(await (await status(t.taskId!, t.ticket!, cookie)).json()).toEqual({ status: "processing" });
    expect(await (await status(t.taskId!, t.ticket!, cookie)).json()).toMatchObject({ status: "succeed", url: "/fixtures/media/sample.jpg" });
  });

  test("over the cap: 400 and nothing starts", async () => {
    const submit = vi.fn();
    setPolloClient({ ...createMockPollo(), submit } as unknown as PolloClient);
    const cookie = await login();
    const chat = await newChat(cookie);
    const r = await run(cookie, chat, [img, vid]);
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ code: "over-cap", priceUsd: 0.2902 });
    expect(submit).not.toHaveBeenCalled();
  });

  test("a shot outside the table: 400", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    expect((await run(cookie, chat, [{ ...img, modelId: "flux" }])).status).toBe(400);
    expect((await run(cookie, chat, [])).status).toBe(400);
    expect((await run(cookie, chat, [img, img, img, img, img])).status).toBe(400);
  });

  test("a foreign chat token: 404", async () => {
    const cookie = await login();
    const chat = await newChat(cookie);
    expect((await run(cookie, { ...chat, token: "nope" }, [img])).status).toBe(404);
  });

  test("one failed submit of two still answers 200 and uses the run", async () => {
    const mock = createMockPollo();
    let n = 0;
    setPolloClient({
      mode: "mock",
      status: mock.status,
      submit: async (s) => {
        if (n++ === 1) throw new Error("CREDITS_INSUFFICIENT");
        return mock.submit(s);
      },
    });
    const cookie = await login();
    const chat = await newChat(cookie);
    const r = await run(cookie, chat, [img, img]);
    expect(r.status).toBe(200);
    const b = (await r.json()) as Run;
    expect(b.tasks[0].taskId).toBeTruthy();
    expect(b.tasks[1]).toEqual({ index: 1, error: "out-of-credit" });
    expect(r.headers.get("set-cookie")).toBeTruthy();
  });

  test("every submit failed: 502 and the run is not used", async () => {
    setPolloClient({ mode: "mock", status: createMockPollo().status, submit: async () => { throw new Error("boom"); } });
    const cookie = await login();
    const chat = await newChat(cookie);
    const r = await run(cookie, chat, [img]);
    expect(r.status).toBe(502);
    expect(r.headers.get("set-cookie")).toBeNull();
  });

  test("the sixth card in a day: 429", async () => {
    let cookie = await login();
    const chat = await newChat(cookie);
    for (let i = 0; i < 5; i++) {
      const r = await run(cookie, chat, [img]);
      expect(r.status).toBe(200);
      cookie = cookieOf(r);
    }
    const r = await run(cookie, chat, [img]);
    expect(r.status).toBe(429);
  });
});

test("a chat the mock server forgot takes a new message, but only from its owner", async () => {
  const cookie = await login();
  const chat = await newChat(cookie);
  setAgentSource(createMockSource({ delayMs: 0 })); // a fresh instance
  const r = await send(cookie, chat, "a cup");
  expect(r.status).toBe(200);
  expect((await events(r)).at(-1)).toMatchObject({ phase: "finished" });
  expect((await send(await login(OTHER), chat, "a cup")).status).toBe(404);
});
