import { AppError } from './errors.js';
import { createAssistantSession } from './assistantProfile.js';
import { reminderSession } from './saraReminderVoice.js';

const BASE = 'https://api.openai.com/v1/realtime';

function failure(code = 'OPENAI_UNAVAILABLE') {
  return new AppError(502, code, 'OpenAI could not complete this request. Check server configuration and try again.');
}

export function createOpenAIClient(config, { fetchImpl = globalThis.fetch, now = Date.now, upstreamTimeoutMs = 10_000 } = {}) {
  async function send(path, options) {
    return fetchImpl(BASE + path, { ...options, redirect: 'error', signal: AbortSignal.timeout(upstreamTimeoutMs) });
  }
  return {
    async createSecret(language) {
      let response;
      try {
        response = await send('/client_secrets', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + config.openaiApiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            expires_after: { anchor: 'created_at', seconds: 60 },
            session: createAssistantSession(config, { language }),
          }),
        });
        if (!response.ok) throw failure(response.status === 429 ? 'OPENAI_RATE_LIMITED' : 'OPENAI_UNAVAILABLE');
        const data = await response.json();
        if (typeof data.value !== 'string' || !data.value || !Number.isInteger(data.expires_at) ||
            data.expires_at * 1000 <= now() || data.expires_at * 1000 > now() + 120_000) {
          throw failure('INVALID_OPENAI_RESPONSE');
        }
        return { secret: data.value, expiresAt: data.expires_at };
      } catch (error) {
        throw error instanceof AppError ? error : failure();
      }
    },
    async connect(secret, offer, onCallId = () => {}) {
      let response;
      try {
        response = await send('/calls', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/sdp' },
          body: offer,
        });
      } catch {
        const error = failure('CALL_STATE_UNKNOWN');
        error.uncertain = true;
        throw error;
      }
      if (!response.ok) {
        const error = failure();
        error.uncertain = response.status >= 500;
        throw error;
      }
      let callId;
      try {
        const location = response.headers.get('Location');
        if (!location) throw new Error();
        const url = new URL(location, 'https://api.openai.com');
        const match = /^\/v1\/realtime\/calls\/(rtc_[A-Za-z0-9_-]+)$/.exec(url.pathname);
        if (url.origin !== 'https://api.openai.com' || url.search || url.hash || !match) throw new Error();
        callId = match[1];
        await onCallId(callId);
        const sdp = await response.text();
        if (!/^v=0\r?\n/.test(sdp) || Buffer.byteLength(sdp) > 65536) throw new Error();
        return { callId, sdp };
      } catch {
        const error = failure('CALL_STATE_UNKNOWN');
        error.uncertain = true;
        error.callId = callId;
        throw error;
      }
    },
    async acceptIncoming(callId, reminder, autoCaptions = false, officeSession) {
      if (typeof callId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(callId)) throw failure('INVALID_CALL_ID');
      try {
        const response = await send('/calls/' + callId + '/accept', {
          method: 'POST', headers: { Authorization: 'Bearer ' + config.openaiApiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify(reminder ? reminderSession(config, reminder) : officeSession ?? createAssistantSession(config, { transport: 'phone', autoCaptions })),
        });
        if (!response.ok) throw failure('CALL_ACCEPT_FAILED');
      } catch { throw failure('CALL_ACCEPT_FAILED'); }
    },
    async rejectIncoming(callId, statusCode = 603) {
      if (typeof callId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(callId) || !Number.isInteger(statusCode) || statusCode < 400 || statusCode > 699) throw failure('INVALID_CALL_ID');
      try {
        const response = await send('/calls/' + callId + '/reject', {
          method: 'POST', headers: { Authorization: 'Bearer ' + config.openaiApiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status_code: statusCode }),
        });
        if (!response.ok && response.status !== 404) throw failure('CALL_REJECT_FAILED');
      } catch { throw failure('CALL_REJECT_FAILED'); }
    },
    async hangup(callId) {
      if (typeof callId !== 'string' || !/^(?:[A-Za-z0-9_-]{1,128}|rtc_[A-Za-z0-9_-]{1,128})$/.test(callId)) throw failure('INVALID_CALL_ID');
      try {
        const response = await send('/calls/' + callId + '/hangup', {
          method: 'POST', headers: { Authorization: 'Bearer ' + config.openaiApiKey },
        });
        if (!response.ok && response.status !== 404) throw failure('HANGUP_FAILED');
      } catch {
        throw failure('HANGUP_FAILED');
      }
    },
  };
}
