import { cleanAttachments } from "../../../../src/shared/attachments.js";
import type { AttachmentRef, StreamEvent } from "../../../../src/shared/types.js";
import { sessionCookie, takeRun, today, type Session } from "../../../_lib/auth.js";
import { getAgentSource, type AgentSource } from "../../../_lib/agent-source.js";
import { authorizeChat, body, json, segments, upstreamError } from "../../../_lib/http.js";
import { pipe, type PipeState } from "../../../_lib/pipe.js";
import { sseResponse } from "../../../_lib/sse.js";

export const maxDuration = 300;

const MAX_TEXT = 4000;

/** Is this session's last response still running? Waiting for an answer does not block a new message. */
async function stillRunning(source: AgentSource, s: Session): Promise<boolean> {
  if (!s.activeResponseId) return false;
  try {
    const snap = await source.retrieve(s.activeResponseId);
    return snap.fal.phase === "queued" || snap.fal.phase === "running" || snap.fal.phase === "cancelling";
  } catch {
    return false;
  }
}

/** Send a message and stream the agent's work back as SSE. */
export async function POST(req: Request): Promise<Response> {
  const [, chatId] = segments(req);
  const b = await body<{ token: string; text: string; attachments: AttachmentRef[]; guided: boolean }>(req);
  const s = authorizeChat(req, chatId, b.token);
  if (s instanceof Response) return s;

  const text = String(b.text ?? "").slice(0, MAX_TEXT);
  const attachments = cleanAttachments(b.attachments, process.env.FAL_MODE === "mock");
  if (!text.trim() && attachments.length === 0) return json({ code: "empty" }, 400);

  const source = getAgentSource();
  if (await stillRunning(source, s)) return json({ code: "busy" }, 409);
  const taken = takeRun(s, today());
  if (!taken.ok) return json({ code: "daily-limit" }, 429);

  const abort = new AbortController();
  const state: PipeState = {};
  const it = pipe(source, source.run({ conversationId: chatId, text, attachments, signal: abort.signal, guided: b.guided === true }), chatId, abort.signal, state, {
    guided: b.guided === true,
  })[
    Symbol.asyncIterator
  ]();

  // Wait for the first event so a run that never starts returns a plain error, and the
  // cookie can name the running response.
  let first: IteratorResult<StreamEvent>;
  try {
    first = await it.next();
  } catch (e) {
    const u = upstreamError(e);
    return json({ code: u.code, message: u.message }, u.status);
  }
  if (first.done) return json({ code: "upstream" }, 502);
  if (first.value.type === "error") {
    const status = first.value.code === "out-of-credit" ? 402 : first.value.code === "not-found" ? 404 : 502;
    return json({ code: first.value.code, message: first.value.message }, status);
  }

  const next: Session = {
    ...taken.next,
    activeResponseId: state.responseId,
    guidedResponseId: b.guided === true ? state.responseId : taken.next.guidedResponseId,
  };
  const rest = { [Symbol.asyncIterator]: () => it };
  return sseResponse(rest, { headers: { "set-cookie": sessionCookie(next) } }, {
    abort,
    first: first.value,
    onTimeout: () => (state.responseId ? { type: "detached", responseId: state.responseId } : null),
  });
}
