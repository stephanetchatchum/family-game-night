# Putting the site online

About an hour, all free, no credit card. You'll end up with:

| Piece       | Service                      | Address (example)                                 |
| ----------- | ---------------------------- | ------------------------------------------------- |
| Code        | GitHub (private repo)        | github.com/you/family-game-night                  |
| Database    | Neon (Postgres)              | —                                                 |
| Game server | Render (Frankfurt)           | `https://fgn-game-server-eu.onrender.com`         |
| Website     | Cloudflare Pages             | `https://family-game-night.YOUR-NAME.workers.dev` |
| Voice       | LiveKit Cloud (already done) | —                                                 |

Do the steps in order: each one needs an address from the one before.
**Never paste secrets into chat, GitHub or the WhatsApp group.** They only go into the
services' "Environment variables" screens.

---

## 1. Put the code on GitHub (private)

1. On github.com: **New repository** → name `family-game-night` → **Private** → don't add a
   README → **Create**.
2. In a terminal in the project folder (copy the two commands GitHub shows under
   "…or push an existing repository"), something like:

   ```powershell
   git remote add origin https://github.com/YOUR-NAME/family-game-night.git
   git push -u origin main
   ```

3. On GitHub, check that `.env` and `server/.data` are **not** in the list of files
   (they're ignored on purpose).

## 2. Create the database (Neon)

1. Sign up at neon.com (GitHub login is fine). Create a project named
   `family-game-night`, region closest to most cousins (e.g. Frankfurt for Europe/Africa).
2. On the project dashboard click **Connect**, tick **Connection pooling**, and copy the
   connection string. It looks like
   `postgresql://user:password@ep-…-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require`.
3. Keep it for step 3 (it's a secret). The server creates the tables itself on first start.

## 3. Start the game server (Render)

1. Sign up at render.com with your GitHub account and allow it to see the
   `family-game-night` repository.
2. **New → Blueprint** → pick the repository. Render reads `render.yaml` and asks for:

   | Setting                                                | What to put                                                 |
   | ------------------------------------------------------ | ----------------------------------------------------------- |
   | `FAMILY_CODE`                                          | the family code (same as your `.env`)                       |
   | `ADMIN_SETUP_CODE`                                     | same as your `.env`                                         |
   | `DATABASE_URL`                                         | the Neon string from step 2                                 |
   | `CLIENT_ORIGINS`                                       | `https://placeholder.workers.dev` for now (fixed in step 5) |
   | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | same as your `.env`                                         |

3. Click **Apply**. The first build takes a few minutes. When it says **Live**, copy the
   service address (e.g. `https://fgn-game-server.onrender.com`).
4. Check it: open `https://YOUR-SERVER.onrender.com/api/health`. You should see
   `{"ok":true,…}`.

## 4. Publish the website (Cloudflare Workers)

Cloudflare now uses **Workers** for new sites (the old "Pages" button is gone). The repo's
`wrangler.jsonc` tells it to serve the built website.

1. Sign up at dash.cloudflare.com → **Compute → Workers & Pages → Create application** →
   **Import a repository** → connect GitHub → pick `family-game-night`.
2. Settings on the next screen:

   | Setting        | Value                                                                        |
   | -------------- | ---------------------------------------------------------------------------- |
   | Project name   | `family-game-night` (becomes part of the address)                            |
   | Build command  | `npm ci --include=dev && npm run build -w shared && npm run build -w client` |
   | Deploy command | `npx wrangler deploy` (usually filled in already)                            |
   | Root directory | leave empty                                                                  |

3. Put your Render address into the build command (it's baked into the website when it's
   built; it isn't secret):
   `npm ci --include=dev && npm run build -w shared && VITE_SERVER_URL=https://YOUR-SERVER.onrender.com npm run build -w client`
   (Node 24 is picked up from the `.node-version` file in the repo.)
4. **Deploy**. When it finishes, copy the address, e.g.
   `https://family-game-night.YOUR-NAME.workers.dev`.

If you change `VITE_SERVER_URL` later, start a new deployment so the website is rebuilt.

## 5. Connect the two

Back in **Render → your service → Environment**, set `CLIENT_ORIGINS` to the exact website
address from step 4 (e.g. `https://family-game-night.YOUR-NAME.workers.dev`, no `/` at the end) and save.
Render restarts the server.

## 6. First visit

1. Open the website on your phone. The first load can show "Waking up the game room…"
   for up to a minute (free server, see below).
2. Enter the family code and sign up as **Stephane** (it asks for the admin setup code).
   Precious and Andin do the same on their phones; share the admin setup code with them
   privately.
3. Do the testing checklist below together before sharing the link in the family group.

## Moving the game server to Frankfurt (faster for Cameroon)

Render put the first server in **Oregon (USA)**, its default. From Cameroon every move then
crosses the Atlantic and America, and the database (Neon, Frankfurt) is far from it too.
`render.yaml` now asks for **Frankfurt**, under a new name (`fgn-game-server-eu`), because
Render can't move an existing server. Accounts and points live in the database, so nothing
is lost.

1. Push the code (`git push origin main`).
2. **Render → Blueprints** → open the family-game-night Blueprint → **Sync** (or **New →
   Blueprint** → the repository, if it doesn't show the new service). It offers to create
   `fgn-game-server-eu`. Fill in the same secrets as in step 3 above (copy them from the
   old service's **Environment** tab), with `CLIENT_ORIGINS` set to the website address.
3. When it says **Live**, open `https://fgn-game-server-eu.onrender.com/api/health`
   (Render shows the exact address) and check it says `{"ok":true,…}`.
4. **Cloudflare → your Worker → Settings → Build** → in the build command, change
   `VITE_SERVER_URL=` to the new address → save → **Deployments → Retry/Redeploy**.
5. Open the website and play a practice chase. Then delete the old `fgn-game-server` in
   Render (**Settings → Delete Web Service**), so it stops using free hours.

## How players reach the game server

There are two routes to the same game server, and the website uses whichever answers first:

- **Through the website's own address** (`/game/…`): a small Cloudflare Worker
  (`worker/index.js`) passes the traffic on to the server set as `GAME_SERVER` in
  `wrangler.jsonc`. Some mobile networks can't reach `onrender.com` directly, but they can
  always reach the website, and Cloudflare's own network then carries the traffic quickly
  to Frankfurt.
- **Straight to Render**, the old way (`VITE_SERVER_URL` in the Cloudflare build command),
  as a backup.

The Worker only runs for `/game/…`; the website's pages are served by Cloudflare directly,
so a problem in the gateway can't stop the site from loading. If you ever move the game
server, change both `GAME_SERVER` and `VITE_SERVER_URL`.

## Updating the site later

Commit and push to GitHub (`git push`). Render and Cloudflare rebuild automatically within
a few minutes. Database tables are upgraded automatically when the server starts.

---

## Testing checklist (Stephane, Precious, Andin)

Try on **one iPhone, one Android phone and one laptop**, ideally on mobile data too.

- [ ] Wrong family code is refused; the right one works (even typed in lower case).
- [ ] Sign up, design a character, and sign in again after closing the browser.
- [ ] Signing up as an admin nickname asks for the admin setup code.
- [ ] Everyone sees each other arrive at the fire; ready, wave and celebrate show for all.
- [ ] Voice: everyone hears everyone (wear earphones). Mute, deafen and push-to-talk work.
- [ ] iPhone: if there's no sound, "Tap to hear everyone" fixes it.
- [ ] Deny the microphone once: "How to fix it" explains the steps for that phone.
- [ ] Host mutes someone → they can't talk; unmute → they can again.
- [ ] Host removes someone → they see why, and can't come back for 10 minutes.
- [ ] Lock a phone for 30 seconds, unlock: it reconnects with the seat kept.
- [ ] Switch Wi-Fi off and on: the lobby reconnects by itself.
- [ ] Leaderboard and family guide open; admin page works for admins only.
- [ ] Admin resets a password; the cousin signs in with the temporary one and must change it.
- [ ] Low data mode (⚙ in voice) still lets you talk.

Write down anything odd (which phone, what happened) and send it to Stephane.

---

## Free-tier limits (honest version)

| Service          | Limit                                                                      | What you'll notice                       | If it becomes a problem                                                                                       |
| ---------------- | -------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Render           | Sleeps after 15 min with nobody connected; ~1 min to wake; 750 hours/month | First visitor waits on "Waking up…"      | Open the site 5 min before game night. Paid "Starter" removes sleep.                                          |
| Neon             | 1 GB storage, sleeps when idle                                             | Nothing (wakes in under a second)        | Plenty for this site                                                                                          |
| Cloudflare Pages | 500 builds/month                                                           | Nothing                                  | —                                                                                                             |
| LiveKit          | ~5,000 participant-minutes/month                                           | Voice stops until next month (no charge) | About 2 nights of 15 cousins × 2 h fit. Leave voice when not talking (Low data mode saves data, not minutes). |

A removal cooldown and login rate limits are kept in server memory, so they reset when
Render restarts the server.

## Troubleshooting

- **Website says "Can't reach the game room"**: open `/api/health` on the Render address.
  If it doesn't answer, look at Render → Logs.
- **Sign-up/sign-in fails with a network error, but /api/health works**: `CLIENT_ORIGINS`
  on Render doesn't exactly match the website address (https, no trailing `/`).
- **Render log: "DATABASE_URL is missing"**: set it (step 2/3). The server refuses to run
  without it in production, so no accounts get lost.
- **Render build fails at `tsc`**: make sure the build command includes `--include=dev`.
- **Voice "isn't switched on yet"**: the three `LIVEKIT_*` settings are missing on Render.
- **Phone can't use the microphone**: only works on the https website (not on
  `http://` addresses). Check the phone's browser settings with the in-app "How to fix it".
