import { useId, useRef, useState } from "react";
import { EMAIL_PASSWORD_MAX, PASSWORD_MAX, PASSWORD_MIN, validEmail, validLogin } from "../shared/account-rules";
import { Button } from "../ui/Button";
import { GoogleButton } from "../ui/GoogleButton";
import { Segmented } from "../ui/Segmented";
import { ResetPassword } from "./ResetPassword";

const WRONG = "Something went wrong on our side. Try again.";
const SIGN_IN_ERRORS: Record<number, string> = {
  401: "That login ID and password don't match. Check both and try again.",
  429: "Too many wrong tries. Wait 15 minutes, then try again.",
  503: "Unable to check that login right now. Try again in a moment.",
};
const BAD_ID = "Use 3 to 30 letters, numbers, dots or dashes for your login ID.";
const BAD_EMAIL = "Check the email. It should look like name@example.com.";
const SHORT = `Use at least ${PASSWORD_MIN} characters for your password.`;
const CREATE_ERRORS: Record<string, string> = {
  "bad-id": BAD_ID,
  "short-password": SHORT,
  "bad-email": BAD_EMAIL,
  "long-password": `Use ${EMAIL_PASSWORD_MAX} characters or fewer for your password.`,
  taken: "That login ID is taken. Try another.",
  "too-many": "Too many new accounts from this connection today. Sign in, or try again tomorrow.",
  unavailable: "Unable to create accounts right now. Try again in a moment.",
};

const field = "min-h-11 w-full min-w-0 bg-transparent text-[16px] outline-none";

type Mode = "new" | "in";
type Props = {
  /** Whether this site lets people sign up. */
  accounts: boolean;
  /** Whether an email works too. Only those accounts can reset a password. */
  email?: boolean;
  start: Mode;
  /** Offer Google, and the page to return to. Off when the site has no Google keys. */
  google?: string;
  /** With Google on offer, keep the login ID form behind a link. */
  fold?: boolean;
  /** Just before the page leaves for Google. */
  onLeave?: () => void;
  /** Added to the button: "Sign in and see it". */
  then?: string;
  autoFocus?: boolean;
  className?: string;
  onDone: () => void;
};

/** Login ID or email, and password: sign in, or create an account. Used on the login page and in the home page's popup. */
export function LoginForm({ accounts, email = false, start, google, fold = false, onLeave, then = "", autoFocus, className = "", onDone }: Props) {
  const id = useId();
  const [chosen, setChosen] = useState<Mode>(start);
  const mode: Mode = accounts ? chosen : "in";
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  const [error, setError] = useState<{ text: string; on: "login" | "password" | "both" | "none" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const name = email ? "login ID or email" : "login ID";
  const loginBox = useRef<HTMLInputElement>(null);
  const passwordBox = useRef<HTMLInputElement>(null);

  function fail(text: string, on: "login" | "password" | "both" = "both") {
    setError({ text, on });
    (on === "login" ? loginBox : passwordBox).current?.focus();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!login.trim() || !password) return fail(mode === "in" ? `Enter your ${name} and password.` : `Choose a ${name} and a password.`, login.trim() ? "password" : "login");
    const viaEmail = email && login.includes("@");
    if (mode === "new" && viaEmail && !validEmail(login.trim())) return fail(BAD_EMAIL, "login");
    if (mode === "new" && !viaEmail && !validLogin(login.trim().toLowerCase())) return fail(BAD_ID, "login");
    if (mode === "new" && password.length < PASSWORD_MIN) return fail(SHORT, "password");
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(mode === "in" ? "/api/session" : "/api/account", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ login, password }),
      });
      if (r.ok) return onDone();
      if (mode === "in") return fail(viaEmail && r.status === 401 ? "That email and password don't match. Check both and try again." : (SIGN_IN_ERRORS[r.status] ?? WRONG));
      const { code = "" } = (await r.json().catch(() => ({}))) as { code?: string };
      if (viaEmail && code === "taken") return fail("That email already has an account. Sign in instead.", "login");
      fail(CREATE_ERRORS[code] ?? WRONG, code.endsWith("password") ? "password" : code === "taken" || code.startsWith("bad-") ? "login" : "both");
    } catch {
      setError({ text: "You seem to be offline. Try again.", on: "both" });
    } finally {
      setBusy(false);
    }
  }

  const invalid = (box: "login" | "password") =>
    error && (error.on === box || error.on === "both") ? ({ "aria-invalid": true, "aria-describedby": `${id}-error` } as const) : {};
  const label = mode === "in" ? (busy ? "Signing in…" : "Sign in") : busy ? "Creating account…" : "Create account";

  async function changed(as: string, password: string) {
    const r = await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: as, password }) }).catch(() => null);
    if (r?.ok) return onDone();
    // The new password is in place either way, so they only need to sign in with it.
    setLogin(as);
    setPassword("");
    setChosen("in");
    setResetting(false);
    setError({ text: "Your password is changed. Sign in with the new one.", on: "none" });
  }
  if (resetting) {
    return (
      <div className={className}>
        <ResetPassword start={login} onBack={() => setResetting(false)} onChanged={(as, password) => void changed(as, password)} />
      </div>
    );
  }

  const viaGoogle = google && <GoogleButton to={google} onClick={onLeave} autoFocus={fold} />;
  if (viaGoogle && fold && !unfolded) {
    return (
      <div className={`flex flex-col gap-2 ${className}`}>
        {viaGoogle}
        <Button tone="plain" onClick={() => setUnfolded(true)}>
          Use a {name} instead
        </Button>
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-5 ${className}`}>
    {viaGoogle && !fold && (
      <>
        {viaGoogle}
        <p className="text-center text-[13px] text-muted">or use a {name}</p>
      </>
    )}
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {accounts && (
        <Segmented
          label="New here or not"
          options={[
            { value: "new", label: "Create account" },
            { value: "in", label: "Sign in" },
          ]}
          value={mode}
          onChange={(m) => {
            setChosen(m);
            setError(null);
          }}
          disabled={busy}
          className="self-center"
        />
      )}
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-login`} className="px-1 text-[14px] font-medium">
          {email ? "Login ID or email" : "Login ID"}
        </label>
        <div className="composer-card px-4 py-1">
          <input
            id={`${id}-login`}
            name="username"
            ref={loginBox}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus={autoFocus || unfolded}
            maxLength={100}
            className={field}
            {...invalid("login")}
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-password`} className="px-1 text-[14px] font-medium">
          Password
        </label>
        <div className="composer-card flex items-center gap-2 py-1 pr-2 pl-4">
          <input
            id={`${id}-password`}
            name="password"
            ref={passwordBox}
            type={show ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "in" ? "current-password" : "new-password"}
            autoCapitalize="none"
            spellCheck={false}
            maxLength={PASSWORD_MAX}
            className={field}
            {...invalid("password")}
          />
          <Button tone="plain" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((v) => !v)}>
            {show ? "Hide" : "Show"}
          </Button>
        </div>
        {mode === "new" && (
          <p className="px-1 text-[13px] text-muted">
            At least {PASSWORD_MIN} characters. {email ? "Only an account with an email can reset a forgotten password." : "Keep it somewhere safe."}
          </p>
        )}
        {mode === "in" && email && (
          <Button
            tone="plain"
            className="-my-1 self-end"
            disabled={busy}
            onClick={() => {
              setError(null);
              setResetting(true);
            }}
          >
            Forgot password?
          </Button>
        )}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className={`px-1 text-[14px] ${error.on === "none" ? "" : "text-danger"}`}>
          {error.text}
        </p>
      )}
      <Button type="submit" tone="primary" aria-disabled={busy || undefined} className="w-full aria-disabled:opacity-60">
        {label}
        {!busy && then}
      </Button>
    </form>
    </div>
  );
}
