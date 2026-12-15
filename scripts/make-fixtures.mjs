// Writes fixtures/runs/*.json: recorded-style snapshot sequences for mock mode.
// Shapes follow @fal-ai/client@1.11.0-alpha.4 src/agent/types.d.ts (AgentResponse).
// Replace with real recordings once credit exists (plan Task 11).
import { writeFileSync } from "node:fs";

const IMG = "/fixtures/media/sample.jpg";
const VID = "/fixtures/media/sample.mp4";

function snap(id, status, phase, output, activities = [], error = null) {
  return { id, status, output, error, fal: { conversation_id: "conv_mock", phase, activities } };
}
const msg = (id, text, status = "completed") => ({
  id, type: "message", role: "assistant", status, content: [{ type: "output_text", text, annotations: [] }],
});
const plan = (id, steps) => ({
  id: `${id}_msg`, type: "message", role: "assistant", status: "completed",
  content: [{ type: "fal.block", id, kind: "plan", revision: 1, fallback_text: steps.join("\n"),
    data: { title: "Plan", steps: steps.map((label, i) => ({ id: `${id}_s${i}`, label })) } }],
});
const op = (id, name, model, status, progress, artifact_ids = [], error = null) => ({
  id, type: "fal.operation", kind: "generation", name, model, status, artifact_ids, error, ...(progress ? { progress } : {}),
});
const art = (id, media_type, url, mime, produced_by) => ({
  id, type: "fal.artifact", kind: "media", media_type, revision: 1, produced_by,
  files: [{ role: "primary", url, mime_type: mime, url_expires_at: null }],
});
const act = (id, label, kind, status, duration_ms) => ({
  id, turn_id: "turn_1", label, kind, status, started_at: 1765800000000, ...(duration_ms ? { duration_ms } : {}),
  ...(kind === "reasoning" ? { content: "" } : { node: "search" }),
});

function imageRun(R = "resp_image") {
  const a1 = act("act_1", "Reading the request", "reasoning", "completed", 1200);
  const a2 = act("act_2", "Choosing a model", "tool", "completed", 800);
  const intro = msg("msg_1", "I'll make one image: a ceramic cup on linen, soft morning light from the left.");
  return [
    snap(R, "queued", "queued", []),
    snap(R, "in_progress", "running", [], [act("act_1", "Reading the request", "reasoning", "running")]),
    snap(R, "in_progress", "running", [intro, op("op_1", "Image", "flux/dev", "in_progress", { completed: 0, total: 4 })], [a1, a2]),
    snap(R, "in_progress", "running", [intro, op("op_1", "Image", "flux/dev", "in_progress", { completed: 2, total: 4 })], [a1, a2]),
    snap(R, "in_progress", "running", [intro, op("op_1", "Image", "flux/dev", "in_progress", { completed: 3, total: 4 })], [a1, a2]),
    snap(R, "completed", "finished", [intro, op("op_1", "Image", "flux/dev", "completed", { completed: 4, total: 4 }, ["art_1"]),
      art("art_1", "image", IMG, "image/jpeg", "op_1"), msg("msg_2", "Here it is. Ask for changes, or use it in the next message to animate it.")], [a1, a2]),
  ];
}

function videoRun(R = "resp_video") {
  const a1 = act("act_1", "Planning", "reasoning", "completed", 2100);
  const p = plan("plan_1", ["Write a shot description", "Generate a 5-second clip"]);
  const intro = msg("msg_1", "I'll generate a 5-second clip in one pass.");
  const at = (n) => snap(R, "in_progress", "running", [p, intro, op("op_1", "Video", "kling/v2", "in_progress", { completed: n, total: 5, message: "Rendering frames" })], [a1]);
  return [
    snap(R, "queued", "queued", []),
    snap(R, "in_progress", "running", [p], [act("act_1", "Planning", "reasoning", "running")]),
    at(0), at(1), at(2), at(3), at(4),
    snap(R, "completed", "finished", [p, intro, op("op_1", "Video", "kling/v2", "completed", { completed: 5, total: 5 }, ["art_1"]),
      art("art_1", "video", VID, "video/mp4", "op_1"), msg("msg_2", "Done. The clip is 5 seconds, 16:9.")], [a1]),
  ];
}

const question = {
  id: "ir_1", type: "fal.input_request", kind: "clarification", status: "pending",
  prompt: "One question before I start.",
  questions: [{ id: "q_1", text: "Which look do you want?", multiple: false, allow_text: true,
    options: [{ id: "o_grain", label: "Film grain" }, { id: "o_clean", label: "Clean" }, { id: "o_ink", label: "Ink sketch" }] }],
};
function questionRun() {
  const R = "resp_question";
  const a1 = act("act_1", "Reading the request", "reasoning", "completed", 900);
  const ask = [snap(R, "in_progress", "running", [], [a1]), snap(R, "in_progress", "waiting_for_input", [question], [a1])];
  const answered = { ...question, status: "answered" };
  const after = imageRun(R).slice(2).map((s) => ({ ...s, output: [answered, ...s.output] }));
  return { ask, after };
}

const approval = {
  id: "ir_cost", type: "fal.input_request", kind: "approval", status: "pending",
  prompt: "This uses Veo 3 for an 8-second clip, estimated cost $0.80. Go ahead?",
  target: { item_id: "op_expensive", revision: 1 }, accepted_answers: ["approve", "reject"],
};
function costRun() {
  const R = "resp_cost";
  const a1 = act("act_1", "Planning", "reasoning", "completed", 1500);
  const ask = [snap(R, "in_progress", "running", [], [a1]), snap(R, "in_progress", "waiting_for_input", [approval], [a1])];
  const rejected = { ...approval, status: "rejected" };
  const after = videoRun(R).slice(2).map((s) => ({ ...s, output: [rejected, msg("msg_cheap", "I'll use a cheaper model at 5 seconds instead."), ...s.output] }));
  return { ask, after };
}

function failedRun() {
  const R = "resp_failed";
  const intro = msg("msg_1", "I'll make the image now.");
  return [
    snap(R, "in_progress", "running", [intro, op("op_1", "Image", "flux/dev", "in_progress", { completed: 1, total: 4 })]),
    snap(R, "failed", "finished", [intro, op("op_1", "Image", "flux/dev", "failed", { completed: 1, total: 4 }, [], { code: "generation_failed", message: "The model returned an error." })], [], { code: "generation_failed", message: "The model returned an error." }),
  ];
}

function creditRun() {
  const R = "resp_credit";
  return [
    snap(R, "in_progress", "running", []),
    // error.code: the SDK lists no billing code. Verify on the first live run.
    snap(R, "failed", "finished", [], [], { code: "insufficient_credit", message: "Insufficient balance." }),
  ];
}

const out = {
  image: { delayMs: 500, snapshots: imageRun() },
  video: { delayMs: 700, snapshots: videoRun() },
  question: { delayMs: 500, snapshots: questionRun().ask, afterAnswer: questionRun().after },
  "cost-approval": { delayMs: 500, snapshots: costRun().ask, afterAnswer: costRun().after },
  failed: { delayMs: 500, snapshots: failedRun() },
  "out-of-credit": { delayMs: 500, snapshots: creditRun() },
  dropped: { delayMs: 700, dropAfter: 3, snapshots: videoRun("resp_dropped") },
};
for (const [name, f] of Object.entries(out)) writeFileSync(`fixtures/runs/${name}.json`, JSON.stringify(f, null, 2) + "\n");
console.log(Object.keys(out).join(" "));
