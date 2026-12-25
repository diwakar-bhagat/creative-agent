import { Button } from "../ui/Button";
import type { Kept, Locked } from "./kept";

export type Piece = { prompt: string; plan?: Pick<Locked, "title" | "video" | "steps">; locked?: Locked; url?: string };

/** What the frame holds, in words. A video request is honest about being one frame. */
export const whatItIs = (p: Piece | Kept | null) => ((p && "plan" in p ? p.plan?.video : (p as Kept | null)?.locked?.video) ? "opening frame" : "picture");

function Step({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <li className={`flex items-center gap-2.5 text-[15px] ${done ? "text-fg" : "text-muted"}`}>
      {done ? (
        <svg aria-hidden viewBox="0 0 16 16" className="tick size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.5 8.5l3 3 6-7" pathLength={1} />
        </svg>
      ) : (
        <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
          <span className="pulse size-1.5 rounded-full bg-fg" />
        </span>
      )}
      {children}
    </li>
  );
}

type Props = { piece: Piece; busy: boolean; opening: boolean; demoChat: boolean; onSee: () => void; onChat: () => void };

/** The visitor's own piece being made: their words, the plan, then the picture. Each tick is a step that really finished. */
export function Work({ piece, busy, opening, demoChat, onSee, onChat }: Props) {
  const { plan, locked, url, prompt } = piece;
  const it = whatItIs(piece);
  const finished = Boolean(locked || url);
  return (
    <section aria-label="Your picture" className="fade-in flex flex-col gap-5">
      <p className="max-w-[85%] self-end rounded-[18px] bg-surface px-4 py-2.5 text-[15px] wrap-anywhere">{prompt}</p>
      <div className="flex flex-col gap-3 px-1">
        {plan && <h2 className="type-title wrap-anywhere">{plan.title}</h2>}
        <ol aria-live="polite" className="flex flex-col gap-2">
          <Step done={Boolean(plan)}>{plan ? "Planned the shot" : "Planning the shot"}</Step>
          {plan && (
            <li>
              <ul className="flex flex-col gap-1 pl-[26px] text-[14px] text-muted">
                {plan.steps.map((s) => (
                  <li key={s} className="wrap-anywhere">
                    {s}
                  </li>
                ))}
              </ul>
            </li>
          )}
          {plan && (busy || finished) && <Step done={finished}>{finished ? `Made the ${it}` : `Making the ${it}`}</Step>}
        </ol>
      </div>
      {(busy || finished) && (
        <div className="frame" aria-busy={!finished || undefined}>
          {locked?.preview && <img src={locked.preview} alt="" className="frame-blur" />}
          {url && <img src={url} alt={prompt} width={1024} height={768} className={locked ? "frame-sharp" : "fade-in"} />}
          {locked && !url && (
            <div className="fade-in absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/45 px-6 text-center text-white">
              <p className="text-[16px] font-medium">Your {it} is ready</p>
              <button type="button" onClick={onSee} aria-disabled={opening || undefined} className="press lit min-h-11 rounded-full bg-white px-5 text-[15px] font-medium text-black">
                {opening ? "Opening…" : "See it"}
              </button>
            </div>
          )}
        </div>
      )}
      {url && (
        <div className="fade-in flex flex-col gap-3 px-1">
          <div className="flex flex-wrap gap-2">
            <Button tone="primary" className="lit" onClick={onChat}>
              Open it in a chat
            </Button>
            <a
              href={url}
              download={`picture.${url.slice(11, url.indexOf(";"))}`}
              className="press inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-[14px] font-medium hover:bg-rule sm:min-h-9"
            >
              Save picture
            </a>
          </div>
          <p className="text-[14px] text-muted">
            {demoChat ? "The chat is in demo mode: it shows how a change or a video runs, but makes nothing new yet." : "In a chat you can change it or turn it into a video. You see the price before anything runs."}
          </p>
        </div>
      )}
    </section>
  );
}
