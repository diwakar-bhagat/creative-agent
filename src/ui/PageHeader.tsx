import type { ReactNode } from "react";
import { Link } from "react-router-dom";

const REPO = "https://github.com/diwakar-bhagat/creative-agent";

/** The wordmark, the code on GitHub and one optional action, the same on every page. */
export function PageHeader({ action, className = "" }: { action?: ReactNode; className?: string }) {
  return (
    <header className={`flex min-h-14 items-center justify-between gap-3 ${className}`}>
      <Link to="/" className="press inline-flex min-h-11 items-center text-[15px] font-medium tracking-[-0.01em] whitespace-nowrap">
        Creative agent
      </Link>
      <div className="flex items-center gap-3 sm:gap-4">
        <a
          href={REPO}
          target="_blank"
          rel="noreferrer noopener"
          aria-label="View the code on GitHub"
          className="press inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-surface text-[14px] font-medium text-fg shadow-[inset_0_0_0_1px_var(--rule)] sm:min-h-9 sm:px-3.5"
        >
          <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden>
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
          <span className="hidden sm:inline">GitHub</span>
        </a>
        {action}
      </div>
    </header>
  );
}

/** A quiet text link for a header's action. */
export const headerLink = "inline-flex min-h-11 items-center whitespace-nowrap text-[14px] text-muted underline-offset-2 hover:text-fg hover:underline";
