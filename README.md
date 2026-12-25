# Creative agent

Say what you want in plain words. An agent plans it, shows you the price, and makes the image or
short video in the chat. Built on the [fal Agent SDK](https://fal.ai/agent) for the GoStudio
Product Engineering Intern assignment.

**Live: https://creative-agent-brown.vercel.app** · [Example chat, no login](https://creative-agent-brown.vercel.app/demo?tour=1) · [Why I built it this way](docs/WRITEUP.md)

## Read this first: what is real

| Part | Status |
| --- | --- |
| The app: login, chat, live progress, attachments, saved chats, tour | Real and running at the link above |
| The code that calls the fal Agent SDK | Written against the SDK's types and tested with a stand-in client. **It has not completed a real run yet** |
| Free pictures on the home page | **Real.** Made by FLUX.2 on Cloudflare's free daily allowance, about 4 seconds each when I tested it live on 25 December 2026 |
| Images and videos in the chat on the live site | **Placeholders.** The site is in mock mode: it replays scripted agent runs and charges nothing |
| Why | The fal key returns 403, "This API key requires the AGENT preset permissions", and the account needs credit |
| What switches it on | A key with the AGENT preset, credit, and `FAL_MODE=live`. No code change is planned, but a first real run may show something to fix |

The app says "Mock mode" in its sidebar and in the tour, so nobody mistakes a placeholder for a result.

## Try it in three minutes

1. Open the live link. The home page is open to anyone: describe a picture and an agent plans it and really makes it, twice a day without a login. You see it blurred. A login opens it in place. Ask for a video and you get its opening frame, and the page says so.
2. Sign in with the login ID and password from my email, or create an account.
3. Take the tour. It opens once for a new login and points at each part of the screen. "Take the tour" in the sidebar opens it again.
4. Send a message in **Guided**. The agent plans, shows the price and stops. Press **Run on fal**.
5. Reload the page, then open the chat from the sidebar. It is still there.
6. Put `drop` in a message to cut the connection mid-run, or `fail` to see a failed task. More words are [below](#mock-mode).

## What was asked, and where it is

| Asked for | What the app does | Code to open |
| --- | --- | --- |
| Chat on the fal Agent SDK | Sends a message, streams the agent's state, answers its questions, cancels | [`live-source.ts`](api/_lib/live-source.ts) |
| Goal in, image or video out | Plan, progress card, then the result in the same place | [`snapshot.ts`](src/shared/snapshot.ts) |
| Attachments | Files, drag and drop, or a pasted link. Files go straight to fal storage. In mock mode the file stays in your browser and nothing reads it | [`upload.ts`](src/chat/upload.ts), [`uploads.ts`](api/_routes/uploads.ts) |
| Saved chats you can reopen | A list per login, and a saved copy that opens even if the server has lost the chat | [`history.ts`](src/chat/history.ts), [`saved.ts`](src/chat/saved.ts) |
| Email and password | Neon Auth keeps the account and emails a code for a forgotten password. My server checks with it, then starts the same session as any other login. Hidden until `NEON_AUTH_BASE_URL` is set | [`neon-auth.ts`](api/_lib/neon-auth.ts), [`reset.ts`](api/_routes/reset.ts) |
| Google sign-in | One button once its keys are set, hidden until then. Authorization code with PKCE; asks only for the email address and stores nothing from Google | [`google.ts`](api/_lib/google.ts), [`callback.ts`](api/_routes/google/callback.ts) |
| Login ID and password | Create an account, or use one I added. Salted scrypt hashes, a signed HttpOnly cookie, sign out, a limit on wrong tries | [`auth.ts`](api/_lib/auth.ts), [`session.ts`](api/_routes/session.ts) |

Beyond the brief: a home page where anyone can try a picture before signing in, with a switch
between two free models ([`try.ts`](api/_routes/try.ts)), Auto or Guided, [Pollo](https://pollo.ai) as a second engine, up to three takes
side by side, a brand kit, a cost cap, and the guided tour ([`src/tour`](src/tour)).

## How it works

```mermaid
flowchart LR
  B["Browser<br/>React app"] -- "message + signed chat token" --> F["One Vercel function<br/>api/router.ts"]
  F -- "server-sent events:<br/>the whole state each time" --> B
  F -- "FAL_KEY stays here" --> A["fal Agent API"]
  F -- "POLLO_API_KEY stays here" --> P["Pollo API"]
  B -- "file bytes, signed upload URL" --> S["fal storage"]
```

Follow one message through the code:

1. [`Composer.tsx`](src/composer/Composer.tsx) hands the text and attachments to [`useChat.ts`](src/chat/useChat.ts).
2. `useChat` posts it. The server checks the cookie and the chat token, counts the run, and starts the agent ([`api/_routes/chats`](api/_routes/chats)).
3. [`pipe.ts`](api/_lib/pipe.ts) forwards each update as a server-sent event.
4. [`snapshot.ts`](src/shared/snapshot.ts) turns fal's response into the list of things on screen. It is one pure function.
5. If the connection drops, the browser re-attaches with the response ID. It never sends the message again, so nothing is paid for twice.

## Decisions, from first principles

| What has to be true | So | The cost |
| --- | --- | --- |
| Anything the browser holds, a visitor can read | Keys live only in the server function | Every call goes through my server |
| A video takes minutes and connections drop | The run belongs to fal, and the browser holds only its ID | Needs re-attach code, tested with `drop` |
| Updates can arrive late or twice | Each update replaces the state; nothing is appended | Sends more bytes than a diff would |
| A public link can spend real money | $0.25 cap a run, 5 runs a day, and a price before you approve | Some requests are refused |
| Real AI runs are slow, paid and vary | Mock and live share one interface | Mock proves my code, not fal's behaviour |
| A leaked database of passwords hurts people | Only salted hashes. Accounts are in Postgres, and logins I add are in an environment variable, so those still work if the database is down | Two places to look |
| A CSS blur can be switched off by anyone | The browser gets a 24-pixel preview and an encrypted copy that only the server can open, after sign-in | The locked copy runs out after a day |
| Two days, one builder | No database | History stays in one browser |

## Known limits

- **No real generation yet.** See the table at the top. The shapes of a live guided run (price, model per step, a rejected plan) are unverified, and so are uploads to fal storage from the browser.
- **History stays in one browser.** Sign in on another device and the list is empty. Up to 30 chats keep a saved copy. Links to fal's media can expire, and the card then says so.
- **Limits are light.** Free pictures and sign-ups are counted in the database. The chat's run count lives in the signed cookie, so replaying an old cookie resets it. Wrong password tries are counted in the server's memory, so a fresh server starts from zero. The cost cap is the real ceiling.
- **Only email accounts can reset a password.** Accounts made with a login ID have no email. A new password doesn't end sessions already open in other browsers, and emails aren't confirmed at sign-up.
- **Email sign-in is sized for a small site.** I measured Neon Auth allowing about five sign-ins every ten seconds from one server, for everyone together. Past that the app says to wait. Reset codes come from Neon's shared test address; a real launch needs its own email service.
- **Next moves vary.** On 25 December 2026 I tried three live: closer and a new angle kept the same object well, and night came out too dark, so I reworded it.
- **New accounts can't start paid runs.** While runs cost real money, only logins I add can start one.
- **Signing out ends the session in that browser only.** A copy of the cookie taken earlier works until 30 days after sign-in, or until the password changes or the login is removed.
- **Anyone using the same browser profile can read its saved chats** with developer tools, even after you sign out.
- **Mock chats live in one server's memory.** When Vercel starts a new one, the app opens the saved copy and carries on from there.

## Next

1. A real run on fal, then fix what it shows.
2. Chats stored on the server, so history follows the login, with the run limit beside it.
3. Checks on every pull request (GitHub Actions). Today the build runs the type check and a server check, and I run the tests, the linter and `npm audit` by hand.
4. Saved recipes, upscale and extend, audio and 3D.

## Run it yourself

Node 24.

```bash
npm i
cp .env.example .env.local        # set SESSION_SECRET, and FAL_MODE=mock to start free
npm run add-login -- reviewer     # makes a login and shows its password once
npm run dev                       # http://localhost:5173
```

```bash
npm test             # 328 tests
npm run lint         # oxlint, no warnings allowed
npm run build        # type check, client build, and a check that the server loads the way Vercel runs it
npm run check-key    # free: can FAL_KEY reach the Agent API?
```

| Variable | What it is |
| --- | --- |
| `FAL_KEY` | fal key with the **AGENT** preset. Server only |
| `FAL_MODE` | `live` (default) or `mock` |
| `POLLO_API_KEY` | Pollo key. Server only, unused in mock mode |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Free pictures from FLUX.2 on Workers AI. Server only. Leave empty to switch them off. Keep the Cloudflare account on its free plan, so runs past the daily allowance fail instead of costing money |
| `DATABASE_URL` | Neon Postgres, for accounts and daily limits. The tables are made on first use. Leave empty to switch sign-up and visitors' free pictures off |
| `NEON_AUTH_BASE_URL` | Neon Auth's address, for email accounts. Not a secret. Add your site to its trusted domains. Leave empty and only login IDs work |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Continue with Google". Create a web client in Google Cloud with the redirect address `https://<your site>/api/google/callback`. Leave empty to hide the button |
| `LOGINS` | `id:salt:hash` entries, separated by commas. `npm run add-login` writes them. Never a password |
| `SESSION_SECRET` | 32 or more random characters: `openssl rand -hex 32`. Changing it signs everyone out and closes their old chats |

On Vercel, set these under Settings, Environment Variables, then redeploy. Every push to `main` deploys.

### Mock mode

A word in the message picks the scripted run:

| Word | What happens |
| --- | --- |
| `video`, `animate` | A plan, progress, then a video |
| `which`, `style` | The agent asks a question first |
| `expensive` | Over the cost cap, so it is refused |
| `fail` | A task fails |
| `credit` | Out of credit |
| `drop` | The connection cuts out, then re-attaches |
| anything else | An image. In Guided, a plan to approve first |

## How I built it

I used Claude Code (AI) heavily, for code, tests and docs. The product choices, the limits above and
what to leave out are mine to explain. The plans and design notes it worked from are in
[`docs/superpowers`](docs/superpowers), unedited, so you can see how it went.
