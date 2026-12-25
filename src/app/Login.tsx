import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { readKept } from "../landing/kept";
import { GOOGLE_FAILED } from "../ui/GoogleButton";
import { headerLink, PageHeader } from "../ui/PageHeader";
import { LoginForm } from "./LoginForm";

/** Sign in or create an account. Without either, the example chat is open to anyone. */
export function Login() {
  const navigate = useNavigate();
  const [kept] = useState(readKept);
  const [{ accounts, google, email }, setOffers] = useState({ accounts: false, google: false, email: false });
  const [params] = useSearchParams();
  useEffect(() => {
    let live = true;
    fetch("/api/try")
      .then((r) => r.json())
      .then((b: { accounts?: boolean; google?: boolean; email?: boolean }) => live && setOffers({ accounts: b.accounts === true, google: b.google === true, email: b.email === true }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader
        className="mx-auto w-full max-w-[720px] px-4 sm:px-6"
        action={
          <Link to="/demo" className={`${headerLink} max-[379px]:hidden`}>
            See an example chat
          </Link>
        }
      />
      <main className="mx-auto flex w-full max-w-[600px] flex-1 flex-col justify-center gap-8 px-4 pb-16 sm:px-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <h1 className="type-display">
            {kept?.locked ? `Sign in to see your ${kept.locked.video ? "opening frame" : "picture"}` : kept?.image ? "Sign in to keep your picture" : "Sign in"}
          </h1>
          <p className="max-w-[440px] text-[16px] text-muted">
            {kept?.locked || kept?.image ? "It's waiting in this tab." : "Your free pictures and your chats are behind one login."}
          </p>
        </div>
        {params.get("google") === "failed" && (
          <p role="alert" className="text-center text-[14px] text-danger">
            {GOOGLE_FAILED}
          </p>
        )}
        <LoginForm accounts={accounts} email={email} google={google ? (kept?.to ?? "/") : undefined} start="in" autoFocus className="mx-auto w-full max-w-[400px]" onDone={() => navigate(kept?.to ?? "/", { replace: true })} />
      </main>
    </div>
  );
}
