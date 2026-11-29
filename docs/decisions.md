# Decisions log

Every decision that shapes the code, with the reason, so future-you (or a new helper)
knows why things are the way they are. Newest at the bottom of each section.

## Platform

| Decision        | Choice                                                                                                                    | Why                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Hosting         | **Option A**: Cloudflare Pages (website) + Render free (game server) + Neon free (Postgres) + LiveKit Cloud free (voice)  | No card needed, least server admin. We accept the cold start ("Waking up the game room…" screen) and the voice cap below. |
| Play frequency  | About twice a month                                                                                                       | Fits LiveKit's free voice allowance (see limits).                                                                         |
| Realtime server | Colyseus 0.18                                                                                                             | Rooms, seat reconnection and per-player views (hidden hands/roles) built in.                                              |
| Local database  | PGlite (Postgres compiled to WebAssembly)                                                                                 | Same SQL as production Neon, nothing to install on the laptop.                                                            |
| Database code   | Plain SQL with a tiny `query()` wrapper (no ORM)                                                                          | Fewer tools to learn; what runs is exactly what you read. Migrations live in `server/src/db/migrations.ts`.               |
| Passwords       | argon2id (`@node-rs/argon2`, library defaults)                                                                            | Current best practice; prebuilt for Windows and Linux, nothing to compile                                                 |
| Sessions        | Random token in localStorage, sent as `Authorization: Bearer`; only a SHA-256 hash stored; 60 days, renews while used     | iPhone Safari blocks cookies between our two domains                                                                      |
| Admin nicknames | Reserved: signing up as one needs `ADMIN_SETUP_CODE`                                                                      | Otherwise a cousin could claim "Stephane" first and become an admin                                                       |
| Guessing limits | Family code: 10 wrong per IP per 15 min. Login: 20 per IP and 8 per nickname per 15 min. New accounts: 20 per IP per hour | Slows guessing, but still lets a family gathering on one Wi-Fi sign up together                                           |
| Secrets         | Only in `.env` (git-ignored) locally and the Render/Cloudflare dashboards in production                                   | The family code and keys never reach GitHub.                                                                              |
| Package manager | npm workspaces                                                                                                            | Comes with Node; nothing extra to install.                                                                                |
| TypeScript      | 6.0.x (not 7)                                                                                                             | typescript-eslint does not yet support TypeScript 7.                                                                      |

## Lobby

| Decision                 | Choice                                                                                             | Why                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Number of lobbies        | One family lobby (the fire circle), up to 20 cousins                                               | Everyone sees who's online; game tables (Phase 2) get their own rooms                       |
| Seats                    | Keyed by account, not connection                                                                   | Reloads, drops and second tabs keep the same seat and ready state                           |
| Dropped connections      | Seat held 60 s; the browser reconnects by itself, and rejoins every 4 s if the server restarted    | Phones on bad networks, phone calls, sleeping tabs                                          |
| Second tab or device     | The newest one wins; the old one shows "You're at the fire somewhere else"                         | No duplicate cousins in the circle                                                          |
| Host                     | First to arrive; passes to a connected admin, otherwise whoever has been there longest             | Always someone in charge                                                                    |
| Host and admin tools     | Pick the game, mute, remove (10-minute cooldown), make host. Only admins can mute or remove admins | Matches the brief: host and admins moderate                                                 |
| Rules shared             | `shared/src/lobbyRules.ts` is used by both the server (enforces) and the website (shows buttons)   | One source of truth                                                                         |
| Removal cooldown storage | In server memory                                                                                   | Simple. Known limit: a server restart within those 10 minutes lets the cousin back in early |
| Code loading             | Lobby and character screens load after sign-in                                                     | First screen stays ~75 KB on slow data                                                      |

## Voice

| Decision          | Choice                                                                                          | Why                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Provider          | LiveKit Cloud free plan; our server signs short-lived voice passes (6 h)                        | No audio passes through our server; the secret never reaches browsers    |
| Who can join      | Only cousins currently in the lobby                                                             | Voice follows the lobby: removed from the lobby means removed from voice |
| What can be sent  | Microphone only (never camera or screen), enforced in the pass                                  | "Never require video", and less to moderate                              |
| Host mute         | Enforced by LiveKit (publish permission removed), remembered until unmuted, even across rejoins | A modified browser can't get around it                                   |
| Starting voice    | Always from a tap; a "Tap to hear everyone" button if the phone still blocks sound              | iPhone Safari only allows audio and the mic after a tap                  |
| Modes             | Open mic with mute (default), or push-to-talk (hold a button, or the space bar)                 | From the brief                                                           |
| Deafen            | Silences everyone and mutes your mic                                                            | Quick break without leaving                                              |
| Per-person volume | Slider per cousin, saved on that device; uses Web Audio so it works on iPhone                   | Loud and quiet cousins                                                   |
| Low data mode     | Voice at ~12 kbps instead of ~24 kbps, no redundancy, and no decorative animations or confetti  | Expensive mobile data, cheap phones                                      |
| Download size     | Voice library (~155 KB) loads only after "Join the voice chat" is tapped and a pass is granted  | First screens stay small                                                 |
| Privacy           | Only "is this person talking" is measured; nothing is recorded or stored                        | Stated on the microphone help screen                                     |

## Look and art

| Decision         | Choice                                                                                       | Why                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Visual direction | **Village at dusk** with playful touches (chunky pop-out buttons, confetti, bouncy arrivals) | Picked by Stephane from three mockups (`docs/design/visual-directions.html`)              |
| Lobby            | A fire circle under the palaver tree; cousins walk in and sit around the fire                | Shows "who's here tonight" at a glance and feels like a gathering                         |
| Art pipeline     | Placeholders now; real art registered in `client/src/art/manifest.ts`                        | Art can arrive piece by piece with no code changes                                        |
| Characters       | Layered sprite sheets, greyscale and tinted in code; appearance saved as option IDs          | One file per option serves every colour; the same saved look works in 2D now and 3D later |
| Art list         | `docs/art-requests.md`                                                                       | Names, sizes, formats, frames and file-size budgets                                       |

## Free-tier limits we live with (checked November 2026)

| Service                 | Limit                                                                                  | What happens                                          | Fallback                                                                              |
| ----------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------- |
| LiveKit Cloud (Build)   | ~5,000 WebRTC participant-minutes/month, 100 concurrent participants                   | Hard cap: voice stops until next month, **no charge** | Low data mode; host can play voice-less; later move to self-hosted LiveKit (option B) |
| Render free web service | Sleeps after 15 min idle; ~1 min wake; 750 instance-hours/month; disk wiped on restart | Slow first load; never store data on Render's disk    | Neon for data; Oracle Always Free VM (option B) if sleep becomes annoying             |
| Neon free               | 1 GB storage per project, 100 compute-hours/month, sleeps after 5 min                  | A sub-second wake on first query                      | Plenty for accounts + leaderboard                                                     |
| GitHub Actions          | 2,000 min/month on private repos                                                       | CI stops until next month                             | Make the repo public (no secrets in it)                                               |

Voice budget: 15 people × 1 hour ≈ 900 participant-minutes. Twice a month at ~2 hours
each ≈ 3,600 minutes, which is inside 5,000 with some room. Longer or more frequent
nights will hit the cap.

## Check Game

| Rule                     | Decision                                                                                                                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Default stacking style   | **Any colour** (colour-matched available as a host toggle)                                                                                                                          |
| Colour-matched detail    | A red 7 can answer a red Joker (and vice versa); same for black                                                                                                                     |
| Elimination tournament   | Finishers are safe; the last player holding cards is out; next round restarts with fresh hands and one fewer player; the 2-player final is won by whoever finishes first (champion) |
| CHECK / GAME enforcement | Other players get a **"Caught you!"** button to catch a missed call; an automatic penalty applies as a backup if nobody catches it in time                                          |

## Cochon Tapé

| Question              | Decision                                                                                                                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Where it fits         | Phase 2, right after Check Game (reuses the cards, table screen and lobby). Ludo shows as "Coming soon" in Board games.                                                                                                                          |
| "Can't pass back"     | You can't pass on the exact card you just received (it's greyed out); you pass a different one                                                                                                                                                   |
| HIDE without a family | Costs a syllable and the round is dealt again (house rule, on by default; host can switch it off so it's simply refused)                                                                                                                         |
| Next round's starter  | The last round's cochon gets the 5th card and passes first                                                                                                                                                                                       |
| Race fairness         | Server arrival time minus half the measured round trip (capped at 150 ms). Hides within 40 ms are a tie: lower latency wins it, then a coin toss. The race closes 0.4 s after only one player is left, so near-simultaneous taps are all counted |
| Disconnected players  | Their card is passed for them after 4 s (or the timer). Away when the race starts = can't be the cochon (host option)                                                                                                                            |
| Points                | Everyone gets participation points; fewest syllables = 1st (ties share); the Cochon Tapé gets a "Bravest Cochon" bonus point                                                                                                                     |
| Chase                 | 2D for now; logic (`shared/src/cochon/chase.ts`) is separate from drawing so the 3D village can reuse it. Host: skip, safe hut, head start, time limit                                                                                           |

## Werewolf (Phase 4)

Version 1 roles: **Werewolf, Villager, Hunter, Seer.** The Healer is removed for now but
roles are plug-ins, so the Healer (or Witch) can come back without rewrites.

Proposed role table (host can override):

| Players               | Werewolves | Seer | Hunter | Villagers |
| --------------------- | ---------- | ---- | ------ | --------- |
| 6–7                   | 1          | 1    | 0      | 4–5       |
| 8–11                  | 2          | 1    | 1      | 4–7       |
| 12–15                 | 3          | 1    | 1      | 7–10      |
| 16–20 (safety margin) | 4          | 1    | 1      | 10–14     |

Why: the Seer gives the village real information, so at 6–7 players a single wolf
facing both a Seer and a Hunter would lose almost every game. We drop the Hunter there.
From 8 up the Hunter adds drama without tipping the balance. In the active 3D night the
Seer must physically walk to a hut to "peek", which costs time and risks being seen by
the wolves; that gives us a tuning knob if playtests show the village winning too often.
