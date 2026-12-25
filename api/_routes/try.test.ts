// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { hashPassword } from "../_lib/auth.js";
import { POST as signIn, resetAttempts } from "./session.js";
import { GET, POST, resetFree } from "./try.js";

const LOGINS = `reviewer:${await hashPassword("tram-42-window")}`;
type Call = { url: string; body: unknown; auth: string | null };
let calls: Call[] = [];
let verdict = "\n\nsafe";
let image: () => Response = () => Response.json({ result: { image: "/9j/AAAA" }, success: true });

beforeEach(() => {
  vi.stubEnv("SESSION_SECRET", "test-secret-0123456789abcdef0123456789abcdef");
  vi.stubEnv("LOGINS", LOGINS);
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");
  vi.stubEnv("CLOUDFLARE_API_TOKEN", "tok");
  resetFree();
  resetAttempts();
  calls = [];
  verdict = "\n\nsafe";
  image = () => Response.json({ result: { image: "/9j/AAAA" }, success: true });
  vi.stubGlobal("fetch", async (url: string, i: RequestInit) => {
    calls.push({ url, body: i.body, auth: new Headers(i.headers).get("authorization") });
    return url.includes("llama-guard") ? Response.json({ result: { response: verdict }, success: true }) : image();
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const ask = (cookie = "", ip = "1.1.1.1", body: unknown = { prompt: "a red kite", model: "fast" }) =>
  POST(new Request("http://localhost/api/try", { method: "POST", headers: { cookie, "x-forwarded-for": ip }, body: JSON.stringify(body) }));
const cookieOf = (r: Response) => (r.headers.get("set-cookie") ?? "").split(";")[0];
const code = async (r: Response) => [r.status, ((await r.json()) as { code: string }).code];
const login = async () =>
  cookieOf(await signIn(new Request("http://localhost/api/session", { method: "POST", body: JSON.stringify({ login: "reviewer", password: "tram-42-window" }) })));

test("a visitor gets two pictures, then is asked to sign in", async () => {
  const one = await ask();
  expect(await one.json()).toEqual({ image: "/9j/AAAA", mimeType: "image/jpeg", left: 1 });
  const two = await ask(cookieOf(one));
  expect(((await two.json()) as { left: number }).left).toBe(0);
  expect(await code(await ask(cookieOf(two)))).toEqual([401, "sign-in"]);
  expect(calls).toHaveLength(4);
});

test("the words are checked first, then sent to the chosen model", async () => {
  await ask();
  expect(calls.map((c) => c.url.split("/run/")[1])).toEqual(["@cf/meta/llama-guard-3-8b", "@cf/black-forest-labs/flux-2-klein-4b"]);
  expect(calls[1].auth).toBe("Bearer tok");
  expect((calls[1].body as FormData).get("prompt")).toBe("a red kite");
});

test("an unsafe prompt makes nothing", async () => {
  verdict = "\n\nunsafe\nS9";
  expect(await code(await ask())).toEqual([422, "blocked"]);
  expect(calls).toHaveLength(1);
});

test("clearing the cookie doesn't get around the address limit", async () => {
  for (let i = 0; i < 6; i++) expect((await ask()).status).toBe(200);
  expect(await code(await ask())).toEqual([401, "sign-in"]);
  expect((await ask("", "2.2.2.2")).status).toBe(200);
});

test("a burst sent at once stays inside the address limit", async () => {
  const all = await Promise.all(Array.from({ length: 12 }, () => ask()));
  expect(all.filter((r) => r.status === 200)).toHaveLength(6);
});

test("a changed count cookie is worth nothing", async () => {
  const c = cookieOf(await ask());
  const forged = c.replace(/\.1\./, ".-9.");
  const r = await GET(new Request("http://localhost/api/try", { headers: { cookie: forged } }));
  expect(await r.json()).toEqual({ ready: true, signedIn: false, left: 2 });
});

test("the sharper model needs a login", async () => {
  const body = { prompt: "a red kite", model: "sharper" };
  expect(await code(await ask("", "1.1.1.1", body))).toEqual([401, "sign-in"]);
  const r = await ask(await login(), "1.1.1.1", body);
  expect(r.status).toBe(200);
  expect(((await r.json()) as { left: number }).left).toBe(9);
});

test("when the day's allowance is gone it says so and the try isn't counted", async () => {
  image = () => Response.json({ success: false, errors: [{ code: 3036 }] }, { status: 429 });
  for (let i = 0; i < 8; i++) expect(await code(await ask())).toEqual([429, "used-up"]);
});

test("a wrong model or an empty prompt is refused before anything is called", async () => {
  expect((await ask("", "1.1.1.1", { prompt: "x", model: "toString" })).status).toBe(400);
  expect((await ask("", "1.1.1.1", { prompt: " ", model: "fast" })).status).toBe(400);
  expect(calls).toHaveLength(0);
});

test("without a key it is off", async () => {
  vi.stubEnv("CLOUDFLARE_API_TOKEN", "");
  expect(await code(await ask())).toEqual([503, "unavailable"]);
  const r = await GET(new Request("http://localhost/api/try"));
  expect(((await r.json()) as { ready: boolean }).ready).toBe(false);
});
