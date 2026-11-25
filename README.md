# Big Mammy's Family Game Night

Browser games for Big Mammy's grandchildren: link in, sign in, play, and talk by voice.
No installs, no ads, no tracking, and you need the family code to get in.

> **Status:** Phase 1, milestone 3. Family code, accounts, character creator and the
> live family lobby (fire circle, ready, host tools, waves, reconnecting) work. Voice,
> leaderboard, family guide, admin page and deployment come in the next milestones.

## What's in this folder

| Folder    | What it is                                                                                          |
| --------- | --------------------------------------------------------------------------------------------------- |
| `client/` | The website (React + Vite). What the family sees in their browser.                                  |
| `server/` | The game server (Node + Colyseus). Decides everything: who's in, whose turn, who holds which cards. |
| `shared/` | Code both sides use: types, constants, and (later) the game rules themselves.                       |
| `docs/`   | Decisions log, free-tier limits and the group rules for the Family guide.                           |

## Run it on your laptop

You need **Node.js 22 or newer** (`node -v` to check).

1. Install everything (only needed once, or after pulling new changes):

   ```powershell
   npm install
   ```

2. Create your settings file. Copy `.env.example` to `.env` and fill in `FAMILY_CODE`
   and `ADMIN_SETUP_CODE` (a private code only the admins know; you type it once when
   signing up as Stephane, Precious or Andin). `.env` is ignored by git, so it never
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
on **private** networks only. (The microphone needs HTTPS on phones, so voice testing on
phones will use the deployed site; we'll cover this in milestone 4.)

**Testing with several cousins on one laptop:** each browser profile keeps one sign-in.
Open the site at `http://localhost:5173` in one tab and `http://127.0.0.1:5173` in
another (they count as different sites), or use a private/incognito window.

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
- **`npm install` fails**: delete `node_modules` and `package-lock.json`, and run it again.
- **Port 5173 already in use**: another `npm run dev` is still running. Close that terminal.

## Deploying

Written up in milestone 7 (Render + Cloudflare Pages + Neon + LiveKit Cloud). See
[`docs/decisions.md`](docs/decisions.md) for the free-tier limits we accepted.
