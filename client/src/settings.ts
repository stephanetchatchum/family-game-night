/**
 * Personal settings, remembered on this device only (never sent to the server).
 */
import { useSyncExternalStore } from 'react';

export interface Settings {
  /** Open mic (talk freely, mute button) or push-to-talk (hold a button to talk). */
  voiceMode: 'open' | 'push-to-talk';
  /** Lower voice quality, fewer animations: for expensive or slow mobile data. */
  lowData: boolean;
  /** Per-cousin voice volume, 0 to 1.5 (keyed by user id). */
  volumes: Record<string, number>;
  /** The "use headphones" tip is shown once. */
  headphoneTipSeen: boolean;
}

const KEY = 'fgn.settings';
const DEFAULTS: Settings = {
  voiceMode: 'open',
  lowData: false,
  volumes: {},
  headphoneTipSeen: false,
};

function load(): Settings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return DEFAULTS;
  }
}

let current = load();
const listeners = new Set<() => void>();

function applyToPage(settings: Settings) {
  // CSS uses this to switch off decorative animations in low data mode.
  document.documentElement.classList.toggle('low-data', settings.lowData);
}
applyToPage(current);

export function getSettings(): Settings {
  return current;
}

export function updateSettings(change: Partial<Settings>): void {
  current = { ...current, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage unavailable: the setting still applies until the page closes */
  }
  applyToPage(current);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React hook: re-renders when settings change. */
export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings);
}
