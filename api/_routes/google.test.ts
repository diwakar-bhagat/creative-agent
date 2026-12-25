// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { hashPassword } from "../_lib/auth.js";
import { GET as start } from "./google.js";
import { GET as back } from "./google/callback.js";
import { GET as whoami, POST as signIn } from "./session.js";

type Claims = Record<string, unknown>;
let claims: (c: Claims) => Claims;
let asked: URLSearchParams | null;
let answer: () => Response | null;
let nonce = "";

beforeEach(async () => {
  vi.stubEnv("SESSION_SECRET", "test-secret-0123456789abcdef0123456789abcdef");
  vi.stubEnv("LOGINS", `reviewer:${await hashPassword("tram-42-window")}`);
  vi.stubEnv("GOOGLE_CLIENT_ID", "client-1");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret-1");
  claims = (c) => c;
  answer = () => null;
  asked = null;
  vi.stubGlobal("fetch", async (url: string, i: RequestInit) => {
    expect(url).toBe("https://oauth2.googleapis.com/token");
    asked = i.body as URLSearchParams;
    const body = claims({ iss: "https://accounts.google.com", aud: "client-1", exp: Date.now() / 1000 + 600, sub: "42", email: "Mira@example.com", email_verified: true, nonce });
    return answer() ?? Response.json({ id_token: `h.${Buffer.from(JSON.stringify(body)).toString("base64url")}.s` });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const get = (url: string, cookie = "") => new Request(url, { headers: { cookie } });
const cookieOf = (r: Response, name: string) => r.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0] ?? "";

async function begin(to = "/try", origin = "https://site.test") {
  const r = await start(get(`${origin}/api/google?to=${encodeURIComponent(to)}`));
  const url = new URL(r.headers.get("location")!);
  nonce = url.searchParams.get("nonce") ?? "";
  return { r, url, cookie: cookieOf(r, "ca_google"), state: url.searchParams.get("state")! };
}
const finish = (state: string, cookie: string, extra = "code=abc") => back(get(`https://site.test/api/google/callback?state=${state}&${extra}`, cookie));

test("it sends people to Google asking only for their email", async () => {
  const { r, url } = await begin();
  expect(r.status).toBe(302);
  expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    client_id: "client-1",
    redirect_uri: "https://site.test/api/google/callback",
    response_type: "code",
    scope: "openid email",
    code_challenge_method: "S256",
  });
  expect(r.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Lax/);
});

test("coming back signs them in and returns to the picture", async () => {
  const { cookie, state } = await begin();
  const r = await finish(state, cookie);
  expect([r.status, r.headers.get("location")]).toEqual([302, "/try"]);
  expect(asked!.get("code_verifier")!.length).toBeGreaterThan(42);
  expect(asked!.get("client_secret")).toBe("secret-1");
  const me = await whoami(get("https://site.test/api/session", cookieOf(r, "ca_session")));
  expect(await me.json()).toMatchObject({ login: "mira@example.com" });
  // The sign-in cookie is used up.
  expect(cookieOf(r, "ca_google")).toBe("ca_google=");
});

test("a changed state, another browser or a used code signs nobody in", async () => {
  const { cookie, state } = await begin();
  for (const [s, c] of [["wrong", cookie], [state, ""], [state, "ca_google=junk"]]) {
    const r = await finish(s, c);
    expect(cookieOf(r, "ca_session")).toBe("");
    expect(r.headers.get("location")).toContain("google=failed");
  }
  expect(asked).toBeNull();
  answer = () => Response.json({ error: "invalid_grant" }, { status: 400 });
  expect((await finish(state, cookie)).headers.get("location")).toBe("/try?google=failed");
});

test("an answer meant for someone else is refused", async () => {
  const bad: Claims[] = [{ aud: "other" }, { iss: "https://evil.test" }, { exp: 1 }, { nonce: "x" }, { email_verified: false }, { sub: "" }, { email: undefined }];
  for (const change of bad) {
    claims = (c) => ({ ...c, ...change });
    const { cookie, state } = await begin();
    expect(cookieOf(await finish(state, cookie), "ca_session"), JSON.stringify(change)).toBe("");
  }
});

test("pressing cancel at Google just goes back", async () => {
  const { cookie, state } = await begin();
  expect((await finish(state, cookie, "error=access_denied")).headers.get("location")).toBe("/try");
});

test("it only ever returns to this site", async () => {
  for (const to of ["https://evil.test", "//evil.test", "/c/abc", ""]) {
    const { cookie, state } = await begin(to);
    expect((await finish(state, cookie)).headers.get("location")).toBe("/");
  }
});

test("a Google email that matches an added login does not become that login", async () => {
  vi.stubEnv("LOGINS", `mira@example.com:${await hashPassword("tram-42-window")}`);
  const { cookie, state } = await begin();
  const owner = (c: string) => JSON.parse(Buffer.from(c.split("=")[1].split(".")[0], "base64url").toString()).ownerId as string;
  const google = owner(cookieOf(await finish(state, cookie), "ca_session"));
  const added = owner(cookieOf(await signIn(new Request("https://site.test/api/session", { method: "POST", body: JSON.stringify({ login: "mira@example.com", password: "tram-42-window" }) })), "ca_session"));
  expect(google).not.toBe(added);
});

test("without its keys it is off", async () => {
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
  expect((await start(get("https://site.test/api/google"))).headers.get("location")).toBe("/login?google=failed");
});
