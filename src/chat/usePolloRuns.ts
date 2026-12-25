/**
 * Shots sent to Pollo: start them, follow them, and show them under their shot card.
 * Pollo has no conversation to load them from, so they live in this browser (Pollo keeps the
 * files for two weeks).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { POLLO_MODELS, type PolloModelId, type PolloShot } from "../shared/pollo-models";
import { COPY, type TakeInfo, type ThreadItem } from "../shared/types";
import { getChat } from "./history";

export type PolloRun = {
  taskId: string;
  ticket: string;
  /** shotKey(shot): the shot's item id changes after a reload, its response and approval don't. */
  shotId: string;
  modelId: PolloModelId;
  prompt: string;
  startedAt: number;
  status: "processing" | "succeed" | "failed";
  url?: string;
  mimeType?: string;
  costUsd?: number;
  error?: string;
  /** The card step this run makes (a new aspect is a step of its own). Missing on runs stored before takes. */
  step?: number;
  /** Which take of its step, and how many takes the step has. */
  take?: number;
  of?: number;
  aspect?: string;
  kept?: boolean;
};

export type TakeLayout = { step: number; take: number; of: number };

const KEY = "ca_pollo_v1";
export const POLL_MS = 3000;
export const TIMEOUT_MS = 10 * 60 * 1000;

const ERROR_TEXT: Record<string, string> = {
  "out-of-credit": "Pollo is out of credit for this demo.",
  "daily-limit": "You've used today's 5 runs. Come back tomorrow, or watch the demo chat.",
  "not-open": "Paid runs aren't open to new accounts yet.",
  "over-cap": "That would cost over $0.25, the demo limit.",
  "already-run": "This card already ran on Pollo.",
  "bad-shot": "Check each prompt, then try again.",
};

function readAll(): Record<string, PolloRun[]> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, PolloRun[]>) : {};
  } catch {
    return {};
  }
}

function readRuns(chatId: string | undefined): PolloRun[] {
  if (!chatId) return [];
  const list = readAll()[chatId];
  return Array.isArray(list) ? list.filter((r) => r && typeof r.taskId === "string" && r.modelId in POLLO_MODELS) : [];
}

function writeRuns(chatId: string, runs: PolloRun[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [chatId]: runs }));
  } catch {
    // Storage full or blocked: the results still show until the page closes.
  }
}

export class PolloError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** The message for a code from /api/pollo, for a toast. */
export function polloErrorText(code: string): string {
  return ERROR_TEXT[code] ?? "Pollo didn't answer. Try again in a moment.";
}

function takeOf(r: PolloRun): TakeInfo | undefined {
  if (!r.of || r.of < 2) return undefined;
  return { group: `${r.shotId}:${r.step ?? 0}`, index: r.take ?? 0, of: r.of, kept: r.kept === true, taskId: r.taskId };
}

function toItems(r: PolloRun): ThreadItem[] {
  const take = takeOf(r);
  return toBareItems(r).map((i) => (take && (i.kind === "image" || i.kind === "video" || i.kind === "operation" || i.kind === "notice") ? { ...i, take } : i));
}

function toBareItems(r: PolloRun): ThreadItem[] {
  const model = POLLO_MODELS[r.modelId];
  const label = `Pollo · ${model.label}`;
  const opId = `pollo-op:${r.taskId}`;
  if (r.status === "processing") {
    return [{ kind: "operation", id: opId, name: model.kind === "video" ? "Video" : "Image", model: label, status: "in_progress" }];
  }
  if (r.status === "succeed" && r.url) {
    const kind = (r.mimeType ?? "").startsWith("video/") ? "video" : "image";
    return [
      {
        kind,
        id: `pollo:${r.taskId}`,
        artifactId: `pollo:${r.taskId}`,
        url: r.url,
        mimeType: r.mimeType ?? (kind === "video" ? "video/mp4" : "image/png"),
        layoutId: opId,
        label,
        source: "pollo",
        aspect: r.aspect,
      },
    ];
  }
  return [{ kind: "notice", id: `pollo:${r.taskId}`, tone: "error", text: r.error ?? COPY.failed }];
}

type Shot = Extract<ThreadItem, { kind: "shot" }>;
const shotKey = (s: Pick<Shot, "responseId" | "inputRequestId">) => `${s.responseId}:${s.inputRequestId}`;

/** Each shot's Pollo results go right after its card. */
export function withPollo(items: ThreadItem[], extra: (shot: Shot) => ThreadItem[]): ThreadItem[] {
  return items.flatMap((i) => (i.kind === "shot" ? [i, ...extra(i)] : [i]));
}

export function usePolloRuns(chatId: string | undefined) {
  const [runs, setRuns] = useState<PolloRun[]>(() => readRuns(chatId));
  /** A run was started or seen working in this tab: its results arrive live. */
  const [live, setLive] = useState(false);
  const current = useRef(chatId);

  useEffect(() => {
    current.current = chatId;
    setRuns(readRuns(chatId));
    setLive(false);
  }, [chatId]);

  const update = useCallback((id: string, fn: (rs: PolloRun[]) => PolloRun[]) => {
    const next = fn(readRuns(id));
    writeRuns(id, next);
    if (current.current === id) setRuns(next);
  }, []);

  const processing = runs.some((r) => r.status === "processing");
  useEffect(() => {
    if (!chatId || !processing) return;
    const id = chatId;
    let stopped = false;
    async function poll() {
      const now = Date.now();
      for (const r of readRuns(id).filter((x) => x.status === "processing")) {
        let patch: Partial<PolloRun> | null = null;
        // Past the timeout, ask Pollo once more: it may have finished (and charged) while nobody watched.
        const late = now - r.startedAt > TIMEOUT_MS;
        try {
          const res = await fetch(`/api/pollo/tasks/${encodeURIComponent(r.taskId)}?ticket=${encodeURIComponent(r.ticket)}`);
          if (res.status === 404) patch = { status: "failed", error: COPY.failed };
          else if (res.ok) {
            const b = (await res.json()) as Partial<PolloRun>;
            if (b.status === "succeed" && typeof b.url === "string") {
              patch = { status: "succeed", url: b.url, mimeType: b.mimeType, costUsd: b.costUsd ?? POLLO_MODELS[r.modelId].priceUsd };
            } else if (b.status === "failed") patch = { status: "failed", error: COPY.failed };
            else if (late) patch = { status: "failed", error: COPY.failed };
            else setLive(true);
          }
        } catch {
          // offline for a moment: try again on the next tick
        }
        if (stopped) return;
        if (patch) {
          const p = patch;
          update(id, (rs) => rs.map((x) => (x.taskId === r.taskId ? { ...x, ...p } : x)));
        }
      }
    }
    // The next poll waits for this one to finish, so a slow reply never stacks requests.
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      await poll();
      if (!stopped) t = setTimeout(() => void tick(), POLL_MS);
    };
    t = setTimeout(() => void tick(), POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(t);
    };
  }, [chatId, processing, update]);

  /** Starts on their way. Their replies carry the session cookie, so signing out waits for them. */
  const pending = useRef(new Set<Promise<unknown>>());
  const settled = useCallback(async () => void (await Promise.allSettled(pending.current)), []);

  const send = useCallback(
    async (shotId: string, shots: PolloShot[], layout: TakeLayout[], card: Pick<Shot, "responseId" | "inputRequestId"> | null) => {
      const meta = chatId ? getChat(chatId) : undefined;
      if (!chatId || !meta) throw new PolloError("no-chat");
      // Without a card the server takes a run of its own: a new aspect is new spending.
      const body = card
        ? { chatId, token: meta.token, shots, shot: { responseId: card.responseId, inputRequestId: card.inputRequestId } }
        : { chatId, token: meta.token, shots };
      const sent = fetch("/api/pollo/runs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      pending.current.add(sent);
      const res = await sent.finally(() => pending.current.delete(sent));
      const b = (await res.json().catch(() => ({}))) as {
        code?: string;
        tasks?: { index: number; taskId?: string; ticket?: string; error?: string }[];
      };
      if (!res.ok || !Array.isArray(b.tasks)) throw new PolloError(b.code ?? "upstream");
      const startedAt = Date.now();
      const added: PolloRun[] = b.tasks.map((t) => {
        const s = shots[t.index];
        const where = { ...(layout[t.index] ?? { step: t.index, take: 0, of: 1 }), aspect: s.aspect };
        return t.taskId && t.ticket
          ? { taskId: t.taskId, ticket: t.ticket, shotId, modelId: s.modelId, prompt: s.prompt, startedAt, status: "processing", ...where }
          : {
              taskId: `failed-${startedAt}-${t.index}`,
              ticket: "",
              shotId,
              modelId: s.modelId,
              prompt: s.prompt,
              startedAt,
              status: "failed",
              error: t.error === "out-of-credit" ? COPY.outOfCredit : COPY.failed,
              ...where,
            };
      });
      setLive(true);
      update(chatId!, (rs) => [...rs, ...added]);
    },
    [chatId, update],
  );

  const start = useCallback(
    (shot: Shot, shots: PolloShot[], opts: { layout?: TakeLayout[] } = {}) =>
      send(shotKey(shot), shots, opts.layout ?? shots.map((_, i) => ({ step: i, take: 0, of: 1 })), shot),
    [send],
  );

  /** Keep one take; the other takes of its step stop being kept. */
  const keep = useCallback(
    (taskId: string) => {
      if (!chatId) return;
      update(chatId, (rs) => {
        const r = rs.find((x) => x.taskId === taskId);
        if (!r) return rs;
        const step = r.step ?? 0;
        return rs.map((x) => (x.shotId === r.shotId && (x.step ?? 0) === step ? { ...x, kept: x.taskId === taskId } : x));
      });
    },
    [chatId, update],
  );

  /** Make a result again at another aspect, as a new step under the same card. */
  const newAspect = useCallback(
    async (taskId: string, aspect: string) => {
      const rs = readRuns(chatId);
      const r = rs.find((x) => x.taskId === taskId);
      if (!r) throw new PolloError("not-found");
      const step = Math.max(...rs.filter((x) => x.shotId === r.shotId).map((x, i) => x.step ?? i)) + 1;
      await send(r.shotId, [{ modelId: r.modelId, prompt: r.prompt, aspect }], [{ step, take: 0, of: 1 }], null);
    },
    [chatId, send],
  );

  const byShot = useMemo(() => {
    const m = new Map<string, ThreadItem[]>();
    const byCard = new Map<string, PolloRun[]>();
    for (const r of runs) byCard.set(r.shotId, [...(byCard.get(r.shotId) ?? []), r]);
    for (const [id, list] of byCard) {
      // Runs stored before takes have no step: their place in the card stands in for it.
      const ordered = list
        .map((r, i) => ({ r, i, step: r.step ?? i }))
        .sort((a, b) => a.step - b.step || (a.r.take ?? 0) - (b.r.take ?? 0) || a.i - b.i);
      m.set(id, ordered.flatMap((x) => toItems(x.r)));
    }
    return m;
  }, [runs]);

  const items = useCallback((shot: Shot) => byShot.get(shotKey(shot)) ?? [], [byShot]);
  const has = useCallback((shot: Shot) => byShot.has(shotKey(shot)), [byShot]);
  const spentUsd = useMemo(() => runs.reduce((sum, r) => sum + (r.status === "succeed" ? (r.costUsd ?? 0) : 0), 0), [runs]);
  const media = useMemo(() => [...byShot.values()].flat().filter((i) => i.kind === "image" || i.kind === "video"), [byShot]);

  return { start, keep, newAspect, items, has, live, spentUsd, media, settled };
}
