/**
 * Replays fixtures/runs/*.json with delays, behind the AgentSource interface.
 * Development and tests only: state lives in this process's memory.
 */
import type { AgentSnapshot } from "../../src/shared/types.js";
import type { AgentSource, UserTurn } from "./agent-source.js";
import image from "../../fixtures/runs/image.json" with { type: "json" };
import video from "../../fixtures/runs/video.json" with { type: "json" };
import question from "../../fixtures/runs/question.json" with { type: "json" };
import cost from "../../fixtures/runs/cost-approval.json" with { type: "json" };
import failed from "../../fixtures/runs/failed.json" with { type: "json" };
import credit from "../../fixtures/runs/out-of-credit.json" with { type: "json" };
import dropped from "../../fixtures/runs/dropped.json" with { type: "json" };
import guided from "../../fixtures/runs/guided.json" with { type: "json" };

type Fixture = {
  delayMs: number;
  snapshots: AgentSnapshot[];
  afterAnswer?: AgentSnapshot[];
  /** Played instead of afterAnswer when the answer is a rejection. */
  afterReject?: AgentSnapshot[];
  dropAfter?: number;
};

const FIXTURES = {
  image,
  video,
  question,
  "cost-approval": cost,
  failed,
  "out-of-credit": credit,
  dropped,
  guided,
} as unknown as Record<string, Fixture>;

export function pickFixture(text: string): string {
  const t = text.toLowerCase();
  if (t.includes("drop")) return "dropped";
  if (t.includes("credit")) return "out-of-credit";
  if (t.includes("fail")) return "failed";
  if (t.includes("expensive")) return "cost-approval";
  if (t.includes("which") || t.includes("style")) return "question";
  if (t.includes("video") || t.includes("animate")) return "video";
  return "image";
}

type Run = {
  id: string;
  conversationId: string;
  fixture: Fixture;
  /** The snapshots this response will go through, in order. */
  script: AgentSnapshot[];
  /** How far a client has been shown. */
  shown: number;
  answered: boolean;
  cancelled: boolean;
};

type Conversation = { id: string; title: string; turns: { turn: UserTurn; responseId: string }[] };

let seq = 0;
const uid = (p: string) => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}`;

export function createMockSource(opts: { delayMs?: number } = {}): AgentSource {
  const conversations = new Map<string, Conversation>();
  const runs = new Map<string, Run>();
  const delayOf = (f: Fixture) => opts.delayMs ?? f.delayMs;

  const stamp = (r: Run, s: AgentSnapshot): AgentSnapshot => ({
    ...s,
    id: r.id,
    fal: { ...s.fal, conversation_id: r.conversationId },
  });

  const current = (r: Run): AgentSnapshot => {
    const base = stamp(r, r.script[Math.max(0, r.shown - 1)]);
    if (r.cancelled && base.fal.phase !== "finished") {
      return { ...base, status: "cancelled", fal: { ...base.fal, phase: "finished" } };
    }
    return base;
  };

  const isActive = (r: Run) => current(r).fal.phase !== "finished";

  function get(id: string): Run {
    const r = runs.get(id);
    if (!r) throw new Error("not-found");
    return r;
  }

  async function* play(r: Run, stop: number, signal: AbortSignal): AsyncIterable<AgentSnapshot> {
    while (r.shown < stop) {
      if (signal.aborted || r.cancelled) break;
      if (r.shown > 0) await sleep(delayOf(r.fixture), signal);
      if (signal.aborted || r.cancelled) break;
      r.shown++;
      yield current(r);
    }
    if (r.cancelled && !signal.aborted) yield current(r);
  }

  return {
    mode: "mock",
    async createConversation(title) {
      const id = uid("conv");
      conversations.set(id, { id, title, turns: [] });
      return { id };
    },
    run({ conversationId, text, attachments, signal, guided: isGuided }) {
      // The route has already checked the chat's signed token, so an unknown id is a chat an
      // earlier instance of this server held: start it again and let the message through.
      let conv = conversations.get(conversationId);
      if (!conv) conversations.set(conversationId, (conv = { id: conversationId, title: "", turns: [] }));
      // Guided runs stop at a shot card, except the fixtures that test failures and questions.
      const picked = pickFixture(text);
      const fixture = FIXTURES[isGuided && picked === "image" ? "guided" : picked];
      const r: Run = { id: uid("resp"), conversationId, fixture, script: [...fixture.snapshots], shown: 0, answered: false, cancelled: false };
      runs.set(r.id, r);
      conv.turns.push({ turn: { text, attachments }, responseId: r.id });
      return play(r, fixture.dropAfter ?? r.script.length, signal);
    },
    async *attach(responseId, signal) {
      const r = get(responseId);
      if (!isActive(r)) {
        yield current(r);
        return;
      }
      if (r.shown === 0) r.shown = 1;
      yield current(r);
      yield* play(r, r.script.length, signal);
    },
    async retrieve(responseId) {
      return current(get(responseId));
    },
    async answer(responseId, body) {
      const r = get(responseId);
      if (r.answered || !r.fixture.afterAnswer) return;
      r.answered = true;
      const rejected = body.answer.kind === "approval" && body.answer.decision === "reject";
      const next = rejected && r.fixture.afterReject ? r.fixture.afterReject : r.fixture.afterAnswer;
      r.script = [...r.script.slice(0, r.shown), ...next];
    },
    async cancel(responseId) {
      get(responseId).cancelled = true;
    },
    async history(conversationId) {
      const conv = conversations.get(conversationId);
      if (!conv) throw new Error("not-found");
      const rs = conv.turns.map((t) => get(t.responseId));
      return {
        userTurns: conv.turns.map((t) => t.turn),
        snapshots: rs.map(current),
        activeResponseIds: rs.filter(isActive).map((r) => r.id),
        // Mock runs cost nothing; never show a made-up spend.
        spentUsd: 0,
      };
    },
  };
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
    function done() {
      clearTimeout(t);
      signal.removeEventListener("abort", done);
      resolve();
    }
  });
}
