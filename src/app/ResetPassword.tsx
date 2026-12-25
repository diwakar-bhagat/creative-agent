import { useId, useRef, useState } from "react";
import { EMAIL_PASSWORD_MAX, PASSWORD_MIN, validEmail } from "../shared/account-rules";
import { Button } from "../ui/Button";

const ERRORS: Record<string, string> = {
  "bad-email": "Enter the email you signed up with, like name@example.com.",
  "bad-code": "That code is wrong or has run out. Check it, or get a new one.",
  "short-password": `Use at least ${PASSWORD_MIN} characters for your password.`,
  "long-password": `Use ${EMAIL_PASSWORD_MAX} characters or fewer for your password.`,
  "too-many": "Too many tries today. Try again tomorrow.",
  unavailable: "Unable to do that right now. Wait a few seconds, then try again.",
};
const OFFLINE = "You seem to be offline. Try again.";

type Props = { start: string; onBack: () => void; /** The password is changed. */ onChanged: (email: string, password: string) => void };

/** A forgotten password: ask for a code by email, then choose a new password with it. */
export function ResetPassword({ start, onBack, onChanged }: Props) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState(validEmail(start.trim()) ? start.trim() : "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; on: string } | null>(null);

  function fail(why: string, on: string) {
    setError({ text: ERRORS[why] ?? (why || ERRORS.unavailable), on });
    form.current?.querySelector<HTMLInputElement>(`[name="${on}"]`)?.focus();
  }

  async function ask(method: "POST" | "PUT", body: object): Promise<string | null> {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/reset", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      return r.ok ? null : (((await r.json().catch(() => ({}))) as { code?: string }).code ?? "unavailable");
    } catch {
      return OFFLINE;
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!sent) {
      if (!validEmail(email.trim())) return fail("bad-email", "email");
      const why = await ask("POST", { email });
      return why ? fail(why, "email") : setSent(true);
    }
    if (!code.trim()) return fail("Enter the code from the email.", "code");
    if (password.length < PASSWORD_MIN) return fail("short-password", "password");
    const why = await ask("PUT", { email, code, password });
    if (why) return fail(why, why.endsWith("password") ? "password" : "code");
    onChanged(email.trim(), password);
  }

  const box = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <div className="flex flex-col gap-2">
      <label htmlFor={`${id}-${name}`} className="px-1 text-[14px] font-medium">
        {label}
      </label>
      <div className="composer-card px-4 py-1">
        <input
          id={`${id}-${name}`}
          name={name}
          autoCapitalize="none"
          spellCheck={false}
          className="min-h-11 w-full min-w-0 bg-transparent text-[16px] outline-none"
          {...(error?.on === name ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {})}
          {...props}
        />
      </div>
      {hint && <p className="px-1 text-[13px] text-muted">{hint}</p>}
    </div>
  );

  return (
    <form ref={form} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p role="status" className="px-1 text-[14px] text-muted wrap-anywhere">
        {sent ? `If ${email.trim()} has an account, a code is on its way. It works for 5 minutes. Check spam too.` : "Enter the email you signed up with, and we'll send you a code. A login ID without an email can't be reset."}
      </p>
      {sent ? (
        <>
          {box("code", "Code", { value: code, onChange: (e) => setCode(e.target.value), inputMode: "numeric", autoComplete: "one-time-code", maxLength: 12, autoFocus: true })}
          {box("password", "New password", { type: "password", value: password, onChange: (e) => setPassword(e.target.value), autoComplete: "new-password", maxLength: EMAIL_PASSWORD_MAX }, `At least ${PASSWORD_MIN} characters.`)}
        </>
      ) : (
        box("email", "Email", { type: "email", value: email, onChange: (e) => setEmail(e.target.value), autoComplete: "email", maxLength: 100, autoFocus: true })
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="px-1 text-[14px] text-danger">
          {error.text}
        </p>
      )}
      <Button type="submit" tone="primary" aria-disabled={busy || undefined} className="w-full aria-disabled:opacity-60">
        {sent ? (busy ? "Changing password…" : "Change password") : busy ? "Sending code…" : "Send code"}
      </Button>
      <div className="flex justify-center gap-2">
        {sent && (
          <Button
            tone="plain"
            disabled={busy}
            onClick={() => {
              setSent(false);
              setCode("");
              setError(null);
            }}
          >
            Get a new code
          </Button>
        )}
        <Button tone="plain" disabled={busy} onClick={onBack}>
          Back to sign in
        </Button>
      </div>
    </form>
  );
}
