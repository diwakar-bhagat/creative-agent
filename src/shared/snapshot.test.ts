import { describe, expect, test } from "vitest";
import { isCostApproval, isShotApproval, toThreadItems } from "./snapshot.js";
import { COPY, type AgentInputRequest, type AgentSnapshot } from "./types.js";
import image from "../../fixtures/runs/image.json" with { type: "json" };
import video from "../../fixtures/runs/video.json" with { type: "json" };
import question from "../../fixtures/runs/question.json" with { type: "json" };
import cost from "../../fixtures/runs/cost-approval.json" with { type: "json" };
import failed from "../../fixtures/runs/failed.json" with { type: "json" };
import credit from "../../fixtures/runs/out-of-credit.json" with { type: "json" };
import guided from "../../fixtures/runs/guided.json" with { type: "json" };

const last = (f: { snapshots: unknown[] }) => f.snapshots[f.snapshots.length - 1] as AgentSnapshot;

describe("toThreadItems", () => {
  test("maps image artifact to image item", () => {
    const items = toThreadItems(last(image));
    const img = items.find((i) => i.kind === "image");
    expect(img).toMatchObject({ kind: "image", url: "/fixtures/media/sample.jpg", mimeType: "image/jpeg", layoutId: "op_1" });
    // The finished operation is replaced by its result, not shown twice.
    expect(items.some((i) => i.kind === "operation")).toBe(false);
  });

  test("maps operation progress", () => {
    const s = image.snapshots[4] as AgentSnapshot;
    const op = toThreadItems(s).find((i) => i.kind === "operation");
    expect(op).toMatchObject({ kind: "operation", name: "Image", model: "flux/dev", progress: { completed: 3, total: 4 } });
    const v = toThreadItems(video.snapshots[5] as AgentSnapshot).find((i) => i.kind === "operation");
    expect(v).toMatchObject({ progress: { completed: 3, total: 5 } });
  });

  test("question keeps allow_text and multiple", () => {
    const q = toThreadItems(last(question)).find((i) => i.kind === "question");
    expect(q).toMatchObject({ kind: "question", responseId: "resp_question", inputRequestId: "ir_1", state: "pending" });
    if (q?.kind !== "question") throw new Error("no question");
    expect(q.questions[0].allow_text).toBe(true);
    expect(q.questions[0].multiple).toBe(false);
  });

  test("activity collapses reasoning into one line", () => {
    const items = toThreadItems(last(image));
    const acts = items.filter((i) => i.kind === "activity");
    expect(acts).toHaveLength(1);
    expect(items[0].kind).toBe("activity");
    expect(acts[0]).toMatchObject({ status: "done", durationMs: 2000, steps: ["Reading the request", "Choosing a model"] });
  });

  test("failed status yields error notice", () => {
    const items = toThreadItems(last(failed));
    expect(items.at(-1)).toMatchObject({ kind: "notice", tone: "error", text: COPY.failed, action: "retry" });
    expect(items.find((i) => i.kind === "operation")).toMatchObject({ status: "failed", error: "The model returned an error." });
  });

  test('out-of-credit yields the exact out-of-credit line with action "demo"', () => {
    const items = toThreadItems(last(credit));
    expect(items.at(-1)).toEqual({ kind: "notice", id: "resp_credit:notice", tone: "error", text: COPY.outOfCredit, action: "demo" });
  });

  test("output order is preserved", () => {
    const kinds = toThreadItems(last(video)).map((i) => i.kind);
    expect(kinds).toEqual(["activity", "plan", "text", "video", "text"]);
  });

  test("answered question shows as answered, not pending", () => {
    const after = question.afterAnswer as AgentSnapshot[];
    const q = toThreadItems(after[0]).find((i) => i.kind === "question");
    expect(q).toMatchObject({ state: "answered" });
  });
});

test("cost approval becomes the cost-cap line, never an Approve card", () => {
  const items = toThreadItems(last(cost));
  expect(items.some((i) => i.kind === "approval")).toBe(false);
  expect(items.at(-1)).toMatchObject({ kind: "notice", tone: "info", text: COPY.costCap });
});

describe("isCostApproval", () => {
  test("isCostApproval true for cost-approval fixture, false for a plain approval", () => {
    const req = last(cost).output.find((o) => o.type === "fal.input_request") as AgentInputRequest;
    expect(isCostApproval(req)).toBe(true);
    const plain = { ...req, prompt: "Publish this plan as written?" } as AgentInputRequest;
    expect(isCostApproval(plain)).toBe(false);
    expect(isCostApproval(question.snapshots[1].output[0] as AgentInputRequest)).toBe(false);
  });
});

test("cost approvals in credits are caught too", () => {
  expect(isCostApproval({ kind: "approval", id: "i", prompt: "This will use ~3 credits. Continue?" } as never)).toBe(true);
  expect(isCostApproval({ kind: "approval", id: "i", prompt: "Publish the plan?" } as never)).toBe(false);
});

describe("shot card", () => {
  const waiting = guided.snapshots[2] as unknown as AgentSnapshot;
  const shotOf = (s: AgentSnapshot) => toThreadItems(s).find((i) => i.kind === "shot");

  test("a plan and its pending approval become one shot", () => {
    const items = toThreadItems(waiting);
    expect(items.map((i) => i.kind)).toEqual(["activity", "text", "shot"]);
    expect(shotOf(waiting)).toMatchObject({
      kind: "shot",
      id: "blk_plan",
      responseId: "resp_guided",
      inputRequestId: "ir_shot",
      title: "Ceramic cup, two takes",
      estimateUsd: 0.08,
      state: "pending",
      steps: [
        { id: "st_1", label: "Hero image", kind: "image", prompt: expect.stringMatching(/^A matte white/) },
        { id: "st_2", label: "Close-up", kind: "image" },
      ],
    });
  });

  test("approved and rejected shots keep their card", () => {
    expect(shotOf(guided.afterAnswer[0] as unknown as AgentSnapshot)).toMatchObject({ state: "approved" });
    expect(shotOf(guided.afterReject[0] as unknown as AgentSnapshot)).toMatchObject({ state: "rejected" });
  });

  test("a plan with no steps keeps today's plain cards", () => {
    const s = structuredClone(waiting);
    const msg = s.output[0] as Extract<AgentSnapshot["output"][number], { type: "message" }>;
    const block = msg.content.find((c) => c.type === "fal.block") as { data: { steps: unknown[] } };
    block.data.steps = [];
    const items = toThreadItems(s);
    expect(items.some((i) => i.kind === "shot")).toBe(false);
    expect(items.some((i) => i.kind === "approval")).toBe(true);
    expect(isShotApproval(s, s.output[1] as AgentInputRequest)).toBe(false);
  });

  test("a shot's approval is never taken for a cost approval", () => {
    const s = structuredClone(waiting);
    const ir = s.output[1] as AgentInputRequest;
    ir.prompt = "This will cost about $0.08. Make these two images?";
    expect(shotOf(s)).toBeTruthy();
    expect(toThreadItems(s).some((i) => i.kind === "notice")).toBe(false);
    expect(isShotApproval(s, ir)).toBe(true);
  });

  test("an approval that targets the plan block itself also counts", () => {
    const s = structuredClone(waiting);
    (s.output[1] as Extract<AgentInputRequest, { kind: "approval" }>).target.item_id = "blk_plan";
    expect(shotOf(s)).toBeTruthy();
  });

  test("step kinds come from the endpoint", () => {
    const s = structuredClone(waiting);
    const steps = ((s.output[0] as { content: { data: { steps: Record<string, string>[] } }[] }).content[1].data.steps);
    steps[0].endpoint_id = "fal-ai/seedance-2.0-fast";
    steps[1].endpoint_id = "fal-ai/stable-audio";
    delete (steps[1] as Record<string, string | undefined>).detail;
    const shot = shotOf(s);
    if (shot?.kind !== "shot") throw new Error("no shot");
    expect(shot.steps.map((x) => x.kind)).toEqual(["video", "other"]);
    expect(shot.steps[1].prompt).toBe("Close-up");
  });

  test("an approval with no plan stays an approval; a plan with no approval stays a plan", () => {
    const noPlan = structuredClone(waiting);
    noPlan.output = noPlan.output.slice(1);
    expect(toThreadItems(noPlan).map((i) => i.kind)).toContain("approval");
    const noApproval = guided.snapshots[1] as unknown as AgentSnapshot;
    expect(toThreadItems(noApproval).map((i) => i.kind)).toContain("plan");
    expect(toThreadItems(noApproval).some((i) => i.kind === "shot")).toBe(false);
  });
});
