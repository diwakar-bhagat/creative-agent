import type { Shot } from "./shots";

/**
 * Pictures around the box on a wide screen, a row to swipe on a narrow one. Point at one: it
 * straightens and comes forward, the rest dim, and the light takes its colours.
 */
export function Gallery({ shots, front, onFront, onUse }: { shots: Shot[]; front: number | null; onFront: (i: number | null) => void; onUse: (s: Shot) => void }) {
  return (
    <ul className="shots" aria-label="Pictures made here" onPointerLeave={() => onFront(null)}>
      {shots.map((s, i) => (
        <li key={s.file} data-spot={i} data-front={i === front || undefined}>
          <button type="button" aria-label={`Use this: ${s.name}`} onPointerEnter={(e) => e.pointerType === "mouse" && onFront(i)} onFocus={() => onFront(i)} onBlur={() => onFront(null)} onClick={() => onUse(s)}>
            <img src={`/made/${s.file}.jpg`} alt="" width={560} height={420} draggable={false} />
            <span aria-hidden className="shot-name">
              {s.name}
              <span>Use this</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
