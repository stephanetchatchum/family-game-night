import { describe, expect, it } from 'vitest';
import { DEFAULT_APPEARANCE, VOICE_LOBBY_ROOM, voiceIdentity } from '@fgn/shared';
import { createVoiceService } from './voiceService.js';

const fakeLivekit = {
  livekit: {
    url: 'wss://example.livekit.test',
    apiKey: 'test-key',
    apiSecret: 'test-secret-0123456789',
  },
};
const cousin = { id: 7, nickname: 'Bih', isAdmin: false, appearance: DEFAULT_APPEARANCE };

/** Read a JWT's payload (no signature check needed to inspect our own token). */
function payload(jwt: string) {
  return JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString('utf8'));
}

describe('voice passes', () => {
  it('is switched off without LiveKit settings', () => {
    expect(createVoiceService({ livekit: null }).enabled).toBe(false);
  });

  it('lets a cousin join the lobby voice room, microphone only', async () => {
    const voice = createVoiceService(fakeLivekit);
    const claims = payload(await voice.createToken(cousin, { canPublish: true }));
    expect(claims.sub).toBe(voiceIdentity(7));
    expect(claims.name).toBe('Bih');
    expect(claims.video.room).toBe(VOICE_LOBBY_ROOM);
    expect(claims.video.roomJoin).toBe(true);
    expect(claims.video.canPublish).toBe(true);
    expect(claims.video.canPublishSources).toEqual(['microphone']); // never camera or screen
    expect(claims.video.canPublishData).toBe(false);
  });

  it('gives a muted cousin a listen-only pass', async () => {
    const voice = createVoiceService(fakeLivekit);
    const claims = payload(await voice.createToken(cousin, { canPublish: false }));
    expect(claims.video.canPublish).toBe(false);
    expect(claims.video.canSubscribe).toBe(true);
  });

  it('expires after a few hours', async () => {
    const voice = createVoiceService(fakeLivekit);
    const claims = payload(await voice.createToken(cousin, { canPublish: true }));
    const hours = (claims.exp - claims.nbf) / 3600;
    expect(hours).toBeGreaterThan(1);
    expect(hours).toBeLessThanOrEqual(6);
  });
});
