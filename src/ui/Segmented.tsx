import { useLayoutEffect, useRef } from "react";

export type Option<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  /** Names the group for screen readers. */
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
};

/** A small radio group with the transitions.dev sliding pill. Arrow keys move the choice. */
export function Segmented<T extends string>({ label, options, value, onChange, disabled, className = "" }: Props<T>) {
  const bar = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const first = useRef(true);

  useLayoutEffect(() => {
    const move = (animate: boolean) => {
      const tab = bar.current?.querySelector<HTMLElement>('[aria-checked="true"]');
      const p = pill.current;
      if (!tab || !p) return;
      if (!animate) {
        const prev = p.style.transition;
        p.style.transition = "none";
        p.style.transform = `translateX(${tab.offsetLeft}px)`;
        p.style.width = `${tab.offsetWidth}px`;
        void p.offsetWidth;
        p.style.transition = prev;
      } else {
        p.style.transform = `translateX(${tab.offsetLeft}px)`;
        p.style.width = `${tab.offsetWidth}px`;
      }
    };
    move(!first.current);
    first.current = false;
    const onResize = () => move(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [value]);

  function onKeyDown(e: React.KeyboardEvent) {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step || disabled) return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === value);
    const next = options[(i + step + options.length) % options.length];
    onChange(next.value);
    requestAnimationFrame(() => bar.current?.querySelector<HTMLElement>(`[data-value="${next.value}"]`)?.focus());
  }

  return (
    // oxlint-disable-next-line jsx-a11y/interactive-supports-focus -- focus belongs on the chosen option, not the group
    <div ref={bar} role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} className={`t-tabs shrink-0 ${className}`} onKeyDown={onKeyDown}>
      <span ref={pill} className="t-tabs-pill" aria-hidden="true" />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          data-value={o.value}
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className="t-tab text-[14px] disabled:cursor-default"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
