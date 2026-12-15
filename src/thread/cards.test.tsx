import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { QuestionCard } from "./QuestionCard";
import { ApprovalCard } from "./ApprovalCard";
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
