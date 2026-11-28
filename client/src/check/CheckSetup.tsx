/**
 * Host panel in the lobby: choose the Check Game rules, then deal.
 * Families play differently, so every rule from the brief is a choice here.
 */
import { useState } from 'react';
import { DEFAULT_CHECK_SETTINGS, type CheckSettings, type DropPolicy } from '@fgn/shared';

interface Props {
  readyCount: number;
  onDeal: (settings: CheckSettings, dropPolicy: DropPolicy) => void;
}

const SETTINGS_KEY = 'fgn.checkSettings';

function loadSaved(): CheckSettings {
  try {
    return { ...DEFAULT_CHECK_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return DEFAULT_CHECK_SETTINGS;
  }
}

export function CheckSetup({ readyCount, onDeal }: Props) {
  // The host's last choices are remembered on their phone.
  const [s, setS] = useState<CheckSettings>(loadSaved);
  const [dropPolicy, setDropPolicy] = useState<DropPolicy>('bot');
  const set = (change: Partial<CheckSettings>) => setS((old) => ({ ...old, ...change }));

  const deal = () => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    } catch {
      /* not important */
    }
    onDeal(s, dropPolicy);
  };

  return (
    <div className="check-setup-wrap">
      <details className="check-setup">
        <summary>Check Game rules</summary>
        <SetupFields s={s} set={set} dropPolicy={dropPolicy} setDropPolicy={setDropPolicy} />
      </details>
      {readyCount < 2 ? (
        <p className="setup-hint">
          The deal button appears when 2 cousins are ready ({readyCount} so far).
        </p>
      ) : (
        <button className="btn btn-primary btn-big" onClick={deal}>
          🃏 Deal the cards ({readyCount} ready)
        </button>
      )}
    </div>
  );
}

function SetupFields(props: {
  s: CheckSettings;
  set: (change: Partial<CheckSettings>) => void;
  dropPolicy: DropPolicy;
  setDropPolicy: (p: DropPolicy) => void;
}) {
  const { s, set, dropPolicy, setDropPolicy } = props;
  return (
    <div className="setup-grid">
      <label>
        Round format
        <select
          value={s.format}
          onChange={(e) => set({ format: e.target.value as CheckSettings['format'] })}
        >
          <option value="single">Single round (first out wins)</option>
          <option value="elimination">Elimination tournament</option>
        </select>
      </label>
      <label>
        Cards each
        <select value={s.handSize} onChange={(e) => set({ handSize: Number(e.target.value) })}>
          {[3, 4, 5, 6, 7, 8].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label>
        Stacking 7s and Jokers
        <select
          value={s.stacking ? s.stackingStyle : 'off'}
          onChange={(e) =>
            e.target.value === 'off'
              ? set({ stacking: false })
              : set({ stacking: true, stackingStyle: e.target.value as 'any' | 'colour' })
          }
        >
          <option value="any">On, any colour</option>
          <option value="colour">On, same colour only</option>
          <option value="off">Off</option>
        </select>
      </label>
      <label className="setup-check">
        <input
          type="checkbox"
          checked={s.jackCancels}
          onChange={(e) => set({ jackCancels: e.target.checked })}
        />
        A Jack cancels a 7 or Joker penalty
      </label>
      <label>
        Forgot to say CHECK
        <select
          value={s.checkPenalty}
          onChange={(e) => set({ checkPenalty: Number(e.target.value) })}
        >
          <option value={0}>No penalty</option>
          {[1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>
              +{n} cards
            </option>
          ))}
        </select>
      </label>
      <label>
        Forgot to say GAME
        <select
          value={s.gamePenalty}
          onChange={(e) => set({ gamePenalty: Number(e.target.value) })}
        >
          <option value={0}>No penalty</option>
          {[1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>
              +{n} cards (finish doesn&apos;t count)
            </option>
          ))}
        </select>
      </label>
      <label>
        If someone&apos;s connection drops
        <select value={dropPolicy} onChange={(e) => setDropPolicy(e.target.value as DropPolicy)}>
          <option value="bot">A bot plays for them</option>
          <option value="auto-draw">They just draw a card</option>
        </select>
      </label>
    </div>
  );
}
