import { Router, raw } from 'express';
import { isUtf8 } from 'node:buffer';
import OpenAI from 'openai';
import { AppError } from '../services/errors.js';

export function createPhoneWebhookRouter(config, service) {
  const verifier = new OpenAI({ apiKey: config.openaiApiKey, webhookSecret: config.openaiWebhookSecret, maxRetries: 0 });
  const router = Router();
  router.use((_request, response, next) => { response.set('Cache-Control', 'no-store'); next(); });
  router.post('/', (request, _response, next) => {
    if (request.headers['content-encoding'] && request.headers['content-encoding'].toLowerCase() !== 'identity') {
      return next(new AppError(415, 'ENCODING_UNSUPPORTED', 'Send an uncompressed webhook.'));
    }
    next();
  }, raw({ type: 'application/json', limit: '32kb', inflate: false }), async (request, response) => {
    if (!request.is('application/json') || !Buffer.isBuffer(request.body)) throw new AppError(415, 'JSON_REQUIRED', 'Send an application/json webhook.');
    if (!isUtf8(request.body)) throw new AppError(400, 'INVALID_WEBHOOK', 'Invalid webhook signature or payload.');
    const headers = new Headers();
    for (const [key, value] of Object.entries(request.headers)) if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(',') : value);
    let event;
    try { event = await verifier.webhooks.unwrap(request.body.toString('utf8'), headers); }
    catch { throw new AppError(400, 'INVALID_WEBHOOK', 'Invalid webhook signature or payload.'); }
    await service.handle(event);
    response.status(200).json({ received: true });
  });
  return router;
}
