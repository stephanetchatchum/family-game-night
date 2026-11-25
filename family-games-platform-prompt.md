# PROJECT BRIEF: "Big Mammy's Family Game Night" – an all-in-one multiplayer game site

You are my senior full-stack and game developer. We will build this together, phase by phase. Read this entire brief first. Most of your usual clarifying questions are already answered in Section 2 ("Decisions already made"), so do NOT re-ask them. Ask me only about real gaps or contradictions (max 4 questions, grouped), then propose a short plan and start Phase 1. Do not build everything at once.

## 1. Context

- I'm Stephane, an 18-year-old BSc Software Engineering student in Kigali, Rwanda. I can code, do 3D work (Blender, rigging), and I will help build models and test. I build everything on my own laptop.
- This is for my extended family: the grandchildren of our grandmother, "Big Mammy" (from English-speaking Cameroon). There are 24 grandchildren in total, but I expect only 10 to 15 online at the same time (some are young kids without phones). Ages roughly 13 to 25+, spread across many countries. Many don't know each other yet.
- The site's purpose is BONDING, not competition. Games are a reason to talk, laugh and get to know each other.
- Language: English everywhere. A French word-of-the-day / French round feature comes later.
- A WhatsApp group handles chat and announcements. This site handles the games.

## 2. Decisions already made (do not re-ask)

- **Visual style:** Cameroon-inspired, but SUBTLE. Warm, friendly colours with small touches of Cameroonian detail here and there (a pattern accent, a little illustration, a greeting). Cameroon must not be the centre of the design or overdone. Propose a palette and layout before coding.
- **Budget:** free tiers only for now. No paid services. If something free has a limit that could hurt us, tell me what it is and what the fallback is. I build and test on my own laptop.
- **Group size:** design for up to 15 players in a lobby at once, and handle up to 20 as a safety margin. Support several Check Game tables at once.
- **Voice:** an outside voice service (LiveKit) is fine. Open mic with a mute button by default, push-to-talk as an option.
- **Accounts:** no email. Nickname + password (hashed properly). Admins: Stephane, Precious and Andin. The admin can reset a cousin's password. Warn users on the sign-up screen not to reuse a real password from elsewhere.
- **Leaderboard:** monthly season board plus an all-time board.
- **Devices:** a mix of iPhone, Android and laptops. It must work well on all of them, including iPhone Safari (watch for microphone permission rules, audio that only starts after a tap, and WebRTC quirks) and desktop. Test on Safari, Chrome and Firefox.
- **Timeline:** no hard deadline. Check Game comes first.
- **Family guide page:** yes. Include a simple page with how to play each game and the group rules, using the same wording as the WhatsApp rules.

## 3. Hard constraints (these shape every decision)

1. **No installs.** Runs in a mobile or desktop browser. Link in, sign in, play.
2. **Cheap phones and slow or expensive data.** Keep initial load small (target under 5 MB for the lobby and card game, under 15 MB for 3D games), low-poly assets, compressed textures, 30 fps target on mid-range Android. Include a "Low data mode" (audio-only, reduced graphics, fewer network updates). Never require video.
3. **No cost to the players.** No payments, no ads, no tracking.
4. **Light accounts.** See Section 2. Family room code needed to enter.
5. **Safe for ages 13 to 25.** No public matchmaking: only people with the family room code can enter. Host and admins can kick or mute anyone. Add a simple report/mute button. No free text chat in games (voice is the main way to talk), so there is nothing to moderate beyond what the host controls.
6. **Server-authoritative.** The server decides game state and hidden information (hands in Check Game, werewolf roles, positions of hiders). Clients must never receive information they shouldn't have, so cheating via dev tools is impossible.
7. **Accessible and kind:** large touch targets, readable fonts, colour-blind-safe suit and role indicators, works in portrait and landscape.

## 4. Suggested tech stack (challenge it if you have better reasons)

- **Frontend:** TypeScript, React + Vite, PWA-installable (optional, not required).
- **3D:** Three.js via react-three-fiber (and drei), low-poly style, on-screen virtual joystick for mobile, WASD for desktop.
- **Realtime game server:** Node.js + TypeScript with Colyseus (or Socket.IO if you justify it). Rooms, authoritative state, reconnection support (players drop on bad networks and must be able to rejoin the same seat).
- **Voice:** LiveKit (WebRTC SFU) for rooms of up to ~15 to 20 people, with proximity/spatial audio handled client-side by adjusting volume and stereo pan by distance and direction. Verify the current free-tier limits and tell me before we commit. Fallback for small tables (up to 6): peer-to-peer WebRTC.
- **Database:** SQLite or free-tier hosted Postgres for accounts, password hashes (bcrypt or argon2), leaderboard and game history.
- **Hosting:** suggest a free option for the static frontend plus a small Node server (e.g., Fly.io, Render, Railway, Cloudflare). Be honest about cold starts, sleep policies and limits.
- Monorepo with clear folders: `/client`, `/server`, `/shared` (shared types and game rules), `/docs`.
- Include unit tests for game rules (especially Check Game and Werewolf voting) and a README with run, deploy and troubleshooting steps written for a student, not an expert.

## 5. Platform foundation (Phase 1)

- Landing page: enter family room code, then sign in or create an account (nickname + password), choose an avatar.
- Lobby: shows who is online, host controls, game picker, "ready" toggles, room code sharing.
- Voice chat in the lobby and in every game: mute, deafen, push-to-talk option, per-person volume, mic permission help screen (including iPhone steps), "Low data mode", headphone recommendation tip.
- Leaderboard: monthly and all-time points across games, with fun titles ("Check Champion", "Best Liar", "Master Hider"). Points reward participation too, so quiet or newer players don't feel left out.
- Host/admin tools: kick, mute, end game, reset a password, reset the leaderboard.
- Family guide page (see Section 2).
- Subtle Cameroon-inspired visual identity (see Section 2). Uncluttered and fast.
- Reconnect handling and graceful errors (bad network, tab sleeping, phone call interrupting).

## 6. GAME 1: Check Game (card game, built first)

Deck: standard 54 cards (52 plus 2 jokers: 1 red, 1 black). Players per table: 2 to 6 (host-configurable). Like Uno but with playing cards. The game is called "Check Game" because of the two things you must say: "Check" when you are down to one card, and "Game" when you play your last card.

**Core rule:** on your turn, play a card that matches the top card of the discard pile by SUIT or RANK, or play a special card. If you can't or don't want to, draw from the bank (draw pile).

**Special cards:**

- **Ace:** "A stops". The next player loses their turn.
- **7:** next player draws 2 from the bank.
- **Joker:** next player draws 4.
- **Jack ("J commands"):** the player names the suit that now rules the table (hearts, spades, diamonds, clubs).
- **King and Queen:** no special effect.
- **Jack and Joker can be played on anything.**
- **Finishing on a special card is allowed**, and its effect still applies to the next player.

**Calling out:**

- With ONE card left, you must press **CHECK** before the next player's turn. Forgetting costs 2 cards (host-configurable).
- When you play your LAST card, you must press **GAME**. Forgetting to call GAME means the finish is not counted and you draw 2 cards (host-configurable, with a clear on-screen warning and a short grace window so a laggy phone isn't punished unfairly).

**Room settings the host can toggle (families play this differently, so everything below is configurable):**

- **Stacking penalties** (7s and Jokers can be piled up so the draw count adds up and passes to the next player): ON by default.
- **Stacking style (choose one):**
  - _Colour-matched:_ a penalty can only be stacked with a card of the matching colour. A red 7 (hearts or diamonds) can be answered by the red Joker (or another red 7), never by the black Joker; black 7s and the black Joker work the same way.
  - _Any colour:_ any 7 or Joker can be stacked on any penalty, as long as it keeps the penalty going to the next player.
  - Ask me which should be the default, and show the active variant clearly on the table so nobody is confused.
- **Jack cancels a penalty** (variant, OFF by default): when a 7 or Joker is played on you, you may answer with a Jack to cancel the draw penalty. In this case you give up the Jack's command power (you do NOT get to name a suit; play simply continues). Show a clear prompt when this option is available.
- **Starting hand size:** configurable by the host (default 5, range 3 to 8).
- **Round format (choose one):**
  - _Single round:_ the first player to empty their hand wins the round. Quick and simple.
  - _Elimination tournament:_ play continues after the first player finishes, until only one player still holds cards. That last player is eliminated. Remaining players start a new round, repeating until a champion is left. (Confirm this interpretation with me.)
- **Say CHECK / say GAME** penalties ON/OFF and the number of penalty cards.

**Other rules (defaults, tell me if you spot ambiguity):**

- When the bank runs out, reshuffle the discard pile (keep the top card).
- If the first card flipped is special, treat it as a normal starting card with no effect, except a Jack, where the first player may name the suit.
- Scoring for the leaderboard: winner and finishing order get points. Everyone who finishes the round gets a small participation point. In elimination mode, the champion gets a bonus.

**UX:** smooth card animations, drag or tap to play, a clear indicator of whose turn it is and which suit rules the table, big CHECK and GAME buttons, a visible penalty counter when stacking, quick rematch button. Voice is ON by default so the table talks while playing.

**Server:** validate every move, keep hands private, handle disconnected players (auto-draw or bot takeover after a timeout, host can choose), and write unit tests covering all special-card interactions, stacking variants, the Jack-cancel variant and both round formats.

## 7. GAME 2: 3D Hide and Seek (built BEFORE Werewolf, as the testbed for 3D movement and proximity voice)

- Small 3D map (a house, a compound, or a market). 1 to 2 seekers (host-configurable), everyone else hides.
- Hiding phase (30 to 60 s): seekers are blindfolded or frozen, hiders run and hide.
- Seeking phase (3 to 5 min): seekers search. Hiders can talk, but their voice is spatial: seekers hear hiders louder and from the right direction as they get closer. Noisy hiders get found. Add an optional audio-level "hint" ripple for fairness.
- Tag a hider by getting close and pressing a button. Found hiders become spectators or join the seekers (host option).
- Winner: last hider found, or the seekers if everyone is found before the time runs out. Points to the leaderboard.
- This phase should produce the reusable systems: 3D scene loader, character controller, virtual joystick, camera, proximity voice, server position sync with interpolation, and mobile performance profiling on both iPhone and Android.

## 8. GAME 3: Werewolf, 3D active village version (built after Hide and Seek)

An actively played 3D version of Werewolf (not a narrated one), set in a small village with a Cameroonian feel (subtle): huts around a central square with a large palaver tree where people gather to settle matters. Low-poly, stylised, a bit funny and a bit spooky.

**Characters:** all players are PEOPLE (villagers), with a few customisable looks (clothes, colours, hair). No animals, so a wolf transformation is never confusing.

**Players:** 6 to 15 (up to 20 as a safety margin). Roles scale automatically with the number of players in the lobby (see table). The host can override.

| Players  | Werewolves | Hunter | Healer | Villagers |
| -------- | ---------- | ------ | ------ | --------- |
| 6 to 7   | 1          | 1      | 0      | rest      |
| 8 to 11  | 2          | 1      | 1      | rest      |
| 12 to 15 | 3          | 1      | 1      | rest      |
| 16 to 20 | 4          | 1      | 1      | rest      |

**Roles (version 1):** Werewolf, Villager, Hunter, Healer. There is NO Seer in the first version (I find it too easy to claim). Structure the code so roles are plug-ins and a Seer or Witch can be added later without rewrites. Roles are secret and assigned by the server.

- **Werewolf:** hunts at night.
- **Villager:** no power, just their voice, eyes and vote.
- **Healer:** guards one hut each night (cannot guard the same hut two nights in a row).
- **Hunter:** when eliminated (at night or by vote), immediately picks one player to take down with them. Make it a short dramatic moment.

**Each player has their own hut.**

**Night phase (active, in real time):**

1. Dusk: everyone walks to their own hut. The screen darkens. All voice is muted except where the rules below allow.
2. Werewolves transform into wolves inside their huts. Only wolves see this.
3. The Healer chooses a hut to guard, secretly, through the UI.
4. Wolves sneak out of their huts and walk to a secret meeting point. They must stay quiet. If a wolf's mic picks up noise above a threshold while sneaking, a visible "noise ripple" appears at their location, visible to any awake player nearby. Make the threshold adjustable. Detect loudness only (no audio is recorded or stored) and say so in the family guide.
5. At the meeting point, wolves can talk by proximity voice and vote on a victim.
6. The pack elects one representative to go to the victim's hut. They must reach it before dawn. The server resolves the attack: if the Healer guarded that hut, nobody dies. Otherwise the victim is eliminated, with a short, cartoonish, **non-graphic, no-gore** animation (for example, they get "knocked out" and fade into a ghost).
7. Awake players who sneak out can eavesdrop near the meeting point, but wolves can see anyone who gets close. This is intended.

**Day phase:**

1. Dawn: everyone gathers in the village square under the palaver tree. Announce who died or that nobody did.
2. Discussion with full voice (spatial audio in the square), time-limited (host-configurable, default 3 to 4 minutes).
3. Accusation and vote: the server tallies votes, handles ties (re-vote once, then no elimination), and eliminates one player.
4. **Eliminated players become ghosts: they can watch but are NOT allowed to speak or send any signals.** Their mic is fully muted for the rest of the game, so they can't reveal anyone's role by accident. Give ghosts a nice spectator camera so they're not bored, and show them a "waiting for the game to end" screen with a quick link to watch.

**Win conditions:** villagers win when all wolves are eliminated. Wolves win when they equal or outnumber the villagers.

**Technical notes:**

- The server owns roles, positions and phase timers. Send each client only what it is allowed to see (for example, wolves' positions only to wolves at night, unless the noise ripple triggers).
- Voice permission rules per phase and role (who can hear whom) are enforced via the voice server's permissions, not just in the UI.
- Small map, simple characters, fixed or follow camera, virtual joystick, low-poly assets, and level-of-detail for up to 15 to 20 players on a phone.
- Votes: implement a clear, tested vote-counting module (plurality, tie handling, abstain option) shared by the wolf vote and the day vote.

## 9. Assets (3D models, sounds, art)

- First choice: generate simple low-poly placeholder shapes procedurally in code, so we are never blocked.
- Then tell me EXACTLY which models you want (list with names, suggested poly budget and format). Preferred format: glTF/GLB, under 50k triangles for the whole scene, under 2k triangles per character. I will find or make them (free CC0 packs or my own Blender work) and upload them. Only use assets with licences that allow this use, and keep a `CREDITS.md`.
- Likely needs: stylised human character base mesh with a few animations (idle, walk, run, transform to wolf, attack, knocked-out), hut, palaver tree, village props, a simple house or compound map for hide and seek, card faces (can be code-drawn SVG), UI sounds, night ambience, wolf howl, footstep sounds.
- All audio must be royalty-free and small (compressed OGG or MP3).

## 10. How I want you to work

1. Do not re-ask what is in Section 2. Ask only about real gaps or contradictions (max 4), and include these confirmations: (a) the default Check Game stacking style (colour-matched or any colour), (b) whether the elimination tournament works as I described, (c) whether you recommend any change to the Werewolf role table now that there is no Seer.
2. Present a short architecture overview and a phased plan with milestones, and a list of what you need from me (assets, accounts, API keys, decisions). Explain anything that might cost money and how to avoid it.
3. Build in this order, finishing and testing each before the next:
   - **Phase 1:** Foundation (accounts, lobby, room codes, voice, leaderboard, family guide, deployment)
   - **Phase 2:** Check Game
   - **Phase 3:** 3D foundation and Hide and Seek
   - **Phase 4:** Werewolf
   - **Later ideas (do not build yet):** Scrabble-style word battle with French rounds, Ludo, Cochon Tapé, French word of the day, a family quiz about Big Mammy and the family tree, and a shared family cookbook page.
4. At the end of each phase, give me: what works, what is untested, how to run it locally, how to deploy it, and a testing checklist for me, Precious and Andin to play together before we open it to the whole family (and ask us to test on iPhone, Android and laptop).
5. Keep code clean, typed and commented so I can learn from it. Explain major decisions in plain language.
6. Be honest about limits (voice server quotas, free-tier hosting sleep, phone performance, WebRTC problems on strict networks or iPhone Safari) and propose fallbacks rather than promising everything will work perfectly.
7. If a requirement conflicts with another (for example, quality versus low-data), tell me and propose a trade-off. Do not silently pick one.

Start now: read this, ask your (few) remaining questions, and propose the plan for Phase 1.
