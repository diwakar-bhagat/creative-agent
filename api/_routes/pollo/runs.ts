import { POLLO_MODELS, priceShots, validShot, type PolloShot } from "../../../src/shared/pollo-models.js";
import { sessionCookie, taskTicket, takeRun, today, type Session } from "../../_lib/auth.js";
import { SAFETY_CAP_USD } from "../../_lib/agent-source.js";
import { authorizeChat, body, json, upstreamError } from "../../_lib/http.js";
import { getPolloClient } from "../../_lib/pollo.js";

const MAX_SHOTS = 4;
/** How many run cards a session remembers, to refuse a second run of the same one. */
const REMEMBERED = 10;

export type PolloRunTask = { index: number; taskId?: string; ticket?: string; error?: string };

/** Start a shot card's shots on Pollo. Priced here from our own table, never from the browser. */
export async function POST(req: Request): Promise<Response> {
  const b = await body<{ chatId: string; token: string; shots: unknown[]; shot: { responseId?: unknown; inputRequestId?: unknown } }>(req);
  const s = authorizeChat(req, b.chatId, b.token);
  if (s instanceof Response) return s;

  const raw = Array.isArray(b.shots) ? b.shots : [];
  if (raw.length === 0 || raw.length > MAX_SHOTS || !raw.every(validShot)) return json({ code: "bad-shot" }, 400);
  const shots = (raw as PolloShot[]).map((x) => ({ modelId: x.modelId, prompt: x.prompt.trim(), aspect: x.aspect }));

  const priceUsd = priceShots(shots);
  if (priceUsd > SAFETY_CAP_USD) return json({ code: "over-cap", priceUsd }, 400);

  // The shot card this run comes from. A guided message already took the day's run for its
  // card, so running that card on Pollo takes no second one, and each card runs here once.
  const card =
    typeof b.shot?.responseId === "string" && typeof b.shot?.inputRequestId === "string"
      ? { responseId: b.shot.responseId.slice(0, 200), key: `${b.shot.responseId}:${b.shot.inputRequestId}`.slice(0, 300) }
      : null;
  if (card && s.polloShots?.includes(card.key)) return json({ code: "already-run" }, 409);
  let next: Session;
  // Only the first card under a guided message rides on its run: a made-up approval id gets none.
  const firstOfMessage = !s.polloShots?.some((k) => k.startsWith(`${card?.responseId}:`));
  if (card && s.guidedResponseId === card.responseId && firstOfMessage) next = s;
  else {
    const taken = takeRun(s, today());
    if (!taken.ok) return json({ code: "daily-limit" }, 429);
    next = taken.next;
  }
  if (card) next = { ...next, polloShots: [...(next.polloShots ?? []), card.key].slice(-REMEMBERED) };

  const pollo = getPolloClient();
  const tasks: PolloRunTask[] = [];
  let lastError: unknown;
  for (const [index, shot] of shots.entries()) {
    try {
      const taskId = await pollo.submit(shot);
      tasks.push({ index, taskId, ticket: taskTicket(s.ownerId, taskId) });
    } catch (e) {
      lastError = e;
      tasks.push({ index, error: upstreamError(e).code });
    }
  }
  if (tasks.every((t) => t.error)) {
    const u = upstreamError(lastError);
    return json({ code: u.code, message: u.message }, u.status);
  }
  return json({ tasks, priceUsd, models: shots.map((x) => POLLO_MODELS[x.modelId].label) }, 200, {
    "set-cookie": sessionCookie(next),
  });
}
