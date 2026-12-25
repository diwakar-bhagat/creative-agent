import type { ReactNode } from "react";
import { SendIcon } from "../ui/SendIcon";

const thumb = "size-9 shrink-0 rounded-lg object-cover";

/** Still pictures of the chat's own parts, with the words people see there. */
const STEPS: { name: string; line: string; show: ReactNode }[] = [
  {
    name: "Describe",
    line: "Say what you want in plain words. Add a photo if you have one.",
    show: (
      <div className="flex flex-col gap-4 rounded-[18px] bg-surface p-3 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]">
        <div className="flex items-center gap-3">
          <img src="/made/pen.jpg" alt="" className={thumb} />
          <span>Make the light warmer</span>
        </div>
        <span className="flex size-8 items-center justify-center self-end rounded-full bg-accent text-on-accent">
          <SendIcon />
        </span>
      </div>
    ),
  },
  {
    name: "Check",
    line: "In Guided, the agent shows its plan and the price, then waits for you.",
    show: (
      <div className="flex flex-col gap-2.5">
        {["Keep the pen and the paper", "Change the light to early morning", "Make one picture"].map((s, i) => (
          <span key={s} className="flex gap-3">
            <span className="w-3 text-muted tabular-nums">{i + 1}</span>
            {s}
          </span>
        ))}
        <span className="mt-2 self-start rounded-full bg-accent px-3.5 py-1.5 font-medium text-on-accent">Run on fal</span>
      </div>
    ),
  },
  {
    name: "Keep",
    line: "Chats are saved to your login in this browser. Reopen one and carry on.",
    show: (
      <div className="flex flex-col gap-3">
        {[
          ["pen", "Pen review"],
          ["perfume", "Perfume ad"],
          ["rickshaw", "Film still"],
        ].map(([file, title]) => (
          <span key={file} className="flex items-center gap-3">
            <img src={`/made/${file}.jpg`} alt="" className={thumb} />
            {title}
          </span>
        ))}
      </div>
    ),
  },
];

export function Steps() {
  return (
    <ul className="mt-6 grid gap-3 md:grid-cols-3">
      {STEPS.map((s) => (
        <li key={s.name} className="step">
          <div aria-hidden className="step-show">
            {s.show}
          </div>
          <div className="px-3 pt-4 pb-3">
            <h3 className="text-[15px] font-medium">{s.name}</h3>
            <p className="text-[14px] leading-6 text-muted">{s.line}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
