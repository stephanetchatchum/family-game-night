/**
 *   POST /api/voice/token   a voice pass for the lobby's voice chat
 *
 * Only cousins who are in the lobby right now get one, and a cousin muted by the
 * host gets a listen-only pass.
 */
import { Router } from 'express';
import type { VoiceTokenResponse } from '@fgn/shared';
import { makeRequireUser, sendError } from '../accounts/routes.js';
import type { Db } from '../db/db.js';
import { lobbyMembership } from '../rooms/LobbyRoom.js';
import type { VoiceService } from './voiceService.js';

export function voiceRoutes(db: Db, voice: VoiceService): Router {
  const router = Router();

  router.post('/voice/token', makeRequireUser(db), async (req, res) => {
    if (!voice.enabled || !voice.url) {
      return sendError(
        res,
        503,
        'voice_unavailable',
        "Voice chat isn't switched on yet. Ask an admin.",
      );
    }
    const membership = lobbyMembership(req.user!.id);
    if (!membership) {
      return sendError(res, 403, 'not_in_lobby', 'Join the fire circle first, then voice.');
    }
    const body: VoiceTokenResponse = {
      url: voice.url,
      token: await voice.createToken(req.user!, { canPublish: !membership.mutedByHost }),
    };
    res.json(body);
  });

  return router;
}
