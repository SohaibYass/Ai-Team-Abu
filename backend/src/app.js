import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createCallJournal } from './services/callJournal.js';
import { randomBytes } from 'node:crypto';
import express from 'express';
import session from 'express-session';
import { createAuthRouter } from './routes/auth.js';
import { allowsPrivateDemo, requireAuth, requireOrigin, requirePasswordAuth } from './middleware/demoAuth.js';
import { loadConfig } from './config.js';
import { AppError } from './services/errors.js';
import { createOpenAIClient } from './services/openai.js';
import { createSessionRegistry } from './services/sessionRegistry.js';
import { createSessionRouter } from './routes/session.js';
import { createPhoneLedger } from './services/phoneLedger.js';
import { createPhoneService } from './services/phoneService.js';
import { connectPhoneControl } from './services/phoneControl.js';
import { createPhoneWebhookRouter } from './routes/phoneWebhook.js';
import { createSaraAppointments } from './services/saraAppointments.js';
import { createLiveCallDisplay } from './services/liveCallDisplay.js';
import { showSaraAppointments } from './routes/sara.js';
import { createSaraReminderVoice } from './services/saraReminderVoice.js';
import { createSaraReminderWorker } from './services/saraReminderWorker.js';

export function createApp(config = loadConfig({}), dependencies = {}) {
  const api = createOpenAIClient(config, dependencies);
  const connectControl = dependencies.connectControl ?? ((callId, options) => connectPhoneControl(config, callId, options));
  const frontendDirectory = resolve(dependencies.frontendDirectory ?? fileURLToPath(new URL('../../frontend/dist/', import.meta.url)));
  if (config.serveFrontend && !existsSync(resolve(frontendDirectory, 'index.html'))) throw new Error('Build the frontend before production serving.');
  const journal = dependencies.journal ?? (config.callStatePath ? createCallJournal(config.callStatePath) : undefined);
  let registry;
  let phoneLedger;
  let phoneService;
  let phoneRouter;
  let saraAppointments;
  let reminderWorker;
  const liveCalls = createLiveCallDisplay();
  try {
    if (config.saraDemoEnabled) {
      const storagePath = dependencies.saraStoragePath ?? fileURLToPath(new URL('../.runtime/sara-appointments.sqlite', import.meta.url));
      saraAppointments = createSaraAppointments(storagePath, dependencies.now);
    }
    registry = createSessionRegistry({ now: dependencies.now, hangup: api.hangup, maxDurationSeconds: config.sessionMaxMinutes * 60, journal });
    if (config.phoneEnabled) {
      if (saraAppointments && config.saraReminderVoice) {
        reminderWorker = createSaraReminderWorker({
          store: saraAppointments.reminders, registry, now: dependencies.now,
          voice: dependencies.reminderVoice ?? createSaraReminderVoice(config.saraReminderVoice, dependencies.fetchImpl),
        });
      }
      phoneLedger = dependencies.phoneLedger ?? createPhoneLedger(config.phoneLedgerPath, { now: dependencies.now, maxCallsPerHour: config.phoneMaxCallsPerHour });
      phoneService = createPhoneService(config, {
        api, registry, ledger: phoneLedger, now: dependencies.now,
        liveCalls: saraAppointments && liveCalls,
        selectOfficeCall: dependencies.selectOfficeCall,
        resolveReminder: reminderWorker && saraAppointments.reminderForCall,
        connectControl: (callId, options) => {
          // Only the local pitch launcher can supply this call-scoped profile.
          if (options.officeOpening) return connectControl(callId, options);
          const saraTools = options.reminder
            ? (name, args) => name === 'record_appointment_reply'
              ? options.reminder.record(args?.result) : { status: 'unknown_tool' }
            : saraAppointments?.forSession(callId, options.callerNumber);
          return connectControl(callId, { ...options, saraTools });
        },
      });
      phoneRouter = createPhoneWebhookRouter(config, phoneService);
    }
  } catch (error) { saraAppointments?.close(); phoneLedger?.close(); journal?.close(); throw error; }
  const app = express();
  app.disable('x-powered-by');
  if (config.cookieSecure) app.set('trust proxy', 'loopback');
  app.use((request, response, next) => {
    response.set('X-Content-Type-Options', 'nosniff');
    response.set('Referrer-Policy', 'no-referrer');
    response.set('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    if (config.cookieSecure && request.secure) response.set('Strict-Transport-Security', 'max-age=86400');
    if (config.serveFrontend) response.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self' https://api.openai.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    next();
  });
  if (config.serveFrontend && config.privateReadyToken) app.get('/_private-ready', (_request, response) => {
    response.set('Cache-Control', 'no-store').type('text').send(config.privateReadyToken);
  });
  if (phoneRouter) app.use('/webhooks/openai/realtime', phoneRouter);
  app.use('/api', (request, response, next) => {
    if (config.cookieSecure && !request.secure) return response.status(426).json({ error: { code: 'HTTPS_REQUIRED', message: 'Use the private HTTPS address for this application.' } });
    next();
  });
  app.use('/api', (_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  app.get('/api/health', (request, response) => response.json({
    status: 'ok', ...(saraAppointments && { assistant: 'sara' }),
    ...(allowsPrivateDemo(config, request) && { privateDemo: true }),
  }));
  app.use('/api', express.json({ limit: '4kb' }));
  app.use('/api', session({
    name: 'jarvis.sid',
    secret: config.sessionCookieSecret || randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'strict', secure: config.cookieSecure, maxAge: 15 * 60_000 },
  }));
  app.use('/api/auth', createAuthRouter(config, { closeOwner: registry.closeOwner }));
  const connectBrowserControl = saraAppointments && ((callId, options) => connectControl(callId, {
    ...options, browser: true, saraTools: saraAppointments.forSession(callId),
  }));
  app.use('/api/session', requireAuth, requireOrigin(config.allowedOrigins), createSessionRouter(config, api, registry, connectBrowserControl));
  if (saraAppointments) {
    app.get('/api/sara/live-call', (req, res) => {
      if (!allowsPrivateDemo(config, req) && !req.session?.ownerId) return res.sendStatus(403);
      res.json(liveCalls.snapshot());
    });
    app.get('/api/sara/availability', (_request, response) => response.json(saraAppointments.availabilityBoard()));
    app.get('/api/sara/appointments', requirePasswordAuth, showSaraAppointments(saraAppointments));
    app.get('/api/sara/calendar', requirePasswordAuth, (_request, response) => {
      response.json({ appointments: saraAppointments.calendar(), remindersEnabled: Boolean(reminderWorker) });
    });
  }

  app.locals.start = registry.recover;
  app.locals.startReminders = () => reminderWorker?.start();
  let closing;
  app.locals.close = () => {
    registry.stopAdmission();
    return closing ??= (async () => {
      try { await reminderWorker?.stop(); await phoneService?.shutdown(); }
      finally {
        try { await registry.shutdown(); }
        finally { saraAppointments?.close(); phoneLedger?.close(); journal?.close(); }
      }
    })();
  };
  app.use('/api', (_request, response) => response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found.' } }));
  if (config.serveFrontend) {
    app.use((request, response, next) => {
      if (request.path.split('/').some(part => part.startsWith('.'))) return response.status(404).end();
      next();
    });
    app.use(express.static(frontendDirectory, { index: false, dotfiles: 'deny', maxAge: '1h' }));
    app.get('/{*path}', (_request, response) => {
      response.set('Cache-Control', 'no-store');
      response.sendFile(resolve(frontendDirectory, 'index.html'));
    });
  }
  app.use((error, _request, response, _next) => {
    const status = error instanceof AppError ? error.status : error.type === 'entity.too.large' ? 413 : error instanceof SyntaxError ? 400 : 500;
    const code = error instanceof AppError ? error.code : status === 413 ? 'PAYLOAD_TOO_LARGE' : status === 400 ? 'INVALID_JSON' : 'INTERNAL_ERROR';
    const message = error instanceof AppError ? error.message : status === 413 ? 'Request body is too large.' : status === 400 ? 'Request body must be valid JSON.' : 'The request could not be completed.';
    response.status(status).json({ error: { code, message } });
  });
  return app;
}
