/**
 * The one place that reads fal's response snapshot shape.
 * Each snapshot is complete: the result replaces the response's items, never appends.
 */
import {
  COPY,
  type AgentArtifact,
  type AgentInputRequest,
  type AgentPlanData,
  type AgentSnapshot,
  type MediaItem,
  type ThreadItem,
} from "./types";

const CREDIT_CODES = /credit|balance|billing|payment|insufficient|quota/i;
const COST_WORDS = /\$\s?\d|\bcost|\bprice|\bspend|\bcharge|\bbudget|\bcredit|\bUSD\b|\bcap\b/i;

export function toThreadItems(s: AgentSnapshot): ThreadItem[] {
  const items: ThreadItem[] = [];
  const activities = s.fal.activities ?? [];
  if (activities.length > 0) {
    const running = activities.find((a) => a.status === "running");
    items.push({
      kind: "activity",
      id: `${s.id}:activity`,
      label: (running ?? activities[0]).label,
      status: running ? "running" : "done",
      durationMs: activities.reduce((sum, a) => sum + (a.duration_ms ?? 0), 0) || undefined,
      steps: activities.map((a) => a.label),
    });
  }

  const artifacts = new Map<string, AgentArtifact>();
  for (const o of s.output) if (o.type === "fal.artifact") artifacts.set(o.id, o);
  const shown = new Set<string>();

  for (const o of s.output) {
    switch (o.type) {
      case "message":
        o.content.forEach((c, i) => {
          if (c.type === "output_text") {
            if (c.text.trim()) items.push({ kind: "text", id: `${o.id}:${i}`, text: c.text });
          } else if (c.kind === "plan") {
            const data = c.data as AgentPlanData;
            items.push({
              kind: "plan",
              id: c.id,
              title: data.title,
              steps: (data.steps ?? []).map((st) => ({ text: st.label, detail: st.detail })),
            });
          } else if (c.fallback_text.trim()) {
            items.push({ kind: "text", id: `${o.id}:${i}`, text: c.fallback_text });
          }
        });
        break;
      case "fal.operation": {
        const results = o.status === "completed" ? o.artifact_ids.map((id) => artifacts.get(id)).filter(isMedia) : [];
        if (results.length > 0) {
          results.forEach((a, i) => {
            const m = toMedia(a, i === 0 ? o.id : undefined);
            if (m) {
              items.push(m);
              shown.add(a.id);
            }
          });
        } else {
          items.push({
            kind: "operation",
            id: o.id,
            name: o.name,
            model: o.model,
            status: o.status,
            progress: o.progress,
            error: o.error?.message,
          });
        }
        break;
      }
      case "fal.artifact": {
        if (shown.has(o.id)) break;
        const m = toMedia(o);
        if (m) {
          items.push(m);
          shown.add(o.id);
        }
        break;
      }
      case "fal.input_request":
        items.push(toInput(s.id, o));
        break;
    }
  }

  const notice = terminalNotice(s);
  if (notice) items.push(notice);
  return items;
}

/** An approval that exists because the run would cost more than our cap. Correct on the first live run. */
export function isCostApproval(input: AgentInputRequest): boolean {
  return input.kind === "approval" && COST_WORDS.test(input.prompt);
}

export function pendingInputs(s: AgentSnapshot): AgentInputRequest[] {
  return s.output.filter((o): o is AgentInputRequest => o.type === "fal.input_request" && o.status === "pending");
}

function isMedia(a: AgentArtifact | undefined): a is AgentArtifact {
  return !!a && (a.media_type === "image" || a.media_type === "video") && !!a.files?.length;
}

function toMedia(a: AgentArtifact, layoutId?: string): ThreadItem | null {
  if (!isMedia(a)) return null;
  const f = a.files!.find((x) => x.role === "primary") ?? a.files![0];
  const m: MediaItem = {
    id: a.id,
    artifactId: a.id,
    url: f.url,
    mimeType: f.mime_type,
    expiresAt: f.url_expires_at ?? undefined,
    layoutId: layoutId ?? a.produced_by,
  };
  return a.media_type === "image" ? { kind: "image", ...m } : { kind: "video", ...m };
}

function toInput(responseId: string, o: AgentInputRequest): ThreadItem {
  const state = o.status === "pending" ? "pending" : "answered";
  if (o.kind === "clarification") {
    return { kind: "question", id: o.id, responseId, inputRequestId: o.id, prompt: o.prompt, questions: o.questions, state };
  }
  // Over-cap approvals are answered by the server; the person only sees why.
  if (isCostApproval(o)) return { kind: "notice", id: `${o.id}:cap`, tone: "info", text: COPY.costCap };
  return { kind: "approval", id: o.id, responseId, inputRequestId: o.id, summary: o.prompt, state };
}

function terminalNotice(s: AgentSnapshot): ThreadItem | null {
  const id = `${s.id}:notice`;
  if (s.status === "failed" || s.status === "incomplete") {
    if (s.error && CREDIT_CODES.test(`${s.error.code} ${s.error.message}`)) {
      return { kind: "notice", id, tone: "error", text: COPY.outOfCredit, action: "demo" };
    }
    return { kind: "notice", id, tone: "error", text: COPY.failed, action: "retry" };
  }
  if (s.status === "cancelled") return { kind: "notice", id, tone: "info", text: COPY.cancelled };
  return null;
}
