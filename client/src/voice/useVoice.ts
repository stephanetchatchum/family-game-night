/**
 * Voice chat for the lobby, through LiveKit.
 *
 * Phone rules this code respects:
 *  - Browsers (iPhone Safari especially) only allow sound and the microphone after a
 *    TAP, so voice starts from a button, never by itself. If sound is still blocked,
 *    we show a "Tap to hear everyone" button.
 *  - The microphone only works on https:// pages (or localhost on a laptop).
 *  - The voice library is big, so it's only downloaded when someone joins voice.
 *
 * Audio only, always: we never ask for the camera.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Room, RemoteParticipant } from 'livekit-client';
import { userIdFromVoiceIdentity } from '@fgn/shared';
import { ApiRequestError, api } from '../api';
import { getSettings, updateSettings } from '../settings';

export type VoiceStatus = 'off' | 'connecting' | 'on' | 'reconnecting' | 'error';

/**
 * Why the microphone isn't sending:
 *  live        talking is possible (open mic, or holding push-to-talk)
 *  muted       you muted yourself (or push-to-talk not held)
 *  host-muted  the host or an admin muted you
 *  blocked     the browser refused the microphone (see the help screen)
 *  insecure    the page isn't https, so browsers hide the microphone
 *  listening   listen-only: you chose not to use a microphone
 */
export type MicState = 'live' | 'muted' | 'host-muted' | 'blocked' | 'insecure' | 'listening';

export interface VoiceState {
  status: VoiceStatus;
  mic: MicState;
  deafened: boolean;
  /** Cousins (user ids) whose voice is active right now, including you. */
  speaking: Set<number>;
  /** Sound is blocked until the next tap (mostly iPhone). */
  needsTapForSound: boolean;
  error: string | null;
}

const INITIAL: VoiceState = {
  status: 'off',
  mic: 'muted',
  deafened: false,
  speaking: new Set(),
  needsTapForSound: false,
  error: null,
};

function micAvailable(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

export function useVoice({ mutedByHost, myUserId }: { mutedByHost: boolean; myUserId: number }) {
  const [state, setState] = useState<VoiceState>(INITIAL);
  const roomRef = useRef<Room | null>(null);
  const audioBox = useRef<HTMLDivElement | null>(null);
  /** What the cousin wants (separate from what's allowed): open-mic muted or not. */
  const selfMuted = useRef(false);
  const deafened = useRef(false);
  const pttHeld = useRef(false);

  const patch = useCallback((change: Partial<VoiceState>) => {
    setState((s) => ({ ...s, ...change }));
  }, []);

  /** A hidden box in the page where remote audio elements live. */
  const ensureAudioBox = () => {
    if (!audioBox.current) {
      const box = document.createElement('div');
      box.hidden = true;
      box.dataset.voiceAudio = '';
      document.body.appendChild(box);
      audioBox.current = box;
    }
    return audioBox.current;
  };

  /** Apply saved volumes (and deafen) to one cousin. */
  const applyVolume = useCallback((participant: RemoteParticipant) => {
    const userId = userIdFromVoiceIdentity(participant.identity);
    const saved = userId !== null ? getSettings().volumes[String(userId)] : undefined;
    participant.setVolume(deafened.current ? 0 : (saved ?? 1));
  }, []);

  /** Turn the microphone on or off to match what's wanted and allowed. */
  const syncMic = useCallback(
    async (hostMuted: boolean) => {
      const room = roomRef.current;
      if (!room) return;
      if (!micAvailable()) {
        patch({ mic: 'insecure' });
        return;
      }
      const ptt = getSettings().voiceMode === 'push-to-talk';
      const wantsToTalk = ptt ? pttHeld.current : !selfMuted.current;
      const allowed = !hostMuted && !deafened.current;
      const on = wantsToTalk && allowed;
      try {
        await room.localParticipant.setMicrophoneEnabled(on);
        patch({ mic: hostMuted ? 'host-muted' : on ? 'live' : 'muted' });
      } catch (error) {
        const name = (error as DOMException).name;
        if (name === 'NotAllowedError' || name === 'SecurityError') patch({ mic: 'blocked' });
        else if (name === 'NotFoundError') patch({ mic: 'listening' });
        else patch({ mic: 'blocked' });
      }
    },
    [patch],
  );

  /** Join voice. MUST be called from a tap/click (browser sound rules). */
  const join = useCallback(async () => {
    if (roomRef.current) return;
    patch({ status: 'connecting', error: null });
    try {
      // Pass first: if voice is off or we're refused, don't download the voice library.
      const { url, token } = await api.voiceToken();
      const lk = await import('livekit-client');
      const lowData = getSettings().lowData;
      const room = new lk.Room({
        adaptiveStream: true,
        dynacast: true,
        webAudioMix: true, // makes per-person volume work on iPhone too
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        publishDefaults: {
          // Speech quality is plenty for chatting; low data mode squeezes it further.
          audioPreset: lowData ? { maxBitrate: 12_000 } : lk.AudioPresets.speech,
          dtx: true, // send almost nothing while you're silent
          red: !lowData, // extra resilience on bad networks, at a small data cost
        },
      });
      roomRef.current = room;

      room
        .on(lk.RoomEvent.TrackSubscribed, (track, _pub, participant) => {
          if (track.kind !== lk.Track.Kind.Audio) return;
          ensureAudioBox().appendChild(track.attach());
          applyVolume(participant);
        })
        .on(lk.RoomEvent.TrackUnsubscribed, (track) => {
          track.detach().forEach((el) => el.remove());
        })
        .on(lk.RoomEvent.ParticipantConnected, (participant) => applyVolume(participant))
        .on(lk.RoomEvent.ActiveSpeakersChanged, (speakers) => {
          const ids = speakers
            .map((p) => userIdFromVoiceIdentity(p.identity))
            .filter((id): id is number => id !== null);
          patch({ speaking: new Set(ids) });
        })
        .on(lk.RoomEvent.AudioPlaybackStatusChanged, () => {
          patch({ needsTapForSound: !room.canPlaybackAudio });
        })
        .on(lk.RoomEvent.Reconnecting, () => patch({ status: 'reconnecting' }))
        .on(lk.RoomEvent.Reconnected, () => patch({ status: 'on' }))
        .on(lk.RoomEvent.ParticipantPermissionsChanged, (_prev, participant) => {
          // The host muted or unmuted us: LiveKit changed what we may publish.
          if (participant === room.localParticipant) {
            void syncMic(!room.localParticipant.permissions?.canPublish);
          }
        })
        .on(lk.RoomEvent.Disconnected, () => {
          roomRef.current = null;
          audioBox.current?.replaceChildren();
          setState({ ...INITIAL });
        });

      await room.connect(url, token, { autoSubscribe: true });
      await room.startAudio().catch(() => undefined); // may need another tap on iPhone
      patch({ status: 'on', needsTapForSound: !room.canPlaybackAudio });
      await syncMic(!room.localParticipant.permissions?.canPublish);
    } catch (error) {
      roomRef.current?.disconnect();
      roomRef.current = null;
      patch({
        status: 'error',
        error:
          error instanceof ApiRequestError
            ? error.message
            : "Couldn't connect to voice. Check your internet and try again.",
      });
    }
  }, [applyVolume, patch, syncMic]);

  const leave = useCallback(() => {
    void roomRef.current?.disconnect();
    roomRef.current = null;
    setState({ ...INITIAL });
  }, []);

  // Leave voice when the lobby screen closes.
  useEffect(() => () => void roomRef.current?.disconnect(), []);

  // Host mute changes arrive through the lobby too: keep the button state in sync.
  useEffect(() => {
    if (roomRef.current) void syncMic(mutedByHost);
  }, [mutedByHost, syncMic]);

  const toggleMute = useCallback(() => {
    selfMuted.current = !selfMuted.current;
    void syncMic(mutedByHost);
  }, [mutedByHost, syncMic]);

  const toggleDeafen = useCallback(() => {
    deafened.current = !deafened.current;
    roomRef.current?.remoteParticipants.forEach(applyVolume);
    patch({ deafened: deafened.current });
    void syncMic(mutedByHost); // deafened also means not talking
  }, [applyVolume, mutedByHost, patch, syncMic]);

  const setPushToTalk = useCallback(
    (held: boolean) => {
      if (pttHeld.current === held) return;
      pttHeld.current = held;
      void syncMic(mutedByHost);
    },
    [mutedByHost, syncMic],
  );

  const setMode = useCallback(
    (voiceMode: 'open' | 'push-to-talk') => {
      updateSettings({ voiceMode });
      pttHeld.current = false;
      void syncMic(mutedByHost);
    },
    [mutedByHost, syncMic],
  );

  const setVolume = useCallback(
    (userId: number, volume: number) => {
      updateSettings({ volumes: { ...getSettings().volumes, [String(userId)]: volume } });
      roomRef.current?.remoteParticipants.forEach(applyVolume);
    },
    [applyVolume],
  );

  /** Second chance for iPhone sound rules: call from a tap. */
  const allowSound = useCallback(async () => {
    await roomRef.current?.startAudio().catch(() => undefined);
    patch({ needsTapForSound: !(roomRef.current?.canPlaybackAudio ?? true) });
  }, [patch]);

  /** Try the microphone again after the cousin changed their browser settings. */
  const retryMic = useCallback(() => void syncMic(mutedByHost), [mutedByHost, syncMic]);

  // Include yourself in "speaking" from your own level, so your ring lights up too.
  const speaking = state.speaking;
  const iAmSpeaking = speaking.has(myUserId);

  return {
    ...state,
    iAmSpeaking,
    join,
    leave,
    toggleMute,
    toggleDeafen,
    setPushToTalk,
    setMode,
    setVolume,
    allowSound,
    retryMic,
  };
}
