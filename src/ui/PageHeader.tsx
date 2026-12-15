import type { ReactNode } from "react";
import { Link } from "react-router-dom";

/** The wordmark and one optional action, the same on every page. */
export function PageHeader({ action, className = "" }: { action?: ReactNode; className?: string }) {
  return (
    <header className={`flex min-h-14 items-center justify-between gap-3 ${className}`}>
      <Link to="/" className="press inline-flex min-h-11 items-center text-[15px] font-medium tracking-[-0.01em]">
        Creative agent
      </Link>
      {action}
    </header>
  );
}

/** A quiet text link for a header's action. */
export const headerLink = "inline-flex min-h-11 items-center text-[14px] text-muted underline-offset-2 hover:text-fg hover:underline";
