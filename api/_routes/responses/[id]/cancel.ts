import { getAgentSource } from "../../../_lib/agent-source.js";
import { authorizeChat, body, json, notFound, segments, upstreamError } from "../../../_lib/http.js";

/** Stop a running response on fal's side (closing the stream alone does not). */
export async function POST(req: Request): Promise<Response> {
  const [, responseId] = segments(req);
  const b = await body<{ chat: string; token: string }>(req);
  const s = authorizeChat(req, b.chat, b.token);
  if (s instanceof Response) return s;
  const source = getAgentSource();
  try {
    const snap = await source.retrieve(responseId);
    if (snap.fal.conversation_id !== b.chat) return notFound();
    await source.cancel(responseId);
    return new Response(null, { status: 204 });
  } catch (e) {
    const u = upstreamError(e);
    return json({ code: u.code }, u.status);
  }
}
