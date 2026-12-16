# Creative agent

A chat web app where you describe an image or a short video and an agent on the
[fal Agent SDK](https://fal.ai/agent) makes it. You see what the agent is doing while it
works: its plan, each running task with progress, and any question it needs answered.
Then the result arrives in the thread.

In Guided mode the agent plans first and stops. A shot card shows each step and the price,
and you choose where it runs: on fal, or on [Pollo](https://pollo.ai) as a second engine.

Built for the GoStudio Product Engineering Intern assignment. The one-page write-up is
in [docs/WRITEUP.md](docs/WRITEUP.md).

## Live

**https://creative-agent-brown.vercel.app**

- `/demo` shows a recorded chat and needs no code.
- Everything else needs an invite code. It comes in the submission email.
- The live site runs in **mock mode** for now: it replays recorded runs and spends nothing.
  The rail says so. Live generation needs a fal key with the AGENT preset and fal credit
  (see Known gaps).

Every push to `main` deploys to Vercel.

## What ships

1. A prompt starts an agent thread that updates live, with activity, plan, progress cards, and image and video results.
2. **Auto or Guided**, switched in the composer and remembered:
   - **Auto:** the agent plans and makes it in one go.
   - **Guided:** the agent plans and stops at a **shot card** that shows each step, its prompt and fal's price. From there:
     - **Run on fal:** approves the plan, and fal makes it.
     - **Run on Pollo:** you can edit each prompt and pick the model and aspect per step, and the price updates as you change them.
     - **Cancel:** turns the plan down.
3. **Pollo results** appear right under their card, labelled with the model, and count in the chat's spend.
   - **Takes:** an image step on Pollo can run 1 to 3 takes of the same prompt (4 shots a card at most).
     They show side by side; **Keep** one and the others dim, and the rail counts only the kept one.
   - **New aspect:** remake a Pollo image at 1:1, 3:4, 9:16 or 16:9, under the same card. It is a new run.
4. **Brand kit** (from the rail): a name, up to 5 rules and words to avoid, kept in this browser. Its
   line is added to Guided messages and Pollo prompts, never in Auto mode; a card can turn it off.
5. Questions and approvals appear as tap cards.
6. Attach images and videos (files or pasted URLs), and "Use in next message" to refine a result.
7. Conversation history for this browser: list, reopen, new. Each row shows what the chat made and what it cost.
8. Survives refresh and dropped connections (re-attaches by response id, and Pollo tasks resume polling), plus Stop.
9. Invite gate, a read-only demo chat, and starter prompts for the first visit.
10. Graceful failure: a failed task, out of credit, network lost and upload too large each get their own notice.

## Next, in priority order

1. Saved Skills (recipes), upscale and extend video, once a live run shows what fal's agent does on its own (Phase 2c).
2. Login: history that follows the person across devices, plus a per-user spend cap.
3. A gallery of every generation in a chat, to compare takes.
4. Audio and 3D outputs, which fal already supports but which need their own players.
5. Share a chat by link.

## Run it locally

You need **Node 22.22 or newer**. The fal client needs it.

```bash
npm i
cp .env.example .env.local   # then fill in the values below
npm run dev                  # http://localhost:5173, with the API served by Vite
npm test                     # 205 tests: snapshot mapper, API routes, Pollo, hooks and components
npm run build                # type check, client build, and a check that the server loads as Vercel runs it
npm run check-key            # free check that FAL_KEY can reach the Agent API (spends nothing)
```

`npm run dev` sends every `/api/*` request through the same router production uses
(`dev/api-plugin.ts` loads `api/router.ts`), so no Vercel login is needed locally.

### Environment variables

| Name | What it is |
| --- | --- |
| `FAL_KEY` | fal API key with the **AGENT** preset. Read only on the server. |
| `FAL_MODE` | `live` (default) or `mock`. |
| `POLLO_API_KEY` | Pollo API key, for running shot cards on Pollo. Read only on the server; mocked when `FAL_MODE=mock`. |
| `INVITE_CODES` | Comma-separated codes that open the app. Use long random ones (`openssl rand -hex 8`): nothing limits how often a code can be guessed. |
| `SESSION_SECRET` | At least 32 random characters, used to sign the session cookie. `openssl rand -hex 32` makes one. Changing it signs everyone out. |

On Vercel, set these under Project → Settings → Environment Variables, then redeploy.

### Mock mode

Set `FAL_MODE=mock` to work without fal or Pollo credit. The server replays recorded runs from
`fixtures/runs/*.json` through the same interface as the live source, at a realistic pace. A
few words in the prompt pick the run:

| Prompt contains | You get |
| --- | --- |
| `video`, `animate` | a plan, a progress card, then a video |
| `which`, `style` | a question card first |
| `expensive` | a run over the cost cap, auto-rejected with a notice |
| `fail` | a task that fails |
| `credit` | the out-of-credit notice |
| `drop` | a stream that cuts out mid-run, to test re-attach |
| anything else | an image (in Guided mode, a shot card with two images) |

The rail says "Mock mode: replays recorded runs" so nobody mistakes it for the real thing.
The media are placeholders.

On Vercel, mock runs live in the memory of the one warm server function. That is enough for a
demo, but when Vercel starts a fresh instance (after an idle spell), earlier mock chats are gone
and the app says "That chat isn't in this browser". Mock uploads only work locally.

## Limits

- **Cost cap: $0.25 a run.**
  - **On fal:** in Auto mode, if the agent asks to approve a run that costs more, the server
    rejects it and the thread says so. In Guided mode, the server approves a priced plan only
    when fal's estimate is known and within the cap.
  - **On Pollo:** the server prices the card from its own model table and refuses anything over
    $0.25 before calling Pollo. An image plus a video ($0.29) is over.
- **Per browser:** one running response at a time, and 5 runs a day. The count lives in a signed,
  HttpOnly session cookie, and entering the invite code again keeps it.
- **Pollo:** 1 to 4 shots a card, known models and aspects only, prompts up to 4,000 characters.
  Task status is readable only with a ticket signed for the session that started it.
- **Uploads:** images up to 20 MB, videos up to 100 MB. Files go straight from the browser to
  fal storage with a signed upload URL, never through a function.
- **Messages:** 4,000 characters and 4 attachments.

## How it fits together

- `src/`: the React app (Vite, Tailwind v4, framer-motion, React Router, Radix Dialog).
- `api/router.ts`: the one Vercel function. A rewrite in `vercel.json` sends every `/api/*`
  request to it, and it hands each one to its route in `api/_routes/` (Vercel's Hobby plan
  allows 12 functions a deploy). Vercel runs these files as unbundled ES modules, so relative
  imports carry `.js`; `scripts/check-server.mjs` (part of `npm run build`) catches a broken import.
- `api/_lib/`: the fal agent source (live and mock), the Pollo client (live and mock), sessions,
  and the pipe that streams response snapshots to the browser as server-sent events. Only this
  code holds `FAL_KEY` and `POLLO_API_KEY`.
- `src/shared/snapshot.ts`: one pure function that turns a fal response snapshot into the
  thread's items, including the shot card. Snapshots replace state; they are never appended.
- `src/chat/usePolloRuns.ts`: starts Pollo tasks, keeps them in `localStorage`, polls them, and
  puts their results under their shot card.
- A chat is a fal conversation. Its id and a signed chat token live in `localStorage`; the
  server checks the token on every call, so one browser can't read another's chats.

## Known gaps

- **No live run yet.** The current fal key lacks the AGENT preset (`npm run check-key` returns
  403 "This API key requires the AGENT preset permissions"), and Pollo shows no API credit.
  Everything was built and tested against mock mode and the SDKs' types. The live guided shapes
  (fal's price estimate, the model per step, how a rejected plan reads) are unverified.
- **History is per browser.** It lives in `localStorage`. Another device or a cleared browser starts
  empty. Login fixes it.
- **The rate guard is cookie-based.** Replaying an old session cookie resets the day's count.
  Paired with the $0.25 cap and private invite codes, the worst case stays small.
- **A card runs on Pollo once per session.** The session cookie remembers the last 10 cards it
  ran, and a guided card's Pollo run uses the run its message already took. Two tabs that each
  hold an older copy of the cookie could still both run the same card.
- **Live uploads are untested.** If fal's storage refuses the browser's origin (CORS), uploads
  will fail until a small proxy route is added.
