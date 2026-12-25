/**
 * One open chat: loads it, sends, re-attaches, answers, stops.
 * Every snapshot replaces its response's items; nothing is appended.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { COPY, type AgentAnswer, type AgentPhase, type AttachmentRef, type StreamEvent, type ThreadItem } from "../shared/types";
import { getChat, patchChat, upsertChat } from "./history";
import { mergeTurns, savedTurns, saveTurns } from "./saved";
import { readSse } from "./sse";
import { MAX_MESSAGE, withBrand } from "./brand";
import { summarize } from "./summary";

type End = "finished" | "waiting" | "detached" | "error";
type UserItem = Extract<ThreadItem, { kind: "user" }>;
type Notice = Extract<ThreadItem, { kind: "notice" }>;
export type Turn = { key: string; responseId?: string; user: UserItem; items: ThreadItem[] };
export type ChatStatus = "idle" | "running" | "waiting" | "error";

/** `spentKnown`: spentUsd came from the server. Until then the rail keeps what it had. */
export type ChatState = { turns: Turn[]; status: ChatStatus; spentUsd: number; spentKnown: boolean; notice?: Notice; loading: boolean };
export const initialChat: ChatState = { turns: [], status: "idle", spentUsd: 0, spentKnown: false, loading: false };

export type ChatAction =
  | { type: "reset" }
  | { type: "loading" }
  | { type: "load"; turns: Turn[]; spentUsd: number; spentKnown?: boolean }
  | { type: "user"; key: string; text: string; attachments: AttachmentRef[] }
  | { type: "event"; event: StreamEvent }
  | { type: "status"; status: ChatStatus }
  | { type: "spent"; spentUsd: number }
  | { type: "notice"; notice: Notice };

const statusOf = (phase: AgentPhase): ChatStatus =>
  phase === "finished" ? "idle" : phase === "waiting_for_input" ? "waiting" : "running";

export function chatReducer(s: ChatState, a: ChatAction): ChatState {
  switch (a.type) {
    case "reset":
      return initialChat;
    case "loading":
      return { ...initialChat, loading: true };
    case "load":
      return { ...s, turns: a.turns, spentUsd: a.spentUsd, spentKnown: a.spentKnown ?? true, loading: false, notice: undefined };
    case "spent":
      return { ...s, spentUsd: a.spentUsd, spentKnown: true };
    case "user":
      return {
        ...s,
        status: "running",
        notice: undefined,
        turns: [...s.turns, { key: a.key, user: { kind: "user", id: `${a.key}:user`, text: a.text, attachments: a.attachments }, items: [] }],
      };
    case "event": {
      const e = a.event;
      if (e.type !== "snapshot") return s;
      let i = s.turns.findIndex((t) => t.responseId === e.responseId);
      if (i < 0) i = s.turns.findLastIndex((t) => !t.responseId);
      if (i < 0) return s;
      const turns = s.turns.slice();
      turns[i] = { ...turns[i], responseId: e.responseId, items: e.items };
      return { ...s, turns, status: statusOf(e.phase), notice: undefined };
    }
    case "status":
      return { ...s, status: a.status };
    case "notice":
      return { ...s, status: "error", notice: a.notice };
  }
}

export type UseChatOptions = {
  onCreated?: (id: string) => void;
  onUnauthorized?: () => void;
  onMissing?: () => void;
  backoffMs?: number[];
  /** The server couldn't bring this chat back; the thread is this browser's copy. */
  onSavedCopy?: () => void;
  /** Results made outside fal (Pollo): counted in the rail's summary and cost. */
  extra?: { items: ThreadItem[]; spentUsd: number };
};

const notice = (text: string, action?: Notice["action"]): Notice => ({ kind: "notice", id: `client:${Date.now()}`, tone: "error", text, action });

const ERRORS: Record<string, Notice> = {
  "daily-limit": notice("You've used today's 5 runs. Come back tomorrow, or watch the demo chat.", "demo"),
  "not-open": notice("Paid runs aren't open to new accounts yet. Free pictures are, or watch the demo chat.", "demo"),
  busy: notice("Another message is still running. Wait for it to finish, or stop it first."),
  "out-of-credit": notice(COPY.outOfCredit, "demo"),
  "agent-key": notice("The agent isn't available right now. Try the demo chat.", "demo"),
  network: notice("The connection dropped. Your request may still be running.", "retry"),
  upstream: notice("The agent didn't answer. Try again in a moment.", "retry"),
};

export function useChat(chatId?: string, opts: UseChatOptions = {}) {
  const [state, dispatch] = useReducer(chatReducer, initialChat);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const chat = useRef<{ id: string; token: string } | null>(null);
  const busy = useRef(false);
  const live = useRef<AbortController | null>(null);
  const responseId = useRef<string | undefined>(undefined);
  const lastSend = useRef<{ text: string; attachments: AttachmentRef[]; guided?: boolean; brand?: string } | null>(null);
  const creating = useRef<Promise<{ id: string; token: string }> | null>(null);
  /** A chat this hook created: when the URL changes to it, keep the live state and stream. */
  const createdHere = useRef<string | null>(null);
  /** Stop was pressed before the new run had an id: cancel it as soon as one arrives. */
  const pendingStop = useRef(false);

  /** The open chat, created on first need (a send or an upload). Parallel callers share one request. */
  const ensure = useCallback((title: string): Promise<{ id: string; token: string }> => {
    if (chat.current) return Promise.resolve(chat.current);
    creating.current ??= (async () => {
      const res = await fetch("/api/chats", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (res.status === 401) {
        optsRef.current.onUnauthorized?.();
        throw new CodeError("no-session");
      }
      if (!res.ok) throw await codeOf(res);
      const c = (await res.json()) as { id: string; token: string };
      chat.current = c;
      createdHere.current = c.id;
      upsertChat({ id: c.id, token: c.token, title, updatedAt: Date.now() });
      optsRef.current.onCreated?.(c.id);
      return c;
    })().finally(() => {
      creating.current = null;
    });
    return creating.current;
  }, []);

  async function cancel(rid: string) {
    const c = chat.current;
    if (!c) return;
    await fetch(`/api/responses/${rid}/cancel`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat: c.id, token: c.token }),
    }).catch(() => {});
  }

  const backoff = () => optsRef.current.backoffMs ?? [1000, 2000, 4000];

  /** Reads one SSE response. Returns how the stream ended. */
  /** The stream carries no cost; after a run finishes, read what the chat has cost so far. */
  const refreshSpent = useCallback(async (c: { id: string; token: string }) => {
    try {
      const res = await fetch(`/api/chats/${c.id}?token=${encodeURIComponent(c.token)}`);
      if (!res.ok) return;
      const { spentUsd } = (await res.json()) as { spentUsd?: unknown };
      if (typeof spentUsd === "number" && chat.current?.id === c.id) dispatch({ type: "spent", spentUsd });
    } catch {
      // A missed cost is not worth an error: the rail keeps what it had until the chat is opened again.
    }
  }, []);

  const follow = useCallback(async (res: Response, signal: AbortSignal): Promise<End> => {
    const r: { end: End } = { end: "detached" };
    await readSse(
      res,
      (e) => {
        if (e.type === "snapshot") {
          if (responseId.current !== e.responseId) {
            responseId.current = e.responseId;
            if (chat.current) patchChat(chat.current.id, { activeResponseId: e.responseId, updatedAt: Date.now() });
            if (pendingStop.current) {
              pendingStop.current = false;
              void cancel(e.responseId);
            }
          }
          r.end = e.phase === "finished" ? "finished" : e.phase === "waiting_for_input" ? "waiting" : "detached";
        } else if (e.type === "detached") {
          r.end = "detached";
        } else if (e.type === "error") {
          r.end = "error";
          dispatch({ type: "notice", notice: ERRORS[e.code] ?? ERRORS.upstream });
        }
        dispatch({ type: "event", event: e });
      },
      signal,
    );
    if (r.end === "finished" && chat.current) {
      patchChat(chat.current.id, { activeResponseId: undefined });
      void refreshSpent(chat.current);
    }
    return r.end;
  }, [refreshSpent]);

  /** Re-attach to a running response, with backoff. Never starts a new run. */
  const reattach = useCallback(
    async (rid: string, signal: AbortSignal): Promise<void> => {
      const c = chat.current;
      if (!c) return;
      const delays = backoff();
      let failures = 0;
      while (!signal.aborted) {
        if (failures >= delays.length) {
          dispatch({ type: "notice", notice: ERRORS.network });
          return;
        }
        await wait(failures === 0 ? 0 : delays[failures - 1], signal);
        if (signal.aborted) return;
        try {
          const res = await fetch(`/api/responses/${rid}/stream?chat=${c.id}&token=${encodeURIComponent(c.token)}`, { signal });
          if (res.status === 401) return optsRef.current.onUnauthorized?.();
          if (res.status === 404) {
            patchChat(c.id, { activeResponseId: undefined });
            dispatch({ type: "status", status: "idle" });
            return;
          }
          if (!res.ok) throw new Error(String(res.status));
          const end = await follow(res, signal);
          if (end !== "detached") return;
          failures = 0;
          await wait(delays[0], signal);
        } catch {
          if (signal.aborted) return;
          failures++;
          await wait(delays[failures - 1] ?? 0, signal);
        }
      }
    },
    [follow],
  );

  /**
   * A send dropped before any snapshot: fal may have started the run anyway. Ask the server,
   * and re-attach if so. Returns false when there is no run to follow (then a resend is safe).
   */
  const recover = useCallback(
    async (signal: AbortSignal): Promise<boolean> => {
      const c = chat.current;
      if (!c || signal.aborted) return false;
      try {
        const res = await fetch(`/api/chats/${c.id}?token=${encodeURIComponent(c.token)}`, { signal });
        if (!res.ok) return false;
        const data = (await res.json()) as { activeResponseId?: string };
        const rid = data.activeResponseId;
        if (!rid) return false;
        responseId.current = rid;
        patchChat(c.id, { activeResponseId: rid, updatedAt: Date.now() });
        dispatch({ type: "status", status: "running" });
        await reattach(rid, signal);
        return true;
      } catch {
        return false;
      }
    },
    [reattach],
  );

  const begin = () => {
    live.current?.abort();
    const ac = new AbortController();
    live.current = ac;
    return ac.signal;
  };

  // Load an existing chat, and re-attach to anything still running.
  useEffect(() => {
    if (chatId && chatId === createdHere.current) return;
    createdHere.current = null;
    live.current?.abort();
    responseId.current = undefined;
    busy.current = false;
    if (!chatId) {
      chat.current = null;
      dispatch({ type: "reset" });
      return;
    }
    const meta = getChat(chatId);
    if (!meta) {
      optsRef.current.onMissing?.();
      return;
    }
    chat.current = { id: meta.id, token: meta.token };
    const signal = begin();
    dispatch({ type: "loading" });
    (async () => {
      try {
        const load = () => fetch(`/api/chats/${chatId}?token=${encodeURIComponent(meta.token)}`, { signal });
        let res = await load();
        // A server hiccup passes: only a 404 means the chat is gone.
        for (const ms of backoff()) {
          if (res.status < 500) break;
          await wait(ms, signal);
          if (signal.aborted) return;
          res = await load();
        }
        if (res.status === 401) return optsRef.current.onUnauthorized?.();
        const saved = savedTurns(chatId);
        if (!res.ok && saved.length) {
          dispatch({ type: "load", turns: saved, spentUsd: 0, spentKnown: false });
          // Anything still running is kept for the next visit unless the chat is gone.
          if (res.status === 404) patchChat(chatId, { activeResponseId: undefined });
          return optsRef.current.onSavedCopy?.();
        }
        if (res.status === 404) return optsRef.current.onMissing?.();
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { turns: (Omit<Turn, "key"> & { responseId: string })[]; activeResponseId?: string; spentUsd: number };
        dispatch({ type: "load", turns: mergeTurns(saved, data.turns.map((t) => ({ ...t, key: t.responseId }))), spentUsd: data.spentUsd });
        const rid = data.activeResponseId ?? meta.activeResponseId;
        if (rid) {
          responseId.current = rid;
          dispatch({ type: "status", status: "running" });
          await reattach(rid, signal);
        } else if (meta.activeResponseId) {
          patchChat(chatId, { activeResponseId: undefined });
        }
      } catch {
        if (!signal.aborted) dispatch({ type: "notice", notice: { ...ERRORS.upstream, text: "This chat didn't load. Try again." } });
      }
    })();
    return () => live.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId]);

  // Leaving the screen drops the connection, also for a chat created here. fal keeps the run.
  useEffect(() => () => live.current?.abort(), []);

  /** Before signing out: a reply still on its way must not bring the session cookie back. */
  const disconnect = useCallback(() => live.current?.abort(), []);

  const send = useCallback(
    async (text: string, attachments: AttachmentRef[], opts: { guided?: boolean; brand?: string } = {}) => {
      if (busy.current || (!text.trim() && attachments.length === 0)) return;
      busy.current = true;
      responseId.current = undefined; // the previous turn's run is not this one
      pendingStop.current = false;
      lastSend.current = { text, attachments, guided: opts.guided, brand: opts.brand };
      // The brand line goes to the agent with a Guided message; the chat's title stays the person's words.
      const sent = opts.guided && opts.brand ? withBrand(text, opts.brand, MAX_MESSAGE) : text;
      const signal = begin();
      const key = `local-${Date.now()}`;
      dispatch({ type: "user", key, text: sent, attachments });
      try {
        const title = titleOf(text, attachments);
        const c = await ensure(title);
        // An upload made the chat before there were any words to name it with.
        patchChat(c.id, { updatedAt: Date.now(), ...(getChat(c.id)?.title === UPLOAD_TITLE ? { title } : {}) });
        const res = await fetch(`/api/chats/${c.id}/messages`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: c.token, text: sent, attachments, guided: opts.guided === true }),
          signal,
        });
        if (res.status === 401) return optsRef.current.onUnauthorized?.();
        if (!res.ok) throw await codeOf(res);
        const end = await follow(res, signal);
        if (end === "detached" && responseId.current) await reattach(responseId.current, signal);
      } catch (e) {
        if (signal.aborted) return;
        if (responseId.current && e instanceof TypeError) {
          await reattach(responseId.current, signal);
        } else if (e instanceof TypeError && (await recover(signal))) {
          // fal had started the run; we are following it now
        } else {
          const code = e instanceof CodeError ? e.code : "network";
          if (code === "no-session") return;
          dispatch({ type: "notice", notice: ERRORS[code] ?? ERRORS.upstream });
        }
      } finally {
        busy.current = false;
      }
    },
    [ensure, follow, reattach, recover],
  );

  const ensureChat = useCallback(async () => {
    const c = await ensure(UPLOAD_TITLE);
    return { chat: c.id, token: c.token };
  }, [ensure]);

  const answer = useCallback(
    async (item: Extract<ThreadItem, { kind: "question" | "approval" | "shot" }>, value: AgentAnswer, idempotencyKey: string) => {
      const c = chat.current;
      if (!c) throw new Error("no chat");
      const res = await fetch(`/api/responses/${item.responseId}/answer`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat: c.id, token: c.token, inputRequestId: item.inputRequestId, answer: value, idempotencyKey }),
      });
      if (res.status === 401) return optsRef.current.onUnauthorized?.();
      if (!res.ok) throw await codeOf(res);
      responseId.current = item.responseId;
      patchChat(c.id, { activeResponseId: item.responseId, updatedAt: Date.now() });
      dispatch({ type: "status", status: "running" });
      void reattach(item.responseId, begin());
    },
    [reattach],
  );

  const stop = useCallback(async () => {
    const rid = responseId.current;
    if (rid) await cancel(rid);
    else pendingStop.current = true;
  }, []);

  /** For a dropped connection: re-attach. For a failed run: send the last message again. */
  const retry = useCallback(async () => {
    const rid = responseId.current;
    const lastTurn = state.turns.at(-1);
    const failed = lastTurn?.items.some((i) => i.kind === "notice" && i.action === "retry");
    if (rid && !failed && state.notice) {
      dispatch({ type: "status", status: "running" });
      await reattach(rid, begin());
    } else if (!rid && !failed && (await recover(begin()))) {
      // the dropped send had started a run after all
    } else if (lastSend.current ?? lastTurn) {
      const again = lastSend.current ?? { text: lastTurn!.user.text, attachments: lastTurn!.user.attachments };
      await send(again.text, again.attachments, "guided" in again ? { guided: again.guided, brand: again.brand } : {});
    }
  }, [reattach, recover, send, state.notice, state.turns]);

  const startNew = useCallback(() => {
    live.current?.abort();
    chat.current = null;
    createdHere.current = null;
    responseId.current = undefined;
    busy.current = false;
    dispatch({ type: "reset" });
  }, []);

  const items = useMemo(() => {
    const flat = flattenTurns(state.turns);
    return state.notice ? [...flat, state.notice] : flat;
  }, [state.turns, state.notice]);

  // Keep a copy to reopen from, once a turn has settled (not on every snapshot).
  const settled = state.status !== "running" && !state.loading;
  useEffect(() => {
    if (settled && chat.current && state.turns.length) saveTurns(chat.current.id, state.turns);
  }, [settled, state.turns]);

  // Keep the history rail's row current: what this chat cost and what it made. Writes only on
  // change, so a stream of snapshots does not rewrite storage each time.
  const extraItems = opts.extra?.items;
  const extraSpent = opts.extra?.spentUsd ?? 0;
  const summary = useMemo(() => summarize(extraItems?.length ? [...items, ...extraItems] : items), [items, extraItems]);
  const chatIdNow = chat.current?.id;
  useEffect(() => {
    if (!chatIdNow) return;
    const cur = getChat(chatIdNow);
    if (!cur) return;
    const spent = state.loading || !state.spentKnown ? cur.spentUsd : Math.round((state.spentUsd + extraSpent) * 10000) / 10000;
    const made = summary ?? cur.summary;
    if (cur.spentUsd === spent && cur.summary === made) return;
    patchChat(chatIdNow, { spentUsd: spent, summary: made });
  }, [chatIdNow, state.spentUsd, state.spentKnown, state.loading, summary, extraSpent]);

  return {
    items,
    status: state.status,
    loading: state.loading,
    spentUsd: state.spentUsd,
    chatId: chat.current?.id,
    chatToken: chat.current?.token,
    send,
    ensureChat,
    answer,
    stop,
    retry,
    startNew,
    disconnect,
  };
}

class CodeError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

async function codeOf(res: Response): Promise<CodeError> {
  try {
    const b = (await res.json()) as { code?: string };
    return new CodeError(b.code ?? "upstream");
  } catch {
    return new CodeError("upstream");
  }
}

const UPLOAD_TITLE = "New chat";

/**
 * One list for the thread. fal ids are only unique within a response (and the mock
 * fixtures reuse them), so each item's id and morph id are namespaced by its turn:
 * React keys stay unique and a new result never steals an older one's layoutId.
 */
export function flattenTurns(turns: Turn[]): ThreadItem[] {
  return turns.flatMap((t) => [
    t.user as ThreadItem,
    ...t.items.map((i): ThreadItem => {
      const id = `${t.key}:${i.id}`;
      return "layoutId" in i ? { ...i, id, layoutId: `${t.key}:${i.layoutId}` } : { ...i, id };
    }),
  ]);
}

function titleOf(text: string, attachments: AttachmentRef[]): string {
  const t = text.trim().replace(/\s+/g, " ");
  return (t || (attachments.length ? "Edit an upload" : "New chat")).slice(0, 60);
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true });
  });
}
