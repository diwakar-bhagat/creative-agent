# Creative agent

A chat web app where you describe an image or a short video and an agent on the
[fal Agent SDK](https://fal.ai/agent) makes it. You see what the agent is doing while it
works: its plan, each running task with progress, and any question it needs answered.
Then the result arrives in the thread.

Built for the GoStudio Product Engineering Intern assignment. The one-page write-up is
in [docs/WRITEUP.md](docs/WRITEUP.md).

## Version 1: what ships

1. A prompt starts an agent thread that updates live, with activity, plan, progress cards, and image and video results.
2. Questions and approvals appear as tap cards.
3. Attach images and videos (files or pasted URLs), and "Use in next message" to refine a result.
4. Conversation history for this browser: list, reopen, new.
5. Survives refresh and dropped connections (re-attaches by response id), plus Stop.
6. Invite gate, a read-only demo chat, and starter prompts for the first visit.
7. Graceful failure: a failed task, out of credit, network lost and upload too large each get their own notice.
8. Spend per chat.

## Version 2: next, in priority order

1. Login: history that follows the person across devices, plus a per-user spend cap.
2. Model and format picker (aspect ratio, duration, resolution), for users who know what they want and are tired of being asked.
3. Saved skills: one-click recipes such as "product shot on white" or "animate this still".
4. Side-by-side variations and a gallery of every generation in a chat, to compare takes.
5. Audio and 3D outputs, which fal already supports but which need their own players.
6. Share a chat by link.

## Live link and access

Not deployed yet. Deploying needs a Vercel project, a fal key with the AGENT preset, and fal credit
(see Known gaps). Once it is up, the invite code comes in the submission email, and `/demo` needs no code.

## Run it locally

You need **Node 22.22 or newer**. The fal client needs it.

```bash
npm i
cp .env.example .env.local   # then fill in the values below
npm run dev                  # http://localhost:5173, with the API routes served by Vite
npm test                     # 84 tests: the snapshot mapper, API routes, hooks and components
npm run check-key            # free check that FAL_KEY can reach the Agent API (spends nothing)
```

`npm run dev` serves the `api/` functions through a small Vite plugin (`dev/api-plugin.ts`), so no
Vercel login is needed locally. `npm run dev:vercel` runs `vercel dev` instead.

### Environment variables

| Name | What it is |
| --- | --- |
| `FAL_KEY` | fal API key with the **AGENT** preset. Read only on the server, under `api/`. |
| `FAL_MODE` | `live` (default) or `mock`. |
| `INVITE_CODES` | Comma-separated codes that open the app. Use long random ones (`openssl rand -hex 8`): nothing limits how often a code can be guessed. |
| `SESSION_SECRET` | At least 32 random characters, used to sign the session cookie. `openssl rand -hex 32` makes one. |

### Mock mode

Set `FAL_MODE=mock` to work without fal credit. The server replays recorded runs from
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
| anything else | an image |

The rail says "Mock mode: replays recorded runs" so nobody mistakes it for the real thing.
The media are placeholder gradients.

Mock mode is **local only**. On Vercel each function has its own memory, so a replayed run
can't be found again; the server refuses `FAL_MODE=mock` when `VERCEL_ENV` is set. Deploy with
`FAL_MODE=live`, and use `/demo` for a no-credit preview.

## Limits

- **Cost cap:** `safetyCapUsd` is set to $0.25 on the fal account. If the agent asks to approve a
  run that costs more, the server rejects it and the thread says "That would cost over $0.25,
  the demo limit. Asking for a cheaper version."
- **Per browser, not per code:** one running response at a time, and 5 runs a day. The count
  lives in a signed, HttpOnly session cookie made when an invite code is entered, so it is per
  browser. The spec asked for 5 a day per code; that needs a store (see Known gaps).
- **Uploads:** images up to 20 MB, videos up to 100 MB. Files go straight from the browser to
  fal storage with a signed upload URL, never through a function.
- **Messages:** 4,000 characters and 4 attachments.

## How it fits together

- `src/`: the React app (Vite, Tailwind v4, framer-motion, React Router, Radix Dialog).
- `api/`: Vercel functions. They hold `FAL_KEY`, call `@fal-ai/client`'s `.agent` (pinned at
  `1.11.0-alpha.4`) and stream response snapshots to the browser as server-sent events.
- `src/shared/snapshot.ts`: one pure function that turns a fal response snapshot into the
  thread's items. Snapshots replace state; they are never appended.
- A chat is a fal conversation. Its id and a signed chat token live in `localStorage`; the
  server checks the token on every call, so one browser can't read another's chats.

## Known gaps

- **History is per browser.** It lives in `localStorage`. Another device or a cleared browser starts
  empty. Login (V2) fixes it.
- **The rate guard is cookie-based.** Clearing cookies and entering the code again gives a fresh
  5 runs. Paired with the $0.25 cap per run and private invite codes, the worst case stays small;
  real per-user limits need login.
- **Live uploads are untested.** The browser uploads straight to fal storage with a signed URL.
  If fal's storage refuses the browser's origin (CORS), uploads will fail until a small proxy
  route is added.
- **Runs are counted, not generations.** The cookie is written before streaming starts, so a run
  that makes three images counts once.
- **The current fal key lacks the AGENT preset.** `npm run check-key` returns 403 "This API key
  requires the AGENT preset permissions". Live mode needs a key made with that preset.
- **No live run has been recorded yet,** because there is no fal credit. Everything was built and
  tested against mock mode and the SDK's types. The demo chat uses the mock runs and says so.
