import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../ui/Button";
import { headerLink, PageHeader } from "../ui/PageHeader";

/** One field. The code comes in the submission email; without it, the demo chat. */
export function InviteGate() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (r.ok) return navigate("/", { replace: true });
      setError(r.status === 401 ? "That code didn't work. Check the email for the exact code." : "Something went wrong on our side. Try again.");
    } catch {
      setError("You seem to be offline. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader
        className="mx-auto w-full max-w-[720px] px-4 sm:px-6"
        action={
          <Link to="/demo" className={headerLink}>
            See a demo chat
          </Link>
        }
      />
      <main className="mx-auto flex w-full max-w-[600px] flex-1 flex-col justify-center gap-8 px-4 pb-16 sm:px-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <h1 className="type-display">Make images and short videos</h1>
          <p className="max-w-[440px] text-[16px] text-muted">Say what you want in plain words, and an agent on fal makes it. Enter your invite code to start.</p>
        </div>
        <form onSubmit={submit} noValidate className="flex flex-col gap-2">
          <label htmlFor="invite" className="px-1 text-[14px] font-medium">
            Invite code
          </label>
          <div className="composer-card flex items-center gap-2 p-2 pl-4">
            <input
              id="invite"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "invite-error" : undefined}
              className="min-h-11 min-w-0 flex-1 bg-transparent font-mono text-[16px] outline-none"
            />
            <Button type="submit" tone="primary" disabled={busy}>
              {busy ? "Checking…" : "Continue"}
            </Button>
          </div>
          {error && (
            <p id="invite-error" role="alert" className="px-1 text-[14px] text-danger">
              {error}
            </p>
          )}
        </form>
      </main>
    </div>
  );
}
