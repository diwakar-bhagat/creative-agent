/**
 * One interface over fal's Agent: `live` calls @fal-ai/client, `mock` replays fixtures.
 * Picked by FAL_MODE (live by default). Only files under api/ read FAL_KEY.
 */
import type { AgentAnswer, AgentSnapshot, AttachmentRef } from "../../src/shared/types.js";
import { createMockSource } from "./mock-source.js";
import { createLiveSource } from "./live-source.js";

export type AnswerBody = { input_request_id: string; answer: AgentAnswer };

export type UserTurn = { text: string; attachments: AttachmentRef[] };

export interface AgentSource {
  readonly mode: "live" | "mock";
  createConversation(title: string): Promise<{ id: string }>;
  /** guided: fal plans, then waits for approval before it makes anything (this message only). */
  run(args: { conversationId: string; text: string; attachments: AttachmentRef[]; signal: AbortSignal; guided?: boolean }): AsyncIterable<AgentSnapshot>;
  attach(responseId: string, signal: AbortSignal): AsyncIterable<AgentSnapshot>;
  /** The response's current state without streaming. Used to check ownership and whether it still runs. */
  retrieve(responseId: string): Promise<AgentSnapshot>;
  answer(responseId: string, body: AnswerBody, idempotencyKey: string): Promise<void>;
  cancel(responseId: string): Promise<void>;
  /** userTurns[i] is the message that started snapshots[i]. */
  history(conversationId: string): Promise<{
    snapshots: AgentSnapshot[];
    userTurns: UserTurn[];
    activeResponseIds: string[];
    spentUsd: number;
  }>;
}

// In its own module: live-source needs it while this module is still loading live-source.
export { SAFETY_CAP_USD } from "./cap.js";

const g = globalThis as { __agentSource?: AgentSource };

export function getAgentSource(): AgentSource {
  if (!g.__agentSource && process.env.FAL_MODE === "mock" && process.env.VERCEL_ENV) {
    // Each Vercel function has its own memory, so replayed runs can't be found again.
    throw new Error("FAL_MODE=mock is local only; deploy with FAL_MODE=live");
  }
  if (!g.__agentSource) g.__agentSource = process.env.FAL_MODE === "mock" ? createMockSource() : createLiveSource();
  return g.__agentSource;
}

/** Tests swap the source; production never calls this. */
export function setAgentSource(s: AgentSource | undefined): void {
  g.__agentSource = s;
}
