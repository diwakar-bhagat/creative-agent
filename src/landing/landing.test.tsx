import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AppRoutes } from "../app/App";
import { clearKept, keep, readKept, toFile } from "./kept";

const res = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
type Free = { ready: boolean; signedIn: boolean; accounts?: boolean; google?: boolean; demoChat?: boolean; left: number };
const PLAN = { title: "Smooth Ink Flow", video: false, steps: ["Set the pen on paper", "Use window light", "Move in close"], ticket: "T" };
const LOCKED = { locked: { preview: "data:image/jpeg;base64,/9j/TINY", sealed: "SEALED" }, left: 1 };
const PICTURE = { image: "/9j/AAAA", mimeType: "image/jpeg", ref: "REF" };

type Answers = Partial<Record<"plan" | "made" | "account" | "open", () => Response>> & { change?: (move: string) => Response | Promise<Response> };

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
      if (url === "/api/try/change") {
        const { move } = JSON.parse(String(i!.body)) as { move: string };
        return answers.change?.(move) ?? res({ image: `/9j/${move}`, mimeType: "image/jpeg", ref: `REF-${move}`, left: 8 });
      }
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
  await userEvent.type(screen.getByLabelText("Describe a picture"), words);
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

  expect(screen.getByRole("link", { name: "Save picture" })).toHaveAttribute("download", "picture.jpeg");
  // The chat only replays examples, so nothing sends them there for a video.
  expect(screen.queryByRole("button", { name: /video/ })).toBeNull();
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
  expect(screen.getByLabelText("Describe a picture")).toHaveValue("a red kite");
});

test("with free pictures switched off, the words survive signing in", async () => {
  const sent = open("/", { ready: false, signedIn: false, accounts: false, left: 0 });
  await screen.findByText("Sign in to make pictures.");
  await userEvent.type(screen.getByLabelText("Describe a picture"), "a red kite");
  await userEvent.click(screen.getByRole("button", { name: "Sign in to make it" }));
  await fill("tram-42-window{Enter}");
  await waitFor(() => expect(screen.getByPlaceholderText("Describe an image or video")).toHaveValue("a red kite"));
  expect(sent.map(([u]) => u)).toEqual(["/api/session"]);
});

test("the sharper model asks for a login first, then makes the picture", async () => {
  const sent = open("/", visitor);
  await userEvent.click(await screen.findByRole("radio", { name: "Sharper" }));
  await userEvent.type(screen.getByLabelText("Describe a picture"), "a red kite{Enter}");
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
  expect(screen.getByLabelText("Describe a picture")).toHaveValue("something bad");
});

test("pressing a picture on the page fills in the words that made it", async () => {
  open("/", visitor);
  await userEvent.click(await screen.findByRole("button", { name: "Use this: Sneaker launch" }));
  expect(screen.getByLabelText("Describe a picture")).toHaveValue("Plain red running shoe mid-air, burst of red and orange powder, dark studio, high speed product photo, no logo");
});

test("a kept picture becomes a file the message box can upload", () => {
  keep({ prompt: "x", image: "data:image/png;base64,iVBORw==" });
  const f = toFile(readKept()!.image!);
  expect([f.name, f.type, f.size]).toEqual(["picture.png", "image/png", 4]);
});

async function opened(answers: Answers = {}) {
  const sent = open("/try", { ...visitor, signedIn: true, left: 10 }, answers);
  await screen.findByText(/10 free pictures today/);
  await userEvent.type(screen.getByLabelText("Describe a picture"), "a red kite{Enter}");
  await screen.findByRole("img", { name: "a red kite" });
  return sent;
}

test("with Google on, the popup is one button, and the login ID waits behind a link", async () => {
  open("/", { ...visitor, google: true });
  await describePicture("a red kite{Enter}");
  const popup = await screen.findByRole("dialog");
  expect(within(popup).getByRole("link", { name: "Continue with Google" })).toHaveAttribute("href", "/api/google?to=%2Ftry");
  await waitFor(() => expect(within(popup).getByRole("link", { name: "Continue with Google" })).toHaveFocus());
  expect(within(popup).queryByLabelText("Password")).toBeNull();
  await userEvent.click(within(popup).getByRole("button", { name: "Use a login ID instead" }));
  await fill("tram-42-window{Enter}");
  expect(await screen.findByRole("img", { name: "a red kite" })).toBeInTheDocument();
});

test("the login page offers Google and keeps the login ID form in view", async () => {
  open("/login", { ...visitor, google: true });
  expect(await screen.findByRole("link", { name: "Continue with Google" })).toHaveAttribute("href", "/api/google?to=%2F");
  expect(screen.getByLabelText("Login ID")).toBeInTheDocument();
});

test("without Google keys there is no Google button", async () => {
  open("/", visitor);
  await describePicture("a red kite{Enter}");
  await screen.findByRole("dialog");
  expect(screen.queryByRole("link", { name: "Continue with Google" })).toBeNull();
  expect(screen.getByLabelText("Login ID")).toBeInTheDocument();
});

test("back from Google, what they asked for is made without asking again", async () => {
  keep({ prompt: "a red kite", model: "sharper", to: "/try", go: true });
  const sent = open("/try", { ...visitor, signedIn: true });
  expect(await screen.findByRole("img", { name: "a red kite" })).toBeInTheDocument();
  expect(sent).toEqual([
    ["/api/try/plan", { prompt: "a red kite" }],
    ["/api/try", { ticket: "T", model: "sharper" }],
  ]);
  expect(readKept()).toBeNull();
});

test("a Google sign-in that fails says so", async () => {
  open("/try?google=failed", visitor);
  expect(await screen.findByRole("alert")).toHaveTextContent("Google sign-in didn't finish. Try again, or use a login ID.");
});

test("a next move changes the picture in front and keeps the first one", async () => {
  const sent = await opened();
  await userEvent.click(screen.getByRole("button", { name: "Make it night" }));
  const night = await screen.findByRole("img", { name: "a red kite, night" });
  expect(night).toHaveAttribute("src", "data:image/jpeg;base64,/9j/night");
  expect(sent.at(-1)).toEqual(["/api/try/change", { ref: "REF", move: "night" }]);
  expect(screen.getByRole("link", { name: "Save picture" })).toHaveAttribute("href", "data:image/jpeg;base64,/9j/night");

  // The next move starts from the one in front.
  await userEvent.click(screen.getByRole("button", { name: "Move closer" }));
  await screen.findByRole("img", { name: "a red kite, closer" });
  expect(sent.at(-1)).toEqual(["/api/try/change", { ref: "REF-night", move: "closer" }]);

  await userEvent.click(screen.getByRole("button", { name: "Show first" }));
  expect(screen.getByRole("img", { name: "a red kite" })).toBeInTheDocument();
});

test("three more fill in beside the picture without moving it; one failing leaves the others", async () => {
  await opened({ change: (m) => (m === "setting" ? res({ code: "busy" }, 503) : res({ image: `/9j/${m}`, mimeType: "image/jpeg", ref: "R", left: 7 })) });
  await userEvent.click(screen.getByRole("button", { name: "Three more like this" }));
  expect(await screen.findByRole("button", { name: "Show new angle" })).toBeInTheDocument();
  expect(await screen.findByRole("button", { name: "Show new light" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /new setting/ })).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent("The free model is busy. Try that again in a moment.");
  expect(screen.getByRole("img", { name: "a red kite" })).toBeInTheDocument();
});

test("pressing twice makes one, and an answer for an older picture is dropped", async () => {
  let answer!: (r: Response) => void;
  const sent = await opened({ change: () => new Promise((r) => (answer = r)) });
  const night = screen.getByRole("button", { name: "Make it night" });
  await userEvent.click(night);
  await userEvent.click(night);
  expect(sent.filter(([u]) => u === "/api/try/change")).toHaveLength(1);
  await userEvent.type(screen.getByLabelText("Describe a picture"), " again{Enter}");
  await screen.findByRole("img", { name: "a red kite again" });
  answer(res({ image: "/9j/late", left: 5 }));
  await new Promise((r) => setTimeout(r, 20));
  expect(document.body.innerHTML).not.toContain("/9j/late");
});

test("with no pictures left the moves go away and the page says why", async () => {
  await opened({ change: () => res({ code: "daily-limit" }, 429) });
  await userEvent.click(screen.getByRole("button", { name: "Move closer" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("You've made all of today's free pictures.");
  expect(screen.queryByRole("button", { name: "Move closer" })).toBeNull();
});

test("once the chat makes real videos, the picture can go there", async () => {
  open("/try", { ...visitor, signedIn: true, demoChat: false });
  await screen.findByText(/10 free pictures today/);
  await userEvent.type(screen.getByLabelText("Describe a picture"), "a red kite{Enter}");
  await userEvent.click(await screen.findByRole("button", { name: "Turn it into a video in a chat" }));
  expect(await screen.findByRole("heading", { name: "Your picture is here" })).toBeInTheDocument();
});

test("the headline and the pictures stay put by themselves", async () => {
  open("/", visitor);
  await screen.findByText(/2 free pictures today/);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Make a picture just by typing");
  expect(screen.queryByRole("button", { name: /slideshow/ })).toBeNull();
  expect(document.querySelector("[data-front]")).toBeNull();
});
