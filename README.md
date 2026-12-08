# Big Mammy's Family Game Night

A private game site for one big family spread across several countries. Cousins open a
link, meet around a virtual fire, talk by voice or chat, and play the card games they grew
up with. No installs, no ads, no tracking, and you need the family code to get in.

![The lobby: a village clearing at dusk](client/public/art/scenes/lobby-wide.webp)

## What you can do

- **Meet at the fire:** everyone has their own character, which walks in and sits in the
  circle. Voice chat, text chat, waving and celebrating.
- **Check Game** (2–6 players): match the top card, stack 7s and Jokers, and don't forget
  to say CHECK. Forget, and a cousin can catch you.
- **Cochon Tapé** (3–8 players, in testing): a fast game from French-speaking Cameroon. Pass
  cards until someone collects a family, then everyone races to hide. Be last four times and
  you run for the safe hut while your cousins chase you with pillows and rubber chickens.
- **Play with bots** when nobody else is online.
- **Leaderboard:** monthly and all-time, with points just for joining in.

Ludo, Werewolf and Hide and Seek come next.

## How it works

- **The server decides everything.** Each browser only receives its own player's cards, so
  developer tools can't reveal anyone else's hand.
- **Fair on slow connections.** The HIDE race measures each player's delay and allows for it
  (up to a limit), and a dropped phone gets its seat back.
- **Safe for teenagers.** A family code, host and admin moderation, reportable messages, and
  chat that is kept in memory instead of saved (except messages someone reports).
- **Light and free to run.** Small downloads for cheap phones, a low data mode, and free
  hosting tiers only.
- **Tested.** The game rules are pure functions, and the project has over 200 automated tests.

**Built with** React, Vite, TypeScript, Node.js, Colyseus (live multiplayer), Postgres and
LiveKit (voice). It runs on Cloudflare, Render and Neon.

The code was written with [Claude Code](https://claude.com/claude-code), from a
[written brief](family-games-platform-prompt.md) and the family's own house rules. The lobby
backgrounds were generated with ChatGPT.

## What's in this folder

| Folder    | What it is                                                                                          |
| --------- | --------------------------------------------------------------------------------------------------- |
| `client/` | The website (React + Vite). What the family sees in their browser.                                  |
| `server/` | The game server (Node + Colyseus). Decides everything: who's in, whose turn, who holds which cards. |
| `shared/` | Code both sides use: types, constants, and the game rules themselves.                               |
| `docs/`   | Decisions log, deployment guide, art list and testing checklists.                                   |

## Run it on your laptop

You need **Node.js 22 or newer** (`node -v` to check).

1. Install everything (only needed once, or after pulling new changes):

   ```powershell
   npm install
   ```

2. Create your settings file. Copy `.env.example` to `.env` and fill in `FAMILY_CODE`
   and `ADMIN_SETUP_CODE` (a private code only the admins know; you type it once when
   signing up with an admin nickname). `.env` is ignored by git, so it never
   ends up on GitHub.

   ```powershell
   Copy-Item .env.example .env
   ```

3. Start the website and server together:

   ```powershell
   npm run dev
   ```

4. Open <http://localhost:5173>, enter the family code, and create a player.

Your local accounts are saved in `server/.data/pglite` (a real Postgres database that
runs inside Node). To start fresh, stop the server and delete that folder.

**Testing on your phone:** connect the phone to the same Wi-Fi as the laptop, find the
laptop's IP address (`ipconfig`, look for "IPv4 Address"), and open
`http://<that-ip>:5173` on the phone. Windows Firewall may ask to allow Node: allow it
on **private** networks only.

**Testing on your own:** as host or admin, open **Test bots** on the Play tab and add some.

**Testing with several cousins on one laptop:** each browser profile keeps one sign-in.
Open the site at `http://localhost:5173` in one tab and `http://127.0.0.1:5173` in
another (they count as different sites), or use a private/incognito window.

**Voice chat:** create a free project at livekit.io, then put its URL, API key and API
secret in `.env` (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) and restart.
Phones only allow the microphone on **https** sites, so on your Wi-Fi (`http://`) phones
can listen but not talk; laptops on `localhost` can talk. Full phone testing happens on
the deployed site.

## Useful commands

| Command             | What it does                                          |
| ------------------- | ----------------------------------------------------- |
| `npm run dev`       | Start everything with live reload                     |
| `npm test`          | Run all unit tests                                    |
| `npm run lint`      | Look for likely bugs                                  |
| `npm run typecheck` | Check TypeScript types                                |
| `npm run format`    | Auto-format all code                                  |
| `npm run check`     | Everything CI checks (formatting, lint, types, tests) |
| `npm run build`     | Production build of all packages                      |

## Troubleshooting

- **"Server settings are invalid: FAMILY_CODE is missing"**: you have no `.env` file,
  or it has no `FAMILY_CODE=` line. See step 2.
- **"Can't reach the game room"** locally: is the server running? Look for
  "Game server ready" in the terminal. Port 2567 might be in use by another program.
- **"That nickname is reserved for an admin"**: the admin nicknames need the
  `ADMIN_SETUP_CODE` from `.env`. If it's empty, nobody can claim them.
- **"Too many tries"**: the login or family-code limit kicked in. Wait 15 minutes, or
  restart the server (limits are kept in memory).
- **"Database: the local database … was damaged"**: the server was stopped in the middle
  of saving (closed terminal, laptop shut down). It moved the damaged copy aside and
  started fresh, so local test accounts need to be created again. Stop the server with
  **Ctrl+C** when you can: that closes the database properly.
- **"Voice: mute failed: fetch failed (UNABLE_TO_VERIFY_LEAF_SIGNATURE…)"**: an antivirus
  (e.g. Avast) or company network is inspecting HTTPS. The server scripts already use
  `--use-system-ca` so Node trusts the same certificates as Windows; if you start the server
  another way, add that option.
- **Voice says "invalid token"**: the LiveKit API key and secret don't belong together.
  Create a new key in LiveKit Cloud and copy both (one copy each, no quotes) into `.env`.
- **`npm install` fails**: delete `node_modules` and `package-lock.json`, and run it again.
- **Port 5173 already in use**: another `npm run dev` is still running. Close that terminal.

## Deploying

Step-by-step guide (GitHub → Neon → Render → Cloudflare Workers), the testing checklist and
the free-tier limits: [`docs/deploy.md`](docs/deploy.md).
