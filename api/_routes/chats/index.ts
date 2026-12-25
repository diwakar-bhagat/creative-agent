import { chatToken, json, mayRun, requireSession } from "../../_lib/auth.js";
import { getAgentSource } from "../../_lib/agent-source.js";
import { body, upstreamError } from "../../_lib/http.js";

/** Create a fal conversation and hand back the token that proves this browser owns it. */
export async function POST(req: Request): Promise<Response> {
  const s = requireSession(req);
  if (s instanceof Response) return s;
  if (!mayRun(s)) return json({ code: "not-open" }, 403);
  const { title } = await body<{ title: string }>(req);
  try {
    const { id } = await getAgentSource().createConversation(String(title ?? "New chat").slice(0, 80));
    return json({ id, token: chatToken(s.ownerId, id) });
  } catch (e) {
    const u = upstreamError(e);
    return json({ code: u.code }, u.status);
  }
}
