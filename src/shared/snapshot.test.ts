import { describe, expect, test } from "vitest";
import { isCostApproval, toThreadItems } from "./snapshot";
import { COPY, type AgentInputRequest, type AgentSnapshot } from "./types";
import image from "../../fixtures/runs/image.json";
import video from "../../fixtures/runs/video.json";
import question from "../../fixtures/runs/question.json";
import cost from "../../fixtures/runs/cost-approval.json";
import failed from "../../fixtures/runs/failed.json";
import credit from "../../fixtures/runs/out-of-credit.json";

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
