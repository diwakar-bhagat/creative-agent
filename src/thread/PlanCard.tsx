import type { ThreadItem } from "../shared/types";

type Item = Extract<ThreadItem, { kind: "plan" }>;

export function PlanCard({ item }: { item: Item }) {
  return (
    <section data-kind="plan" className="rounded-[14px] border border-rule px-4 py-3">
      <h3 className="mb-1.5 font-mono text-[13px] text-muted">{item.title ?? "Plan"}</h3>
      <ol className="flex list-decimal flex-col gap-1 pl-5 marker:font-mono marker:text-[13px] marker:text-muted">
        {item.steps.map((s, i) => (
          <li key={i}>
            {s.text}
            {s.detail && <span className="text-muted"> — {s.detail}</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}
