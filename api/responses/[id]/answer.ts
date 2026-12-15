import type { AgentAnswer } from "../../../src/shared/types";
import { getAgentSource } from "../../_lib/agent-source";
import { authorizeChat, body, json, notFound, segments, upstreamError } from "../../_lib/http";

/** Answer a question or approval. The browser makes one idempotency key per answer and reuses it on retry. */
export async function POST(req: Request): Promise<Response> {
  const [, responseId] = segments(req);
  const b = await body<{ chat: string; token: string; inputRequestId: string; answer: AgentAnswer; idempotencyKey: string }>(req);
  const s = authorizeChat(req, b.chat, b.token);
  if (s instanceof Response) return s;
  if (!b.inputRequestId || !b.answer || !b.idempotencyKey) return json({ code: "bad-request" }, 400);
  const source = getAgentSource();
  try {
    const snap = await source.retrieve(responseId);
    if (snap.fal.conversation_id !== b.chat) return notFound();
    await source.answer(responseId, { input_request_id: b.inputRequestId, answer: b.answer }, String(b.idempotencyKey).slice(0, 100));
    return new Response(null, { status: 204 });
  } catch (e) {
    const u = upstreamError(e);
    return json({ code: u.code }, u.status);
  }
}
