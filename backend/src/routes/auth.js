import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from '../services/errors.js';
import { PASSWORD_HASH_PATTERN, verifyPassword } from '../services/password.js';
import { allowsPrivateDemo, requireAuth, requireOrigin } from '../middleware/demoAuth.js';

export function createAuthRouter(config, { closeOwner = async () => {} } = {}) {
  const router = Router();
  const origin = requireOrigin(config.allowedOrigins);
  const attempts = rateLimit({
    windowMs: 60_000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: { code: 'LOGIN_RATE_LIMITED', message: 'Too many login attempts. Try again in a minute.' } },
  });
  const ready = PASSWORD_HASH_PATTERN.test(config.demoPasswordHash) && config.sessionCookieSecret.length >= 32;

  async function signIn(request, response, demoOnly = false) {
    if (demoOnly && request.session.ownerId) return response.status(204).end();
    if (request.session.ownerId) await closeOwner(request.session.ownerId);
    await new Promise((resolve, reject) => request.session.regenerate((error) => error ? reject(error) : resolve()));
    request.session.ownerId = randomUUID();
    request.session.demoOnly = demoOnly;
    await new Promise((resolve, reject) => request.session.save((error) => error ? reject(error) : resolve()));
    response.status(204).end();
  }

  router.post('/private-demo', origin, attempts, async (request, response) => {
    if (!allowsPrivateDemo(config, request)) throw new AppError(403, 'PRIVATE_DEMO_REQUIRED', 'Use the private Tailscale address or sign in with the demo password.');
    await signIn(request, response, true);
  });

  router.post('/login', origin, attempts, async (request, response) => {
    if (!ready) throw new AppError(503, 'AUTH_NOT_CONFIGURED', 'Configure demo authentication on the server first.');
    const body = request.body;
    if (!request.is('application/json') || !body || Array.isArray(body) || typeof body.password !== 'string' ||
        Buffer.byteLength(body.password) > 1024 || Object.keys(body).some((key) => key !== 'password')) {
      throw new AppError(400, 'INVALID_LOGIN', 'Provide a password as a JSON string.');
    }
    if (!await verifyPassword(body.password, config.demoPasswordHash)) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect password.');
    }
    await signIn(request, response);
  });

  router.post('/logout', requireAuth, origin, async (request, response) => {
    const ownerId = request.session.ownerId;
    await new Promise((resolve, reject) => request.session.destroy((error) => error ? reject(error) : resolve()));
    response.clearCookie('jarvis.sid', { path: '/', httpOnly: true, sameSite: 'strict', secure: config.cookieSecure });
    try {
      await closeOwner(ownerId);
      response.status(204).end();
    } catch {
      response.status(202).json({ signedOut: true, callCleanup: 'pending' });
    }
  });
  return router;
}
