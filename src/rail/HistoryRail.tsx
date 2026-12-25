import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { groupByDay, listChats } from "../chat/history";
import { BrandKitButton } from "./BrandKit";
import { PageHeader } from "../ui/PageHeader";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Props = {
  activeId?: string;
  mode?: "live" | "mock";
  onNavigate?: () => void;
  /** Who is signed in. */
  login?: string;
  /** Free pictures are switched on. */
  free?: boolean;
  onTour?: () => void;
  onSignOut?: () => void;
};

const row = "min-h-11 self-start text-left leading-[44px] hover:text-fg sm:min-h-0 sm:leading-normal";

/** This browser's chats, newest first: each row its name, what it made and what it cost. */
export function HistoryRail({ activeId, mode, onNavigate, login, free, onTour, onSignOut }: Props) {
  const [chats, setChats] = useState(listChats);
  useEffect(() => {
    const refresh = () => setChats(listChats());
    window.addEventListener("ca-chats", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("ca-chats", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  const groups = groupByDay(chats, Date.now());

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-col gap-2 px-3 pt-1 pb-2">
        <PageHeader className="px-2" />
        <Link
          to="/"
          onClick={onNavigate}
          className="press flex min-h-11 items-center gap-2 rounded-[8px] border border-rule px-3 text-[14px] hover:bg-surface sm:min-h-9"
        >
          <svg aria-hidden width="12" height="12" viewBox="0 0 12 12">
            <path d="M6 1.5v9M1.5 6h9" stroke="currentColor" strokeWidth="1.4" />
          </svg>
          New chat
        </Link>
      </div>
      <nav aria-label="Chats" data-tour="chats" className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {groups.length === 0 ? (
          <p className="px-2 pt-3 text-[13px] text-muted">Your chats in this browser show up here.</p>
        ) : (
          groups.map((g) => (
            <section key={g.label} className="pt-4">
              <h2 className="px-2 pb-1 type-label">{g.label}</h2>
              <ul className="flex flex-col">
                {g.items.map((c) => (
                  <li key={c.id}>
                    <Link
                      to={`/c/${c.id}`}
                      onClick={onNavigate}
                      aria-current={c.id === activeId ? "page" : undefined}
                      className="group flex min-h-11 items-center gap-3 rounded-[10px] px-2 py-1.5 text-[14px] text-muted hover:bg-surface hover:text-fg aria-[current=page]:bg-surface aria-[current=page]:text-fg"
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span dir="auto" title={c.title} className="truncate">
                          {c.title}
                        </span>
                        {c.summary && <span className="type-label truncate">{c.summary}</span>}
                      </span>
                      {c.activeResponseId && <span aria-label="running" className="pulse size-1.5 shrink-0 rounded-full bg-fg" />}
                      {typeof c.spentUsd === "number" && <span className="type-label shrink-0">{usd.format(c.spentUsd)}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </nav>
      <div className="flex flex-col gap-1 border-t border-rule px-5 py-3 type-label">
        {mode === "mock" && <span data-tour="mock">Mock mode: replays examples, makes nothing new</span>}
        <BrandKitButton />
        {free && (
          <Link to="/try" onClick={onNavigate} className={row}>
            Free pictures
          </Link>
        )}
        <Link to="/demo" onClick={onNavigate} className="min-h-11 self-start leading-[44px] hover:text-fg sm:min-h-0 sm:leading-normal">
          Example chat
        </Link>
        {onTour && (
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              onTour();
            }}
            className={row}
          >
            Take the tour
          </button>
        )}
        {onSignOut && (
          <span className="flex min-w-0 items-center justify-between gap-3">
            <span title={login} className="min-w-0 truncate">
              {login}
            </span>
            <button type="button" onClick={onSignOut} className={`${row} shrink-0`}>
              Sign out
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
