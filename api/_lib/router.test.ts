import { beforeEach, expect, test, vi } from "vitest";
import { hashPassword } from "./auth.js";
import { DELETE, GET, POST } from "../router.js";

const B = "http://localhost";
beforeEach(async () => {
  process.env.SESSION_SECRET = "test-secret-0123456789abcdef0123456789abcdef";
  process.env.LOGINS = `reviewer:${await hashPassword("tram-42-window")}`;
});

test("the rewrite's __path picks the route, and the handler sees the real path", async () => {
  const r = await POST(
    new Request(`${B}/api/router?__path=session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: "reviewer", password: "tram-42-window" }) }),
  );
  expect(r.status).toBe(204);
  expect(r.headers.get("set-cookie")).toMatch(/^ca_session=/);
});

test("a request that arrives with its own path works too", async () => {
  const r = await GET(new Request(`${B}/api/session`));
  expect(r.status).toBe(401);
});

test("an unknown path is 404 and a wrong method is 405", async () => {
  expect((await GET(new Request(`${B}/api/router?__path=nope`))).status).toBe(404);
  expect((await GET(new Request(`${B}/api/router?__path=pollo/runs`))).status).toBe(405);
});

test("DELETE reaches sign-out", async () => {
  expect((await DELETE(new Request(`${B}/api/session`, { method: "DELETE" }))).status).toBe(204);
});

test("a broken web address is a bad request, not a crash", async () => {
  const cookie = (await POST(new Request(`${B}/api/session`, { method: "POST", body: JSON.stringify({ login: "reviewer", password: "tram-42-window" }) }))).headers.get("set-cookie")!;
  const r = await POST(new Request(`${B}/api/router?__path=chats/%25E0%25A4%25A/messages`, { method: "POST", headers: { cookie }, body: "{}" }));
  expect(r.status).toBe(400);
  expect(await r.json()).toEqual({ code: "bad-request" });
});

test("an unexpected failure is a plain 500 that gives nothing away", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const req = new Request(`${B}/api/session`);
  Object.defineProperty(req, "headers", {
    get() {
      throw new Error("database password is hunter2");
    },
  });
  const r = await GET(req);
  expect(r.status).toBe(500);
  expect(await r.text()).toBe('{"code":"server"}');
  expect(log).toHaveBeenCalled();
});
