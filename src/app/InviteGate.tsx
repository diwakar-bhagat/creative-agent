import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../ui/Button";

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
    <main className="mx-auto flex min-h-dvh w-full max-w-[400px] flex-col justify-center gap-8 px-5 py-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-[22px] leading-tight font-medium">Creative agent</h1>
        <p className="text-muted">Describe an image or video, and an agent on fal makes it. Enter your invite code to start.</p>
      </div>
      <form onSubmit={submit} noValidate className="flex flex-col gap-2">
        <label htmlFor="invite" className="text-[14px] font-medium">
          Invite code
        </label>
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
          className="min-h-11 rounded-[8px] border border-rule bg-transparent px-3 font-mono text-[16px] outline-none focus:border-muted aria-[invalid=true]:border-accent"
        />
        {error && (
          <p id="invite-error" role="alert" className="text-[14px] text-accent">
            {error}
          </p>
        )}
        <Button type="submit" tone="primary" disabled={busy} className="mt-2">
          {busy ? "Checking…" : "Continue"}
        </Button>
      </form>
      <Link to="/demo" className="inline-flex min-h-11 items-center self-start text-[14px] text-muted underline underline-offset-2 hover:text-fg">
        See a demo chat
      </Link>
    </main>
  );
}
