import { isCostApproval, isShotApproval } from "../../../../src/shared/snapshot.js";
import type { AgentAnswer, AgentInputRequest } from "../../../../src/shared/types.js";
import { getAgentSource, SAFETY_CAP_USD } from "../../../_lib/agent-source.js";
import { authorizeChat, body, json, notFound, segments, upstreamError } from "../../../_lib/http.js";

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
    // A priced approval is approved only for a guided run's plan whose price fal knows and the cap allows.
    const input = snap.output.find((o): o is AgentInputRequest => o.type === "fal.input_request" && o.id === b.inputRequestId);
    if (input && isCostApproval(input) && b.answer.kind === "approval" && b.answer.decision === "approve") {
      const estimate = snap.usage?.cost.estimated;
      const allowed =
        s.guidedResponseId === responseId && isShotApproval(snap, input) && typeof estimate === "number" && estimate <= SAFETY_CAP_USD;
      if (!allowed) return json({ code: "over-cap" }, 400);
    }
    await source.answer(responseId, { input_request_id: b.inputRequestId, answer: b.answer }, String(b.idempotencyKey).slice(0, 100));
    return new Response(null, { status: 204 });
  } catch (e) {
    const u = upstreamError(e);
    return json({ code: u.code }, u.status);
  }
}
