/**
 * Voice chat controls: join, mute, deafen, push-to-talk, and voice settings.
 */
import { useEffect, useState } from 'react';
import { updateSettings, useSettings } from '../settings';
import { MicHelp } from './MicHelp';
import type { useVoice } from './useVoice';
import './voice.css';

type Voice = ReturnType<typeof useVoice>;

const MIC_NOTE: Partial<Record<Voice['mic'], string>> = {
  'host-muted': 'The host muted your microphone. You can still listen.',
  insecure: 'The microphone only works on the secure (https) site. You can still listen.',
  listening: 'No microphone found. You can still listen.',
};

export function VoicePanel({ voice }: { voice: Voice }) {
  const settings = useSettings();
  const [showSettings, setShowSettings] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const ptt = settings.voiceMode === 'push-to-talk';
  const connected = voice.status === 'on' || voice.status === 'reconnecting';

  // Laptop push-to-talk: hold the space bar (unless typing in a box).
  useEffect(() => {
    if (!connected || !ptt) return;
    const typing = (e: KeyboardEvent) =>
      e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !typing(e)) {
        e.preventDefault();
        voice.setPushToTalk(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') voice.setPushToTalk(false);
    };
    const release = () => voice.setPushToTalk(false); // e.g. switched tabs while holding
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', release);
    };
  }, [connected, ptt, voice]);

  if (!connected) {
    return (
      <div className="voice-panel">
        <button
          className="btn btn-primary btn-big"
          onClick={() => void voice.join()}
          disabled={voice.status === 'connecting'}
        >
          {voice.status === 'connecting' ? 'Joining voice…' : '🎙 Join the voice chat'}
        </button>
        {voice.error && (
          <p className="voice-note is-error" role="alert">
            {voice.error}
          </p>
        )}
      </div>
    );
  }

  const micBlocked = voice.mic === 'blocked';
  const micUnavailable =
    voice.mic === 'host-muted' || voice.mic === 'insecure' || voice.mic === 'listening';

  return (
    <div className="voice-panel">
      {voice.needsTapForSound && (
        <button className="btn btn-primary btn-big" onClick={() => void voice.allowSound()}>
          🔊 Tap to hear everyone
        </button>
      )}

      <div className="voice-controls">
        {ptt ? (
          <button
            className={`btn voice-ptt${voice.mic === 'live' ? ' is-live' : ''}`}
            disabled={micUnavailable || micBlocked || voice.deafened}
            // Pointer events cover mouse, touch and pen; "cancel/leave" stop a stuck mic.
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              voice.setPushToTalk(true);
            }}
            onPointerUp={() => voice.setPushToTalk(false)}
            onPointerCancel={() => voice.setPushToTalk(false)}
            onContextMenu={(e) => e.preventDefault()} // long-press menu on phones
          >
            {voice.mic === 'live' ? '🎙 Talking…' : '🎙 Hold to talk'}
          </button>
        ) : (
          <button
            className={`btn voice-mic${voice.mic === 'live' ? ' is-live' : ''}`}
            onClick={voice.toggleMute}
            disabled={micUnavailable || micBlocked || voice.deafened}
            aria-pressed={voice.mic !== 'live'}
          >
            {voice.mic === 'live' ? '🎙 Mic on' : '🔇 Muted'}
          </button>
        )}
        <button
          className={`btn btn-ghost${voice.deafened ? ' is-active' : ''}`}
          onClick={voice.toggleDeafen}
          aria-pressed={voice.deafened}
          title="Deafen: hear nobody and mute your mic"
        >
          {voice.deafened ? '🔈 Undeafen' : '🎧 Deafen'}
        </button>
        <button
          className="btn btn-ghost voice-gear"
          onClick={() => setShowSettings((s) => !s)}
          aria-expanded={showSettings}
          aria-label="Voice settings"
        >
          ⚙
        </button>
      </div>

      {voice.status === 'reconnecting' && <p className="voice-note">Voice reconnecting…</p>}
      {micBlocked && (
        <p className="voice-note is-error">
          Your browser blocked the microphone.{' '}
          <button className="link-inline" onClick={() => setShowHelp(true)}>
            How to fix it
          </button>
        </p>
      )}
      {MIC_NOTE[voice.mic] && <p className="voice-note">{MIC_NOTE[voice.mic]}</p>}
      {ptt && !micUnavailable && !micBlocked && (
        <p className="voice-note">Hold the button (or the space bar on a laptop) to talk.</p>
      )}

      {!settings.headphoneTipSeen && (
        <div className="voice-tip">
          <span>
            🎧 Tip: use earphones or headphones, so others don&apos;t hear an echo of themselves.
          </span>
          <button
            className="btn btn-ghost btn-tiny"
            onClick={() => updateSettings({ headphoneTipSeen: true })}
          >
            Got it
          </button>
        </div>
      )}

      {showSettings && (
        <div className="voice-settings">
          <fieldset>
            <legend>How do you talk?</legend>
            <label className="checkbox">
              <input
                type="radio"
                name="voice-mode"
                checked={!ptt}
                onChange={() => voice.setMode('open')}
              />
              Open mic (with a mute button)
            </label>
            <label className="checkbox">
              <input
                type="radio"
                name="voice-mode"
                checked={ptt}
                onChange={() => voice.setMode('push-to-talk')}
              />
              Push to talk (hold a button)
            </label>
          </fieldset>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.lowData}
              onChange={(e) => updateSettings({ lowData: e.target.checked })}
            />
            Low data mode
          </label>
          <p className="voice-note">
            Uses less mobile data: lower voice quality and fewer animations. Voice quality changes
            the next time you join voice.
          </p>
          <button className="btn btn-ghost btn-small" onClick={voice.leave}>
            Leave the voice chat
          </button>
        </div>
      )}

      {showHelp && (
        <MicHelp
          onRetry={() => {
            voice.retryMic();
            setShowHelp(false);
          }}
          onClose={() => setShowHelp(false)}
        />
      )}
    </div>
  );
}
