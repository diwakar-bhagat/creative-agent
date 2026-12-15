# Phase 2b: takes, a new aspect, and the brand kit

Date: 2026-12-16. Part of [the product direction](2026-12-16-product-direction-design.md), Phase 2.
**Status: draft, waiting for the user's review.** Written while the user was away. Nothing in
it is built yet. Every call marked "my call" is open to change.

## Intent

A creative person rarely keeps the first try. After the shot card (Phase 2a), the next loop is:
see a few takes of the same shot, keep the one you like, make it again for another channel, and
never retype the brand's rules. This phase adds that loop on top of the card, without a canvas
and without spending more than the $0.25 a run allows.

## Who it is for (my call, carried from the product direction)

A small brand or social team making product images and short ad clips. If the user names
another audience, the refine actions below change first.

## What the person sees

- **Takes on the shot card (Pollo only).** For an image step on Pollo, a "Takes" control:
  1, 2 or 3. Each take is the same prompt sent as its own Pollo task. The price shows the
  total ("Run on Pollo · 3 takes · $0.20"). The server refuses anything over $0.25, as today.
  On fal the control is hidden: fal's agent decides how many images it makes.
- **Takes side by side.** Results of one step show in a row of up to 3, not stacked. Each take
  has "Keep" and its index ("Take 2 of 3"). Keeping one dims the others; nothing is deleted.
  Kept takes are what the rail counts as "made" and what "Use in next message" picks first.
- **New aspect from a result.** On a Pollo image result, a "New aspect" menu (1:1, 4:5, 9:16,
  16:9). It sends the same prompt and model with the new aspect as one Pollo task, under the
  same card, at the model's price. It uses one of the day's runs.
- **Brand kit.** A small panel from the rail: brand name, up to 5 short rules ("white
  background", "no people"), and words to avoid. Stored in this browser until login exists.
  When filled in, every Guided message and every Pollo prompt gets one line appended:
  "Brand: Acme. Keep: white background, no people. Avoid: neon." The card shows a quiet
  "Brand kit on" tag with a toggle to leave it out for one card.

## Rules

- Prices come from the server's model table; the browser only shows them. Takes multiply the
  step's price. The $0.25 cap and 5 runs a day stay as they are.
- A card with takes is still one run. "New aspect" is a new run.
- The brand line is plain text the person wrote, capped at 300 characters, never sent to fal
  in Auto mode without the person seeing the "Brand kit on" tag.
- Copy names the money and the count.

## Approaches considered

1. **Takes as repeated Pollo tasks** (picked, my call). Pollo has no "n images" option on these
   models, and separate tasks keep pricing exact. Cost: a few more status polls.
2. **Ask fal's agent for variations.** Rejected for now: we can't see how the live agent prices
   or groups extra images until a key with the Agent permission works. Revisit after the first
   live run.
3. **A side-by-side canvas.** Rejected: the product direction rules out a canvas in V1.

## Not in this phase

- Saved recipes (Skills), upscale, extend video: Phase 2c, after a live run shows what fal's
  agent already does on its own.
- Brand kit across devices: needs login (Phase 3).

## Questions for the user

1. Is the audience right (small brand or social team)? It decides "New aspect" coming first.
2. Is 3 takes the right ceiling? At today's prices 3 Nano Banana takes cost $0.20; 4 would pass
   the cap.
3. Should the brand line also go to fal in Auto mode, or only in Guided?

## Left to the builder

Component structure, the panel's exact layout, storage key names, fixture contents.
