import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BorderBeam } from "border-beam";
import { LoginForm } from "../app/LoginForm";
import { FREE_A_DAY, FREE_MODELS, FREE_PROMPT_MAX, isFreeModel, type FreeModel } from "../shared/free-models";
import { Button } from "../ui/Button";
import { GOOGLE_FAILED } from "../ui/GoogleButton";
import { Modal } from "../ui/Modal";
import { headerLink, PageHeader } from "../ui/PageHeader";
import { Segmented } from "../ui/Segmented";
import { Gallery } from "./Gallery";
import { SHOTS, type Shot } from "./shots";
import { clearKept, keep, readKept } from "./kept";
import { whatItIs, Work, type Piece } from "./Work";

const STEPS = [
  ["Describe", "Say what you want in plain words. Add a photo if you have one."],
  ["Check", "In Guided, the agent shows its plan and the price, then waits for you."],
  ["Keep", "Chats are saved to your login in this browser. Reopen one and carry on."],
];

const MODELS = (Object.keys(FREE_MODELS) as FreeModel[]).map((value) => ({ value, label: FREE_MODELS[value].label }));

const ERRORS: Record<string, string> = {
  blocked: "This prompt can't be made here. Try describing something else.",
  "used-up": "Today's free pictures are used up. They come back at midnight UTC.",
  "daily-limit": `You've made today's ${FREE_A_DAY.login} free pictures. They come back at midnight UTC.`,
  "sign-in": "You've used your free pictures for now. Sign in to make more.",
  busy: "The free model is busy. Your prompt is still here, so try again in a moment.",
};
const FAILED = "Unable to make the picture. Your prompt is still here, so try again.";
const OFFLINE = "You seem to be offline. Try again.";

type Info = { ready: boolean; signedIn: boolean; accounts?: boolean; google?: boolean; /** The chat replays examples and makes nothing. */ demoChat?: boolean; left: number };
type Reply = { code?: string; image?: string; mimeType?: string; ref?: string; left?: number; locked?: { preview: string; sealed: string } };
type Planned = { title: string; video: boolean; steps: string[]; ticket: string };

const stillness = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
/** On a phone, focusing the field would open the keyboard over the picture. */
const hasMouse = () => window.matchMedia?.("(pointer: fine)").matches ?? true;
const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

async function getInfo(): Promise<Info> {
  const i = await fetch("/api/try")
    .then(async (r) => (r.ok ? ((await r.json()) as Info) : null))
    .catch(() => null);
  return i && typeof i.ready === "boolean" ? i : { ready: false, signedIn: false, left: 0 };
}

/** The home page: a visitor's picture is really made, shown blurred, and opened by signing in. */
export function Landing({ onEnter }: { onEnter?: () => void }) {
  const navigate = useNavigate();
  const box = useRef<HTMLTextAreaElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [text, setText] = useState("");
  const [model, setModel] = useState<FreeModel>("fast");
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [piece, setPiece] = useState<Piece | null>(null);
  const [popup, setPopup] = useState(false);
  const [params, setParams] = useSearchParams();
  const [error, setError] = useState<string | null>(params.get("google") === "failed" ? GOOGLE_FAILED : null);

  // The picture in front finishes the headline and colours the light.
  const [still] = useState(stillness);
  const [turn, setTurn] = useState(0);
  const [paused, setPaused] = useState(false);
  const [pointed, setPointed] = useState<number | null>(null);
  const front = pointed ?? turn;
  const moving = !still && !paused && pointed === null && !piece && !text;
  useEffect(() => {
    if (!moving) return;
    const t = setInterval(() => !document.hidden && setTurn((n) => (n + 1) % SHOTS.length), 3600);
    return () => clearInterval(t);
  }, [moving]);

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    if (params.has("google")) setParams({}, { replace: true });
    const kept = readKept();
    if (kept) {
      setText(kept.prompt);
      if (isFreeModel(kept.model)) setModel(kept.model);
      if (kept.locked) setPiece({ prompt: kept.prompt, plan: kept.locked, locked: kept.locked });
      else if (kept.image) setPiece({ prompt: kept.prompt, url: kept.image });
    }
    void getInfo().then((i) => {
      if (!alive.current) return;
      setInfo(i);
      if (i.signedIn && kept?.locked) void unlock({ prompt: kept.prompt, plan: kept.locked, locked: kept.locked });
      else if (i.signedIn && readKept()?.go) {
        const { prompt, model } = readKept()!;
        clearKept();
        void make(i, prompt, model);
      }
    });
    return () => {
      alive.current = false;
    };
  }, []);

  // A moment to see that it's theirs, then the login.
  const shown = useRef<string | null>(readKept()?.locked?.sealed ?? null);
  const sealed = piece?.locked?.sealed;
  useEffect(() => {
    if (!sealed || piece?.url || shown.current === sealed) return;
    shown.current = sealed;
    const t = setTimeout(() => setPopup(true), 700);
    return () => clearTimeout(t);
  }, [sealed, piece?.url]);

  const hasPlan = Boolean(piece?.plan);
  const hasPicture = Boolean(piece?.locked || piece?.url);
  useEffect(() => {
    if (busy || hasPicture) result.current?.scrollIntoView?.({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, [busy, hasPlan, hasPicture]);

  const prompt = text.trim();
  const ready = info?.ready ?? false;
  const signedIn = info?.signedIn ?? false;
  const accounts = info?.accounts ?? false;
  const needsLogin = info !== null && !signedIn && (!ready || info.left <= 0 || FREE_MODELS[model].needsLogin);

  async function unlock(p: Piece) {
    if (!p.locked) return;
    setOpening(true);
    setError(null);
    try {
      const r = await post("/api/try/open", { sealed: p.locked.sealed });
      const b = (await r.json().catch(() => ({}))) as Reply;
      if (!alive.current) return;
      if (r.ok && b.image) {
        clearKept();
        setPiece({ ...p, url: `data:${b.mimeType ?? "image/jpeg"};base64,${b.image}`, ref: b.ref });
      } else if (b.code === "bad-lock") {
        clearKept();
        setPiece(null);
        setText(p.prompt);
        setError("That picture ran out after a day. Make it again.");
      } else setError("Unable to open your picture. Press See it to try again.");
    } catch {
      if (alive.current) setError(OFFLINE);
    } finally {
      if (alive.current) setOpening(false);
    }
  }

  async function make(as = info, prompt = text.trim(), chosen: FreeModel = model) {
    if (!prompt || busy || !as) return;
    if (!as.signedIn && !as.ready) {
      keep({ prompt, model: chosen });
      return navigate("/login");
    }
    if (!as.signedIn && (as.left <= 0 || FREE_MODELS[chosen].needsLogin)) return setPopup(true);
    if (!as.ready) {
      keep({ prompt });
      return enter();
    }
    setBusy(true);
    setError(null);
    setPiece({ prompt });
    const fail = (code?: string) => {
      setPiece(null);
      if (code === "sign-in") setInfo({ ...as, left: 0 });
      setError(ERRORS[code ?? ""] ?? FAILED);
    };
    try {
      const planned = await post("/api/try/plan", { prompt });
      const plan = (await planned.json().catch(() => ({}))) as Partial<Planned> & Reply;
      if (!alive.current) return;
      if (!planned.ok || !plan.ticket) return fail(plan.code);
      const known = { title: plan.title ?? "", video: plan.video === true, steps: plan.steps ?? [] };
      setPiece({ prompt, plan: known });
      const r = await post("/api/try", { ticket: plan.ticket, model: chosen });
      const b = (await r.json().catch(() => ({}))) as Reply;
      if (!alive.current) return;
      if (r.ok && b.locked) {
        const locked = { ...b.locked, ...known, model: chosen };
        keep({ prompt, model: chosen, to: "/try", locked });
        setPiece({ prompt, plan: known, locked });
      } else if (r.ok && b.image) {
        clearKept();
        setPiece({ prompt, plan: known, url: `data:${b.mimeType ?? "image/jpeg"};base64,${b.image}`, ref: b.ref });
      } else return fail(b.code);
      setInfo({ ...as, left: b.left ?? 0 });
    } catch {
      if (!alive.current) return;
      setPiece(null);
      setError(OFFLINE);
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  /** The session now exists: open the waiting picture, or make what they asked for. */
  async function signedInNow() {
    setPopup(false);
    const now = await getInfo();
    if (!alive.current) return;
    setInfo(now);
    if (piece?.locked && !piece.url) await unlock(piece);
    else await make(now);
  }

  /** On to the signed-in app. */
  function enter() {
    if (onEnter) onEnter();
    else navigate("/");
  }

  function use(s: Shot) {
    setText(s.prompt);
    setTurn(SHOTS.indexOf(s));
    box.current?.focus();
  }

  const it = whatItIs(piece);
  const waiting = Boolean(piece?.locked && !piece.url);
  const popupTitle = waiting ? `Your ${it} is ready` : "Sign in to make it";
  const action = needsLogin ? "Sign in to make it" : busy ? "Making…" : ready ? (piece ? "Make another" : "Make it") : "Continue";
  const note = !info
    ? ""
    : !ready
      ? signedIn
        ? "Free pictures are off right now."
        : "Sign in to make pictures and videos."
      : !signedIn && FREE_MODELS[model].needsLogin
        ? `${FREE_MODELS[model].name}. Free with a login.`
        : info.left > 0
          ? `${info.left} free ${info.left === 1 ? "picture" : "pictures"} today. ${FREE_MODELS[model].name}.`
          : signedIn
            ? "No free pictures left today."
            : "Sign in to make more today.";
  const [l1, l2] = SHOTS[front].light;

  return (
    <div className="stage flex min-h-dvh flex-col" style={{ "--l1": l1, "--l2": l2 } as React.CSSProperties}>
      <PageHeader
        className="relative z-10 mx-auto w-full max-w-[1280px] px-4 sm:px-8"
        action={
          <span className="flex items-center gap-4">
            <Link to="/demo" className={headerLink}>
              Example
            </Link>
            {signedIn ? (
              <Button tone="primary" className="lit" onClick={enter}>
                Your chats
              </Button>
            ) : (
              <Link to="/login" className="press lit inline-flex min-h-11 items-center rounded-full bg-accent px-4 text-[14px] font-medium text-on-accent sm:min-h-9">
                Sign in
              </Link>
            )}
          </span>
        }
      />
      <main className="flex w-full flex-1 flex-col">
        <div className={piece ? "hero hero-work" : "hero"}>
          {piece ? (
            <div ref={result} className="relative w-full max-w-[600px] scroll-my-4">
              <Work
                piece={piece}
                busy={busy}
                opening={opening}
                demoChat={info?.demoChat ?? false}
                left={info?.left ?? 0}
                // Several can finish out of order; the lowest count is the latest.
                onLeft={(left) => setInfo((i) => i && { ...i, left: Math.min(i.left, left) })}
                onSee={() => (signedIn ? void unlock(piece) : setPopup(true))}
                onChat={(image) => {
                  keep({ prompt: piece.prompt, image });
                  enter();
                }}
              />
            </div>
          ) : (
            <>
              <h1 className="type-hero">
                <span className="sr-only">Make pictures and videos just by typing</span>
                <span aria-hidden>
                  Make{" "}
                  <span key={front} className="swap">
                    {SHOTS[front].make}
                  </span>
                  <br />
                  just by typing
                </span>
              </h1>
              <p className="max-w-[400px] text-center text-[16px] text-muted text-balance">Describe it and watch it get planned and made. Try it before you sign up.</p>
            </>
          )}

          <div className="relative w-full max-w-[560px]">
            <div aria-hidden className="glow" data-busy={busy || undefined} />
            <BorderBeam active={!still} colorVariant="colorful" theme="dark" className="rounded-[20px]">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void make();
                }}
                aria-busy={busy}
                className="composer-card flex flex-col gap-2 p-2.5"
              >
                <label htmlFor="try" className="sr-only">
                  Describe a picture or video
                </label>
                <textarea
                  id="try"
                  ref={box}
                  rows={piece ? 2 : 3}
                  value={text}
                  maxLength={FREE_PROMPT_MAX}
                  placeholder="A UGC video of a pen on a messy desk"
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
                    className="lit aria-disabled:opacity-35"
                    disabled={!prompt || !info || (ready && signedIn && info.left <= 0)}
                  >
                    {action}
                  </Button>
                </div>
              </form>
            </BorderBeam>
            {error ? (
              <p role="alert" className="relative mt-3 px-2 text-center text-[14px] text-danger">
                {error}
              </p>
            ) : (
              <p className="relative mt-3 min-h-[20px] px-2 text-center text-[14px] text-muted">{note}</p>
            )}
          </div>

          {!piece && <Gallery shots={SHOTS} front={front} onFront={setPointed} onUse={use} />}
          {!piece && !still && (
            <button type="button" onClick={() => setPaused((p) => !p)} className="press relative inline-flex min-h-11 items-center px-3 text-[13px] text-muted hover:text-fg">
              {paused ? "Play the slideshow" : "Pause the slideshow"}
            </button>
          )}
        </div>

        <section aria-labelledby="after" className="mx-auto w-full max-w-[960px] px-4 pt-16 pb-24 sm:px-8">
          <h2 id="after" className="type-title">
            With a login, you get the whole agent
          </h2>
          <dl className="mt-6 grid gap-3 md:grid-cols-3">
            {STEPS.map(([name, line]) => (
              <div key={name} className="card">
                <dt className="font-medium">{name}</dt>
                <dd className="text-[14px] leading-6 text-muted">{line}</dd>
              </div>
            ))}
          </dl>
          {info?.demoChat && <p className="mt-4 text-[14px] text-muted">The chat is in demo mode today: it replays example runs. The free pictures above are really made.</p>}
          <Link to="/demo?tour=1" className={`${headerLink} mt-4`}>
            See an example chat, explained
          </Link>
        </section>
      </main>

      <Modal open={popup} onClose={() => setPopup(false)} title={popupTitle} className="stage-popup">
        {waiting && piece?.locked && (
          <div aria-hidden className="relative flex h-52 items-end overflow-hidden p-5">
            {piece.locked.preview && <img src={piece.locked.preview} alt="" className="frame-blur" />}
            <div className="absolute inset-0 bg-linear-to-t from-black/75 to-black/10" />
            <p className="relative line-clamp-2 text-[20px] leading-6 font-medium text-white wrap-anywhere">{piece.plan?.title}</p>
          </div>
        )}
        <div className="flex flex-col gap-5 p-5">
          <div className="flex flex-col gap-1 text-center">
            <p aria-hidden className="type-title">
              {popupTitle}
            </p>
            <p className="text-[14px] text-muted text-balance">
              {waiting ? "Sign in free to see it in full, change it and save it." : `A free login gives you ${FREE_A_DAY.login} pictures a day.`}
            </p>
          </div>
          <LoginForm
            accounts={accounts}
            google={info?.google ? "/try" : undefined}
            fold
            onLeave={() => !waiting && keep({ prompt, model, to: "/try", go: true })}
            start="new"
            autoFocus={hasMouse()}
            then={waiting ? " and see it" : ""} onDone={() => void signedInNow()} />
          <Button tone="plain" onClick={() => setPopup(false)}>
            Not now
          </Button>
        </div>
      </Modal>
    </div>
  );
}
