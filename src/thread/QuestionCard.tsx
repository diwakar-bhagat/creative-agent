import { useRef, useState } from "react";
import type { AgentAnswer, ThreadItem } from "../shared/types";
import { Button } from "../ui/Button";

type Item = Extract<ThreadItem, { kind: "question" }>;
type OnAnswer = (item: Item, answer: AgentAnswer, idempotencyKey: string) => Promise<void>;

/** The agent's question as tap targets. One idempotency key per card, reused on retry. */
export function QuestionCard({ item, onAnswer }: { item: Item; onAnswer: OnAnswer }) {
  const key = useRef(crypto.randomUUID());
  const sending = useRef(false);
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [state, setState] = useState<"idle" | "sending" | "failed">("idle");
  const [answered, setAnswered] = useState<string | null>(null);

  if (answered !== null || item.state === "answered") {
    return (
      <p data-kind="question" className="font-mono text-[13px] text-muted">
        {answered !== null ? `Answered: ${answered}` : "Answered"}
      </p>
    );
  }

  const complete = item.questions.every((q) => (picked[q.id]?.length ?? 0) > 0 || (typed[q.id] ?? "").trim());

  function toggle(qid: string, oid: string, multiple: boolean) {
    setPicked((p) => {
      const cur = p[qid] ?? [];
      const next = multiple ? (cur.includes(oid) ? cur.filter((x) => x !== oid) : [...cur, oid]) : [oid];
      return { ...p, [qid]: next };
    });
  }

  async function submit() {
    if (!complete || sending.current) return;
    sending.current = true;
    setState("sending");
    const answer: AgentAnswer = {
      kind: "answers",
      answers: item.questions.map((q) => {
        const t = (typed[q.id] ?? "").trim();
        return { question_id: q.id, selected_option_ids: picked[q.id] ?? [], ...(t ? { text: t } : {}) };
      }),
    };
    try {
      await onAnswer(item, answer, key.current);
      const labels = item.questions.flatMap((q) => [
        ...q.options.filter((o) => picked[q.id]?.includes(o.id)).map((o) => o.label),
        ...((typed[q.id] ?? "").trim() ? [typed[q.id].trim()] : []),
      ]);
      setAnswered(labels.join(", "));
    } catch {
      setState("failed");
    } finally {
      sending.current = false;
    }
  }

  return (
    <section data-kind="question" className="enter flex max-w-[640px] flex-col gap-4 rounded-[14px] border border-rule px-4 py-3.5">
      {item.prompt && <p className="font-mono text-[13px] text-muted">{item.prompt}</p>}
      {item.questions.map((q) => (
        <fieldset key={q.id} className="flex flex-col gap-2">
          <legend className="mb-2">{q.text}</legend>
          <div role={q.multiple ? "group" : "radiogroup"} aria-label={q.text} className="flex flex-wrap gap-2">
            {q.options.map((o) => {
              const on = picked[q.id]?.includes(o.id) ?? false;
              return (
                <button
                  key={o.id}
                  type="button"
                  role={q.multiple ? "checkbox" : "radio"}
                  aria-checked={on}
                  title={o.description}
                  onClick={() => toggle(q.id, o.id, q.multiple)}
                  className={`press min-h-11 rounded-full border px-3.5 text-[14px] sm:min-h-9 ${on ? "border-fg bg-fg text-bg" : "border-rule hover:bg-surface"}`}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
          {q.allow_text && (
            <>
              <label htmlFor={`${item.id}-${q.id}-text`} className="sr-only">
                Or describe it
              </label>
              <input
                id={`${item.id}-${q.id}-text`}
                value={typed[q.id] ?? ""}
                onChange={(e) => setTyped((t) => ({ ...t, [q.id]: e.target.value }))}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void submit())}
                placeholder="Or describe it"
                maxLength={500}
                className="min-h-11 rounded-[8px] border border-rule bg-transparent px-3 text-[16px] outline-none placeholder:text-muted focus:border-muted sm:min-h-9 sm:text-[14px]"
              />
            </>
          )}
        </fieldset>
      ))}
      <div className="flex items-center gap-3">
        <Button tone="primary" disabled={!complete || state === "sending"} onClick={() => void submit()} aria-label="Send answer">
          {state === "sending" ? "Sending…" : "Send"}
        </Button>
        {state === "failed" && <p className="text-[14px] text-muted">That didn't go through. Send it again.</p>}
      </div>
    </section>
  );
}
