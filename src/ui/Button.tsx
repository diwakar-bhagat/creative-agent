import { forwardRef, type ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "primary" | "quiet" | "plain" };

const tones = {
  primary: "bg-accent text-white hover:brightness-110 disabled:opacity-40",
  quiet: "border border-rule text-fg hover:bg-surface disabled:opacity-40",
  plain: "text-muted hover:text-fg disabled:opacity-40",
};

/** Presses down a little so it feels heard. At least 44px tall on touch screens. */
export const Button = forwardRef<HTMLButtonElement, Props>(function Button({ tone = "quiet", className = "", ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={`press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[8px] px-3 text-[14px] font-medium sm:min-h-9 ${tones[tone]} ${className}`}
      {...rest}
    />
  );
});
