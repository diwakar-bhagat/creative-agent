import { forwardRef, type ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "primary" | "quiet" | "plain" };

const tones = {
  primary: "bg-accent text-on-accent hover:opacity-90 disabled:opacity-35",
  quiet: "bg-surface text-fg hover:bg-rule disabled:opacity-40",
  plain: "text-muted hover:text-fg disabled:opacity-40",
};

/** Pill buttons. They press down a little so they feel heard; at least 44px tall on phones. */
export const Button = forwardRef<HTMLButtonElement, Props>(function Button({ tone = "quiet", className = "", ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={`press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-[14px] font-medium sm:min-h-9 ${tones[tone]} ${className}`}
      {...rest}
    />
  );
});
