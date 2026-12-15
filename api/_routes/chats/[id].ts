import { toThreadItems } from "../../../src/shared/snapshot.js";
import type { ThreadItem } from "../../../src/shared/types.js";
import { getAgentSource } from "../../_lib/agent-source.js";
import { authorizeChat, json, segments, upstreamError } from "../../_lib/http.js";

export type ChatTurn = { responseId: string; user: Extract<ThreadItem, { kind: "user" }>; items: ThreadItem[] };

/** The thread for one chat, in order, plus the running response to re-attach to. */
export async function GET(req: Request): Promise<Response> {
  const [, chatId] = segments(req);
  const s = authorizeChat(req, chatId, new URL(req.url).searchParams.get("token"));
  if (s instanceof Response) return s;
  try {
    const h = await getAgentSource().history(chatId);
    const turns: ChatTurn[] = h.snapshots.map((snap, i) => ({
      responseId: snap.id,
      user: { kind: "user", id: `${snap.id}:user`, text: h.userTurns[i]?.text ?? "", attachments: h.userTurns[i]?.attachments ?? [] },
      items: toThreadItems(snap),
    }));
    return json({ turns, activeResponseId: h.activeResponseIds.at(-1), spentUsd: h.spentUsd });
  } catch (e) {
    const u = upstreamError(e);
    return json({ code: u.code }, u.status);
  }
}
