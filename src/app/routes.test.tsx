import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AppRoutes } from "./App";
import { upsertChat } from "../chat/history";

const jsonRes = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

function at(path: string, route: (u: string, i?: RequestInit) => Response) {
  vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL, i?: RequestInit) => route(String(u), i)));
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

test("401 redirects to /invite", async () => {
  at("/", () => jsonRes({ code: "no-session" }, 401));
  expect(await screen.findByLabelText("Invite code")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "See a demo chat" })).toHaveAttribute("href", "/demo");
});

test("bad invite shows error under field", async () => {
  at("/invite", (u) => (u === "/api/session" ? jsonRes({ code: "bad-invite" }, 401) : jsonRes({}, 404)));
  const field = screen.getByLabelText("Invite code");
  await userEvent.type(field, "wrong{Enter}");
  const err = await screen.findByText("That code didn't work. Check the email for the exact code.");
  expect(field).toHaveAttribute("aria-invalid", "true");
  expect(field.getAttribute("aria-describedby")).toBe(err.id);
});

test("good invite goes to a new chat", async () => {
  at("/invite", (u, i) => {
    if (u === "/api/session" && i?.method === "POST") return new Response(null, { status: 204 });
    if (u === "/api/session") return jsonRes({ mode: "mock" });
    return jsonRes({}, 404);
  });
  await userEvent.type(screen.getByLabelText("Invite code"), "tram-42{Enter}");
  expect(await screen.findByPlaceholderText("Describe an image or video")).toBeInTheDocument();
});

test("unknown chat id redirects home with toast", async () => {
  at("/c/nope", () => jsonRes({ mode: "live" }));
  expect(await screen.findByText("That chat isn't in this browser.")).toBeInTheDocument();
  expect(await screen.findByPlaceholderText("Describe an image or video")).toBeInTheDocument();
});

test("demo has no composer", async () => {
  at("/demo", () => jsonRes({}, 404));
  expect(screen.getByText(/A recorded example\. Nothing here runs live\./)).toBeInTheDocument();
  expect(screen.queryByPlaceholderText("Describe an image or video")).toBeNull();
  expect(document.querySelectorAll('[data-kind="user"]').length).toBeGreaterThan(0);
  expect(document.querySelectorAll('[data-kind="image"], [data-kind="video"]').length).toBeGreaterThan(0);
});

test("rail groups chats by day", async () => {
  const now = Date.now();
  upsertChat({ id: "a", token: "t", title: "Rain on a tram window", updatedAt: now });
  upsertChat({ id: "b", token: "t", title: "Coffee cup", updatedAt: now - 10 * 24 * 3600 * 1000 });
  at("/", () => jsonRes({ mode: "live" }));
  const rail = await screen.findByRole("navigation", { name: "Chats" });
  expect(within(rail).getByText("Today")).toBeInTheDocument();
  expect(within(rail).getByText("Earlier")).toBeInTheDocument();
  expect(within(rail).getByRole("link", { name: "Rain on a tram window" })).toHaveAttribute("href", "/c/a");
  expect(screen.getByRole("link", { name: "New chat" })).toHaveAttribute("href", "/");
});

test("empty chat shows starter prompts that fill the composer", async () => {
  at("/", () => jsonRes({ mode: "live" }));
  await userEvent.click(await screen.findByRole("button", { name: /ceramic coffee cup/ }));
  await waitFor(() =>
    expect(screen.getByPlaceholderText("Describe an image or video")).toHaveValue("A product photo of a ceramic coffee cup on a linen table, morning light"),
  );
});

test("demo items have unique ids and layoutIds", async () => {
  const { DEMO_ITEMS } = await import("../demo/demo-chat");
  const ids = DEMO_ITEMS.map((i) => i.id);
  expect(new Set(ids).size).toBe(ids.length);
  const layoutIds = DEMO_ITEMS.flatMap((i) => ("layoutId" in i ? [i.layoutId] : []));
  expect(new Set(layoutIds).size).toBe(layoutIds.length);
});

test("invite and demo show the same header", async () => {
  const invite = at("/invite", () => jsonRes({}, 404));
  expect(within(screen.getByRole("banner")).getByText("Creative agent")).toBeInTheDocument();
  invite.unmount();
  at("/demo", () => jsonRes({}, 404));
  const banner = screen.getByRole("banner");
  expect(within(banner).getByText("Creative agent")).toBeInTheDocument();
  expect(within(banner).getByRole("link", { name: "I have an invite code" })).toBeInTheDocument();
});
