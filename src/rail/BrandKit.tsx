import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { saveBrand, useBrand } from "../chat/brand";
import { Button } from "../ui/Button";

const field = "w-full rounded-[10px] border border-rule bg-transparent px-2.5 py-2 text-[14px] leading-6 outline-none focus-visible:border-muted";
const MAX_RULES = 5;

/** The rail's brand kit row and its panel. Kept in this browser; added to Guided messages and Pollo prompts. */
export function BrandKitButton() {
  const kit = useBrand();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [rules, setRules] = useState("");
  const [avoid, setAvoid] = useState("");

  function onOpenChange(o: boolean) {
    if (o) {
      setName(kit?.name ?? "");
      setRules((kit?.rules ?? []).join("\n"));
      setAvoid((kit?.avoid ?? []).join(", "));
    }
    setOpen(o);
  }

  function save() {
    const k = {
      name: name.trim(),
      rules: rules.split("\n").map((r) => r.trim()).filter(Boolean).slice(0, MAX_RULES),
      avoid: avoid.split(",").map((w) => w.trim()).filter(Boolean),
    };
    saveBrand(k.name || k.rules.length || k.avoid.length ? k : null);
    setOpen(false);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>
        <button type="button" data-tour="brand" className="min-h-11 max-w-full self-start truncate text-left leading-[44px] hover:text-fg sm:min-h-0 sm:leading-normal">
          {kit?.name ? `Brand kit · ${kit.name}` : "Brand kit"}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fade-in fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content className="enter fixed top-1/2 left-1/2 z-50 flex w-[min(440px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-[14px] border border-rule bg-bg p-5 outline-none">
          <Dialog.Title className="font-medium">Brand kit</Dialog.Title>
          <Dialog.Description className="text-[14px] text-muted">
            Added to Guided messages and Pollo prompts. Kept in this browser.
          </Dialog.Description>
          <label className="flex flex-col gap-1.5">
            <span className="type-label">Brand name</span>
            <input aria-label="Brand name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={field} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="type-label">Keep (one per line, {MAX_RULES} at most)</span>
            <textarea
              aria-label="Keep (one per line)"
              value={rules}
              rows={3}
              maxLength={400}
              onChange={(e) => setRules(e.target.value)}
              className={`${field} resize-y`}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="type-label">Avoid (comma-separated)</span>
            <input aria-label="Avoid (comma-separated)" value={avoid} maxLength={200} onChange={(e) => setAvoid(e.target.value)} className={field} />
          </label>
          <div className="flex items-center gap-2">
            {kit && (
              <Button
                tone="plain"
                onClick={() => {
                  saveBrand(null);
                  setOpen(false);
                }}
              >
                Clear
              </Button>
            )}
            <span className="ml-auto flex gap-2">
              <Dialog.Close asChild>
                <Button tone="plain">Cancel</Button>
              </Dialog.Close>
              <Button tone="primary" onClick={save}>
                Save
              </Button>
            </span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
