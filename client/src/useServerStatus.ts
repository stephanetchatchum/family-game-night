/**
 * Is the game server awake?
 *
 * Our free server (Render) falls asleep after 15 minutes with nobody playing and
 * needs up to about a minute to wake. Instead of a confusing error, we keep
 * knocking politely and show a friendly "waking up" message meanwhile.
 */
import { useEffect, useState } from 'react';
import { chooseServer } from './config';

export type ServerStatus = 'checking' | 'waking' | 'online' | 'offline';

const RETRY_EVERY_MS = 3_000;
const GIVE_UP_AFTER_MS = 90_000; // a cold start should never take longer than this
const SHOW_WAKING_AFTER_MS = 2_000; // don't flash the "waking" message on a fast reply

async function ping(signal: AbortSignal): Promise<boolean> {
  try {
    // Tries both routes to the game server; resolves once one of them answers.
    await Promise.race([
      chooseServer(),
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('stop')))),
    ]);
    return true;
  } catch {
    return false; // network error, timeout or server asleep: all mean "not yet"
  }
}

export function useServerStatus(): ServerStatus {
  const [status, setStatus] = useState<ServerStatus>('checking');

  useEffect(() => {
    const controller = new AbortController();
    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wakingTimer = setTimeout(
      () => setStatus((s) => (s === 'checking' ? 'waking' : s)),
      SHOW_WAKING_AFTER_MS,
    );

    const attempt = async () => {
      const awake = await ping(controller.signal);
      if (controller.signal.aborted) return;
      if (awake) {
        clearTimeout(wakingTimer);
        setStatus('online');
      } else if (Date.now() - startedAt > GIVE_UP_AFTER_MS) {
        setStatus('offline');
      } else {
        timer = setTimeout(attempt, RETRY_EVERY_MS);
      }
    };
    void attempt();

    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(wakingTimer);
    };
  }, []);

  return status;
}
