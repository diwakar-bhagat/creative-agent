import { act, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { ChatScreen } from "./ChatScreen";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const img = (id: string) => ({ kind: "image", id, artifactId: "a" + id, url: "/" + id + ".jpg", mimeType: "image/jpeg" });
const turn = (rid: string) => ({ responseId: rid, user: { kind: "user", id: rid + ":u", text: "x", attachments: [] }, items: [img("i" + rid)] });

function stubFetch(map: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      for (const k of Object.keys(map))
        if (String(url).includes(k)) {
          if (map[k] === "hang")
            return new Promise((_, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("a", "AbortError"))));
          return Promise.resolve(new Response(JSON.stringify(map[k]), { status: 200 }));
        }
      return Promise.resolve(new Response("{}", { status: 200 }));
    }),
  );
}
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 50))));
const buildUps = (c: HTMLElement) => [...c.querySelectorAll('figure[data-kind="image"]')].map((f) => f.getAttribute("data-build-up"));

let go: (p: string) => void = () => {};
function Nav() {
  go = useNavigate();
  return null;
}
const screen = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Nav />
      <Routes>
        <Route path="/c/:id" element={<ChatScreen />} />
      </Routes>
    </MemoryRouter>,
  );

test("reloading a running chat does not build up what it already made", async () => {
  localStorage.setItem("ca_chats_v1", JSON.stringify([{ id: "b", token: "t", title: "B", updatedAt: Date.now(), activeResponseId: "r2" }]));
  stubFetch({ "/api/chats/b": { turns: [turn("r1")], activeResponseId: "r2", spentUsd: 1 }, "/api/responses/r2/stream": "hang" });
  const { container } = screen("/c/b");
  await settle();
  expect(buildUps(container)).toEqual([null]);
});

test("switching from a running chat to another does not build up the other chat's results", async () => {
  localStorage.setItem(
    "ca_chats_v1",
    JSON.stringify([
      { id: "a", token: "t", title: "A", updatedAt: Date.now(), activeResponseId: "ra" },
      { id: "b", token: "t", title: "B", updatedAt: Date.now() - 1 },
    ]),
  );
  stubFetch({
    "/api/chats/a": { turns: [turn("r0")], activeResponseId: "ra", spentUsd: 1 },
    "/api/responses/ra/stream": "hang",
    "/api/chats/b": { turns: [turn("r1"), turn("r3")], spentUsd: 2 },
  });
  const { container } = screen("/c/a");
  await settle();
  await act(async () => go("/c/b"));
  await settle();
  expect(buildUps(container)).toEqual([null, null]);
});

test("a guided chat: Run on Pollo starts Pollo first, then turns down fal's plan, and the result shows under the card", async () => {
  localStorage.setItem("ca_chats_v1", JSON.stringify([{ id: "g", token: "t", title: "G", updatedAt: Date.now() }]));
  const shot = {
    kind: "shot",
    id: "blk_plan",
    responseId: "rg",
    inputRequestId: "ir_shot",
    title: "Cup",
    state: "pending",
    steps: [{ id: "s1", label: "Hero image", prompt: "A white cup", kind: "image" }],
  };
  const order: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      const u = String(url);
      const ok = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));
      if (u.startsWith("/api/chats/g")) return ok({ turns: [{ responseId: "rg", user: { kind: "user", id: "u", text: "a cup", attachments: [] }, items: [shot] }], spentUsd: 0 });
      if (u === "/api/pollo/runs") {
        order.push("pollo");
        expect(JSON.parse(String(init?.body)).shots).toEqual([{ modelId: "nano-banana-2", prompt: "A white cup", aspect: "1:1" }]);
        return ok({ tasks: [{ index: 0, taskId: "t1", ticket: "k1" }], priceUsd: 0.067 });
      }
      if (u.includes("/answer")) {
        order.push("reject:" + JSON.parse(String(init?.body)).answer.decision);
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (u.startsWith("/api/responses/rg/stream")) return new Promise(() => {});
      return ok({});
    }),
  );
  const { container, findByRole, findByText } = screen("/c/g");
  await settle();
  await act(async () => (await findByRole("radio", { name: "Pollo" })).click());
  await act(async () => (await findByRole("button", { name: "Run on Pollo · $0.07" })).click());
  await settle();
  expect(order).toEqual(["pollo", "reject:reject"]);
  expect(await findByText(/Sent to Pollo/)).toBeTruthy();
  expect(container.querySelector('[data-kind="operation"]')?.textContent).toContain("Pollo · Nano Banana 2");
});
