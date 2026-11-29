/**
 * Host panel in the lobby: choose the Cochon Tapé options, then deal.
 * The host's last choices are remembered on their phone.
 */
import { useState } from 'react';
import {
  CHASE_MAP,
  DEFAULT_COCHON_SETTINGS,
  MIN_COCHON_PLAYERS,
  type CochonSettings,
} from '@fgn/shared';

interface Props {
  readyCount: number;
  onDeal: (settings: CochonSettings) => void;
}

const SETTINGS_KEY = 'fgn.cochonSettings';
const HUT_NAMES = ['Top right', 'Bottom right', 'Top middle', 'Bottom middle', 'Right middle'];

function loadSaved(): CochonSettings {
  try {
    return {
      ...DEFAULT_COCHON_SETTINGS,
      ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}'),
    };
  } catch {
    return DEFAULT_COCHON_SETTINGS;
  }
}

export function CochonSetup({ readyCount, onDeal }: Props) {
  const [s, setS] = useState<CochonSettings>(loadSaved);
  const set = (change: Partial<CochonSettings>) => setS((old) => ({ ...old, ...change }));

  const deal = () => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    } catch {
      /* not important */
    }
    onDeal(s);
  };

  return (
    <div className="check-setup-wrap">
      <details className="check-setup">
        <summary>Cochon Tapé options</summary>
        <div className="setup-grid">
          <label>
            Time to pass a card
            <select
              value={s.passSeconds}
              onChange={(e) => set({ passSeconds: Number(e.target.value) })}
            >
              {[10, 15, 20, 30].map((n) => (
                <option key={n} value={n}>
                  {n} seconds
                </option>
              ))}
              <option value={0}>No timer</option>
            </select>
          </label>
          <label className="setup-check">
            <input
              type="checkbox"
              checked={s.falseHidePenalty}
              onChange={(e) => set({ falseHidePenalty: e.target.checked })}
            />
            HIDE without a family costs a syllable
          </label>
          <label className="setup-check">
            <input
              type="checkbox"
              checked={s.excludeAway}
              onChange={(e) => set({ excludeAway: e.target.checked })}
            />
            Cousins whose connection dropped can&apos;t lose the race
          </label>
          <label className="setup-check">
            <input
              type="checkbox"
              checked={s.stamps}
              onChange={(e) => set({ stamps: e.target.checked })}
            />
            Funny cochon stamps
          </label>
          <label className="setup-check">
            <input
              type="checkbox"
              checked={s.chase}
              onChange={(e) => set({ chase: e.target.checked })}
            />
            The chase at the end
          </label>
          {s.chase && (
            <>
              <label>
                Safe hut
                <select
                  value={s.targetHut}
                  onChange={(e) => set({ targetHut: Number(e.target.value) })}
                >
                  <option value={-1}>A surprise (random)</option>
                  {CHASE_MAP.huts.map((_, i) => (
                    <option key={i} value={i}>
                      {HUT_NAMES[i] ?? `Hut ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Runner&apos;s head start
                <select
                  value={s.chaseHeadStart}
                  onChange={(e) => set({ chaseHeadStart: Number(e.target.value) })}
                >
                  {[0, 2, 3, 5, 8].map((n) => (
                    <option key={n} value={n}>
                      {n} seconds
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Chase time limit
                <select
                  value={s.chaseSeconds}
                  onChange={(e) => set({ chaseSeconds: Number(e.target.value) })}
                >
                  {[20, 30, 45, 60].map((n) => (
                    <option key={n} value={n}>
                      {n} seconds
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>
      </details>
      {readyCount < MIN_COCHON_PLAYERS ? (
        <p className="setup-hint">
          The deal button appears when {MIN_COCHON_PLAYERS} cousins are ready ({readyCount} so far).
        </p>
      ) : (
        <button className="btn btn-primary btn-big" onClick={deal}>
          🐷 Deal Cochon Tapé ({readyCount} ready)
        </button>
      )}
    </div>
  );
}
