/** A thin bar; indeterminate (a sliding segment) when the total is unknown. */
export function Progress({ value, label }: { value?: number; label: string }) {
  const known = typeof value === "number";
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={known ? 0 : undefined}
      aria-valuemax={known ? 100 : undefined}
      aria-valuenow={known ? value : undefined}
      className="relative h-[3px] w-full overflow-hidden rounded-full bg-rule"
    >
      {known ? (
        <div
          className="h-full origin-left rounded-full bg-accent transition-transform duration-300 ease-[var(--ease-out)]"
          style={{ transform: `scaleX(${Math.max(0.02, value! / 100)})` }}
        />
      ) : (
        <div className="indeterminate absolute inset-y-0 w-1/3 rounded-full bg-accent" />
      )}
    </div>
  );
}
