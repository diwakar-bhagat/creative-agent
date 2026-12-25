import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BorderBeam } from "border-beam";
import { FREE_MODELS, FREE_PROMPT_MAX, isFreeModel, type FreeModel } from "../shared/free-models";
import { Button } from "../ui/Button";
import { headerLink, PageHeader } from "../ui/PageHeader";
import { Segmented } from "../ui/Segmented";
import { clearKept, keep, readKept } from "./kept";

const IDEAS = [
  "A cup of tea on a train window ledge, monsoon rain outside",
  "A silver ring on wet black stone, one hard light",
  "A street food stall at blue hour, steam in the lamplight",
];

const STEPS = [
  ["Describe", "Say what you want in plain words. Add a photo if you have one."],
  ["Check", "In Guided, the agent shows its plan and the price, then waits for you."],
  ["Keep", "Chats are saved to your login in this browser. Reopen one and carry on."],
];

const MODELS = (Object.keys(FREE_MODELS) as FreeModel[]).map((value) => ({ value, label: FREE_MODELS[value].label }));

const ERRORS: Record<string, string> = {
  blocked: "This prompt can't be made here. Try describing something else.",
  "used-up": "Today's free pictures are used up. They come back at midnight UTC.",
  "daily-limit": "You've made today's 10 free pictures. They come back at midnight UTC.",
  busy: "The free model is busy. Your prompt is still here, so try again in a moment.",
};

type Info = { ready: boolean; signedIn: boolean; left: number };
type Made = { prompt: string; url: string; model: FreeModel };

/** The home page: try it first, sign in to keep it. */
export function Landing() {
  const navigate = useNavigate();
  const box = useRef<HTMLTextAreaElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [text, setText] = useState("");
  const [model, setModel] = useState<FreeModel>("fast");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<Made | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const kept = readKept();
    if (kept) {
      setText(kept.prompt);
      if (isFreeModel(kept.model)) setModel(kept.model);
      if (kept.image) setMade({ prompt: kept.prompt, url: kept.image, model: kept.model ?? "fast" });
    }
    fetch("/api/try")
      .then(async (r) => (r.ok ? ((await r.json()) as Info) : null))
      .catch(() => null)
      .then((i) => live && setInfo(i && typeof i.ready === "boolean" ? i : { ready: false, signedIn: false, left: 0 }));
    return () => {
      live = false;
    };
  }, []);

  // Bring the picture and its button into view, but not for one that was already here on arrival.
  const ran = useRef(false);
  useEffect(() => {
    if (busy) ran.current = true;
    if (!ran.current) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    result.current?.scrollIntoView?.({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, [busy]);

  const prompt = text.trim();
  const ready = info?.ready ?? false;
  const signedIn = info?.signedIn ?? false;
  const needsLogin = info !== null && !signedIn && (!ready || info.left <= 0 || FREE_MODELS[model].needsLogin);

  /** Sign in, and come back to what was typed or made. */
  function goSignIn(picture: Made | null) {
    if (picture) keep({ prompt: picture.prompt, image: picture.url, model: picture.model });
    else if (prompt) keep({ prompt, model, to: ready ? "/try" : undefined });
    navigate("/login");
  }

  async function make() {
    if (!prompt || busy || !info) return;
    if (needsLogin) return goSignIn(null);
    if (!ready) {
      keep({ prompt });
      return navigate("/");
    }
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/try", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt, model }) });
      const b = (await r.json().catch(() => ({}))) as { image?: string; mimeType?: string; left?: number; code?: string };
      if (r.ok && b.image) {
        clearKept();
        setMade({ prompt, model, url: `data:${b.mimeType ?? "image/jpeg"};base64,${b.image}` });
        setInfo({ ...info, left: b.left ?? 0 });
      } else if (b.code === "sign-in") {
        setInfo({ ...info, left: 0 });
        setError("You've used your free pictures for now. Sign in to make more.");
      } else setError(ERRORS[b.code ?? ""] ?? "Unable to make the picture. Your prompt is still here, so try again.");
    } catch {
      setError("You seem to be offline. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const action = needsLogin ? "Sign in to make it" : busy ? "Making…" : ready ? "Make it" : "Continue";
  const note = !info
    ? ""
    : !ready
      ? "Sign in to make pictures and videos."
      : !signedIn && FREE_MODELS[model].needsLogin
        ? `${FREE_MODELS[model].name}. Free with a login.`
        : info.left > 0
          ? `${FREE_MODELS[model].name}. ${info.left} free ${info.left === 1 ? "picture" : "pictures"} left today${signedIn ? "" : ", no login"}.`
          : signedIn
            ? "No free pictures left today."
            : "Sign in to make more today.";

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader
        className="mx-auto w-full max-w-[720px] px-4 sm:px-6"
        action={
          <span className="flex items-center gap-4">
            <Link to="/demo" className={headerLink}>
              Example
            </Link>
            <Link to={signedIn ? "/" : "/login"} className={headerLink}>
              {signedIn ? "Your chats" : "Sign in"}
            </Link>
          </span>
        }
      />
      <main className="mx-auto flex w-full max-w-[600px] flex-1 flex-col px-3 pt-[clamp(24px,9vh,104px)] pb-16 sm:px-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <h1 className="type-display">Type a picture</h1>
          <p className="max-w-[440px] text-[16px] text-muted">
            {ready ? "Make one free, right here. Sign in when you want to keep it, change it or turn it into a video." : "Say what you want in plain words. An agent plans it, shows you the price and makes it."}
          </p>
        </div>

        <BorderBeam active={busy} colorVariant="colorful" theme="auto" strength={1} className="mt-8 rounded-[20px]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void make();
            }}
            aria-busy={busy}
            className="composer-card flex flex-col gap-2 p-2.5"
          >
            <label htmlFor="try" className="sr-only">
              Describe a picture
            </label>
            <textarea
              id="try"
              ref={box}
              rows={3}
              value={text}
              maxLength={FREE_PROMPT_MAX}
              placeholder="A red kite over a grey harbour, early morning"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void make();
                }
              }}
              className="w-full resize-none bg-transparent px-2 py-1.5 text-[16px] leading-6 outline-none placeholder:text-muted"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              {ready ? <Segmented label="Free model" options={MODELS} value={model} onChange={setModel} disabled={busy} /> : <span />}
              {/* While it works the button keeps keyboard focus, so it is only marked as disabled. */}
              <Button
                type="submit"
                tone="primary"
                aria-disabled={busy || undefined}
                className="aria-disabled:opacity-35"
                disabled={!prompt || !info || (ready && signedIn && info.left <= 0)}
              >
                {action}
              </Button>
            </div>
          </form>
        </BorderBeam>
        <p className="type-label mt-3 min-h-[17px] px-2">{error ? "" : note}</p>
        {error && (
          <p role="alert" className="mt-2 px-2 text-[14px] text-danger">
            {error}
          </p>
        )}

        <div ref={result} aria-live="polite" className="scroll-my-4">
          {busy ? (
            <div className="mt-6 flex aspect-[4/3] w-full items-end rounded-[14px] border border-rule bg-surface p-4">
              <span className="type-label flex items-center gap-2">
                <span aria-hidden className="pulse size-1.5 rounded-full bg-fg" />
                Making your picture
              </span>
            </div>
          ) : made ? (
            <figure className="fade-in mt-6 flex flex-col gap-3">
              <img src={made.url} alt={made.prompt} width={1024} height={768} className="aspect-[4/3] w-full rounded-[14px] border border-rule bg-surface object-cover" />
              <figcaption className="flex flex-wrap items-center justify-between gap-3 px-1">
                <span className="type-label">{FREE_MODELS[made.model].name}</span>
                <Button
                  tone="primary"
                  onClick={() => {
                    if (!signedIn) return goSignIn(made);
                    keep({ prompt: made.prompt, image: made.url });
                    navigate("/");
                  }}
                >
                  {signedIn ? "Save or edit it" : "Sign in to save or edit it"}
                </Button>
              </figcaption>
            </figure>
          ) : (
            <ul aria-label="Ideas" className="mt-6 border-t border-rule">
              {IDEAS.map((idea) => (
                <li key={idea} className="border-b border-rule">
                  <button
                    type="button"
                    onClick={() => {
                      setText(idea);
                      box.current?.focus();
                    }}
                    className="press min-h-11 w-full px-2 py-2.5 text-left text-[14px] text-muted hover:text-fg"
                  >
                    {idea}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <section aria-labelledby="after" className="mt-20">
          <h2 id="after" className="type-title px-2">
            With a login, you get the whole agent
          </h2>
          <dl className="mt-4 border-t border-rule">
            {STEPS.map(([name, line]) => (
              <div key={name} className="flex flex-col gap-0.5 border-b border-rule px-2 py-3.5 text-[14px] sm:flex-row sm:gap-6">
                <dt className="w-24 shrink-0 font-medium">{name}</dt>
                <dd className="text-muted">{line}</dd>
              </div>
            ))}
          </dl>
          <Link to="/demo?tour=1" className={`${headerLink} mt-2 px-2`}>
            See an example chat, explained
          </Link>
        </section>
      </main>
    </div>
  );
}
