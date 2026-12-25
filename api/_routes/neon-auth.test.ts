// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { hashPassword, readSession } from "../_lib/auth.js";
import { setDb } from "../_lib/db.js";
import { db, freshDb, startDb, stopDb } from "../_test-db.js";
import { POST as create } from "./account.js";
import { POST as sendCode, PUT as useCode } from "./reset.js";
import { POST as signIn, resetAttempts } from "./session.js";
import { GET as offers } from "./try.js";

const LOGINS = `reviewer:${await hashPassword("tram-42-window")}`;
const USER = { user: { id: "u-1", email: "asha@example.com" }, token: "NEON-TOKEN" };
/** Neon Auth's answers, as its real endpoints gave them on 25 December 2026. */
let answer: (path: string) => [number, unknown];
let sent: { url: string; origin: string | null; body: Record<string, string> }[];

beforeAll(startDb, 60_000);
beforeEach(async () => {
  vi.stubEnv("SESSION_SECRET", "test-secret-0123456789abcdef0123456789abcdef");
  vi.stubEnv("LOGINS", LOGINS);
  vi.stubEnv("NEON_AUTH_BASE_URL", "https://auth.example/neondb/auth/");
  vi.spyOn(console, "error").mockImplementation(() => {});
  await freshDb();
  resetAttempts();
  sent = [];
  answer = () => [200, USER];
  vi.stubGlobal("fetch", vi.fn(async (u: string, i: RequestInit) => {
    sent.push({ url: u, origin: new Headers(i.headers).get("origin"), body: JSON.parse(String(i.body)) });
    const [status, b] = answer(u.replace("https://auth.example/neondb/auth", ""));
    return new Response(JSON.stringify(b), { status });
  }));
});
afterEach(() => {
  setDb(null);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(stopDb);

const post = (body: unknown, ip = "1.1.1.1") => new Request("http://site.example/api/x", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(body) });
const sessionOf = (r: Response) => readSession(new Request("http://x", { headers: { cookie: (r.headers.get("set-cookie") ?? "").split(";")[0] } }));
const code = async (r: Response) => [r.status, ((await r.json()) as { code: string }).code];
const asha = { login: " Asha@Example.com ", password: "river-stone-9" };

test("an email makes an account at Neon Auth and gets our own session", async () => {
  const r = await create(post(asha));
  expect(r.status).toBe(204);
  expect(sessionOf(r)).toMatchObject({ login: "asha@example.com", made: true });
  expect(sent).toEqual([{ url: "https://auth.example/neondb/auth/sign-up/email", origin: "https://site.example", body: { email: "asha@example.com", password: "river-stone-9", name: "asha" } }]);
  expect(r.headers.get("set-cookie")).not.toContain("NEON-TOKEN");
  expect(await db("select * from accounts", [])).toEqual([]);
});

test("signing in with the email owns the same chats", async () => {
  const a = sessionOf(await create(post(asha)));
  const b = sessionOf(await signIn(post(asha)));
  expect(b?.ownerId).toBe(a?.ownerId);
});

test("a login ID never touches Neon Auth, so it works when Neon Auth is down", async () => {
  answer = () => [500, {}];
  expect((await signIn(post({ login: "reviewer", password: "tram-42-window" }))).status).toBe(204);
  expect((await create(post({ login: "asha", password: "river-stone-9" }))).status).toBe(204);
  expect(sent).toEqual([]);
});

test("a wrong password, a taken email and a busy service each say what they are", async () => {
  answer = () => [401, { code: "INVALID_EMAIL_OR_PASSWORD" }];
  expect(await code(await signIn(post(asha)))).toEqual([401, "bad-login"]);
  answer = () => [422, { code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" }];
  expect(await code(await create(post(asha)))).toEqual([409, "taken"]);
  answer = () => [429, { message: "Too many requests. Please try again later." }];
  expect(await code(await signIn(post(asha)))).toEqual([503, "unavailable"]);
  expect(await code(await create(post(asha)))).toEqual([503, "unavailable"]);
  answer = () => [403, { code: "INVALID_ORIGIN" }];
  expect(await code(await signIn(post(asha)))).toEqual([503, "unavailable"]);
});

test("poor emails and passwords never leave this server", async () => {
  for (const login of ["a@b", "a b@example.com", "@example.com", `${"x".repeat(100)}@example.com`]) expect(await code(await create(post({ login, password: "river-stone-9" })))).toEqual([400, "bad-email"]);
  expect(await code(await create(post({ ...asha, password: "x".repeat(129) })))).toEqual([400, "long-password"]);
  expect(sent).toEqual([]);
});

test("without Neon Auth an email is not offered or accepted", async () => {
  vi.stubEnv("NEON_AUTH_BASE_URL", "");
  expect(await code(await create(post(asha)))).toEqual([400, "bad-id"]);
  expect(await code(await signIn(post(asha)))).toEqual([401, "bad-login"]);
  expect(await code(await sendCode(post({ email: "asha@example.com" })))).toEqual([503, "unavailable"]);
  expect(await (await offers(new Request("http://x/api/try"))).json()).toMatchObject({ email: false });
  expect(sent).toEqual([]);
});

test("a code by email changes the password", async () => {
  answer = () => [200, { success: true }];
  expect((await sendCode(post({ email: "Asha@example.com" }))).status).toBe(204);
  expect((await useCode(post({ email: "asha@example.com", code: "123 456", password: "new-stone-10" }))).status).toBe(204);
  expect(sent.map((s) => [s.url.replace("https://auth.example/neondb/auth", ""), s.body])).toEqual([
    ["/email-otp/request-password-reset", { email: "asha@example.com" }],
    ["/email-otp/reset-password", { email: "asha@example.com", otp: "123456", password: "new-stone-10" }],
  ]);
});

test("a wrong or worn-out code is refused, and so is a short password", async () => {
  for (const c of ["INVALID_OTP", "OTP_EXPIRED"]) {
    answer = () => [400, { code: c }];
    expect(await code(await useCode(post({ email: "asha@example.com", code: "000000", password: "new-stone-10" })))).toEqual([400, "bad-code"]);
  }
  answer = () => [403, { code: "TOO_MANY_ATTEMPTS" }];
  expect(await code(await useCode(post({ email: "asha@example.com", code: "000000", password: "new-stone-10" })))).toEqual([400, "bad-code"]);
  expect(await code(await useCode(post({ email: "asha@example.com", code: "000000", password: "short" })))).toEqual([400, "short-password"]);
});

test("nobody's inbox can be filled, and the email is not stored in the counts", async () => {
  answer = () => [200, { success: true }];
  const all: number[] = [];
  for (let i = 0; i < 7; i++) all.push((await sendCode(post({ email: "asha@example.com" }, `9.9.9.${i}`))).status);
  expect(all).toEqual([204, 204, 204, 204, 204, 429, 429]);
  expect(sent).toHaveLength(5);
  expect(JSON.stringify(await db("select * from daily_use", []))).not.toContain("asha");
});
