import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { QuestionCard } from "./QuestionCard";
import { ApprovalCard } from "./ApprovalCard";
import { ShotCard } from "./ShotCard";
import type { ThreadItem } from "../shared/types";

const q = (multiple = false): Extract<ThreadItem, { kind: "question" }> => ({
  kind: "question",
  id: "ir_1",
  responseId: "r1",
  inputRequestId: "ir_1",
  prompt: "One question.",
  state: "pending",
  questions: [
    { id: "q_1", text: "Which look?", multiple, allow_text: true, options: [{ id: "a", label: "Film grain" }, { id: "b", label: "Clean" }] },
  ],
});

test("answer submits once", async () => {
  let resolve!: () => void;
  const onAnswer = vi.fn(() => new Promise<void>((r) => (resolve = r)));
  render(<QuestionCard item={q()} onAnswer={onAnswer} />);
  await userEvent.click(screen.getByRole("radio", { name: "Clean" }));
  const send = screen.getByRole("button", { name: "Send answer" });
  await userEvent.dblClick(send);
  expect(onAnswer).toHaveBeenCalledTimes(1);
  const [item, answer, key] = onAnswer.mock.calls[0] as unknown as [unknown, unknown, string];
  expect(item).toMatchObject({ inputRequestId: "ir_1" });
  expect(answer).toEqual({ kind: "answers", answers: [{ question_id: "q_1", selected_option_ids: ["b"] }] });
  expect(key).toMatch(/[0-9a-f-]{36}/);
  resolve();
});

test("a failed answer can be retried with the same key", async () => {
  const onAnswer = vi.fn().mockRejectedValueOnce(new Error("net")).mockResolvedValueOnce(undefined);
  render(<QuestionCard item={q()} onAnswer={onAnswer} />);
  await userEvent.click(screen.getByRole("radio", { name: "Clean" }));
  await userEvent.click(screen.getByRole("button", { name: "Send answer" }));
  expect(await screen.findByText(/didn't go through/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Send answer" }));
  expect(onAnswer).toHaveBeenCalledTimes(2);
  expect(onAnswer.mock.calls[0][2]).toBe(onAnswer.mock.calls[1][2]);
});

test("multiple=false allows one option", async () => {
  render(<QuestionCard item={q(false)} onAnswer={vi.fn()} />);
  await userEvent.click(screen.getByRole("radio", { name: "Film grain" }));
  await userEvent.click(screen.getByRole("radio", { name: "Clean" }));
  expect(screen.getByRole("radio", { name: "Film grain" })).toHaveAttribute("aria-checked", "false");
  expect(screen.getByRole("radio", { name: "Clean" })).toHaveAttribute("aria-checked", "true");
});

test("multiple=true toggles several", async () => {
  render(<QuestionCard item={q(true)} onAnswer={vi.fn()} />);
  await userEvent.click(screen.getByRole("checkbox", { name: "Film grain" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "Clean" }));
  expect(screen.getAllByRole("checkbox", { checked: true })).toHaveLength(2);
});

test("submit needs every question answered; text counts", async () => {
  const onAnswer = vi.fn(async (..._a: unknown[]) => {});
  render(<QuestionCard item={q()} onAnswer={onAnswer} />);
  expect(screen.getByRole("button", { name: "Send answer" })).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Or describe it"), "sepia");
  await userEvent.click(screen.getByRole("button", { name: "Send answer" }));
  expect(onAnswer.mock.calls[0][1]).toEqual({ kind: "answers", answers: [{ question_id: "q_1", selected_option_ids: [], text: "sepia" }] });
});

test("answered card collapses to labels", async () => {
  render(<QuestionCard item={q()} onAnswer={vi.fn(async () => {})} />);
  await userEvent.click(screen.getByRole("radio", { name: "Clean" }));
  await userEvent.click(screen.getByRole("button", { name: "Send answer" }));
  expect(await screen.findByText("Answered: Clean")).toBeInTheDocument();
  expect(screen.queryByRole("radio")).toBeNull();
});

test("approval sends one decision with one key", async () => {
  const onAnswer = vi.fn(async (..._a: unknown[]) => {});
  const item: Extract<ThreadItem, { kind: "approval" }> = { kind: "approval", id: "ir_2", responseId: "r1", inputRequestId: "ir_2", summary: "Publish the plan?", state: "pending" };
  render(<ApprovalCard item={item} onAnswer={onAnswer} />);
  await userEvent.dblClick(screen.getByRole("button", { name: "Approve" }));
  expect(onAnswer).toHaveBeenCalledTimes(1);
  expect(onAnswer.mock.calls[0][1]).toEqual({ kind: "approval", decision: "approve" });
  expect(await screen.findByText("Approved")).toBeInTheDocument();
});

describe("shot card", () => {
  const shot = (over: Partial<Extract<ThreadItem, { kind: "shot" }>> = {}): Extract<ThreadItem, { kind: "shot" }> => ({
    kind: "shot",
    id: "blk_plan",
    responseId: "r1",
    inputRequestId: "ir_shot",
    title: "Ceramic cup, two takes",
    estimateUsd: 0.08,
    state: "pending",
    steps: [
      { id: "st_1", label: "Hero image", prompt: "A white cup on oak", kind: "image" },
      { id: "st_2", label: "Close-up", prompt: "The glazed rim", kind: "image" },
    ],
    ...over,
  });
  const handlers = () => ({
    onRunFal: vi.fn(async () => {}),
    onRunPollo: vi.fn(async () => {}),
    onCancel: vi.fn(async () => {}),
  });

  test("fal: the steps as written, fal's estimate, Run approves", async () => {
    const h = handlers();
    render(<ShotCard item={shot()} {...h} />);
    expect(screen.getByText("A white cup on oak")).toBeInTheDocument();
    expect(screen.getByText("About $0.08 on fal")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Run on fal" }));
    expect(h.onRunFal).toHaveBeenCalledTimes(1);
  });

  test("fal without an estimate says when it is priced", () => {
    render(<ShotCard item={shot({ estimateUsd: undefined })} {...handlers()} />);
    expect(screen.getByText("fal prices it when it runs")).toBeInTheDocument();
  });

  test("fal over the cap cannot run", () => {
    render(<ShotCard item={shot({ estimateUsd: 0.6 })} {...handlers()} />);
    expect(screen.getByRole("button", { name: "Run on fal" })).toBeDisabled();
    expect(screen.getByText("Over the $0.25 limit for this demo")).toBeInTheDocument();
  });

  test("Pollo: editable prompts, exact price, edits are sent", async () => {
    const h = handlers();
    render(<ShotCard item={shot()} {...h} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pollo" }));
    const run = screen.getByRole("button", { name: "Run on Pollo · $0.13" });
    const prompt = screen.getByRole("textbox", { name: "Prompt for Hero image" });
    await userEvent.clear(prompt);
    await userEvent.type(prompt, "A black cup on slate");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Model for Close-up" }), "gpt-image-2");
    expect(screen.getByRole("button", { name: "Run on Pollo · $0.12" })).toBe(run);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Aspect for Hero image" }), "16:9");
    await userEvent.click(run);
    expect(h.onRunPollo).toHaveBeenCalledWith(expect.objectContaining({ id: "blk_plan" }), [
      { modelId: "nano-banana-2", prompt: "A black cup on slate", aspect: "16:9" },
      { modelId: "gpt-image-2", prompt: "The glazed rim", aspect: "1:1" },
    ], [
      { step: 0, take: 0, of: 1 },
      { step: 1, take: 0, of: 1 },
    ]);
  });

  const oneImage = () => shot({ steps: [shot().steps[0]] });
  const takes = (step: string) => screen.getByRole("radiogroup", { name: `Takes for ${step}` });

  test("an image step on Pollo offers 1 to 3 takes and prices them", async () => {
    const h = handlers();
    render(<ShotCard item={oneImage()} {...h} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pollo" }));
    await userEvent.click(within(takes("Hero image")).getByRole("radio", { name: "3" }));
    await userEvent.click(screen.getByRole("button", { name: "Run on Pollo · 3 takes · $0.20" }));
    const s = { modelId: "nano-banana-2", prompt: "A white cup on oak", aspect: "1:1" };
    expect(h.onRunPollo).toHaveBeenCalledWith(expect.anything(), [s, s, s], [0, 1, 2].map((take) => ({ step: 0, take, of: 3 })));
  });

  test("a video step has no takes control", async () => {
    render(<ShotCard item={shot({ steps: [{ id: "st_v", label: "Spin", prompt: "The cup turns", kind: "video" }] })} {...handlers()} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pollo" }));
    expect(screen.queryByRole("radiogroup", { name: "Takes for Spin" })).toBeNull();
  });

  test("takes across two steps count as shots", async () => {
    render(<ShotCard item={shot()} {...handlers()} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pollo" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Model for Hero image" }), "gpt-image-2");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Model for Close-up" }), "gpt-image-2");
    await userEvent.click(within(takes("Hero image")).getByRole("radio", { name: "3" }));
    expect(screen.getByRole("button", { name: "Run on Pollo · 4 shots · $0.21" })).toBeEnabled();
  });

  test("more than 4 shots disables Run with its reason", async () => {
    render(<ShotCard item={shot()} {...handlers()} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pollo" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Model for Hero image" }), "gpt-image-2");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Model for Close-up" }), "gpt-image-2");
    await userEvent.click(within(takes("Hero image")).getByRole("radio", { name: "3" }));
    await userEvent.click(within(takes("Close-up")).getByRole("radio", { name: "2" }));
    expect(screen.getByRole("button", { name: /^Run on Pollo/ })).toBeDisabled();
    expect(screen.getByText("4 shots a card at most")).toBeInTheDocument();
  });

  test("with a brand line, Pollo prompts end with it and the card says so", async () => {
    const h = handlers();
    render(<ShotCard item={oneImage()} brand="Avoid: neon." {...h} />);
    expect(screen.queryByRole("switch", { name: "Brand kit on" })).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "Pollo" }));
    expect(screen.getByRole("switch", { name: "Brand kit on" })).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: /^Run on Pollo/ }));
    expect((h.onRunPollo.mock.calls[0] as unknown as [unknown, { prompt: string }[]])[1][0].prompt).toBe("A white cup on oak\n\nAvoid: neon.");
  });

  test("turning the brand kit off for this card sends the prompts as written", async () => {
    const h = handlers();
    render(<ShotCard item={oneImage()} brand="Avoid: neon." {...h} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pollo" }));
    await userEvent.click(screen.getByRole("switch", { name: "Brand kit on" }));
    await userEvent.click(screen.getByRole("button", { name: /^Run on Pollo/ }));
    expect((h.onRunPollo.mock.calls[0] as unknown as [unknown, { prompt: string }[]])[1][0].prompt).toBe("A white cup on oak");
  });

  test("fal hides takes", () => {
    render(<ShotCard item={shot()} {...handlers()} />);
    expect(screen.queryByRole("radiogroup", { name: /^Takes for/ })).toBeNull();
  });

  test("Pollo: an image plus a video is over the cap", async () => {
    render(<ShotCard item={shot({ steps: [shot().steps[0], { id: "st_v", label: "Spin", prompt: "The cup turns", kind: "video" }] })} {...handlers()} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pollo" }));
    expect(screen.getByRole("button", { name: "Run on Pollo · $0.29" })).toBeDisabled();
    expect(screen.getByText("Over the $0.25 limit for this demo")).toBeInTheDocument();
  });

  test("Pollo: a step it can't make blocks it, with the reason", async () => {
    render(<ShotCard item={shot({ steps: [shot().steps[0], { id: "st_m", label: "Music", prompt: "A soft piano", kind: "other" }] })} {...handlers()} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pollo" }));
    expect(screen.getByRole("button", { name: "Run on Pollo" })).toBeDisabled();
    expect(screen.getByText("Pollo can't make the Music step")).toBeInTheDocument();
  });

  test("Pollo: an empty prompt blocks it", async () => {
    render(<ShotCard item={shot()} {...handlers()} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pollo" }));
    await userEvent.clear(screen.getByRole("textbox", { name: "Prompt for Hero image" }));
    expect(screen.getByRole("button", { name: /Run on Pollo/ })).toBeDisabled();
  });

  test("Cancel, then the card collapses to one line", async () => {
    const h = handlers();
    render(<ShotCard item={shot()} {...h} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(h.onCancel).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Cancelled/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Run/ })).toBeNull();
  });

  test("a card sent to Pollo stays closed even if fal's plan still waits", () => {
    render(<ShotCard item={shot({ state: "pending" })} pollo {...handlers()} />);
    expect(screen.getByText(/Sent to Pollo/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Run/ })).toBeNull();
  });

  test("answered cards say where they went", () => {
    const { rerender } = render(<ShotCard item={shot({ state: "approved" })} {...handlers()} />);
    expect(screen.getByText(/Sent to fal/)).toBeInTheDocument();
    rerender(<ShotCard item={shot({ state: "rejected" })} pollo {...handlers()} />);
    expect(screen.getByText(/Sent to Pollo/)).toBeInTheDocument();
    rerender(<ShotCard item={shot({ state: "rejected" })} {...handlers()} />);
    expect(screen.getByText(/Cancelled/)).toBeInTheDocument();
  });

  test("a failed run says so and can be tried again", async () => {
    const h = handlers();
    h.onRunFal.mockRejectedValueOnce(new Error("boom"));
    render(<ShotCard item={shot()} {...h} />);
    await userEvent.click(screen.getByRole("button", { name: "Run on fal" }));
    expect(await screen.findByText("That didn't go through. Try again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run on fal" })).toBeEnabled();
  });
});
