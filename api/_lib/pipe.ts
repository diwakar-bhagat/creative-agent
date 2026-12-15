/**
 * Turns agent snapshots into StreamEvents, and answers over-cap approvals on the
 * person's behalf: the run continues with a cheaper plan and they never see Approve.
 * A guided run's plan is the exception: it waits for the person, who sees its price.
 */
import { isCostApproval, isShotApproval, pendingInputs, toThreadItems } from "../../src/shared/snapshot.js";
import type { AgentSnapshot, StreamEvent } from "../../src/shared/types.js";
import type { AgentSource } from "./agent-source.js";
import { upstreamError } from "./http.js";

export type PipeState = { responseId?: string; phase?: string };

export async function* pipe(
  source: AgentSource,
  snapshots: AsyncIterable<AgentSnapshot>,
  chatId: string,
  signal: AbortSignal,
  state: PipeState = {},
  opts: { guided?: boolean } = {},
): AsyncIterable<StreamEvent> {
  const rejected = new Set<string>();
  let current: AsyncIterable<AgentSnapshot> | null = snapshots;
  try {
    while (current) {
      const next: AsyncIterable<AgentSnapshot> = current;
      current = null;
      for await (const s of next) {
        if (s.fal.conversation_id !== chatId) throw Object.assign(new Error("not-found"), { status: 404 });
        state.responseId = s.id;
        state.phase = s.fal.phase;
        const over = pendingInputs(s).filter((i) => isCostApproval(i) && !(opts.guided && isShotApproval(s, i)) && !rejected.has(i.id));
        for (const i of over) {
          rejected.add(i.id);
          await source.answer(s.id, { input_request_id: i.id, answer: { kind: "approval", decision: "reject" } }, `auto-${i.id}`);
        }
        yield { type: "snapshot", responseId: s.id, items: toThreadItems(s), phase: s.fal.phase, status: s.status };
        if (over.length > 0 && s.fal.phase === "waiting_for_input") {
          // fal's stream stops while it waits for input; we answered, so follow it on.
          current = source.attach(s.id, signal);
          break;
        }
      }
    }
  } catch (e) {
    if (signal.aborted) return;
    const u = upstreamError(e);
    yield { type: "error", code: u.code, message: u.message };
    return;
  }
  if (!signal.aborted && state.responseId && state.phase !== "finished" && state.phase !== "waiting_for_input") {
    // The upstream stream ended early (dropped). The browser re-attaches.
    yield { type: "detached", responseId: state.responseId };
  }
}
