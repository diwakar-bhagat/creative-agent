# Phase 2a: the shot card, with Pollo as a second engine

Date: 2026-12-16. Part of [the product direction](2026-12-16-product-direction-design.md), Phase 2.
Variations, refine in place, the brand kit and Skills follow in Phase 2b.

## Intent

Nothing is spent before the person has seen what will be made, on which model, for how much.
The person can make the shot on fal (the agent's own run) or on Pollo, the second engine they
asked for, at a price known before they press Run.

## Decisions already made

- fal's Agent stays the agent: it reads the request and plans the shot. Pollo has no agent API
  (Pollo Agent is web only), so Pollo is an engine the card can send a shot to, not a second agent.
- The user chose "second engine" over "design reference only" (2026-12-16).

## What the person sees

- **Auto / Guided switch** in the composer, Guided by default. Auto runs straight away, as today.
  Guided sends the message with fal's `reviewBeforeGenerating` override for that message only,
  so the agent stops after planning and asks for approval.
- **Shot card** in place of the plan and approval cards when a pending approval sits beside a
  plan in the same response. One row per step: what it makes (image or video), its prompt, its
  aspect. Below: an engine switch, **fal** or **Pollo**, the price, and Run and Cancel.
  - fal: the steps as fal wrote them, read-only. The price is fal's estimate when the snapshot
    carries one, else "fal prices it when it runs". Run approves; Cancel rejects.
  - Pollo: each step's prompt and aspect are editable, each step gets a Pollo model (images:
    Nano Banana 2 or GPT Image 2; video: Seedance 2.0 Fast, 4 s, 480p, no sound). The price is
    exact, from Pollo's price list. Run rejects fal's approval (fal spends nothing), then starts
    the Pollo tasks. Run is disabled with the reason when the total is over $0.25.
- **Pollo results** appear in the thread under the card, with "Pollo · model" as their label,
  building up like fal's live results. They stay in the browser (Pollo keeps files two weeks)
  and count in the chat's cost and summary in the rail.

## Rules

- `POLLO_API_KEY` is read only under `api/`. Pollo runs in mock mode whenever `FAL_MODE=mock`.
- The server, not the browser, prices a Pollo card from its own model table and refuses a card
  over $0.25 or a model that isn't in the table. One card uses one of the day's five runs.
  At today's prices a card holds up to three Pollo images, or one 4 s video; an image plus a
  video ($0.29) is over the cap.
- The status route only answers for a task this session started (a signed ticket per task).
- Copy is plain and names the money: "Run on Pollo · $0.13".

## Approaches considered

1. **fal plans, the card chooses the engine** (picked). One planner, one card, a real choice
   of where it is made.
2. **Pollo as a second chat backend** (the person picks fal or Pollo before typing). Rejected:
   Pollo has no agent to plan or ask questions, so a Pollo chat would be a prompt box.
3. **Pollo only inside variations** (the same shot on both, side by side). Deferred to Phase 2b:
   it needs the card first.

## Not settled until a live run (the build uses fixtures)

- The live shape of a guided run: which item the approval targets, whether the plan's steps
  carry the prompt in `detail`, and whether `usage.cost.estimated` is set while waiting.
  The current fal key lacks the Agent permission; Pollo's balance call returns not-found, so
  its account may need credit. Fixtures follow the SDK types; the first live run checks them.

## Left to the builder

Component structure, polling interval (3 s), storage key names, fixture contents.
