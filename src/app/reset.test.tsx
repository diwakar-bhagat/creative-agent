import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { LoginForm } from "./LoginForm";

afterEach(() => vi.unstubAllGlobals());

function form(answers: Record<string, [number, unknown?]> = {}) {
  const sent: [string, unknown][] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string, i: RequestInit) => {
    const key = `${i.method} ${u}`;
    sent.push([key, JSON.parse(String(i.body))]);
    const [status, b] = answers[key] ?? [204];
    return new Response(b ? JSON.stringify(b) : null, { status });
  }));
  const onDone = vi.fn();
  render(<LoginForm accounts email start="in" onDone={onDone} />);
  return { sent, onDone };
}

async function toCode() {
  await userEvent.type(screen.getByLabelText("Login ID or email"), "asha@example.com");
  await userEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
  expect(screen.getByLabelText("Email")).toHaveValue("asha@example.com");
  await userEvent.click(screen.getByRole("button", { name: "Send code" }));
  await userEvent.type(await screen.findByLabelText("Code"), "123456");
  await userEvent.type(screen.getByLabelText("New password"), "new-stone-10");
  await userEvent.click(screen.getByRole("button", { name: "Change password" }));
}

test("a forgotten password is changed with a code, and they are signed in", async () => {
  const { sent, onDone } = form();
  await toCode();
  await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(sent).toEqual([
    ["POST /api/reset", { email: "asha@example.com" }],
    ["PUT /api/reset", { email: "asha@example.com", code: "123456", password: "new-stone-10" }],
    ["POST /api/session", { login: "asha@example.com", password: "new-stone-10" }],
  ]);
});

test("a wrong code says so beside the code, and keeps what they typed", async () => {
  form({ "PUT /api/reset": [400, { code: "bad-code" }] });
  await toCode();
  expect(await screen.findByRole("alert")).toHaveTextContent("That code is wrong or has run out.");
  expect(screen.getByLabelText("Code")).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByLabelText("New password")).toHaveValue("new-stone-10");
});

test("changed but not signed in: it says the new password is in place", async () => {
  const { onDone } = form({ "POST /api/session": [503, { code: "unavailable" }] });
  await toCode();
  expect(await screen.findByRole("alert")).toHaveTextContent("Your password is changed. Sign in with the new one.");
  expect(screen.getByLabelText("Login ID or email")).toHaveValue("asha@example.com");
  expect(onDone).not.toHaveBeenCalled();
});

test("a new account with a taken email points to signing in", async () => {
  form({ "POST /api/account": [409, { code: "taken" }] });
  await userEvent.click(screen.getByRole("radio", { name: "Create account" }));
  await userEvent.type(screen.getByLabelText("Login ID or email"), "asha@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "river-stone-9");
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("That email already has an account. Sign in instead.");
});
