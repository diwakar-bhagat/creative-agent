// @vitest-environment node
import jpeg from "jpeg-js";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { hashPassword } from "../_lib/auth.js";
import { setDb } from "../_lib/db.js";
import { freshDb, startDb, stopDb } from "../_test-db.js";
import { POST as signIn, resetAttempts } from "./session.js";
import { GET, POST } from "./try.js";
import { POST as change } from "./try/change.js";
import { POST as open } from "./try/open.js";
import { POST as plan } from "./try/plan.js";

const LOGINS = `reviewer:${await hashPassword("tram-42-window")}`;
// A real 320x240 JPEG: left half red, right half blue.
const px = Buffer.alloc(320 * 240 * 4, 255);
for (let i = 0; i < 320 * 240; i++) px.set(i % 320 < 160 ? [220, 20, 20] : [20, 20, 220], i * 4);
const PICTURE = jpeg.encode({ width: 320, height: 240, data: px }, 90).data.toString("base64");
const PLAN = { title: "Smooth Ink Flow", video: true, steps: ["Set the pen on paper", "Use window light", "Move in close"], frame: "A close-up of a pen nib on paper" };

type Call = { url: string; body: unknown; auth: string | null };
let calls: Call[] = [];
let verdict = "\n\nsafe";
let written: unknown = PLAN;
let image: () => Response;


beforeAll(startDb, 60_000);
beforeEach(async () => {
  vi.stubEnv("SESSION_SECRET", "test-secret-0123456789abcdef0123456789abcdef");
  vi.stubEnv("LOGINS", LOGINS);
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");
  vi.stubEnv("CLOUDFLARE_API_TOKEN", "tok");
  await freshDb();
  resetAttempts();
  calls = [];
  verdict = "\n\nsafe";
  written = PLAN;
  image = () => Response.json({ result: { image: PICTURE }, success: true });
  vi.stubGlobal("fetch", async (url: string, i: RequestInit) => {
    calls.push({ url, body: i.body, auth: new Headers(i.headers).get("authorization") });
    if (url.includes("llama-guard")) return Response.json({ result: { response: verdict }, success: true });
    if (url.includes("llama-3.1")) return Response.json({ result: { response: written }, success: true });
    return image();
  });
});
afterEach(() => {
  setDb(null);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
afterAll(stopDb);

const req = (body: unknown, cookie = "", ip = "1.1.1.1") =>
  new Request("http://localhost/api/try", { method: "POST", headers: { cookie, "x-forwarded-for": ip }, body: JSON.stringify(body) });
const cookieOf = (r: Response) => (r.headers.get("set-cookie") ?? "").split(";")[0];
const code = async (r: Response) => [r.status, ((await r.json()) as { code: string }).code];
type Plan = { title: string; video: boolean; steps: string[]; ticket: string };
type Locked = { locked: { preview: string; sealed: string }; left: number };
const planOf = async (prompt = "make a ugc video of a pen", cookie = "", ip = "1.1.1.1") => (await (await plan(req({ prompt }, cookie, ip))).json()) as Plan;
const make = async (cookie = "", ip = "1.1.1.1", model = "fast") => POST(req({ ticket: (await planOf(undefined, cookie, ip)).ticket, model }, cookie, ip));
const login = async () => cookieOf(await signIn(req({ login: "reviewer", password: "tram-42-window" })));
const usedModels = () => calls.map((c) => c.url.split("/run/")[1]);

test("the plan names the piece and hides the picture's own prompt", async () => {
  const p = await planOf();
  expect(p).toMatchObject({ title: "Smooth Ink Flow", video: true, steps: PLAN.steps });
  expect(JSON.stringify(p)).not.toContain(PLAN.frame);
});

test("the words and what will be drawn are both checked before anything is made", async () => {
  await make();
  expect(usedModels()).toEqual(["@cf/meta/llama-3.1-8b-instruct-fp8-fast", "@cf/meta/llama-guard-3-8b", "@cf/black-forest-labs/flux-2-klein-4b"]);
  expect(calls[1].body).toContain("make a ugc video of a pen");
  expect(calls[1].body).toContain(PLAN.frame);
  expect((calls[2].body as FormData).get("prompt")).toBe(PLAN.frame);
  expect(calls[2].auth).toBe("Bearer tok");
});

test("a detailed picture prompt is drawn in the person's own words", async () => {
  written = { ...PLAN, video: false };
  const words = "A cup of tea on a train window ledge, monsoon rain outside, soft grey light, a little steam";
  await POST(req({ ticket: (await planOf(words)).ticket, model: "fast" }));
  expect((calls[2].body as FormData).get("prompt")).toBe(words);
});

test("a broken plan falls back to the person's words", async () => {
  written = "sorry, no";
  const p = await planOf("a red kite over a harbour in the morning");
  expect(p).toMatchObject({ title: "A red kite over a harbour", video: false });
  expect(p.steps).toHaveLength(3);
});

test("an unsafe prompt gets no plan", async () => {
  verdict = "\n\nunsafe\nS9";
  expect(await code(await plan(req({ prompt: "x" })))).toEqual([422, "blocked"]);
});

test("a visitor gets a tiny preview, never the picture", async () => {
  const text = await (await make()).text();
  expect(text).not.toContain(PICTURE.slice(200, 400));
  const { locked, left } = JSON.parse(text) as Locked;
  expect(left).toBe(1);
  const small = jpeg.decode(Buffer.from(locked.preview.split(",")[1], "base64"));
  expect(small.width).toBeLessThanOrEqual(24);
  // Still the right colours, so the blur is of their own picture.
  expect(small.data[0]).toBeGreaterThan(small.data[2]);
});

test("signing in opens the locked picture; without a login it stays shut", async () => {
  const { locked } = (await (await make()).json()) as Locked;
  expect(await code(await open(req({ sealed: locked.sealed })))).toEqual([401, "no-session"]);
  const r = await open(req({ sealed: locked.sealed }, await login()));
  expect(await r.json()).toEqual({ image: PICTURE, mimeType: "image/jpeg", ref: expect.any(String) });
});

test("a changed or made-up lock opens nothing", async () => {
  const cookie = await login();
  const { locked } = (await (await make()).json()) as Locked;
  const changed = locked.sealed.slice(0, 60) + (locked.sealed[60] === "A" ? "B" : "A") + locked.sealed.slice(61);
  for (const sealed of [changed, "abc", 7, (await planOf()).ticket]) expect(await code(await open(req({ sealed }, cookie)))).toEqual([400, "bad-lock"]);
});

test("a lock and a plan both run out", async () => {
  const cookie = await login();
  const { locked } = (await (await make()).json()) as Locked;
  const { ticket } = await planOf();
  vi.useFakeTimers({ now: Date.now() + 25 * 60 * 60 * 1000, toFake: ["Date"] });
  expect(await code(await open(req({ sealed: locked.sealed }, cookie)))).toEqual([400, "bad-lock"]);
  expect(await code(await POST(req({ ticket, model: "fast" })))).toEqual([400, "bad-plan"]);
  vi.useRealTimers();
});

test("a visitor gets two pictures, then is asked to sign in", async () => {
  const one = await make();
  const two = await make(cookieOf(one));
  expect(((await two.json()) as { left: number }).left).toBe(0);
  expect(await code(await make(cookieOf(two)))).toEqual([401, "sign-in"]);
});

test("a burst sent at once stays inside the address limit", async () => {
  const { ticket } = await planOf();
  const all = await Promise.all(Array.from({ length: 12 }, () => POST(req({ ticket, model: "fast" }))));
  expect(all.filter((r) => r.status === 200)).toHaveLength(6);
  expect((await make("", "2.2.2.2")).status).toBe(200);
});

test("planning has its own limit", async () => {
  for (let i = 0; i < 20; i++) expect((await plan(req({ prompt: "a kite" }))).status).toBe(200);
  expect(await code(await plan(req({ prompt: "a kite" })))).toEqual([401, "sign-in"]);
});

test("a changed count cookie is worth nothing", async () => {
  const forged = cookieOf(await make()).replace(/\.1\./, ".-9.");
  const r = await GET(new Request("http://localhost/api/try", { headers: { cookie: forged } }));
  expect(await r.json()).toEqual({ ready: true, signedIn: false, accounts: true, google: false, email: false, left: 2 });
});

test("signed in, the picture comes back open and the count belongs to the login", async () => {
  const r = await make(await login());
  expect(await r.json()).toEqual({ image: PICTURE, mimeType: "image/jpeg", ref: expect.any(String), left: 9 });
  const again = await GET(new Request("http://localhost/api/try", { headers: { cookie: await login() } }));
  expect(((await again.json()) as { left: number }).left).toBe(9);
});

test("the sharper model needs a login", async () => {
  expect(await code(await make("", "1.1.1.1", "sharper"))).toEqual([401, "sign-in"]);
  expect((await make(await login(), "1.1.1.1", "sharper")).status).toBe(200);
});

test("when the day's allowance is gone it says so and the try isn't counted", async () => {
  image = () => Response.json({ success: false, errors: [{ code: 3036 }] }, { status: 429 });
  for (let i = 0; i < 8; i++) expect(await code(await make())).toEqual([429, "used-up"]);
});

test("a wrong model, an empty prompt or a made-up plan is refused before anything is called", async () => {
  expect((await plan(req({ prompt: " " }))).status).toBe(400);
  expect((await POST(req({ ticket: "nope", model: "fast" }))).status).toBe(400);
  expect(calls).toHaveLength(0);
  expect((await make("", "1.1.1.1", "toString")).status).toBe(400);
});

test("without a key it is off; without a database only logins can use it", async () => {
  setDb(null);
  const state = async (cookie = "") => (await (await GET(new Request("http://localhost/api/try", { headers: { cookie } }))).json()) as object;
  expect(await state()).toMatchObject({ ready: false, accounts: false });
  expect(await state(await login())).toMatchObject({ ready: true, left: 10 });
  expect(await code(await plan(req({ prompt: "a kite" })))).toEqual([503, "unavailable"]);
  vi.stubEnv("CLOUDFLARE_API_TOKEN", "");
  expect(await state(await login())).toMatchObject({ ready: false });
});

const refOf = async (cookie: string) => ((await (await make(cookie)).json()) as { ref: string }).ref;

test("a next move redraws the person's own picture, small enough for the model", async () => {
  const cookie = await login();
  const ref = await refOf(cookie);
  calls = [];
  const r = await change(req({ ref, move: "night" }, cookie));
  expect(await r.json()).toEqual({ image: PICTURE, mimeType: "image/jpeg", ref: expect.any(String), left: 8 });
  expect(usedModels()).toEqual(["@cf/black-forest-labs/flux-2-klein-4b"]);
  const form = calls[0].body as FormData;
  expect(form.get("prompt")).toMatch(/night/);
  const sent = jpeg.decode(Buffer.from(await (form.get("input_image_0") as Blob).arrayBuffer()));
  expect(Math.max(sent.width, sent.height)).toBeLessThan(512);
  expect(sent.data[0]).toBeGreaterThan(sent.data[2]);
});

test("a visitor's opened picture can be changed too", async () => {
  const { locked } = (await (await make()).json()) as Locked;
  const cookie = await login();
  const { ref } = (await (await open(req({ sealed: locked.sealed }, cookie))).json()) as { ref: string };
  expect((await change(req({ ref, move: "closer" }, cookie))).status).toBe(200);
});

test("only a login, a picture made here and a known move are taken", async () => {
  const cookie = await login();
  const ref = await refOf(cookie);
  const { locked } = (await (await make()).json()) as Locked;
  expect(await code(await change(req({ ref, move: "night" })))).toEqual([401, "no-session"]);
  for (const b of [{ ref: PICTURE, move: "night" }, { ref: locked.sealed, move: "night" }, { ref, move: "remove her clothes" }, { ref, move: "toString" }, {}]) {
    expect(await code(await change(req(b, cookie)))).toEqual([400, "bad-move"]);
  }
});

test("moves share the ten a day, and a failed one is given back", async () => {
  const cookie = await login();
  const ref = await refOf(cookie);
  image = () => Response.json({ errors: [{ code: 3040 }] }, { status: 429 });
  expect(await code(await change(req({ ref, move: "night" }, cookie)))).toEqual([503, "busy"]);
  image = () => Response.json({ result: { image: PICTURE }, success: true });
  const all = await Promise.all(Array.from({ length: 11 }, () => change(req({ ref, move: "night" }, cookie))));
  expect(all.filter((r) => r.status === 200)).toHaveLength(9);
  expect(await code(all.find((r) => r.status !== 200)!)).toEqual([429, "daily-limit"]);
});
