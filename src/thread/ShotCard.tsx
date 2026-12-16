import { useRef, useState } from "react";
import { MAX_PROMPT, POLLO_MODELS, modelsFor, priceShots, type PolloModelId, type PolloShot } from "../shared/pollo-models";
import type { ThreadItem } from "../shared/types";
import type { TakeLayout } from "../chat/usePolloRuns";
import { withBrand } from "../chat/brand";
import { Button } from "../ui/Button";
import { Segmented } from "../ui/Segmented";

type Item = Extract<ThreadItem, { kind: "shot" }>;
type Engine = "fal" | "pollo";

type Props = {
  item: Item;
  onRunFal: (item: Item) => Promise<void>;
  onRunPollo: (item: Item, shots: PolloShot[], layout: TakeLayout[]) => Promise<void>;
  onCancel: (item: Item) => Promise<void>;
  /** This shot was sent to Pollo (its fal approval reads as rejected). */
  pollo?: boolean;
  /** The brand kit's line, added to each Pollo prompt unless turned off for this card. */
  brand?: string;
};

/** Must match SAFETY_CAP_USD on the server, which checks again. */
const CAP_USD = 0.25;
/** Must match MAX_SHOTS in api/_routes/pollo/runs.ts. */
const MAX_SHOTS = 4;
const TAKES = [
  { value: "1" as const, label: "1" },
  { value: "2" as const, label: "2" },
  { value: "3" as const, label: "3" },
];
const ENGINES = [
  { value: "fal" as const, label: "fal" },
  { value: "pollo" as const, label: "Pollo" },
];

const money = (n: number) => `$${n.toFixed(2)}`;
const KIND_LABEL = { image: "Image", video: "Video", other: "Other" } as const;

type Draft = { prompt: string; modelId?: PolloModelId; aspect?: string; takes: number };

function initialDrafts(item: Item): Draft[] {
  return item.steps.map((s) => {
    const modelId = s.kind === "other" ? undefined : modelsFor(s.kind)[0];
    return { prompt: s.prompt.slice(0, MAX_PROMPT), modelId, aspect: modelId ? POLLO_MODELS[modelId].aspects[0] : undefined, takes: 1 };
  });
}

const field =
  "rounded-[10px] border border-rule bg-transparent px-2.5 text-[14px] outline-none focus-visible:border-muted";

/** The plan fal wrote, its price, and where to make it. Nothing is spent until Run. */
export function ShotCard({ item, onRunFal, onRunPollo, onCancel, pollo = false, brand = "" }: Props) {
  const [useBrandLine, setUseBrandLine] = useState(true);
  const [engine, setEngine] = useState<Engine>("fal");
  const [drafts, setDrafts] = useState<Draft[]>(() => initialDrafts(item));
  const [done, setDone] = useState<"fal" | "pollo" | "cancel" | null>(null);
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);

  // Sent to Pollo closes the card for good, even if turning down fal's plan didn't go through.
  if (done || item.state !== "pending" || pollo) {
    const where =
      done === "fal" || (!done && !pollo && item.state === "approved")
        ? "Sent to fal"
        : done === "pollo" || (!done && pollo)
          ? "Sent to Pollo"
          : "Cancelled";
    return (
      <p data-kind="shot" className="type-label">
        {item.title ? `${item.title} · ` : ""}
        {where}
      </p>
    );
  }

  const blocked = item.steps.find((s) => s.kind === "other");
  // Each take is the same shot sent again; the layout says which step and take each one is.
  const shots: PolloShot[] = [];
  const layout: TakeLayout[] = [];
  drafts.forEach((d, step) => {
    if (!d.modelId || !d.aspect) return;
    const of = POLLO_MODELS[d.modelId].kind === "image" ? d.takes : 1;
    for (let take = 0; take < of; take++) {
      const prompt = d.prompt.trim();
      shots.push({ modelId: d.modelId, prompt: useBrandLine && prompt ? withBrand(prompt, brand, MAX_PROMPT) : prompt, aspect: d.aspect });
      layout.push({ step, take, of });
    }
  });
  const extra = shots.length > drafts.length;
  const count = extra ? `${shots.length} ${drafts.length === 1 ? "takes" : "shots"} · ` : "";
  const polloPrice = blocked ? 0 : priceShots(shots);
  const empty = drafts.some((d) => !d.prompt.trim());

  let reason: string | null = null;
  if (engine === "fal") {
    if (item.estimateUsd !== undefined && item.estimateUsd > CAP_USD) reason = "Over the $0.25 limit for this demo";
  } else if (blocked) reason = `Pollo can't make the ${blocked.label} step`;
  else if (shots.length > MAX_SHOTS) reason = "4 shots a card at most";
  else if (polloPrice > CAP_USD) reason = "Over the $0.25 limit for this demo";
  else if (empty) reason = "Every step needs a prompt";

  const price =
    engine === "fal"
      ? item.estimateUsd !== undefined
        ? `About ${money(item.estimateUsd)} on fal`
        : "fal prices it when it runs"
      : null;

  async function act(kind: "fal" | "pollo" | "cancel") {
    if (sending.current) return;
    sending.current = true;
    setFailed(false);
    try {
      if (kind === "fal") await onRunFal(item);
      else if (kind === "pollo") await onRunPollo(item, shots, layout);
      else await onCancel(item);
      setDone(kind);
    } catch {
      setFailed(true);
    } finally {
      sending.current = false;
    }
  }

  const patch = (i: number, p: Partial<Draft>) => setDrafts((ds) => ds.map((d, j) => (j === i ? { ...d, ...p } : d)));

  return (
    <section data-kind="shot" aria-label={item.title ?? "Shot"} className="enter flex max-w-[640px] flex-col gap-3 rounded-[14px] border border-rule px-4 py-3.5">
      <h3 className="type-label [overflow-wrap:anywhere]">{item.title ?? "Shot"}</h3>
      <ol className="flex flex-col gap-3">
        {item.steps.map((s, i) => {
          const d = drafts[i];
          return (
            <li key={s.id} className="flex min-w-0 flex-col gap-1.5">
              <p className="flex min-w-0 items-baseline justify-between gap-3">
                <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{s.label}</span>
                <span className="type-label shrink-0">{KIND_LABEL[s.kind]}</span>
              </p>
              {engine === "fal" || !d.modelId ? (
                <p className="line-clamp-4 text-muted [overflow-wrap:anywhere]">{s.prompt}</p>
              ) : (
                <>
                  <textarea
                    aria-label={`Prompt for ${s.label}`}
                    value={d.prompt}
                    maxLength={MAX_PROMPT}
                    rows={3}
                    onChange={(e) => patch(i, { prompt: e.target.value })}
                    className={`${field} max-h-[40vh] resize-y py-2 leading-6`}
                  />
                  <div className="flex flex-wrap gap-2">
                    <select
                      aria-label={`Model for ${s.label}`}
                      value={d.modelId}
                      onChange={(e) => {
                        const modelId = e.target.value as PolloModelId;
                        const aspects = POLLO_MODELS[modelId].aspects;
                        patch(i, { modelId, aspect: d.aspect && aspects.includes(d.aspect) ? d.aspect : aspects[0] });
                      }}
                      className={`${field} min-h-11 sm:min-h-9`}
                    >
                      {modelsFor(s.kind as "image" | "video").map((id) => (
                        <option key={id} value={id}>
                          {POLLO_MODELS[id].label} · {money(POLLO_MODELS[id].priceUsd)}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={`Aspect for ${s.label}`}
                      value={d.aspect}
                      onChange={(e) => patch(i, { aspect: e.target.value })}
                      className={`${field} min-h-11 font-mono tabular-nums sm:min-h-9`}
                    >
                      {POLLO_MODELS[d.modelId].aspects.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                    {POLLO_MODELS[d.modelId].kind === "image" && (
                      <span className="flex items-center gap-2">
                        <span aria-hidden className="type-label">
                          Takes
                        </span>
                        <Segmented
                          label={`Takes for ${s.label}`}
                          options={TAKES}
                          value={String(d.takes) as "1" | "2" | "3"}
                          onChange={(v) => patch(i, { takes: Number(v) })}
                        />
                      </span>
                    )}
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-rule pt-3">
        <Segmented label="Make it on" options={ENGINES} value={engine} onChange={setEngine} />
        {price && <span className="type-label tabular-nums">{price}</span>}
        {engine === "pollo" && brand && (
          <button
            type="button"
            role="switch"
            aria-checked={useBrandLine}
            aria-label="Brand kit on"
            title={brand}
            onClick={() => setUseBrandLine((v) => !v)}
            className={`press type-label min-h-11 rounded-full px-2 sm:min-h-8 ${useBrandLine ? "text-fg" : "line-through"}`}
          >
            Brand kit on
          </button>
        )}
        <span className="ml-auto flex items-center gap-2">
          <Button tone="plain" onClick={() => void act("cancel")}>
            Cancel
          </Button>
          <Button tone="primary" disabled={!!reason} onClick={() => void act(engine)}>
            {engine === "fal"
              ? "Run on fal"
              : blocked
                ? "Run on Pollo"
                : `Run on Pollo · ${count}${money(polloPrice)}`}
          </Button>
        </span>
      </div>
      {(reason || failed) && (
        <p role="status" className="text-[14px] text-muted">
          {failed ? "That didn't go through. Try again." : reason}
        </p>
      )}
    </section>
  );
}
