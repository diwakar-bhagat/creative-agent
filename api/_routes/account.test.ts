// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { hashPassword, ownerIdFor, readSession } from "../_lib/auth.js";
import { setDb } from "../_lib/db.js";
import { db, freshDb, startDb, stopDb } from "../_test-db.js";
import { POST as create } from "./account.js";
import { POST as postChat } from "./chats/index.js";
import { GET as whoami, POST as signIn, resetAttempts } from "./session.js";

const LOGINS = `reviewer:${await hashPassword("tram-42-window")}`;

beforeAll(startDb, 60_000);
beforeEach(async () => {
  vi.stubEnv("SESSION_SECRET", "test-secret-0123456789abcdef0123456789abcdef");
  vi.stubEnv("LOGINS", LOGINS);
  vi.stubEnv("FAL_MODE", "mock");
  await freshDb();
  resetAttempts();
});
afterEach(() => {
  setDb(null);
  vi.unstubAllEnvs();
});
afterAll(stopDb);

const post = (body: unknown, ip = "1.1.1.1", cookie = "") =>
  new Request("http://localhost/api/x", { method: "POST", headers: { "x-forwarded-for": ip, cookie }, body: JSON.stringify(body) });
const cookieOf = (r: Response) => (r.headers.get("set-cookie") ?? "").split(";")[0];
const code = async (r: Response) => [r.status, ((await r.json()) as { code: string }).code];
const asha = { login: "Asha", password: "river-stone-9" };

test("a new account is signed in at once and can sign back in", async () => {
  const made = await create(post(asha));
  expect(made.status).toBe(204);
  const who = await whoami(new Request("http://localhost/api/session", { headers: { cookie: cookieOf(made) } }));
  expect(((await who.json()) as { login: string }).login).toBe("asha");
  expect((await signIn(post({ login: "asha", password: "river-stone-9" }))).status).toBe(204);
  expect(await code(await signIn(post({ login: "asha", password: "river-stone-8" })))).toEqual([401, "bad-login"]);
});

test("the password itself is never stored", async () => {
  await create(post(asha));
  expect(JSON.stringify(await db("select * from accounts", []))).not.toContain("river-stone-9");
});

test("a login ID can be taken once, and the owner's own logins are never up for grabs", async () => {
  await create(post(asha));
  expect(await code(await create(post({ login: "asha", password: "another-one-1" })))).toEqual([409, "taken"]);
  expect(await code(await create(post({ login: "reviewer", password: "another-one-1" })))).toEqual([409, "taken"]);
});

test("the same new ID sent twice at once makes one account", async () => {
  const both = await Promise.all([create(post(asha)), create(post({ ...asha, password: "river-stone-0" }))]);
  expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
});

test("an account never owns the chats of an added login with the same name", async () => {
  const s = readSession(new Request("http://localhost", { headers: { cookie: cookieOf(await create(post(asha))) } }));
  expect(s?.ownerId).not.toBe(ownerIdFor("asha"));
});

test("a poor login ID or a short password is refused", async () => {
  for (const login of ["ab", "a b c", "<script>", "x".repeat(31), 5]) expect(await code(await create(post({ login, password: "river-stone-9" })))).toEqual([400, "bad-id"]);
  expect(await code(await create(post({ login: "asha", password: "short" })))).toEqual([400, "short-password"]);
});

test("one address can't make accounts without end", async () => {
  const all: number[] = [];
  for (let i = 0; i < 12; i++) all.push((await create(post({ login: `user${i}`, password: "river-stone-9" }))).status);
  expect(all.filter((s) => s === 204)).toHaveLength(10);
  expect(all.at(-1)).toBe(429);
  expect((await create(post(asha, "2.2.2.2"))).status).toBe(204);
});

test("the address is not stored as it is", async () => {
  await create(post(asha, "203.0.113.9"));
  expect(JSON.stringify(await db("select * from daily_use", []))).not.toContain("203.0.113.9");
});

test("without a database nobody can sign up, but added logins still work", async () => {
  setDb(null);
  expect(await code(await create(post(asha)))).toEqual([503, "unavailable"]);
  expect((await signIn(post({ login: "reviewer", password: "tram-42-window" }))).status).toBe(204);
});

test("a database that is down doesn't lock out added logins or say the password is wrong", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  setDb(async () => {
    throw new Error("down");
  });
  expect((await signIn(post({ login: "reviewer", password: "tram-42-window" }))).status).toBe(204);
  expect(await code(await signIn(post(asha)))).toEqual([503, "unavailable"]);
  expect(await code(await create(post(asha)))).toEqual([503, "unavailable"]);
});

test("while runs cost real money, only added logins can start one", async () => {
  const cookie = cookieOf(await create(post(asha)));
  expect((await postChat(post({ title: "t" }, "1.1.1.1", cookie))).status).toBe(200);
  vi.stubEnv("FAL_MODE", "live");
  expect(await code(await postChat(post({ title: "t" }, "1.1.1.1", cookie)))).toEqual([403, "not-open"]);
});
