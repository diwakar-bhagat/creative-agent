/**
 * Shapes shared by the browser and the api/ functions.
 *
 * The Agent* types are a structural copy of the fields this app reads from
 * @fal-ai/client@1.11.0-alpha.4 (src/agent/types.d.ts). Only snapshot.ts reads them.
 */

export type AgentStatus = "queued" | "in_progress" | "completed" | "incomplete" | "failed" | "cancelled";
export type AgentPhase = "queued" | "running" | "waiting_for_input" | "cancelling" | "finished";
export type AgentFailure = { code: string; message: string };

export type AgentText = { type: "output_text"; text: string; annotations?: unknown[] };
export type AgentBlock = { type: "fal.block"; id: string; kind: string; revision?: number; fallback_text: string; data: unknown };
export type AgentPlanData = { title?: string; steps: { id: string; label: string; detail?: string; endpoint_id?: string }[] };

export type AgentMessage = {
  id: string;
  type: "message";
  role: "assistant";
  status: "in_progress" | "completed" | "incomplete";
  content: Array<AgentText | AgentBlock>;
};

export type AgentOperation = {
  id: string;
  type: "fal.operation";
  kind: string;
  name: string;
  status: "queued" | "in_progress" | "completed" | "failed" | "cancelled";
  artifact_ids: string[];
  error: AgentFailure | null;
  progress?: { completed: number; total?: number; message?: string };
  /** Not in the SDK types; read when present for the model label. */
  model?: string;
};

export type AgentArtifact = {
  id: string;
  type: "fal.artifact";
  kind: "media" | "file" | "data" | "composition";
  media_type?: "image" | "video" | "audio" | "3d";
  produced_by?: string;
  files?: Array<{ role: string; url: string; mime_type: string; url_expires_at?: string | null }>;
};

export type AgentQuestion = {
  id: string;
  text: string;
  multiple: boolean;
  options: Array<{ id: string; label: string; description?: string }>;
  allow_text: boolean;
};

type InputRequestBase = {
  id: string;
  type: "fal.input_request";
  status: "pending" | "answered" | "rejected" | "expired" | "cancelled";
  prompt: string;
};

export type AgentInputRequest = InputRequestBase &
  (
    | { kind: "clarification"; questions: AgentQuestion[] }
    | { kind: "approval"; target: { item_id: string; revision: number }; accepted_answers: Array<"approve" | "reject"> }
  );

/** Called AgentPendingInput in the plan; the SDK names it AgentInputRequest. */
export type AgentPendingInput = AgentInputRequest;

export type AgentOutputItem = AgentMessage | AgentOperation | AgentArtifact | AgentInputRequest;

export type AgentActivity = {
  id: string;
  label: string;
  status: "running" | "completed";
  started_at: number;
  duration_ms?: number;
  kind: "tool" | "reasoning";
};

export type AgentSnapshot = {
  id: string;
  status: AgentStatus;
  output: AgentOutputItem[];
  error: AgentFailure | null;
  /** fal's cost estimate, when it gives one (kept by trim). */
  usage?: { cost: { estimated: number } };
  fal: {
    conversation_id: string;
    phase: AgentPhase;
    activities?: AgentActivity[];
  };
};

export type AgentAnswer =
  | { kind: "answers"; answers: Array<{ question_id: string; selected_option_ids: string[]; text?: string }> }
  | { kind: "approval"; decision: "approve" | "reject" };

export type AttachmentRef =
  | { kind: "image" | "file"; url: string; mimeType: string; name?: string }
  | { kind: "artifact"; artifactId: string; url?: string; mimeType?: string };

export type NoticeAction = "retry" | "demo" | "new-chat";

export type MediaItem = {
  id: string;
  artifactId: string;
  url: string;
  mimeType: string;
  expiresAt?: string;
  /** The operation that produced it; the progress card morphs into this card. */
  layoutId?: string;
  /** Shown under the result, e.g. "Pollo · Nano Banana 2". */
  label?: string;
  /** Made on Pollo: not a fal artifact, so it is sent on as a plain image or file link. */
  source?: "pollo";
  /** The aspect it was made at, for a Pollo result ("1:1"). */
  aspect?: string;
  /** One of several takes of the same Pollo step. */
  take?: TakeInfo;
};

/** Where a Pollo result sits among the takes of its step. */
export type TakeInfo = { group: string; index: number; of: number; kept: boolean; taskId: string };

/** One step of a shot card: what it makes and the prompt fal wrote for it. */
export type ShotStep = { id: string; label: string; prompt: string; kind: "image" | "video" | "other" };

export type ThreadItem =
  | { kind: "user"; id: string; text: string; attachments: AttachmentRef[] }
  | { kind: "text"; id: string; text: string }
  | { kind: "activity"; id: string; label: string; status: "running" | "done"; durationMs?: number; steps: string[] }
  | { kind: "plan"; id: string; title?: string; steps: { text: string; detail?: string }[] }
  | {
      kind: "shot";
      id: string;
      responseId: string;
      inputRequestId: string;
      title?: string;
      steps: ShotStep[];
      estimateUsd?: number;
      state: "pending" | "approved" | "rejected";
    }
  | {
      kind: "operation";
      id: string;
      name: string;
      take?: TakeInfo;
      model?: string;
      status: AgentOperation["status"];
      progress?: { completed: number; total?: number; message?: string };
      error?: string;
    }
  | ({ kind: "image" } & MediaItem)
  | ({ kind: "video" } & MediaItem)
  | {
      kind: "question";
      id: string;
      responseId: string;
      inputRequestId: string;
      prompt: string;
      questions: AgentQuestion[];
      state: "pending" | "answered";
    }
  | { kind: "approval"; id: string; responseId: string; inputRequestId: string; summary: string; state: "pending" | "answered" }
  | { kind: "notice"; id: string; tone: "info" | "error"; text: string; action?: NoticeAction; take?: TakeInfo };

export type StreamEvent =
  | { type: "snapshot"; responseId: string; items: ThreadItem[]; phase: AgentPhase; status: AgentStatus }
  | { type: "detached"; responseId: string }
  | { type: "error"; code: string; message: string };

export const COPY = {
  placeholder: "Describe an image or video",
  costCap: "That would cost over $0.25, the demo limit. Asking for a cheaper version.",
  outOfCredit: "fal is out of credit for this demo. Try the demo chat, or ask Diwakar for a fresh code.",
  expired: "This file has expired. Ask for it again.",
  failed: "This didn't finish. Try again, or describe it a different way.",
  cancelled: "Stopped. Nothing more will run for this message.",
} as const;
