import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AppRoutes } from "../app/App";
import { clearKept, keep, readKept, toFile } from "./kept";

const res = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
type Free = { ready: boolean; signedIn: boolean; left: number };

function open(path: string, free: Free, made: () => Response = () => res({}, 500)) {
  let signedIn = free.signedIn;
  const sent: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (u: RequestInfo | URL, i?: RequestInit) => {
      const url = String(u);
      if (url === "/api/session" && i?.method === "POST") {
        signedIn = true;
        return new Response(null, { status: 204 });
      }
      if (url === "/api/session") return signedIn ? res({ mode: "mock", login: "reviewer", free: free.ready }) : res({ code: "no-session" }, 401);
      if (url === "/api/try" && i?.method === "POST") {
        sent.push(JSON.parse(String(i.body)));
        return made();
      }
      if (url === "/api/try") return res({ ...free, signedIn });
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

async function signIn() {
  await userEvent.type(await screen.findByLabelText("Login ID"), "reviewer");
  await userEvent.type(screen.getByLabelText("Password"), "tram-42-window{Enter}");
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  clearKept();
});
afterEach(() => vi.unstubAllGlobals());

test("a visitor makes a picture, then signing in keeps it", async () => {
  const sent = open("/", { ready: true, signedIn: false, left: 2 }, () => res({ image: "/9j/AAAA", mimeType: "image/jpeg", left: 1 }));
  await screen.findByText(/2 free pictures left today, no login/);
  await userEvent.type(screen.getByLabelText("Describe a picture"), "a red kite");
  await userEvent.click(screen.getByRole("button", { name: "Make it" }));
  expect(await screen.findByRole("img", { name: "a red kite" })).toHaveAttribute("src", "data:image/jpeg;base64,/9j/AAAA");
  expect(sent).toEqual([{ prompt: "a red kite", model: "fast" }]);
  expect(screen.getByText(/1 free picture left today/)).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Sign in to save or edit it" }));
  expect(await screen.findByRole("heading", { name: "Sign in to keep your picture" })).toBeInTheDocument();
  await signIn();
  expect(await screen.findByRole("heading", { name: "Your picture is here" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Save picture" })).toHaveAttribute("download", "picture.jpeg");
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(await screen.findByRole("heading", { name: "What should we make?" })).toBeInTheDocument();
  expect(readKept()).toBeNull();
});

test("with free pictures switched off, the words survive signing in", async () => {
  const sent = open("/", { ready: false, signedIn: false, left: 0 });
  await screen.findByText("Sign in to make pictures and videos.");
  await userEvent.type(screen.getByLabelText("Describe a picture"), "a red kite");
  await userEvent.click(screen.getByRole("button", { name: "Sign in to make it" }));
  await signIn();
  await waitFor(() => expect(screen.getByPlaceholderText("Describe an image or video")).toHaveValue("a red kite"));
  expect(sent).toEqual([]);
});

test("the sharper model asks for a login first and comes back with the words", async () => {
  const sent = open("/", { ready: true, signedIn: false, left: 2 });
  await userEvent.click(await screen.findByRole("radio", { name: "Sharper" }));
  await userEvent.type(screen.getByLabelText("Describe a picture"), "a red kite");
  await userEvent.click(screen.getByRole("button", { name: "Sign in to make it" }));
  expect(sent).toEqual([]);
  await signIn();
  expect(await screen.findByLabelText("Describe a picture")).toHaveValue("a red kite");
  expect(screen.getByRole("radio", { name: "Sharper" })).toBeChecked();
});

test("a refused prompt says so and keeps the words", async () => {
  open("/", { ready: true, signedIn: false, left: 2 }, () => res({ code: "blocked" }, 422));
  await screen.findByText(/2 free pictures left/);
  await userEvent.type(screen.getByLabelText("Describe a picture"), "something bad{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("This prompt can't be made here. Try describing something else.");
  expect(screen.getByLabelText("Describe a picture")).toHaveValue("something bad");
  expect(screen.queryByText(/free pictures left/)).toBeNull();
});

test("a kept picture becomes a file the message box can upload", () => {
  keep({ prompt: "x", image: "data:image/png;base64,iVBORw==" });
  const f = toFile(readKept()!.image!);
  expect([f.name, f.type, f.size]).toEqual(["picture.png", "image/png", 4]);
});
