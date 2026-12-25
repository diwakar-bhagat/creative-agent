/**
 * Email accounts, kept by Neon Auth (Better Auth, run by Neon beside our database). Only this
 * server talks to it: a good answer starts our own session, so the rest of the app has one kind
 * of login. Neon Auth allows about five tries every ten seconds from one server, for everyone
 * together, so a refusal for that reason is thrown as "busy" and never shown as a wrong password.
 */
import { siteOrigin } from "./http.js";

export const emailReady = () => Boolean(process.env.NEON_AUTH_BASE_URL);

export type EmailUser = { id: string; email: string };

async function call(req: Request, path: string, body: Record<string, string>): Promise<{ status: number; code: string; user?: EmailUser }> {
  const r = await fetch(`${process.env.NEON_AUTH_BASE_URL?.trim().replace(/\/+$/, "")}${path}`, {
    method: "POST",
    // Neon Auth refuses sites it doesn't know, so this one is on its list of trusted domains.
    headers: { "content-type": "application/json", origin: siteOrigin(req) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const b = (await r.json().catch(() => null)) as { code?: string; user?: { id?: unknown; email?: unknown } } | null;
  if (r.status === 429 && b?.code !== "TOO_MANY_ATTEMPTS") throw new Error("neon auth: busy");
  if (r.status >= 500 || b?.code === "INVALID_ORIGIN") throw new Error(`neon auth: ${r.status} ${b?.code ?? ""}`);
  const { id, email } = b?.user ?? {};
  return { status: r.status, code: b?.code ?? "", ...(typeof id === "string" && id && typeof email === "string" ? { user: { id, email } } : {}) };
}

/** Who this is if the password is right, else null. */
export async function emailSignIn(req: Request, email: string, password: string): Promise<EmailUser | null> {
  const { status, code, user } = await call(req, "/sign-in/email", { email, password });
  if (status === 200 && user) return user;
  if (status === 401) return null;
  throw new Error(`neon auth: ${status} ${code}`);
}

/** Makes an account. Null if the email already has one. */
export async function emailSignUp(req: Request, email: string, password: string): Promise<EmailUser | null> {
  const { status, code, user } = await call(req, "/sign-up/email", { email, password, name: email.split("@")[0] });
  if (status === 200 && user) return user;
  if (code.startsWith("USER_ALREADY_EXISTS")) return null;
  throw new Error(`neon auth: ${status} ${code}`);
}

/** Emails a code that works for five minutes. Says nothing about whether the account exists. */
export async function sendResetCode(req: Request, email: string): Promise<void> {
  const { status, code } = await call(req, "/email-otp/request-password-reset", { email });
  if (status !== 200) throw new Error(`neon auth: ${status} ${code}`);
}

/** False if the code is wrong, too old or tried too often. */
export async function resetPassword(req: Request, email: string, otp: string, password: string): Promise<boolean> {
  const { status, code } = await call(req, "/email-otp/reset-password", { email, otp, password });
  if (status === 200) return true;
  if (["INVALID_OTP", "OTP_EXPIRED", "TOO_MANY_ATTEMPTS", "USER_NOT_FOUND"].includes(code)) return false;
  throw new Error(`neon auth: ${status} ${code}`);
}
