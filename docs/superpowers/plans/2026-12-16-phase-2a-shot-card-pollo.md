# Phase 2a: Shot card and Pollo engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In Guided mode the agent stops after planning; the person sees a shot card with the price and runs it on fal or on Pollo.

**Architecture:** fal plans (per-message `reviewBeforeGenerating` override). The snapshot mapper folds a plan plus its pending approval into one `shot` thread item. Running on fal answers approve; running on Pollo answers reject, then posts the shots to a new `api/pollo` route that prices them from a server-side table, takes one daily run and starts Pollo tasks. The browser polls a status route with a signed ticket per task and keeps Pollo results in localStorage, merged into the thread under their card.

**Tech Stack:** Vite 8, React 18, TypeScript, Tailwind v4, vitest + testing-library, Vercel functions, `@fal-ai/client@1.11.0-alpha.4`, Pollo REST (`https://pollo.ai/api/platform`, header `x-api-key`).

**Spec:** `docs/superpowers/specs/2026-12-16-phase-2a-shot-card-pollo-design.md` (and Phase 2 of `docs/superpowers/specs/2026-12-16-product-direction-design.md`).

## Global Constraints

- `POLLO_API_KEY` and `FAL_KEY` are read only under `api/`. Never log or return them.
- Pollo runs in mock mode whenever `FAL_MODE=mock`. No live fal or Pollo call is made while building; every test and browser check uses mock mode.
- Cap: a Pollo card totals at most $0.25 (`SAFETY_CAP_USD`). One card uses one of `DAILY_RUNS`.
- Pollo model table (prices from api.pollo.ai's price list, 2026-12-16):
  - `nano-banana-2`: image, `POST /v1/generation/google/nano-banana-2/image`, input `{prompt, aspectRatio, resolution: "1K"}`, $0.067, aspects `1:1 16:9 9:16 4:3 3:4 3:2 2:3 21:9`.
  - `gpt-image-2`: image, `POST /v1/generation/openai/gpt-image-2/image`, input `{prompt, aspectRatio, resolution: "1K", quality: "medium"}`, $0.0528, same aspects.
  - `seedance-2-0-fast`: video, `POST /v1/generation/bytedance/seedance-2-0-fast/video`, input `{prompt, aspectRatio, resolution: "480p", duration: 4, generateAudio: false, webSearch: false}`, $0.2232 (4 s × $0.0558), aspects `16:9 4:3 1:1 3:4 9:16 21:9`.
- Pollo status: `GET /v1/generation/{taskId}/status` → `{taskId, costUsd?, generations: [{status: "waiting"|"processing"|"succeed"|"failed", url, mediaType, failMsg}]}`. Submit → `{taskId, status}`.
- Copy: "Auto", "Guided", "Run on fal", "Run on Pollo · $0.13", "Cancel", "fal prices it when it runs", "Over the $0.25 limit for this demo", label "Pollo · Nano Banana 2". No em dash in UI copy.
- Motion: the engine and mode switches use the transitions.dev tabs-sliding snippet (`16-tabs-sliding.md`) verbatim; the card enters with the existing `enter` class. Pollo results build up with the existing `buildUp` prop when they arrive live. No new effects.
- Before done: break-ui on the shot card, desktop and phone screenshots in mock mode, `tsc`, full vitest, `vite build`.

## Review Focus

1. A guided run whose approval has no plan beside it (or a plan with no approval) must render today's plain cards, never an empty shot card.
2. A step whose kind is neither image nor video (music, 3D) must still show; Pollo is then unavailable for the card, with the reason.
3. Pollo submit succeeding for one shot and failing for the next: the started task still shows and the failed one shows an error, and the day's run is still used once.
4. Reloading while a Pollo task is processing resumes polling from localStorage; a task left `processing` past 10 minutes shows "This didn't finish".
5. A forged or other-session ticket on the status route gets 404, and a model or aspect outside the table gets 400 before any Pollo call.

---

### Task 1: Pollo model table and pricing

**Files:**
- Create: `src/shared/pollo-models.ts`
- Test: `src/shared/pollo-models.test.ts`

**Interfaces:**
- Produces: `type PolloModelId = "nano-banana-2" | "gpt-image-2" | "seedance-2-0-fast"`; `type ShotKind = "image" | "video"`; `POLLO_MODELS: Record<PolloModelId, { id; label: string; kind: ShotKind; path: string; priceUsd: number; aspects: string[]; input: Record<string, unknown> }>`; `modelsFor(kind: ShotKind): PolloModelId[]`; `type PolloShot = { modelId: PolloModelId; prompt: string; aspect: string }`; `priceShots(shots: PolloShot[]): number` (sum, rounded to 4 places); `validShot(s: unknown): s is PolloShot` (known model, aspect in its list, prompt 1 to 4000 chars after trim).

- [ ] **Step 1: Write the failing tests**: `priceShots([{nano},{seedance}])` is `0.2902`; `modelsFor("video")` is `["seedance-2-0-fast"]`; `validShot` rejects an unknown model, aspect `"5:4"` on seedance, an empty prompt and a 4001-char prompt, and accepts `{modelId:"gpt-image-2", prompt:"a red chair", aspect:"3:2"}`.
- [ ] **Step 2: Run** `npx vitest run src/shared/pollo-models.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** the table with the Global Constraints values.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `Add the Pollo model table and prices`.

### Task 2: Pollo client (live and mock)

**Files:**
- Create: `api/_lib/pollo.ts`
- Test: `api/_lib/pollo.test.ts`

**Interfaces:**
- Consumes: `POLLO_MODELS`, `PolloShot` (Task 1).
- Produces: `type PolloTask = { status: "processing" | "succeed" | "failed"; url?: string; mimeType?: string; costUsd?: number; error?: string }`; `interface PolloClient { submit(shot: PolloShot): Promise<string /* taskId */>; status(taskId: string): Promise<PolloTask> }`; `getPolloClient(): PolloClient` (mock when `FAL_MODE=mock`, else live); `setPolloClient(c?: PolloClient)` for tests.
- Live: `fetch("https://pollo.ai/api/platform" + path, {method:"POST", headers:{"x-api-key", "content-type":"application/json"}, body: {input: {...model.input, prompt, aspectRatio: aspect}}})`. A non-2xx or a body without `taskId` throws an `Error` whose message is Pollo's `message` (credit errors keep the code `CREDITS_INSUFFICIENT` in the message). Status maps `waiting`/`processing` to `processing`; mimeType from `mediaType` (`image/png`, `video/mp4`). No key set: throws `"POLLO_API_KEY is not set"`.
- Mock: `submit` returns `mock-<uuid>`; `status` returns `processing` for the first call of that id, then `succeed` with `/fixtures/media/<image|video>` (reuse the files the fal fixtures point at) and `costUsd` from the table.

- [ ] **Step 1: Write the failing tests** with a stubbed `fetch`: submit sends the path, `x-api-key` and merged input; a 402 with `{message:"CREDITS_INSUFFICIENT"}` throws with that message; status maps `succeed` and `waiting`; the mock goes processing then succeed.
- [ ] **Step 2: Run** `npx vitest run api/_lib/pollo.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add the Pollo client with a mock`.

### Task 3: Pollo routes

**Files:**
- Create: `api/pollo/runs.ts` (POST), `api/pollo/tasks/[id].ts` (GET)
- Modify: `api/_lib/auth.ts` (add `taskTicket(ownerId, taskId)`, `verifyTaskTicket`), `dev/api-plugin.ts` (two routes)
- Test: `api/routes.test.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2; `authorizeChat`, `takeRun`, `today`, `sessionCookie`, `SAFETY_CAP_USD`.
- `POST /api/pollo/runs` body `{chatId, token, shots: PolloShot[]}` (1 to 4 shots). 400 `{code:"bad-shot"}` if any `validShot` fails; 400 `{code:"over-cap", priceUsd}` if `priceShots > SAFETY_CAP_USD`; 429 `daily-limit` as messages.ts does. Then submits each shot in order; returns 200 `{tasks: [{index, taskId?, ticket?, error?}], priceUsd}` with the new session cookie. If every submit failed, 502 `{code:"upstream", message}` and the run is not taken.
- `GET /api/pollo/tasks/:id?ticket=` → 404 unless `verifyTaskTicket(session.ownerId, id, ticket)`; else 200 `PolloTask`.

- [ ] **Step 1: Write the failing route tests** (mock source and mock Pollo): happy path returns two tasks and one run taken (the sixth card that day gets 429); over-cap 400 without a submit; unknown model 400; a forged ticket 404; another session's valid ticket 404; status succeeds after two polls; one failing submit of two still 200 with one `error`.
- [ ] **Step 2: Run** `npx vitest run api/routes.test.ts`. Expected: new tests FAIL.
- [ ] **Step 3: Implement** the routes and the ticket helpers (`mac("task:" + ownerId + ":" + taskId)`).
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Run shots on Pollo through the server`.

### Task 4: Guided runs and the shot item

**Files:**
- Modify: `api/chats/[id]/messages.ts` (accept `guided: boolean`), `api/_lib/agent-source.ts` (`run` takes `guided?: boolean`), `api/_lib/live-source.ts` (pass `fal.generation_settings_overrides: { reviewBeforeGenerating: true }` when guided; keep `usage.cost.estimated` in `trim`), `api/_lib/mock-source.ts` (guided picks `fixtures/runs/guided.json`)
- Create: `fixtures/runs/guided.json` (snapshot 1: message with a plan block of two image steps, `endpoint_id` `"fal-ai/nano-banana-2"` and `"fal-ai/gpt-image-2"`, each with `detail` as the prompt, plus a pending approval whose `target.item_id` is that message's id, phase `waiting_for_input`, `usage.cost.estimated: 0.08`; `afterAnswer`: approve leads to the image fixture's results, reject to a finished response with no output)
- Modify: `src/shared/types.ts` (`AgentSnapshot.usage?`, `ThreadItem` gains `{ kind: "shot"; id; responseId; inputRequestId; title?: string; steps: ShotStep[]; estimateUsd?: number; state: "pending" | "approved" | "rejected" }` with `ShotStep = { id; label; prompt: string; kind: "image" | "video" | "other" }`), `src/shared/snapshot.ts`
- Test: `src/shared/snapshot.test.ts`, `api/routes.test.ts`, `api/_lib/live-source.test.ts`

**Interfaces:**
- Snapshot rule: a pending (or answered) approval whose `target.item_id` is a message holding a plan block becomes one `shot` item placed where the plan was; that plan and approval are not emitted separately. Step `kind` from `endpoint_id` (contains `video` → video; `image`, `banana`, `flux`, `gpt-image` → image; else other). `prompt` is `detail ?? label`. An approval answered approve → `state:"approved"`, reject → `"rejected"`. Cost-cap approvals keep today's notice.

- [ ] **Step 1: Write the failing tests**: the mapper folds plan plus approval into one shot (two image steps, estimate 0.08); a `fal-ai/seedance-2.0-fast` endpoint maps to video; an approval without a plan stays an approval card; a plan without an approval stays a plan card; an `other` step keeps its label. Live source passes the override only when guided. Route: `guided: true` plays the guided fixture.
- [ ] **Step 2: Run** `npx vitest run src/shared/snapshot.test.ts api`. Expected: new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Guided runs stop at a shot card`.

### Task 5: Auto / Guided switch

**Files:**
- Modify: `src/composer/Composer.tsx` (a two-option switch left of Send, using the tabs-sliding snippet; value stored in localStorage `ca_mode_v1`, default `"guided"`), `src/chat/useChat.ts` (`send(text, attachments, opts?: { guided?: boolean })` posts `guided`), `src/app/ChatScreen.tsx`, `src/styles/transitions.css` (paste the tabs snippet if not present)
- Test: `src/composer/composer.test.tsx`, `src/chat/useChat.test.tsx`

**Interfaces:**
- Produces: `type Mode = "auto" | "guided"`; Composer prop `onSend(text, attachments, mode: Mode)`.

- [ ] **Step 1: Write the failing tests**: the switch defaults to Guided, is a radiogroup with two radios named Auto and Guided, keeps its choice across a remount, and `onSend` receives the mode; `useChat.send` posts `guided: true` for Guided and `false` for Auto.
- [ ] **Step 2: Run** `npx vitest run src/composer src/chat/useChat.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Choose Auto or Guided in the composer`.

### Task 6: The shot card

**Files:**
- Create: `src/thread/ShotCard.tsx`
- Modify: `src/thread/Thread.tsx` (render `shot`), `src/chat/useChat.ts` (`runShot(item, engine, shots?)`)
- Test: `src/thread/cards.test.tsx`

**Interfaces:**
- Consumes: the `shot` item (Task 4), `POLLO_MODELS`, `modelsFor`, `priceShots` (Task 1), `answer` from useChat.
- `ShotCard({ item, onRunFal, onRunPollo, onCancel })`. Engine switch fal | Pollo (tabs snippet). fal: steps as text, price `About $0.08 on fal` or "fal prices it when it runs", Run on fal → `onRunFal(item)`. Pollo: per step a textarea (prompt), an aspect select (the model's aspects, default the first), a model select from `modelsFor(step.kind)`; Run label `Run on Pollo · $<total>`; disabled with "Over the $0.25 limit for this demo" when over cap, and with "Pollo can't make this step" when any step is `other`. Cancel → `onCancel(item)`. Once answered, the card collapses to one line: "Running on fal", "Running on Pollo" or "Cancelled".
- `runShot`: fal → `answer(approve)`. Pollo → `answer(reject)` then `POST /api/pollo/runs`, then hands the returned tasks to Task 7's store. Errors show the existing toast copy.

- [ ] **Step 1: Write the failing tests**: fal shows the estimate and calls `onRunFal`; switching to Pollo shows editable prompts and `Run on Pollo · $0.13` for two images on defaults (2 × 0.067); editing a prompt passes the edit to `onRunPollo`; choosing GPT Image 2 for one step changes the price to `$0.12`; an image plus a video ($0.29) disables Run with "Over the $0.25 limit for this demo"; an `other` step disables Pollo with its reason; Cancel calls `onCancel`; answered state collapses.
- [ ] **Step 2: Run** `npx vitest run src/thread/cards.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Use `type-label` for prices (Roboto Mono, `tabular-nums`), the existing `Button` tones, `rounded-[14px] border border-rule` like the other cards.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add the shot card`.

### Task 7: Pollo results in the thread and the rail

**Files:**
- Create: `src/chat/usePolloRuns.ts`
- Modify: `src/app/ChatScreen.tsx` (merge items), `src/chat/useChat.ts` (spent includes Pollo), `src/chat/summary.ts` (counts include Pollo), `src/thread/MediaResult.tsx` (optional `label` shown under the media in `type-label`)
- Test: `src/chat/usePolloRuns.test.ts`, `src/app/buildup.test.tsx`

**Interfaces:**
- Consumes: Task 3's routes, `MediaItem`.
- `usePolloRuns(chatId)` → `{ items(afterShotId): ThreadItem[]; add(shotId, tasks, shots); spentUsd: number; counts: {image, video} }`. Stored in localStorage `ca_pollo_v1` as `{[chatId]: PolloRun[]}` with `PolloRun = { taskId, ticket, shotId, modelId, prompt, startedAt, status, url?, mimeType?, costUsd?, error? }`. Polls each `processing` run every 3 s; after 10 minutes from `startedAt` marks it failed with `COPY.failed`. A processing run renders as an `operation` item ("Making on Pollo", model label); a succeeded one as `image`/`video` with `label: "Pollo · <model label>"` and `buildUp` only when it finished in this tab; failed as a `notice`.

- [ ] **Step 1: Write the failing tests** (fake timers, stubbed fetch): two tasks poll to succeed and render as an image and a video under their shot; reload (new hook on the same storage) resumes; a forged-ticket 404 marks the run failed; the 10-minute timeout; spent and counts add up.
- [ ] **Step 2: Run** `npx vitest run src/chat/usePolloRuns.test.ts src/app`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Show Pollo results in the thread and count their cost`.

### Task 8: Check it in the browser

- [ ] **Step 1:** `npx tsc -b && npx vitest run && npx vite build`. Expected: 0 errors, all tests pass, build ok.
- [ ] **Step 2:** In mock mode at http://[::1]:5173: Guided message → shot card → Run on Pollo → two results build up under the card; reload → results load without a build-up; Run on fal path; Cancel path. Screenshots at 1440 and 375, dark and light.
- [ ] **Step 3:** break-ui on the shot card: a 4000-char prompt, a four-step plan, an `other` step, a title of 120 chars, 320px width. Fix what breaks, with a test where it is behaviour.
- [ ] **Step 4: Commit** fixes, push `creative-agent` and `creative-agent:main`.

## After this plan

- Phase 2b: variations (the same shot on fal and Pollo side by side), refine in place, brand kit, Skills.
- First live run once the user has a fal key with the Agent permission and Pollo API credit: check the Review Focus shapes against real snapshots and update `guided.json`.
