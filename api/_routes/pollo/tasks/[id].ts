import { requireSession, verifyTaskTicket } from "../../../_lib/auth.js";
import { json, notFound, segments, upstreamError } from "../../../_lib/http.js";
import { getPolloClient } from "../../../_lib/pollo.js";

/** A Pollo task's status, for the session that started it. */
export async function GET(req: Request): Promise<Response> {
  const s = requireSession(req);
  if (s instanceof Response) return s;
  const [, , taskId] = segments(req);
  const ticket = new URL(req.url).searchParams.get("ticket");
  if (!taskId || !verifyTaskTicket(s.ownerId, taskId, ticket)) return notFound();
  try {
    return json(await getPolloClient().status(taskId));
  } catch (e) {
    const u = upstreamError(e);
    return json({ code: u.code, message: u.message }, u.status);
  }
}
