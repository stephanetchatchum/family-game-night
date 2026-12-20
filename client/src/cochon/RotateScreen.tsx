/**
 * The chase is played sideways. On a phone held upright this covers the whole screen
 * until it's turned. Android phones get a button that goes full screen and turns the
 * picture by itself (browsers only allow that after a tap). iPhones can't be turned
 * by a website, so there it just asks.
 */
import { useEffect, useState } from 'react';

type LockableOrientation = ScreenOrientation & { lock?: (o: string) => Promise<void> };

const PORTRAIT_PHONE = '(orientation: portrait) and (pointer: coarse)';

function canAutoTurn(): boolean {
  const o = screen.orientation as LockableOrientation | undefined;
  return !!document.documentElement.requestFullscreen && typeof o?.lock === 'function';
}

async function turnSideways(): Promise<boolean> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    await (screen.orientation as LockableOrientation).lock!('landscape');
    return true;
  } catch {
    return false;
  }
}

export function RotateScreen() {
  const [upright, setUpright] = useState(() => matchMedia(PORTRAIT_PHONE).matches);
  const [dismissed, setDismissed] = useState(false);
  const [autoFailed, setAutoFailed] = useState(false);

  useEffect(() => {
    const query = matchMedia(PORTRAIT_PHONE);
    const onChange = () => setUpright(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  // Leaving the chase: give the phone back its normal screen.
  useEffect(
    () => () => {
      (screen.orientation as LockableOrientation | undefined)?.unlock?.();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    },
    [],
  );

  if (!upright || dismissed) return null;
  const auto = canAutoTurn() && !autoFailed;
  return (
    <div className="rotate-screen" role="dialog" aria-label="Turn your phone sideways">
      <div className="rotate-phone" aria-hidden="true">
        📱
      </div>
      <h2>Turn your phone sideways</h2>
      <p>
        The chase is played with your phone on its side: joystick on the left, buttons on the right.
      </p>
      {auto ? (
        <button
          className="btn btn-primary rotate-go"
          onClick={() => void turnSideways().then((ok) => ok || setAutoFailed(true))}
        >
          ↻ Turn it for me
        </button>
      ) : (
        <p className="rotate-tip">
          Tip: if it doesn’t turn, switch off your phone’s rotation lock.
        </p>
      )}
      <button className="rotate-skip" onClick={() => setDismissed(true)}>
        Play upright anyway
      </button>
    </div>
  );
}
