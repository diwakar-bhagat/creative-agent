import { getAgentSource } from "../../../_lib/agent-source.js";
import { authorizeChat, json, notFound, segments, upstreamError } from "../../../_lib/http.js";
import { pipe, type PipeState } from "../../../_lib/pipe.js";
import { sseResponse } from "../../../_lib/sse.js";

export const maxDuration = 300;

/** Re-attach to a response after a refresh, a dropped connection or a detach. */
export async function GET(req: Request): Promise<Response> {
  const [, responseId] = segments(req);
  const q = new URL(req.url).searchParams;
  const chatId = q.get("chat") ?? undefined;
  const s = authorizeChat(req, chatId, q.get("token"));
  if (s instanceof Response) return s;

  const source = getAgentSource();
  try {
    const snap = await source.retrieve(responseId);
    if (snap.fal.conversation_id !== chatId) return notFound();
  } catch (e) {
    const u = upstreamError(e);
    return json({ code: u.code }, u.status);
  }

  const abort = new AbortController();
  const state: PipeState = { responseId };
  return sseResponse(pipe(source, source.attach(responseId, abort.signal), chatId!, abort.signal, state, {
    guided: s.guidedResponseId === responseId,
  }), {}, {
    abort,
    onTimeout: () => ({ type: "detached", responseId }),
  });
}
