/**
 * The family guide: how the site works, how to play each game, and the group rules.
 * The group rules come straight from docs/family-guide/group-rules.md (one source of
 * truth: edit that file when the WhatsApp rules change).
 */
import type { ReactNode } from 'react';
import { POINTS, TITLES } from '@fgn/shared';
import rulesMarkdown from '../../../docs/family-guide/group-rules.md?raw';
import { go } from '../navigation';
import './leaderboard.css';
import './guide.css';

interface GroupRule {
  number: number;
  title: string;
  text: string;
}

/** Reads lines like `1. **Purpose:** This group is…` from the rules file. */
function parseRules(markdown: string): { rules: GroupRule[]; closing: string } {
  const rules: GroupRule[] = [];
  let closing = '';
  for (const line of markdown.split(/\r?\n/)) {
    const match = /^(\d+)\.\s+\*\*(.+?):\*\*\s*(.*)$/.exec(line.trim());
    if (match) rules.push({ number: Number(match[1]), title: match[2]!, text: match[3]! });
    else if (line.startsWith('Admins:')) closing = line.trim();
  }
  return { rules, closing };
}

const { rules, closing } = parseRules(rulesMarkdown);

function Section({
  title,
  open,
  children,
}: {
  title: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="guide-section" open={open}>
      <summary>{title}</summary>
      <div className="guide-body">{children}</div>
    </details>
  );
}

export function GuidePage() {
  return (
    <div className="board-page guide-page">
      <header className="board-header">
        <button className="btn btn-ghost btn-small" onClick={() => go('lobby')}>
          ← Fire circle
        </button>
        <h1>Family guide</h1>
      </header>

      <p className="guide-intro">
        Welcome to Big Mammy&apos;s Game Night! This is a place for her grandchildren to play, laugh
        and get to know each other. Games are just the excuse: winning is for bragging rights only.
      </p>

      <Section title="Getting in" open>
        <ul>
          <li>
            You need the family code from the WhatsApp group. Never share it outside the family.
          </li>
          <li>
            Pick a nickname and a password. Use a new password just for this site, not one you use
            anywhere else.
          </li>
          <li>Forgot your password? Ask Stephane, Precious or Andin to reset it.</li>
          <li>You stay signed in on your phone, so you usually only do this once.</li>
        </ul>
      </Section>

      <Section title="The fire circle (lobby)">
        <ul>
          <li>
            Everyone online sits around the fire. When a cousin arrives, you&apos;ll see them walk
            in.
          </li>
          <li>
            Tap <b>I&apos;m ready</b> when you want to play. Wave 👋 and celebrate 🎉 to say hello.
          </li>
          <li>
            The <b>host</b> (👑) picks the game. The first person to arrive is the host; they can
            pass it on.
          </li>
          <li>
            The host and the admins can mute someone or ask them to leave for 10 minutes if needed.
          </li>
          <li>
            Bad connection? Your seat is saved for a minute and the site reconnects by itself.
          </li>
          <li>
            <b>Chat</b> is for the fire circle only (games use voice). Only the last 50 messages are
            kept, and nothing is saved. Tap a message to delete your own, or to <b>report</b>{' '}
            something unkind to the admins.
          </li>
        </ul>
      </Section>

      <Section title="Voice chat">
        <ul>
          <li>
            Tap <b>Join the voice chat</b> and allow the microphone. Use earphones so others
            don&apos;t hear an echo.
          </li>
          <li>
            <b>Mute</b> turns off your mic. <b>Deafen</b> mutes everyone for you (and your mic).
            Each cousin has a volume slider in &quot;Who&apos;s here&quot;.
          </li>
          <li>
            Prefer <b>push to talk</b>? Switch it on in ⚙. Hold the button (or the space bar on a
            laptop) to talk.
          </li>
          <li>
            iPhone: if you can&apos;t hear anyone, tap <b>Tap to hear everyone</b>. If the mic is
            blocked, tap <b>How to fix it</b>.
          </li>
          <li>
            On expensive mobile data, switch on <b>Low data mode</b> in ⚙.
          </li>
          <li>
            Privacy: the site only checks <i>whether</i> you are talking (to light up your ring).
            Nothing you say is recorded or saved. No video, ever.
          </li>
        </ul>
      </Section>

      <Section title="How to play Check Game">
        <p>
          Like Uno, but with a normal deck of 54 cards (52 plus a red and a black Joker), for 2 to 6
          players.
        </p>
        <ul>
          <li>
            <b>Your turn:</b> play a card that matches the top card by <b>suit</b> or <b>rank</b>,
            or a special card. Can&apos;t (or don&apos;t want to)? Draw one from the bank.
          </li>
          <li>
            <b>Ace</b> – &quot;A stops&quot;: the next player misses their turn.
          </li>
          <li>
            <b>7</b> – the next player draws 2.
          </li>
          <li>
            <b>Joker</b> – the next player draws 4.
          </li>
          <li>
            <b>Jack</b> – &quot;J commands&quot;: you choose the suit everyone must follow.
          </li>
          <li>
            <b>Jacks and Jokers</b> can be played on anything. King and Queen are normal cards.
          </li>
          <li>
            <b>Stacking:</b> answer a 7 or Joker with another 7 or Joker, and the draw adds up for
            the next player. (The host can change the stacking rules; the table always shows which
            rules are on.)
          </li>
          <li>
            <b>Say CHECK</b> once you're down to one card. Say <b>GAME</b> once you've played your
            last card. You have a few seconds; forget, and anyone can tap <b>Caught you!</b>: you
            draw 2.
          </li>
          <li>
            You may finish on a special card; its effect still hits the next player. Except: with
            only 2 players left holding cards, an <b>Ace can't be your last card</b>. It skips the
            other player, so it's your turn again with nothing to play, and you draw one.
          </li>
          <li>
            <b>Single round:</b> first to empty their hand wins. <b>Elimination:</b> the last player
            holding cards each round is out, until one champion is left.
          </li>
        </ul>
      </Section>

      <Section title="How to play Cochon Tapé">
        <p>
          A fast family game from French-speaking Cameroon, for 3 to 8 players. &quot;Cochon
          tapé&quot; means roughly &quot;beaten pig&quot;, all in good fun!
        </p>
        <ul>
          <li>
            A <b>family</b> is 4 cards of the same rank (four Aces, four Kings…). There are as many
            families as players, plus one Joker that belongs to no family.
          </li>
          <li>
            Everyone gets 4 cards; one player gets a 5th and starts. On your turn,{' '}
            <b>pass one card</b> to the next player. You can&apos;t pass on the card you just
            received (it&apos;s greyed out). Too slow? A card is passed for you.
          </li>
          <li>
            Got a family? Press <b>HIDE</b> (or the space bar, or swipe down on your cards). Then{' '}
            <b>everyone</b> must hide as fast as they can. The last one is the round&apos;s cochon
            and takes a syllable: <b>CO</b>, then <b>CHON</b>, then <b>TA</b>, then <b>PÉ</b>.
          </li>
          <li>
            Pressing HIDE without a family also costs a syllable (the host can switch this off).
          </li>
          <li>
            The first to collect all four is the <b>Cochon Tapé</b> and must run to the safe hut
            while everyone chases them with pillows and rubber chickens. Touch the hut (or survive
            the timer) and everyone cheers. It&apos;s a game: nobody gets mocked.
          </li>
          <li>
            Slow connection? The server measures each phone&apos;s delay and makes up for it, so
            nobody loses the race just because of their internet.
          </li>
        </ul>
      </Section>

      <Section title="Hide and Seek (coming soon)">
        <p>
          A small 3D map. Seekers wait while hiders run and hide, then hunt them down. Hiders can
          talk, but seekers hear them louder (and from the right direction) as they get closer!
        </p>
      </Section>

      <Section title="Werewolf (coming soon)">
        <p>
          A 3D village with a palaver tree. At night the werewolves sneak out (quietly!) and the
          Seer investigates; by day everyone talks and votes. Eliminated players become ghosts who
          watch in silence.
        </p>
      </Section>

      <Section title="Points and titles">
        <p>
          Everyone who plays a game to the end gets {POINTS.played} points, so taking part always
          counts. A win adds {POINTS.win}, second place {POINTS.second}, third {POINTS.third}, and
          an elimination champion gets a bonus {POINTS.championBonus}. There&apos;s a monthly board
          and an all-time board.
        </p>
        <ul>
          {TITLES.map((t) => (
            <li key={t.id}>
              {t.icon} <b>{t.label}</b>: {t.description.toLowerCase()}
            </li>
          ))}
        </ul>
        <button className="btn btn-ghost btn-small" onClick={() => go('leaderboard')}>
          See the leaderboard
        </button>
      </Section>

      <Section title="Group rules" open>
        <ol className="guide-rules">
          {rules.map((rule) => (
            <li key={rule.number} value={rule.number}>
              <b>{rule.title}:</b> {rule.text}
            </li>
          ))}
        </ol>
        {closing && <p className="guide-closing">{closing}</p>}
      </Section>
    </div>
  );
}
