import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AppRoutes } from "../app/App";
import { clearKept, keep, readKept, toFile } from "./kept";

const res = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
type Free = { ready: boolean; signedIn: boolean; accounts?: boolean; left: number };
const PLAN = { title: "Smooth Ink Flow", video: false, steps: ["Set the pen on paper", "Use window light", "Move in close"], ticket: "T" };
const LOCKED = { locked: { preview: "data:image/jpeg;base64,/9j/TINY", sealed: "SEALED" }, left: 1 };
const PICTURE = { image: "/9j/AAAA", mimeType: "image/jpeg" };

type Answers = Partial<Record<"plan" | "made" | "account" | "open", () => Response>>;

function open(path: string, free: Free, answers: Answers = {}) {
  let signedIn = free.signedIn;
  const sent: [string, unknown][] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (u: RequestInfo | URL, i?: RequestInit) => {
      const url = String(u);
      if (i?.method === "POST") sent.push([url, JSON.parse(String(i.body))]);
      if (url === "/api/session" && i?.method === "POST") {
        signedIn = true;
        return new Response(null, { status: 204 });
      }
      if (url === "/api/account") {
        const r = answers.account?.() ?? new Response(null, { status: 204 });
        signedIn = r.ok;
        return r;
      }
      if (url === "/api/session") return signedIn ? res({ mode: "mock", login: "reviewer", free: free.ready }) : res({ code: "no-session" }, 401);
      if (url === "/api/try/plan") return answers.plan?.() ?? res(PLAN);
      if (url === "/api/try/open") return answers.open?.() ?? (signedIn ? res(PICTURE) : res({ code: "no-session" }, 401));
      if (url === "/api/try" && i?.method === "POST") return answers.made?.() ?? (signedIn ? res({ ...PICTURE, left: 9 }) : res(LOCKED));
      if (url === "/api/try") return res({ accounts: true, demoChat: true, ...free, signedIn, left: signedIn ? 10 : free.left });
      return res({}, 404);
    }),
  );
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
  return sent;
}
const visitor: Free = { ready: true, signedIn: false, left: 2 };

async function describePicture(words: string) {
  await screen.findByText(/2 free pictures today/);
  await userEvent.type(screen.getByLabelText("Describe a picture or video"), words);
}
async function fill(password = "tram-42-window") {
  await userEvent.type(await screen.findByLabelText("Login ID"), "reviewer");
  await userEvent.type(screen.getByLabelText("Password"), password);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  clearKept();
});
afterEach(() => vi.unstubAllGlobals());

test("a visitor's picture is planned, made and shown blurred, then a login opens it in place", async () => {
  const sent = open("/", visitor);
  await describePicture("a red kite");
  await userEvent.click(screen.getByRole("button", { name: "Make it" }));

  expect(await screen.findByRole("heading", { name: "Smooth Ink Flow" })).toBeInTheDocument();
  expect(screen.getByText("Use window light")).toBeInTheDocument();
  const popup = await screen.findByRole("dialog", { name: "Your picture is ready" });
  expect(document.body.innerHTML).not.toContain("/9j/AAAA");

  await fill();
  await userEvent.click(within(popup).getByRole("button", { name: "Create account and see it" }));
  expect(await screen.findByRole("img", { name: "a red kite" })).toHaveAttribute("src", "data:image/jpeg;base64,/9j/AAAA");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(sent).toEqual([
    ["/api/try/plan", { prompt: "a red kite" }],
    ["/api/try", { ticket: "T", model: "fast" }],
    ["/api/account", { login: "reviewer", password: "tram-42-window" }],
    ["/api/try/open", { sealed: "SEALED" }],
  ]);

  expect(screen.getByText(/The chat is in demo mode: it shows/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Save picture" })).toHaveAttribute("download", "picture.jpeg");
  await userEvent.click(screen.getByRole("button", { name: "Open it in a chat" }));
  expect(await screen.findByRole("heading", { name: "Your picture is here" })).toBeInTheDocument();
});

test("someone with a login can sign in from the same popup", async () => {
  const sent = open("/", visitor);
  await describePicture("a red kite{Enter}");
  const popup = await screen.findByRole("dialog");
  await userEvent.click(within(popup).getByRole("radio", { name: "Sign in" }));
  await fill();
  await userEvent.click(within(popup).getByRole("button", { name: "Sign in and see it" }));
  expect(await screen.findByRole("img", { name: "a red kite" })).toBeInTheDocument();
  expect(sent.map(([u]) => u)).toContain("/api/session");
});

test("closing the popup keeps the picture waiting, even after a reload", async () => {
  open("/", visitor);
  await describePicture("a red kite{Enter}");
  await screen.findByRole("dialog");
  await userEvent.click(screen.getByRole("button", { name: "Not now" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await userEvent.click(screen.getByRole("button", { name: "See it" }));
  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  expect(JSON.parse(sessionStorage.getItem("ca_kept_v1")!)).toMatchObject({ prompt: "a red kite", locked: { sealed: "SEALED", title: "Smooth Ink Flow" } });
});

test("signing in on the login page brings a waiting picture back open", async () => {
  keep({ prompt: "a red kite", to: "/try", locked: { ...LOCKED.locked, title: "Smooth Ink Flow", video: false, steps: PLAN.steps, model: "fast" } });
  open("/login", visitor);
  expect(await screen.findByRole("heading", { name: "Sign in to see your picture" })).toBeInTheDocument();
  await fill("tram-42-window{Enter}");
  expect(await screen.findByRole("img", { name: "a red kite" })).toHaveAttribute("src", "data:image/jpeg;base64,/9j/AAAA");
});

test("a request for a video says plainly that this is the opening frame", async () => {
  open("/", visitor, { plan: () => res({ ...PLAN, video: true }) });
  await describePicture("make a ugc video of a pen{Enter}");
  expect(await screen.findByRole("dialog", { name: "Your opening frame is ready" })).toBeInTheDocument();
});

test("a taken login ID is said next to the field and the popup stays", async () => {
  open("/", visitor, { account: () => res({ code: "taken" }, 409) });
  await describePicture("a red kite{Enter}");
  await screen.findByRole("dialog");
  await fill("tram-42-window{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("That login ID is taken. Try another.");
});

test("a lock that has run out says so and gives the words back", async () => {
  open("/", visitor, { open: () => res({ code: "bad-lock" }, 400) });
  await describePicture("a red kite{Enter}");
  await screen.findByRole("dialog");
  await fill("tram-42-window{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("That picture ran out after a day. Make it again.");
  expect(screen.getByLabelText("Describe a picture or video")).toHaveValue("a red kite");
});

test("with free pictures switched off, the words survive signing in", async () => {
  const sent = open("/", { ready: false, signedIn: false, accounts: false, left: 0 });
  await screen.findByText("Sign in to make pictures and videos.");
  await userEvent.type(screen.getByLabelText("Describe a picture or video"), "a red kite");
  await userEvent.click(screen.getByRole("button", { name: "Sign in to make it" }));
  await fill("tram-42-window{Enter}");
  await waitFor(() => expect(screen.getByPlaceholderText("Describe an image or video")).toHaveValue("a red kite"));
  expect(sent.map(([u]) => u)).toEqual(["/api/session"]);
});

test("the sharper model asks for a login first, then makes the picture", async () => {
  const sent = open("/", visitor);
  await userEvent.click(await screen.findByRole("radio", { name: "Sharper" }));
  await userEvent.type(screen.getByLabelText("Describe a picture or video"), "a red kite{Enter}");
  expect(sent).toEqual([]);
  await screen.findByRole("dialog", { name: "Sign in to make it" });
  await fill("tram-42-window{Enter}");
  expect(await screen.findByRole("img", { name: "a red kite" })).toBeInTheDocument();
  expect(sent.at(-1)).toEqual(["/api/try", { ticket: "T", model: "sharper" }]);
});

test("a refused prompt says so and keeps the words", async () => {
  open("/", visitor, { plan: () => res({ code: "blocked" }, 422) });
  await describePicture("something bad{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("This prompt can't be made here. Try describing something else.");
  expect(screen.getByLabelText("Describe a picture or video")).toHaveValue("something bad");
});

test("pressing a picture on the page fills in the words that made it", async () => {
  open("/", visitor);
  await userEvent.click(await screen.findByRole("button", { name: "Use this: Sneaker launch" }));
  expect(screen.getByLabelText("Describe a picture or video")).toHaveValue("Plain red running shoe mid-air, burst of red and orange powder, dark studio, high speed product photo, no logo");
});

test("a kept picture becomes a file the message box can upload", () => {
  keep({ prompt: "x", image: "data:image/png;base64,iVBORw==" });
  const f = toFile(readKept()!.image!);
  expect([f.name, f.type, f.size]).toEqual(["picture.png", "image/png", 4]);
});
