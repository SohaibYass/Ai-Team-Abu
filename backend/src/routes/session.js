import { Router, text } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from '../services/errors.js';

export function createSessionRouter(config, api, registry, connectBrowserControl) {
  const router = Router();
  const creationLimit = rateLimit({
    windowMs: 60_000, limit: 3, keyGenerator: (request) => request.session.ownerId,
    standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: { code: 'SESSION_RATE_LIMITED', message: 'Session creation limit reached. Try again in a minute.' } },
  });
  const controlLimit = rateLimit({
    windowMs: 60_000, limit: 20, keyGenerator: (request) => request.session.ownerId,
    standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: { code: 'CONTROL_RATE_LIMITED', message: 'Too many session control requests.' } },
  });
  router.post('/', creationLimit, async (request, response) => {
    const body = request.body;
    if (!request.is('application/json') || !body || Array.isArray(body) ||
        Object.keys(body).some((key) => key !== 'language') ||
        !['ar', 'en', 'de'].includes(body.language ?? 'ar')) {
      throw new AppError(400, 'INVALID_SESSION_OPTIONS', 'Choose ar, en, or de. Other session settings are controlled by the server.');
    }
    if (!config.openaiApiKey) throw new AppError(503, 'OPENAI_NOT_CONFIGURED', 'Configure OPENAI_API_KEY on the server first.');
    const record = registry.reserve(request.session.ownerId);
    try {
      const credential = await api.createSecret(body.language ?? 'ar');
      registry.finishReservation(record, credential);
      response.status(201).json({
        sessionId: record.id, expiresAt: credential.expiresAt, maxDurationSeconds: config.sessionMaxMinutes * 60,
      });
    } catch (error) {
      registry.discard(record);
      throw error;
    }
  });

  router.post('/:sessionId/connect', controlLimit, text({ type: 'application/sdp', limit: '64kb' }), async (request, response) => {
    if (!request.is('application/sdp')) throw new AppError(415, 'SDP_REQUIRED', 'Send an application/sdp offer.');
    if (typeof request.body !== 'string' || !/^v=0\r?\n/.test(request.body)) {
      throw new AppError(400, 'INVALID_SDP', 'Provide a non-empty WebRTC SDP offer.');
    }
    const record = registry.beginConnect(request.params.sessionId, request.session.ownerId);
    await registry.trackConnect(record, async () => {
      let call;
      try {
        call = await api.connect(record.secret, request.body, id => registry.noteCallId(record, id));
      } catch (error) {
        await registry.connectionFailed(record, error);
        throw error;
      }
      await registry.finishConnect(record, call);
      if (connectBrowserControl) {
        const ownerId = request.session.ownerId;
        const end = () => registry.end(record.id, ownerId);
        try {
          const control = connectBrowserControl(call.callId, { onFailure: end });
          registry.attachCleanup(record, () => control.close());
          await control.ready;
          if (!registry.isActive(record)) throw new AppError(409, 'SESSION_CANCELLED', 'Call ended before control was ready.');
        } catch (error) {
          try { await end(); } catch { /* The registry retains unresolved provider calls. */ }
          throw error;
        }
      }
      response.type('application/sdp').send(call.sdp);
    });
  });

  // Allows cleanup after the browser loses the reservation response.
  router.delete('/', controlLimit, async (request, response) => {
    await registry.closeOwner(request.session.ownerId);
    response.status(204).end();
  });

  router.delete('/:sessionId', controlLimit, async (request, response) => {
    await registry.end(request.params.sessionId, request.session.ownerId);
    response.status(204).end();
  });
  return router;
}
