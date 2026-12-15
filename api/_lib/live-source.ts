/** The real fal Agent, via @fal-ai/client. Server only: reads FAL_KEY. */
import { createFalClient, type AgentClient, type AgentInputContent, type AgentResponseView } from "@fal-ai/client";
import type { AgentSnapshot, AttachmentRef } from "../../src/shared/types.js";
import type { AgentSource, UserTurn } from "./agent-source.js";
import { SAFETY_CAP_USD } from "./cap.js";

/** Keep only what the browser and the mapper read. */
export function trim(r: AgentResponseView): AgentSnapshot {
  return {
    id: r.id,
    status: r.status,
    output: r.output as AgentSnapshot["output"],
    error: r.error,
    ...(typeof r.usage?.cost?.estimated === "number" ? { usage: { cost: { estimated: r.usage.cost.estimated } } } : {}),
    fal: {
      conversation_id: r.fal.conversation_id,
      phase: r.fal.phase,
      activities: r.fal.activities?.map((a) => ({
        id: a.id,
        label: a.label,
        status: a.status,
        started_at: a.started_at,
        duration_ms: a.duration_ms,
        kind: a.kind,
      })),
    },
  };
}

export function toInput(text: string, attachments: AttachmentRef[]): AgentInputContent[] {
  const parts: AgentInputContent[] = [];
  if (text.trim()) parts.push({ type: "input_text", text });
  for (const a of attachments) {
    if (a.kind === "artifact") parts.push({ type: "fal.input_artifact", artifact_id: a.artifactId });
    else if (a.mimeType.startsWith("image/")) parts.push({ type: "input_image", image_url: a.url });
    else parts.push({ type: "input_file", file_url: a.url, mime_type: a.mimeType });
  }
  return parts;
}

export function fromInput(input: string | { role: "user"; content: AgentInputContent[] }[]): UserTurn {
  if (typeof input === "string") return { text: input, attachments: [] };
  const turn: UserTurn = { text: "", attachments: [] };
  for (const c of input[0]?.content ?? []) {
    if (c.type === "input_text") turn.text += c.text;
    else if (c.type === "input_image") turn.attachments.push({ kind: "image", url: c.image_url, mimeType: "image/*" });
    else if (c.type === "input_file") turn.attachments.push({ kind: "file", url: c.file_url, mimeType: c.mime_type ?? "application/octet-stream" });
    else turn.attachments.push({ kind: "artifact", artifactId: c.artifact_id });
  }
  return turn;
}

const MAX_TURNS = 30;

/** What the account's cost preferences must be. With every confirm flag off, fal only asks for
 * approval when a run would pass safetyCapUsd, so every cost approval it sends is over our cap. */
const COST_PREFS = { safetyCapUsd: SAFETY_CAP_USD, confirmImage: false, confirmVideo: false, confirmAudio: false, confirm3d: false };

export function createLiveSource(injected?: AgentClient): AgentSource {
  let agent: AgentClient | null = injected ?? null;
  let capChecked: Promise<void> | null = null;

  function client(): AgentClient {
    if (agent) return agent;
    const key = process.env.FAL_KEY;
    if (!key) throw new Error("FAL_KEY is not set");
    agent ??= createFalClient({ credentials: key }).agent;
    return agent;
  }

  /** safetyCapUsd is an account preference in this SDK, not a per-run option. Set it once per instance. */
  function ensureCap(): Promise<void> {
    capChecked ??= (async () => {
      const prefs = await client().preferences.retrieve();
      const cost = prefs.cost as unknown as Record<string, unknown>;
      if (Object.entries(COST_PREFS).some(([k, v]) => cost[k] !== v)) {
        await client().preferences.update("cost", COST_PREFS);
      }
    })().catch((e) => {
      capChecked = null;
      throw e;
    });
    return capChecked;
  }

  return {
    mode: "live",
    async createConversation(title) {
      const c = await client().conversations.create({ title });
      return { id: c.id };
    },
    async *run({ conversationId, text, attachments, signal, guided }) {
      await ensureCap();
      const stream = client().stream(
        {
          conversation: conversationId,
          input: [{ role: "user", content: toInput(text, attachments) }],
          ...(guided ? { fal: { generation_settings_overrides: { reviewBeforeGenerating: true } } } : {}),
        },
        { signal },
      );
      for await (const r of stream) yield trim(r);
    },
    async *attach(responseId, signal) {
      for await (const r of client().responses.stream(responseId, { signal })) yield trim(r);
    },
    async retrieve(responseId) {
      return trim(await client().responses.retrieve(responseId));
    },
    async answer(responseId, body, idempotencyKey) {
      await client().responses.answer(responseId, body, { idempotencyKey });
    },
    async cancel(responseId) {
      await client().responses.cancel(responseId);
    },
    async history(conversationId) {
      const a = client();
      const [conv, summary] = await Promise.all([
        a.conversations.retrieve(conversationId),
        a.conversations.generationSummary(conversationId).catch(() => null),
      ]);
      const inputs: { turn: UserTurn; responseId: string }[] = [];
      let cursor: string | undefined;
      do {
        const page = await a.conversations.items.list(conversationId, { cursor, limit: 100 });
        for (const item of page.data) {
          if (item.type === "input" && item.response_id) inputs.push({ turn: fromInput(item.input), responseId: item.response_id });
        }
        cursor = page.next_cursor ?? undefined;
      } while (cursor);
      const recent = inputs.slice(-MAX_TURNS);
      const snapshots = await Promise.all(recent.map((t) => a.responses.retrieve(t.responseId).then(trim)));
      return {
        userTurns: recent.map((t) => t.turn),
        snapshots,
        activeResponseIds: conv.active_response_ids,
        spentUsd: summary ? summary.totalCostNanoUsd / 1e9 : 0,
      };
    },
  };
}
