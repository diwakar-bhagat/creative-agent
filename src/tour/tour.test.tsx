import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AppRoutes } from "../app/App";
import { setAccount } from "../chat/account";
import { DEMO_STEPS, homeSteps } from "./steps";

const jsonRes = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
function at(path: string, mode: "mock" | "live" = "mock") {
  let signedIn = true;
  const f = vi.fn(async (u: RequestInfo | URL, i?: RequestInit) => {
    if (String(u) !== "/api/session") return jsonRes({}, 404);
    if (i?.method === "DELETE") {
      signedIn = false;
      return new Response(null, { status: 204 });
    }
    return signedIn ? jsonRes({ mode, login: "reviewer" }) : jsonRes({ code: "no-session" }, 401);
  });
  vi.stubGlobal("fetch", f);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}
beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  setAccount(null);
});

test("opens once for a new login, walks every step and ends at the example chat", async () => {
  const first = at("/");
  const steps = homeSteps("mock");
  for (const s of steps.slice(0, -1)) {
    expect(await screen.findByRole("dialog", { name: s.title })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
  }
  expect(screen.getByRole("dialog", { name: "What is real here today" })).toHaveTextContent("Nothing is generated and nothing is charged");
  await userEvent.click(screen.getByRole("button", { name: "See an example chat" }));
  expect(await screen.findByRole("dialog", { name: DEMO_STEPS[0].title })).toBeInTheDocument();
  first.unmount();

  at("/");
  await screen.findByPlaceholderText("Describe an image or video");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("Escape ends it, and the rail opens it again", async () => {
  at("/", "live");
  await screen.findByRole("dialog");
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await userEvent.click(screen.getByRole("button", { name: "Take the tour" }));
  expect(await screen.findByRole("dialog", { name: "Take a one-minute tour" })).toBeInTheDocument();
});

test("every step's target exists on its page", async () => {
  const home = at("/");
  await screen.findByRole("dialog");
  for (const s of homeSteps("mock")) if (s.target) expect(document.querySelector(s.target.join(",")), s.title).not.toBeNull();
  home.unmount();
  at("/demo");
  for (const s of DEMO_STEPS) expect(document.querySelector(s.target!.join(",")), s.title).not.toBeNull();
});

test("running the example's plan sends nothing and says so", async () => {
  at("/demo");
  await userEvent.click(screen.getByRole("button", { name: "Run on fal" }));
  expect(await screen.findByText("Example only: nothing was sent or charged.")).toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});

test("signing out goes to the login page", async () => {
  at("/");
  await screen.findByRole("dialog");
  await userEvent.keyboard("{Escape}");
  expect(screen.getByText("reviewer")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(await screen.findByLabelText("Login ID")).toBeInTheDocument();
});

test("when the server can't say who is signed in, no chats show", async () => {
  localStorage.setItem("ca_chats_v1", JSON.stringify([{ id: "a", token: "t", title: "Private", updatedAt: 1 }]));
  let up = false;
  vi.stubGlobal("fetch", vi.fn(async () => (up ? jsonRes({ mode: "mock", login: "reviewer" }) : jsonRes({}, 502))));
  render(
    <MemoryRouter initialEntries={["/"]}>
      <AppRoutes />
    </MemoryRouter>,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("Unable to reach the server.");
  expect(screen.queryByText("Private")).toBeNull();
  up = true;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("dialog", { name: "Take a one-minute tour" })).toBeInTheDocument();
});
