import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { loadConfig } from './config.js';

// Only the protected phone profile participates. Never inherit a clinic .env or state path.
export function loadBackendConfig(profile) {
  if (!profile) throw new Error('Start Nadim with the Windows launcher.');
  const settings = dotenv.parse(profile);
  const runtime = name => fileURLToPath(new URL('../.runtime/' + name, import.meta.url));
  return loadConfig({
    OPENAI_API_KEY: settings.OPENAI_API_KEY,
    OPENAI_WEBHOOK_SECRET: settings.OPENAI_WEBHOOK_SECRET,
    PHONE_ALLOWED_CALLERS: settings.PHONE_ALLOWED_CALLERS,
    PHONE_ENABLED: settings.PHONE_ENABLED,
    PHONE_GATEWAY_PORT: settings.PHONE_GATEWAY_PORT,
    PORT: settings.PORT,
    PHONE_MAX_CALLS_PER_HOUR: settings.PHONE_MAX_CALLS_PER_HOUR,
    SESSION_MAX_MINUTES: settings.SESSION_MAX_MINUTES,
    REALTIME_MODEL: settings.REALTIME_MODEL,
    CALL_STATE_PATH: runtime('calls.json'),
    PHONE_LEDGER_PATH: runtime('phone-admission.json'),
    PHONE_OPEN_TO_ALL: 'false',
    SERVE_FRONTEND: 'false',
    SARA_DEMO_ENABLED: 'false',
    SARA_REMINDERS_ENABLED: 'false',
  });
}
