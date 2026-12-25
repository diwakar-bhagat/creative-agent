import { Button } from "../ui/Button";
import type { Kept, Locked } from "./kept";
import { useVersions } from "./versions";

export type Piece = { prompt: string; plan?: Pick<Locked, "title" | "video" | "steps">; locked?: Locked; url?: string; /** Sealed copy the next moves draw from. */ ref?: string };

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

type Props = {
  piece: Piece;
  busy: boolean;
  opening: boolean;
  demoChat: boolean;
  /** Free pictures left today. */
  left: number;
  onLeft: (left: number) => void;
  onSee: () => void;
  onChat: (url: string) => void;
};

/** The visitor's own piece being made: their words, the plan, the picture, then what to do with it. Each tick is a step that really finished. */
export function Work({ piece, busy, opening, demoChat, left, onLeft, onSee, onChat }: Props) {
  const { plan, locked, url, prompt } = piece;
  const it = whatItIs(piece);
  const finished = Boolean(locked || url);
  const { list, shown, making, error, run, pick } = useVersions(url, piece.ref, onLeft);
  const changing = making.length === 1;
  const working = making.length > 0;
  const canMove = Boolean(shown?.ref) && left > 0;
  const now = shown?.url ?? url;
  return (
    <section aria-label="Your picture" className="fade-in flex flex-col gap-5">
      <p className="max-w-[85%] self-end rounded-[18px] bg-surface px-4 py-2.5 text-[15px] wrap-anywhere">{prompt}</p>
      <div className="flex flex-col gap-3 px-1">
        {plan && <h2 className="type-title wrap-anywhere">{plan.title}</h2>}
        <ol aria-live="polite" className="flex flex-col gap-2">
          <Step done={Boolean(plan)}>{plan ? "Planned the shot" : "Planning the shot"}</Step>
          {plan && !url && (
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
        <div className="frame" aria-busy={!finished || changing || undefined}>
          {locked?.preview && <img src={locked.preview} alt="" className="frame-blur" />}
          {list.map(
            (v) =>
              v.url && (
                <img
                  key={v.id}
                  src={v.url}
                  alt={v.id === 0 ? prompt : `${prompt}, ${v.label.toLowerCase()}`}
                  aria-hidden={v.id !== shown?.id || undefined}
                  width={1024}
                  height={768}
                  data-on={v.id === shown?.id || undefined}
                  className={`version ${v.id === 0 && !locked ? "fade-in" : "frame-sharp"}`}
                />
              ),
          )}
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
      {now && (
        <div className="fade-in flex flex-col gap-5 px-1">
          {list.length > 1 && (
            <ul aria-label="Versions" className="grid grid-cols-4 gap-2 sm:flex sm:flex-wrap">
              {list.map((v) => (
                <li key={v.id} className="enter sm:w-[84px]">
                  <button
                    type="button"
                    disabled={!v.url}
                    aria-pressed={v.id === shown?.id}
                    aria-label={v.url ? `Show ${v.label.toLowerCase()}` : `Making ${v.label.toLowerCase()}`}
                    onClick={() => pick(v.id)}
                    className="press thumb"
                  >
                    {v.url ? <img src={v.url} alt="" className="fade-in" /> : <span aria-hidden className="pulse size-1.5 rounded-full bg-fg" />}
                  </button>
                  <span aria-hidden className={`mt-1 block text-center text-[12px] ${v.id === shown?.id ? "text-fg" : "text-muted"}`}>
                    {v.label}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {canMove && (
            <div className="flex flex-col gap-2.5">
              <h3 className="text-[15px] font-medium">Try it another way</h3>
              <div className="flex flex-wrap gap-2">
                <Button className="lit aria-disabled:opacity-40" aria-disabled={working || undefined} onClick={() => run(["night"])}>
                  Make it night
                </Button>
                <Button className="lit aria-disabled:opacity-40" aria-disabled={working || undefined} onClick={() => run(["closer"])}>
                  Move closer
                </Button>
                {left >= 3 ? (
                  <Button className="lit aria-disabled:opacity-40" aria-disabled={working || undefined} onClick={() => run(["angle", "setting", "light"])}>
                    Three more like this
                  </Button>
                ) : (
                  <Button className="lit aria-disabled:opacity-40" aria-disabled={working || undefined} onClick={() => run(["angle"])}>
                    Change the angle
                  </Button>
                )}
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="text-[14px] text-danger">
              {error}
            </p>
          )}
          <p role="status" className="sr-only">
            {working ? `Making ${making.map((v) => v.label.toLowerCase()).join(", ")}` : list.length > 1 ? "Done" : ""}
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[14px]">
            <a href={now} download={`picture.${now.slice(11, now.indexOf(";"))}`} className="press inline-flex min-h-11 items-center font-medium text-fg underline decoration-rule underline-offset-4 hover:decoration-fg sm:min-h-9">
              Save picture
            </a>
            <button type="button" onClick={() => onChat(now)} className="press inline-flex min-h-11 items-center text-muted hover:text-fg sm:min-h-9">
              {demoChat ? "See how the chat makes a video (demo)" : "Turn it into a video in a chat"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
