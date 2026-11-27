/**
 * "My microphone doesn't work": step-by-step help for each kind of device.
 * The cousin's own device is listed first.
 */
type Platform = 'iphone' | 'android' | 'laptop';

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  // iPads report themselves as Macs; touch support gives them away.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) {
    return 'iphone';
  }
  if (/Android/.test(ua)) return 'android';
  return 'laptop';
}

const STEPS: Record<Platform, { title: string; steps: string[] }> = {
  iphone: {
    title: 'iPhone or iPad (Safari)',
    steps: [
      'Tap the "aA" button at the left of the address bar.',
      'Tap "Website Settings".',
      'Set "Microphone" to "Allow" (or "Ask").',
      'Come back here and tap "Try the microphone again".',
      'Still blocked? Open the Settings app → Safari → Microphone → "Ask" or "Allow".',
      'Using Chrome on iPhone? Settings app → Chrome → turn on Microphone.',
    ],
  },
  android: {
    title: 'Android (Chrome)',
    steps: [
      'Tap the icon at the left of the address bar (a lock or two sliders).',
      'Tap "Permissions" (or "Site settings").',
      'Set "Microphone" to "Allow".',
      'Come back here and tap "Try the microphone again".',
      'Still blocked? Phone Settings → Apps → Chrome → Permissions → Microphone → Allow.',
    ],
  },
  laptop: {
    title: 'Laptop (Chrome, Edge, Firefox, Safari)',
    steps: [
      'Click the icon at the left of the address bar (a lock or two sliders).',
      'Set "Microphone" to "Allow".',
      'Reload the page if your browser asks you to.',
      'Windows: Settings → Privacy & security → Microphone → let apps and your browser use it.',
      'Mac: System Settings → Privacy & Security → Microphone → turn on your browser.',
    ],
  },
};

export function MicHelp({ onRetry, onClose }: { onRetry: () => void; onClose: () => void }) {
  const mine = detectPlatform();
  const order: Platform[] = [
    mine,
    ...(['iphone', 'android', 'laptop'] as const).filter((p) => p !== mine),
  ];
  return (
    <div className="mic-help" role="dialog" aria-labelledby="mic-help-title">
      <h2 id="mic-help-title">Let the site use your microphone</h2>
      <p className="mic-help-intro">
        Your browser is blocking the microphone. You can still listen to everyone while you fix it.
      </p>
      {order.map((platform, index) => (
        <details key={platform} open={index === 0}>
          <summary>{STEPS[platform].title}</summary>
          <ol>
            {STEPS[platform].steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </details>
      ))}
      <p className="mic-help-intro">
        We only measure whether you&apos;re talking. Nothing you say is recorded or saved.
      </p>
      <div className="mic-help-actions">
        <button className="btn btn-primary" onClick={onRetry}>
          Try the microphone again
        </button>
        <button className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
