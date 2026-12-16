# Phase 2b: takes, new aspect and brand kit — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a person run 1–3 takes of a Pollo image step, keep one, remake a Pollo image in another aspect, and carry a brand kit into Guided messages and Pollo prompts.

**Architecture:** Takes are repeated shots in the existing `/api/pollo/runs` body, so the server, its pricing and its $0.25 cap stay as they are. The browser records which step and take each Pollo task belongs to in `ca_pollo_v1`, groups takes into a row in the thread, and stores "kept" locally. "New aspect" is a Pollo run sent without a card key, so it takes a daily run. The brand kit lives in `localStorage` and is appended as one line, client-side, to Guided messages and Pollo prompts.

**Tech Stack:** Vite, React 18, TypeScript, Tailwind v4, framer-motion, vitest + jsdom, Vercel functions.

**Spec:** `docs/superpowers/specs/2026-12-16-phase-2b-variations-brand-design.md`

## Global Constraints

- Takes: 1, 2 or 3 per Pollo **image** step; 4 shots a card in all (server `MAX_SHOTS = 4`); total ≤ $0.25 (`CAP_USD`, server checks again).
- A card with takes is one run. "New aspect" is a new run (request body has no `shot`).
- New aspect choices: `1:1`, `3:4`, `9:16`, `16:9`, filtered by the model's `aspects`; the result's current aspect is left out.
- Brand line: `Brand: <name>. Keep: <rules joined ", ">. Avoid: <words joined ", ">.` with empty parts left out, at most 300 characters, at most 5 rules. Never added in Auto mode.
- Copy: "Run on Pollo · 3 takes · $0.20", "Take 2 of 3", "Keep", "Kept", "New aspect", "Brand kit", "Brand kit on". Over the shot limit: "4 shots a card at most".
- UI rules from `~/.claude/CLAUDE.md`: motion under 300 ms, no `transition: all`; break-ui, interface-review and desktop + 375px screenshots before calling it done.
- No paid fal or Pollo calls; everything is checked in mock mode.

## Review Focus

1. A card with takes on two steps that passes 4 shots: Run disabled with "4 shots a card at most", never a server "bad-shot".
2. Reload with takes kept: the same take stays kept, rows keep their order, no build-up replays.
3. A take that fails while its siblings succeed: the row shows the notice in that take's place; Keep still works on the others.
4. Brand kit with a 300-character-busting rule list: the appended line is cut at 300, and a Pollo prompt plus the line never passes `MAX_PROMPT` (4,000).
5. "New aspect" on a result whose card was already run on Pollo: goes through (no `already-run`), takes one run, and lands under the same card.

---

### Task 1: Brand kit store

**Files:**
- Create: `src/chat/brand.ts`, `src/chat/brand.test.ts`

**Interfaces:**
- Produces: `type BrandKit = { name: string; rules: string[]; avoid: string[] }`; `readBrand(): BrandKit | null`; `saveBrand(k: BrandKit | null): void` (key `ca_brand_v1`, `null` removes); `brandLine(k: BrandKit | null): string`; `withBrand(text: string, line: string, max: number): string` (appends `\n\n` + line, cutting `text` so the total fits `max`; returns `text` unchanged when `line` is "").

- [ ] **Step 1: Write the failing tests**

```ts
test("brandLine leaves out empty parts and caps at 300", () => {
  expect(brandLine({ name: "Acme", rules: ["white background", "no people"], avoid: ["neon"] }))
    .toBe("Brand: Acme. Keep: white background, no people. Avoid: neon.");
  expect(brandLine({ name: "", rules: [], avoid: ["neon"] })).toBe("Avoid: neon.");
  expect(brandLine({ name: "", rules: [], avoid: [] })).toBe("");
  expect(brandLine(null)).toBe("");
  expect(brandLine({ name: "A", rules: Array(9).fill("x".repeat(80)), avoid: [] }).length).toBeLessThanOrEqual(300);
});
test("only the first 5 rules count", () => {
  expect(brandLine({ name: "", rules: ["a", "b", "c", "d", "e", "f"], avoid: [] })).toBe("Keep: a, b, c, d, e.");
});
test("saveBrand and readBrand round-trip; null clears; bad JSON reads as null", () => { /* … */ });
test("withBrand fits the limit", () => {
  expect(withBrand("x".repeat(4000), "Avoid: neon.", 4000)).toHaveLength(4000);
  expect(withBrand("a cup", "", 4000)).toBe("a cup");
});
```

- [ ] **Step 2: Run** `npx vitest run src/chat/brand.test.ts` — Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/chat/brand.ts`** with the signatures above. Trim every part; drop blank rules.
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `git add src/chat/brand.ts src/chat/brand.test.ts && git commit -m "Keep a brand kit in the browser"`

### Task 2: Takes in the Pollo runs hook

**Files:**
- Modify: `src/chat/usePolloRuns.ts`, `src/chat/usePolloRuns.test.ts`, `src/shared/types.ts`

**Interfaces:**
- Consumes: today's `start(shot, shots)`.
- Produces:
  - `PolloRun` gains `step: number`, `take: number`, `of: number`, `aspect: string`, `kept?: boolean` (old stored runs without them read as `step = index in card, take = 0, of = 1`).
  - `start(shot, shots: PolloShot[], opts?: { layout?: { step: number; take: number; of: number }[]; card?: boolean })` — `layout` defaults to one take per shot; `card: false` omits `shot` from the body.
  - `keep(taskId: string): void` — marks it kept and un-keeps the other takes of the same step and card.
  - `newAspect(taskId: string, aspect: string): Promise<void>` — starts one run of that task's model and prompt at `aspect`, `card: false`, under the same `shotId`, as a new step (`step = max step + 1`).
  - Image/video `ThreadItem` gains `take?: { group: string; index: number; of: number; kept: boolean; taskId: string }`, set for Pollo results where `of > 1`; `group` is `${shotId}:${step}`.

- [ ] **Step 1: Write the failing tests**
  - `"takes of one step share a group and their index"`: start with 3 equal shots and layout `[{step:0,take:0,of:3},{step:0,take:1,of:3},{step:0,take:2,of:3}]`; after polls, `items(shot)` are 3 images with `take.group` equal, `take.index` 0,1,2, `of` 3.
  - `"keep marks one take and clears its siblings, and survives a reload"`: `keep("t2")` then `keep("t1")` → only t1 kept; unmount, re-render → t1 still kept.
  - `"new aspect sends no card and lands under the same card as a new step"`: body has no `shot`; shots `[{ modelId, prompt, aspect: "9:16" }]`; the new item is under `items(shot)` after the old ones.
  - `"runs stored before takes existed still read"`: seed `ca_pollo_v1` with a run lacking `step/take/of/aspect` → one image, no `take`.
- [ ] **Step 2: Run** `npx vitest run src/chat/usePolloRuns.test.ts` — Expected: the 4 new tests FAIL.
- [ ] **Step 3: Implement** the interfaces above. Keep `items` order: by step, then take.
- [ ] **Step 4: Run** the hook tests, then `npx vitest run` and `npx tsc -b` — Expected: all PASS, 0 type errors.
- [ ] **Step 5: Commit** `"Group Pollo takes and remember the kept one"`

### Task 3: Takes on the shot card

**Files:**
- Modify: `src/thread/ShotCard.tsx`, `src/thread/cards.test.tsx`, `src/app/ChatScreen.tsx`

**Interfaces:**
- Consumes: Task 2's `start(..., { layout })`.
- Produces: `onRunPollo(item, shots, layout)`; `ShotCard` prop `brand?: string` (Task 5 fills it).

- [ ] **Step 1: Write the failing tests** in `cards.test.tsx`:
  - `"an image step on Pollo offers 1 to 3 takes and prices them"`: pick Pollo, set takes 3 on a Nano Banana step → button reads "Run on Pollo · 3 takes · $0.20"; `onRunPollo` gets 3 equal shots and layout of 3.
  - `"a video step has no takes control"`.
  - `"more than 4 shots disables Run with its reason"`: two image steps at 3 takes → disabled, text "4 shots a card at most".
  - `"fal hides takes"`.
- [ ] **Step 2: Run** `npx vitest run src/thread/cards.test.tsx` — Expected: new tests FAIL.
- [ ] **Step 3: Implement**: a `Segmented` "Takes" (1 2 3) per image step under its model picker; expand drafts into shots + layout; price with `priceShots`; the 4-shot reason shows where the cap reason shows today. Wire `ChatScreen` `onRunPollo` to pass `layout` through.
- [ ] **Step 4: Run** card tests, full suite, `tsc -b` — Expected: PASS.
- [ ] **Step 5: Commit** `"Offer up to 3 takes of a Pollo image"`

### Task 4: The takes row, Keep and New aspect

**Files:**
- Create: `src/thread/TakesRow.tsx`
- Modify: `src/thread/Thread.tsx`, `src/thread/MediaResult.tsx`, `src/thread/thread.test.tsx`, `src/app/ChatScreen.tsx`, `src/chat/summary.ts` (+ test)

**Interfaces:**
- Consumes: `take` on items, `keep`, `newAspect` from Task 2.
- Note: "Use in next message" already sits on every result, so each take keeps its own button; the spec's "kept takes are picked first" needs no extra code.
- Produces: `Thread` props `onKeep?(taskId)`, `onNewAspect?(taskId, aspect)`; `summary` counts a step's kept take, else all its takes.

- [ ] **Step 1: Write the failing tests**:
  - `"adjacent takes of one group render in one row with Take n of m and Keep"`.
  - `"Keep calls onKeep; a kept take reads Kept and its siblings dim"` (sibling has `data-dimmed`).
  - `"a failed take keeps its place in the row"`.
  - `"New aspect lists 1:1, 3:4, 9:16, 16:9 minus the current one and calls onNewAspect"` — only on `source: "pollo"` images.
  - `summary`: `"a step with a kept take counts once"`.
- [ ] **Step 2: Run** `npx vitest run src/thread src/chat/summary.test.ts` — Expected: new tests FAIL.
- [ ] **Step 3: Implement**: `TakesRow` is a 3-column grid (1 column under 480px) of `MediaResult`s; "Keep" is a small text button, siblings of a kept take at 50% opacity (opacity transition 150 ms ease-out). "New aspect" is a menu with the transitions.dev dropdown (`05-menu-dropdown.md`). ChatScreen wires `onKeep` → `pollo.keep`, `onNewAspect` → `pollo.newAspect` with `polloErrorText` toasts.
- [ ] **Step 4: Run** the suite and `tsc -b` — Expected: PASS.
- [ ] **Step 5: Commit** `"Show takes side by side, keep one, remake it in a new aspect"`

### Task 5: The brand kit panel and where the line goes

**Files:**
- Create: `src/rail/BrandKit.tsx`
- Modify: `src/rail/HistoryRail.tsx`, `src/rail/rail.test.tsx`, `src/app/ChatScreen.tsx`, `src/thread/ShotCard.tsx`, `src/thread/cards.test.tsx`

**Interfaces:**
- Consumes: Task 1's store and `brandLine`/`withBrand`; Task 3's `brand` prop.

- [ ] **Step 1: Write the failing tests**:
  - Rail: `"Brand kit opens a panel that saves name, rules and avoid words"`; `"Clear removes it"`.
  - ChatScreen-level (or `useChat` caller test): `"a Guided message gets the brand line; an Auto message does not"`.
  - Card: `"with a brand line, Pollo prompts end with it and the card shows Brand kit on"`; `"turning it off for this card sends the prompts as written"`.
- [ ] **Step 2: Run** `npx vitest run src/rail src/thread` — Expected: new tests FAIL.
- [ ] **Step 3: Implement**: a "Brand kit" row at the foot of the rail opens a Radix Dialog (the app's existing modal) with three fields — name, rules (one per line, 5 max), avoid words (comma-separated) — and Save / Clear. ChatScreen reads the kit, sends `withBrand(text, line, 4000)` when Guided; the card appends the line to each Pollo prompt via `withBrand(prompt, line, MAX_PROMPT)` unless its "Brand kit on" toggle is off.
- [ ] **Step 4: Run** the suite and `tsc -b` — Expected: PASS.
- [ ] **Step 5: Commit** `"Carry a brand kit into Guided messages and Pollo prompts"`

### Task 6: Check it in the browser and ship

**Files:**
- Modify: `README.md` (What ships, test count), `api/_lib/pollo.ts` mock only if a take needs distinct mock media.

- [ ] **Step 1:** `npm run build` — Expected: ends with "server loads as Vercel runs it".
- [ ] **Step 2:** In mock mode at 127.0.0.1:5179: a Guided card → Pollo → 3 takes → three in a row → Keep take 2 → reload → still kept; New aspect 9:16 on it → a fourth result under the card; brand kit saved → the next Guided message ends with the line. Screenshots at 1440 and 375, dark and light.
- [ ] **Step 3:** Run `break-ui` on the takes row and the brand panel (long brand rules, one take failed, 3 takes at 375px), then `interface-review` and `review-animations`; fix the largest fault first.
- [ ] **Step 4:** Update README; full suite green.
- [ ] **Step 5: Commit, push** `creative-agent` and `creative-agent:main`; confirm the Vercel production deploy is READY and `/demo` loads.
