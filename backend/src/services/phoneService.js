import { AppError } from './errors.js';
import { SARA_REMINDER_HEADER } from './saraReminderVoice.js';

const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const unavailable = () => new AppError(503, 'PHONE_UNAVAILABLE', 'Telephone handling is unavailable. Try again later.');
function validate(event) {
  if (!event || Array.isArray(event) || typeof event !== 'object' || typeof event.type !== 'string') throw new AppError(400, 'INVALID_PHONE_EVENT', 'Invalid telephone event.');
  if (event.type !== 'realtime.call.incoming') return false;
  const headers = event.data?.sip_headers;
  if (!Number.isSafeInteger(event.created_at) || event.created_at < 0 ||
      !validId(event.id) || !validId(event.data?.call_id) || !Array.isArray(headers) || headers.length > 64 ||
      headers.some(header => !header || typeof header.name !== 'string' || header.name.length > 128 ||
        typeof header.value !== 'string' || header.value.length > 2048)) throw new AppError(400, 'INVALID_PHONE_EVENT', 'Invalid telephone event.');
  return true;
}
function caller(headers) {
  const from = headers.filter(header => ['from', 'f'].includes(header.name.toLowerCase()));
  if (from.length !== 1) return null;
  let value = from[0].value.trim();
  const bracket = /^[^<>\r\n]*<([^<>\r\n]+)>(?:;[^<>\r\n]*)?$/.exec(value);
  if (bracket) value = bracket[1];
  const match = /^sips?:(\+[1-9]\d{6,14})@[^@\s<>,;]+(?:;[^<>\r\n]*)?$/i.exec(value);
  return match?.[1] ?? null;
}
export function createPhoneService(config, { api, registry, ledger, connectControl, resolveReminder, liveCalls, selectOfficeCall, now = Date.now }) {
  const inFlight = new Map();
  let stopping = false;
  const finish = callId => { try { ledger.finish(callId); } catch { console.error('Telephone admission cleanup failed. New calls remain blocked.'); } };
  async function reject(callId, statusCode) {
    await api.rejectIncoming(callId, statusCode);
    ledger.finish(callId);
  }
  async function decline(event, statusCode) {
    ledger.claim(event.id, event.data.call_id, { attempt: false, rejectCode: statusCode });
    await reject(event.data.call_id, statusCode);
  }
  async function processIncoming(event) {
    const callId = event.data.call_id;
    const callerNumber = caller(event.data.sip_headers);
    const marker = event.data.sip_headers.filter(header => header.name.toLowerCase() === SARA_REMINDER_HEADER);
    const token = marker.length === 1 && /^[a-f\d-]{36}$/.test(marker[0].value) ? marker[0].value : undefined;
    const reminder = token && resolveReminder?.(token, callId);
    if ((marker.length && !reminder) || (!reminder && !config.phoneOpenToAll && !config.phoneAllowedCallers.includes(callerNumber))) {
      await decline(event, 603);
      return;
    }
    let record;
    try { record = registry.beginIncoming(callId, reminder ? token : undefined); }
    catch (error) {
      await decline(event, error.code === 'SESSION_BUSY' || error.code === 'SHUTTING_DOWN' ? 486 : 503);
      if (!['SESSION_BUSY', 'SHUTTING_DOWN'].includes(error.code)) throw unavailable();
      return;
    }
    let display;
    return registry.trackConnect(record, async () => {
      try {
        const admitted = ledger.claim(event.id, callId, { attempt: true });
        if (admitted !== 'new') {
          if (admitted === 'limited') await reject(callId, 486);
          await registry.connectionFailed(record, {});
          return;
        }
        if (stopping || record.cancelRequested) throw unavailable();
        // Route only new, admitted, allowlisted calls to the office. Never route reminders.
        const office = !reminder && config.phoneAllowedCallers.includes(callerNumber)
          ? selectOfficeCall?.(callerNumber, event.created_at) : undefined;
        if (selectOfficeCall && !office) throw unavailable();
        if (!reminder) display = office ? office.display : liveCalls?.incoming();
        const autoCaptions = Boolean(!office && display && callerNumber && callerNumber === config.captionDemoCaller);
        await api.acceptIncoming(callId, reminder, autoCaptions, office?.session);
        await registry.finishConnect(record, { callId });
        if (stopping || !registry.isActive(record)) throw unavailable();
        display?.connected(autoCaptions);
        const control = connectControl(callId, { callerNumber, reminder, display, autoCaptions, officeOpening: office?.opening, officeTool: office?.officeTool, onFailure: async () => {
          display?.end();
          try { await registry.closeIncoming(record); }
          catch { console.error('Telephone call cleanup failed; new sessions remain blocked.'); }
        } });
        registry.attachCleanup(record, () => { display?.end(); control.close(); }, () => finish(callId));
        await control.ready;
        if (stopping || !registry.isActive(record)) throw unavailable();
      } catch {
        display?.end();
        await registry.connectionFailed(record, { callId, uncertain: true });
        throw unavailable();
      }
    });
  }
  return {
    async handle(event) {
      if (!validate(event)) return;
      const age = Math.floor(now() / 1000) - event.created_at;
      if (age < -300) throw new AppError(400, 'INVALID_PHONE_EVENT', 'Invalid telephone event time.');
      if (age > 300) return;
      if (stopping) throw unavailable();
      const callId = event.data.call_id;
      const active = inFlight.get(callId);
      if (active) return active;
      const pendingRejection = ledger.pendingRejection(event.id, callId);
      if (!pendingRejection && ledger.has(event.id, callId)) return;
      const operation = pendingRejection ? reject(pendingRejection.callId, pendingRejection.statusCode) : processIncoming(event);
      inFlight.set(callId, operation);
      try { await operation; }
      catch (error) { throw error instanceof AppError ? error : unavailable(); }
      finally { if (inFlight.get(callId) === operation) inFlight.delete(callId); }
    },
    async shutdown() { stopping = true; await Promise.allSettled([...inFlight.values()]); },
  };
}
