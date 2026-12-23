import { resolve } from 'node:path';
import { loadSaraReminderVoice } from './services/saraReminderVoice.js';

function readInteger(name, value, maximum) {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1 || Number(value) > maximum) {
    throw new Error(`${name} must be an integer between 1 and ${maximum}.`);
  }
  return Number(value);
}

export function loadConfig(env = process.env) {
  if (env.SERVE_FRONTEND !== undefined && !['true', 'false'].includes(env.SERVE_FRONTEND)) throw new Error('SERVE_FRONTEND must be true or false.');
  const serveFrontend = env.SERVE_FRONTEND === 'true';
  const allowedOrigins = (env.APP_ORIGINS ?? 'http://127.0.0.1:5173,http://localhost:5173').split(',').map((value) => value.trim());
  for (const value of allowedOrigins) {
    let url;
    try { url = new URL(value); } catch { throw new Error('APP_ORIGINS must contain exact http or https origins.'); }
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== value) {
      throw new Error('APP_ORIGINS must contain exact http or https origins without paths.');
    }
  }
  if (env.COOKIE_SECURE !== undefined && !['true', 'false'].includes(env.COOKIE_SECURE)) {
    throw new Error('COOKIE_SECURE must be true or false.');
  }
  if (env.SESSION_COOKIE_SECRET && env.SESSION_COOKIE_SECRET.length < 32) {
    throw new Error('SESSION_COOKIE_SECRET must contain at least 32 characters.');
  }
  if (serveFrontend) {
    if (env.COOKIE_SECURE !== 'true') throw new Error('SERVE_FRONTEND requires COOKIE_SECURE=true.');
    if (allowedOrigins.some(origin => !origin.startsWith('https://'))) throw new Error('Production APP_ORIGINS must contain HTTPS origins only.');
    if (!env.CALL_STATE_PATH?.trim()) throw new Error('Production serving requires CALL_STATE_PATH.');
    if (!env.DEMO_PASSWORD_HASH || !env.SESSION_COOKIE_SECRET || !env.OPENAI_API_KEY) throw new Error('Production serving requires configured authentication and API credentials.');
  }
  const port = readInteger('PORT', env.PORT ?? '3001', 65535);
  const phoneGatewayPort = readInteger('PHONE_GATEWAY_PORT', env.PHONE_GATEWAY_PORT ?? '3002', 65535);
  if (env.PHONE_ENABLED !== undefined && !['true', 'false'].includes(env.PHONE_ENABLED)) throw new Error('PHONE_ENABLED must be true or false.');
  const phoneEnabled = env.PHONE_ENABLED === 'true';
  const phoneOpenToAll = serveFrontend && Boolean(env.PRIVATE_READY_TOKEN) && env.PHONE_OPEN_TO_ALL === 'true';
  if (env.SARA_DEMO_ENABLED !== undefined && !['true', 'false'].includes(env.SARA_DEMO_ENABLED)) throw new Error('SARA_DEMO_ENABLED must be true or false.');
  const openaiWebhookSecret = env.OPENAI_WEBHOOK_SECRET?.trim() || '';
  const phoneAllowedCallers = Object.freeze([...new Set((env.PHONE_ALLOWED_CALLERS ?? '').split(',').map(value => value.trim()).filter(Boolean))]);
  if (phoneAllowedCallers.some(value => !/^\+[1-9]\d{6,14}$/.test(value))) throw new Error('PHONE_ALLOWED_CALLERS must contain exact E.164 telephone numbers.');
  const phoneLedgerPath = env.PHONE_LEDGER_PATH?.trim() || '';
  const phoneMaxCallsPerHour = env.PHONE_MAX_CALLS_PER_HOUR === 'unlimited'
    ? null : readInteger('PHONE_MAX_CALLS_PER_HOUR', env.PHONE_MAX_CALLS_PER_HOUR ?? '3', 12);
  if (phoneEnabled) {
    if (port === phoneGatewayPort) throw new Error('Backend and phone gateway require different ports.');
    if (!env.OPENAI_API_KEY?.trim() || !openaiWebhookSecret || !phoneAllowedCallers.length || !env.CALL_STATE_PATH?.trim() || !phoneLedgerPath) throw new Error('Telephone support requires OPENAI_API_KEY, OPENAI_WEBHOOK_SECRET, PHONE_ALLOWED_CALLERS, CALL_STATE_PATH and PHONE_LEDGER_PATH.');
    const canonical = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
    if (canonical(phoneLedgerPath) === canonical(env.CALL_STATE_PATH)) throw new Error('PHONE_LEDGER_PATH and CALL_STATE_PATH must be different files.');
  }
  const saraReminderVoice = env.SARA_REMINDERS_ENABLED === 'true' && phoneEnabled && env.SARA_DEMO_ENABLED === 'true'
    ? loadSaraReminderVoice(env) : null;
  return Object.freeze({
    saraReminderVoice,
    captionDemoCaller: env.SARA_CAPTION_DEMO_CALLER?.trim() || '',
    saraDemoEnabled: env.SARA_DEMO_ENABLED === 'true',
    saraPhoneTurnDiagnostics: env.SARA_PHONE_TURN_DIAGNOSTICS === 'true',
    phoneEnabled, phoneOpenToAll, openaiWebhookSecret, phoneAllowedCallers, phoneLedgerPath, phoneMaxCallsPerHour, phoneGatewayPort,
    privateReadyToken: env.PRIVATE_READY_TOKEN ?? '',
    privateDemoMode: serveFrontend && env.COOKIE_SECURE === 'true' && Boolean(env.PRIVATE_READY_TOKEN) && env.PRIVATE_DEMO_MODE === 'true',
    serveFrontend, callStatePath: env.CALL_STATE_PATH?.trim() || '',
    host: '127.0.0.1',
    port,
    sessionMaxMinutes: readInteger('SESSION_MAX_MINUTES', env.SESSION_MAX_MINUTES ?? '5', 5),
    realtimeModel: env.REALTIME_MODEL?.trim() || 'gpt-realtime-2.1',
    openaiApiKey: env.OPENAI_API_KEY?.trim() || '',
    demoPasswordHash: env.DEMO_PASSWORD_HASH ?? '',
    sessionCookieSecret: env.SESSION_COOKIE_SECRET ?? '',
    cookieSecure: env.COOKIE_SECURE === 'true',
    allowedOrigins,
  });
}
