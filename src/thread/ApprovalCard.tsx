import { useRef, useState } from "react";
import type { AgentAnswer, ThreadItem } from "../shared/types";
import { Button } from "../ui/Button";

type Item = Extract<ThreadItem, { kind: "approval" }>;
type OnAnswer = (item: Item, answer: AgentAnswer, idempotencyKey: string) => Promise<void>;

/** Approve or reject what the agent proposes. One key per card. */
export function ApprovalCard({ item, onAnswer }: { item: Item; onAnswer: OnAnswer }) {
  const key = useRef(crypto.randomUUID());
  const sending = useRef(false);
  const [done, setDone] = useState<"approve" | "reject" | null>(null);
  const [failed, setFailed] = useState(false);

  if (done || item.state === "answered") {
    return (
      <p data-kind="approval" className="font-mono text-[13px] text-muted">
        {done === "approve" ? "Approved" : done === "reject" ? "Rejected" : "Answered"}
      </p>
    );
  }

  async function decide(decision: "approve" | "reject") {
    if (sending.current) return;
    sending.current = true;
    setFailed(false);
    try {
      await onAnswer(item, { kind: "approval", decision }, key.current);
      setDone(decision);
    } catch {
      setFailed(true);
    } finally {
      sending.current = false;
    }
  }

  return (
    <section data-kind="approval" className="enter flex max-w-[640px] flex-col gap-3 rounded-[14px] border border-rule px-4 py-3.5">
      <p>{item.summary}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button tone="primary" onClick={() => void decide("approve")}>
          Approve
        </Button>
        <Button onClick={() => void decide("reject")}>Reject</Button>
        {failed && <p className="text-[14px] text-muted">That didn't go through. Try again.</p>}
      </div>
    </section>
  );
}
