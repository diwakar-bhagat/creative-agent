// @vitest-environment node
import { beforeEach, describe, expect, test } from "vitest";
import {
  chatToken,
  checkLogin,
  hashPassword,
  ownerIdFor,
  readSession,
  requireSession,
  sessionCookie,
  signSession,
  startSession,
  takeRun,
  verifyChatToken,
  type Session,
} from "./auth.js";

const LOGINS = `reviewer:${await hashPassword("tram-42-window")},diwakar:${await hashPassword("coffee-7-linen")}`;

beforeEach(() => {
  process.env.SESSION_SECRET = "test-secret-0123456789abcdef0123456789abcdef";
  process.env.LOGINS = LOGINS;
});

process.env.SESSION_SECRET = "test-secret-0123456789abcdef0123456789abcdef";
process.env.LOGINS = LOGINS;
const s: Session = { ...startSession("reviewer"), ownerId: "owner_a", day: "2026-12-15", runs: 2 };
const req = (cookie?: string) => new Request("http://x/api", { headers: cookie ? { cookie } : {} });

describe("session", () => {
  test("round-trips a session", () => {
    const cookie = sessionCookie(s).split(";")[0];
    expect(readSession(req(`other=1; ${cookie}`))).toEqual(s);
    expect(sessionCookie(s)).toMatch(/HttpOnly/);
    expect(sessionCookie(s)).toMatch(/SameSite=Lax/);
  });

  test("tampered cookie reads as null", () => {
    const value = signSession(s);
    const [body, mac] = value.split(".");
    const forged = Buffer.from(JSON.stringify({ ...s, runs: 0 })).toString("base64url");
    expect(readSession(req(`ca_session=${forged}.${mac}`))).toBeNull();
    expect(readSession(req(`ca_session=${body}.AAAA`))).toBeNull();
    expect(readSession(req("ca_session=garbage"))).toBeNull();
    expect(readSession(req())).toBeNull();
  });

  test("requireSession answers 401 no-session", async () => {
    const r = requireSession(req());
    expect(r).toBeInstanceOf(Response);
    expect((r as Response).status).toBe(401);
    expect(await (r as Response).json()).toEqual({ code: "no-session" });
  });
});

describe("chat tokens", () => {
  test("rejects token for another owner", () => {
    const t = chatToken("owner_a", "conv_1");
    expect(verifyChatToken("owner_a", "conv_1", t)).toBe(true);
    expect(verifyChatToken("owner_b", "conv_1", t)).toBe(false);
    expect(verifyChatToken("owner_a", "conv_2", t)).toBe(false);
    expect(verifyChatToken("owner_a", "conv_1", "")).toBe(false);
    expect(verifyChatToken("owner_a", "conv_1", "short")).toBe(false);
  });
});

describe("takeRun", () => {
  test("takeRun allows 5 then daily-limit", () => {
    let cur: Session = { ...s, runs: 0 };
    for (let i = 0; i < 5; i++) {
      const r = takeRun(cur, "2026-12-15");
      if (!r.ok) throw new Error(`run ${i + 1} refused`);
      cur = r.next;
    }
    expect(cur.runs).toBe(5);
    expect(takeRun(cur, "2026-12-15")).toEqual({ ok: false, reason: "daily-limit" });
  });

  test("takeRun resets on a new day", () => {
    const r = takeRun({ ...s, day: "2026-12-14", runs: 5 }, "2026-12-15");
    expect(r).toEqual({ ok: true, next: { ...s, day: "2026-12-15", runs: 1 } });
  });
});

describe("logins", () => {
  test("a value pasted with its name, quotes or line breaks still works", async () => {
    const entry = `reviewer:${await hashPassword("tram-42-window")}`;
    const before = process.env.LOGINS;
    for (const pasted of [`LOGINS=${entry}`, `"${entry}"`, `'LOGINS=${entry}'`, `LOGINS="${entry}"\n`, `other:a:b,\n LOGINS=${entry}`]) {
      process.env.LOGINS = pasted;
      expect(await checkLogin("reviewer", "tram-42-window"), pasted.slice(0, 18)).toEqual({ id: "reviewer", made: false });
    }
    process.env.LOGINS = before;
  });

  test("the right password gives the login, a wrong one or an unknown login gives null", async () => {
    expect(await checkLogin("reviewer", "tram-42-window")).toEqual({ id: "reviewer", made: false });
    expect(await checkLogin(" Reviewer ", "tram-42-window")).toEqual({ id: "reviewer", made: false });
    expect(await checkLogin("reviewer", "Tram-42-window")).toBeNull();
    expect(await checkLogin("reviewer", "coffee-7-linen")).toBeNull();
    expect(await checkLogin("nobody", "tram-42-window")).toBeNull();
    expect(await checkLogin("", "")).toBeNull();
  });

  test("no logins or a broken line lets nobody in", async () => {
    process.env.LOGINS = "";
    expect(await checkLogin("reviewer", "tram-42-window")).toBeNull();
    process.env.LOGINS = "reviewer, reviewer:, reviewer:abc, :x:y";
    expect(await checkLogin("reviewer", "")).toBeNull();
    expect(await checkLogin("reviewer", "abc")).toBeNull();
  });

  test("a hash never holds the password and is salted", async () => {
    const a = await hashPassword("tram-42-window");
    expect(a).not.toContain("tram");
    expect(a).not.toBe(await hashPassword("tram-42-window"));
  });

  test("a login always owns the same chats", () => {
    expect(ownerIdFor("reviewer")).toBe(ownerIdFor("reviewer"));
    expect(ownerIdFor("reviewer")).not.toBe(ownerIdFor("diwakar"));
  });

  test("removing a login, signing out or an old invite cookie ends the session", () => {
    const cookie = (x: unknown) => sessionCookie(x as Session).split(";")[0];
    expect(readSession(req(cookie(s)))).toEqual(s);
    expect(readSession(req(cookie({ ...s, signedOut: true })))).toBeNull();
    expect(readSession(req(cookie({ ownerId: "o", day: "2026-12-15", runs: 0 })))).toBeNull();
    process.env.LOGINS = LOGINS.split(",")[1];
    expect(readSession(req(cookie(s)))).toBeNull();
  });

  test("a new password or 30 days ends a copied cookie too", async () => {
    const cookie = (x: Session) => sessionCookie(x).split(";")[0];
    expect(readSession(req(cookie({ ...s, since: Date.now() - 31 * 24 * 60 * 60 * 1000 })))).toBeNull();
    process.env.LOGINS = `reviewer:${await hashPassword("a-new-password-9")}`;
    expect(readSession(req(cookie(s)))).toBeNull();
  });
});
