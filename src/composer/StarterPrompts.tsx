export type Starter = { text: string; needsPhoto: boolean; tag: "Image" | "Video" };

export const STARTERS: Starter[] = [
  { text: "A product photo of a ceramic coffee cup on a linen table, morning light", needsPhoto: false, tag: "Image" },
  { text: "A 5-second video of rain running down a tram window at night", needsPhoto: false, tag: "Video" },
  { text: "Turn my photo into a watercolour painting", needsPhoto: true, tag: "Image" },
  { text: "Animate my photo with a slow camera push-in", needsPhoto: true, tag: "Video" },
];

/** Four ways to start, on an empty chat. A tap fills the composer; it never sends. */
export function StarterPrompts({ onPick }: { onPick: (s: Starter) => void }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {STARTERS.map((s) => (
        <li key={s.text}>
          <button
            type="button"
            onClick={() => onPick(s)}
            className="press flex min-h-11 w-full flex-col items-start gap-1 rounded-[10px] border border-rule px-3.5 py-3 text-left hover:bg-surface"
          >
            <span className="font-mono text-[12px] text-muted">
              {s.tag}
              {s.needsPhoto ? " · uses your photo" : ""}
            </span>
            <span className="text-[14px] leading-snug">{s.text}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
