import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../ui/Button";
import { readKept } from "../landing/kept";
import { headerLink, PageHeader } from "../ui/PageHeader";

const ERRORS: Record<number, string> = {
  401: "That login ID and password don't match. Check both and try again.",
  429: "Too many wrong tries. Wait 15 minutes, then try again.",
};

const field = "min-h-11 w-full min-w-0 bg-transparent text-[16px] outline-none";

/** Login ID and password. Without them, the example chat is open to anyone. */
export function Login() {
  const navigate = useNavigate();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kept] = useState(readKept);
  const passwordBox = useRef<HTMLInputElement>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!login.trim() || !password) return setError("Enter your login ID and password.");
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ login, password }),
      });
      if (r.ok) return navigate(kept?.to ?? "/", { replace: true });
      setError(ERRORS[r.status] ?? "Something went wrong on our side. Try again.");
      passwordBox.current?.select();
    } catch {
      setError("You seem to be offline. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const invalid = { "aria-invalid": error ? true : undefined, "aria-describedby": error ? "login-error" : undefined } as const;

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader
        className="mx-auto w-full max-w-[720px] px-4 sm:px-6"
        action={
          <Link to="/demo" className={headerLink}>
            See an example chat
          </Link>
        }
      />
      <main className="mx-auto flex w-full max-w-[600px] flex-1 flex-col justify-center gap-8 px-4 pb-16 sm:px-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <h1 className="type-display">{kept?.image ? "Sign in to keep your picture" : "Make images and short videos"}</h1>
          <p className="max-w-[440px] text-[16px] text-muted">{kept?.image
              ? "It's waiting in this tab. You can save it, or use it in a message."
              : "Say what you want in plain words. An agent plans it, shows you the price and makes it."}
          </p>
        </div>
        <form onSubmit={submit} noValidate className="mx-auto flex w-full max-w-[400px] flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor="login" className="px-1 text-[14px] font-medium">
              Login ID
            </label>
            <div className="composer-card px-4 py-1">
              <input
                id="login"
                name="username"
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                maxLength={100}
                className={field}
                {...invalid}
              />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="password" className="px-1 text-[14px] font-medium">
              Password
            </label>
            <div className="composer-card flex items-center gap-2 py-1 pr-2 pl-4">
              <input
                id="password"
                name="password"
                ref={passwordBox}
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={200}
                className={field}
                {...invalid}
              />
              <Button tone="plain" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((v) => !v)}>
                {show ? "Hide" : "Show"}
              </Button>
            </div>
          </div>
          {error && (
            <p id="login-error" role="alert" className="px-1 text-[14px] text-danger">
              {error}
            </p>
          )}
          <Button type="submit" tone="primary" disabled={busy} className="w-full">
            {busy ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </main>
    </div>
  );
}
