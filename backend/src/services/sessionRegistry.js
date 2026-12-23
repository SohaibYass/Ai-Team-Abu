import { randomUUID } from 'node:crypto';
import { AppError } from './errors.js';

export function createSessionRegistry({ now = Date.now, hangup, maxDurationSeconds, journal }) {
  const records = new Map();
  const connections = new Set();
  let draining = false;
  const saved = journal?.read();
  if (saved) records.set(saved.id, { ...saved, journaled: true, ownerId: null, state: 'uncertain', cancelRequested: true });
  const incomingOwner = Symbol('telephone');
  function removeExpiredReservations() {
    for (const record of records.values()) {
      if (record.state === 'ready' && record.expiresAt * 1000 <= now()) remove(record);
    }
  }
  function reserve(ownerId) {
    if (draining) throw new AppError(503, 'SHUTTING_DOWN', 'Server is shutting down.');
    removeExpiredReservations();
    if (records.size) throw new AppError(409, 'SESSION_BUSY', 'Another demo session is reserved, active, or unresolved.');
    const record = { id: randomUUID(), ownerId, state: 'minting', cancelRequested: false };
    records.set(record.id, record);
    return record;
  }
  function armDeadline(record) {
    record.timer = setTimeout(() => {
      void close(record).catch(error => {
        if (error.code !== 'CONNECT_IN_PROGRESS') console.error('Realtime call cleanup failed; new sessions remain blocked.');
      });
    }, Math.max(1, record.deadlineAt - now()));
    record.timer.unref();
  }
  function persist(record) {
    if (!journal) return;
    journal.write({ id: record.id, callId: record.callId ?? null, deadlineAt: record.deadlineAt });
    record.journaled = true;
  }

  function releaseControl(record) {
    const cleanup = record.cleanup;
    record.cleanup = undefined;
    try { cleanup?.(); } catch { console.error('Call control cleanup failed.'); }
  }
  function stopAdmission() {
    draining = true;
    for (const record of records.values()) {
      record.cancelRequested = true;
      releaseControl(record);
    }
  }
  function remove(record) {
    releaseControl(record);
    if (record.journaled) journal.clear(record.id);
    clearTimeout(record.timer);
    record.secret = undefined;
    records.delete(record.id);
    const afterClose = record.afterClose;
    record.afterClose = undefined;
    try { afterClose?.(); } catch { console.error('Call completion tracking failed.'); }
  }
  function owned(id, ownerId) {
    const record = records.get(id);
    if (!record) throw new AppError(404, 'SESSION_NOT_FOUND', 'Session not found.');
    if (record.ownerId !== ownerId) throw new AppError(403, 'SESSION_FORBIDDEN', 'This session belongs to another login.');
    return record;
  }
  async function close(record) {
    record.cancelRequested = true;
    releaseControl(record);
    if (record.state === 'connecting') throw new AppError(409, 'CONNECT_IN_PROGRESS', 'Connection is still pending. Cancellation has been requested.');
    if (record.state === 'uncertain' && !record.callId) {
      throw new AppError(502, 'CALL_STATE_UNKNOWN', 'Call state is unknown. Further sessions are blocked until the call is resolved.');
    }
    if (record.callId) {
      if (record.closing) return record.closing;
      record.closing = (async () => {
        try {
          await hangup(record.callId);
          remove(record);
        } catch (error) {
          record.state = 'uncertain';
          throw error;
        } finally { record.closing = undefined; }
      })();
      return record.closing;
    }
    remove(record);
  }
  return {
    async recover() {
      for (const record of records.values()) {
        if (record.ownerId !== null) continue;
        if (!record.callId) continue;
        try { await close(record); } catch { /* Keep the persisted lock until recovery succeeds. */ }
      }
      return { blocked: [...records.values()].some(record => record.ownerId === null) };
    },
    reserve,
    canHoldReminder() {
      removeExpiredReservations();
      return !draining && !records.size;
    },
    holdReminder(token) {
      if ([...records.values()].some(record => record.reminderToken === token)) return !draining;
      removeExpiredReservations();
      if (draining || records.size) return false;
      const record = reserve(incomingOwner);
      record.state = 'ringing';
      record.reminderToken = token;
      return true;
    },
    releaseReminder(token) {
      const held = [...records.values()].find(record => record.state === 'ringing' && record.reminderToken === token);
      if (held) remove(held);
    },
    beginIncoming(callId, reminderToken) {
      if (typeof callId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(callId)) throw new AppError(400, 'INVALID_CALL_ID', 'Invalid incoming call identifier.');
      if (draining) throw new AppError(503, 'SHUTTING_DOWN', 'Server is shutting down.');
      const held = reminderToken && [...records.values()].find(record => record.state === 'ringing' && record.reminderToken === reminderToken);
      const record = held || reserve(incomingOwner);
      record.callId = callId;
      record.deadlineAt = now() + maxDurationSeconds * 1000;
      record.state = 'connecting';
      try { persist(record); } catch {
        record.state = 'uncertain';
        record.cancelRequested = true;
        throw new AppError(503, 'CALL_STATE_UNAVAILABLE', 'Call tracking is unavailable. No acceptance was started.');
      }
      armDeadline(record);
      return record;
    },
    isActive(record) {
      return records.get(record.id) === record && record.state === 'connected' && !record.cancelRequested && !draining && now() < record.deadlineAt;
    },
    attachCleanup(record, cleanup, afterClose) {
      if (records.get(record.id) !== record || record.state !== 'connected' || record.cancelRequested || draining || now() >= record.deadlineAt) {
        cleanup();
        throw new AppError(409, 'SESSION_CANCELLED', 'Call ended before control was attached.');
      }
      record.cleanup = cleanup;
      record.afterClose = afterClose;
    },
    async closeIncoming(record) {
      if (record.ownerId !== incomingOwner) throw new AppError(403, 'SESSION_FORBIDDEN', 'Not a telephone session.');
      if (records.get(record.id) === record) await close(record);
    },
    finishReservation(record, credential) {
      if (!records.has(record.id) || record.cancelRequested) {
        throw new AppError(409, 'SESSION_CANCELLED', 'Session was cancelled.');
      }
      record.secret = credential.secret;
      record.expiresAt = credential.expiresAt;
      record.state = 'ready';
      record.timer = setTimeout(() => { if (record.state === 'ready') remove(record); }, Math.max(1, record.expiresAt * 1000 - now()));
      record.timer.unref();
    },
    discard(record) { if (records.has(record.id)) remove(record); },
    beginConnect(id, ownerId) {
      if (draining) throw new AppError(503, 'SHUTTING_DOWN', 'Server is shutting down.');
      const record = owned(id, ownerId);
      if (record.state !== 'ready') throw new AppError(409, 'SESSION_ALREADY_USED', 'This session cannot create another connection.');
      if (record.expiresAt * 1000 <= now()) {
        remove(record);
        throw new AppError(410, 'SESSION_EXPIRED', 'Credentials expired. Create a new session.');
      }
      record.deadlineAt = now() + maxDurationSeconds * 1000;
      try { persist(record); } catch { throw new AppError(503, 'CALL_STATE_UNAVAILABLE', 'Call tracking is unavailable. No connection was started.'); }
      clearTimeout(record.timer);
      record.state = 'connecting';
      armDeadline(record);
      return record;
    },
    async trackConnect(record, operation) {
      // Track the provider transaction, independently of the browser HTTP socket.
      const pending = Promise.resolve().then(operation);
      connections.add(pending);
      try { return await pending; } finally { connections.delete(pending); }
    },
    noteCallId(record, callId) {
      if (!records.has(record.id) || record.state !== 'connecting' || !/^rtc_[A-Za-z0-9_-]+$/.test(callId)) {
        throw new AppError(503, 'CALL_STATE_UNAVAILABLE', 'Call tracking is unavailable.');
      }
      record.callId = callId;
      persist(record);
    },
    async finishConnect(record, call) {
      record.callId = call.callId;
      record.secret = undefined;
      record.state = 'connected';
      try { persist(record); } catch {
        record.state = 'uncertain';
        try { await close(record); } catch {}
        throw new AppError(503, 'CALL_STATE_UNAVAILABLE', 'Call tracking failed. Connection cleanup was requested.');
      }
      if (now() >= record.deadlineAt) record.cancelRequested = true;
      if (record.cancelRequested) {
        await close(record);
        throw new AppError(409, 'SESSION_CANCELLED', 'Session was cancelled while connecting.');
      }
    },
    async connectionFailed(record, error) {
      record.secret = undefined;
      if (!records.has(record.id)) return;
      if (error.callId) {
        record.callId = error.callId;
        record.state = 'uncertain';
        try { persist(record); } catch { /* A creation marker already blocks restarts. Still attempt hangup. */ }
        try { await close(record); } catch { record.state = 'uncertain'; }
      } else if (error.uncertain) {
        record.state = 'uncertain';
      } else {
        // A definitive provider rejection created no call. A failed disk clear
        // must remain retryable without pretending the request is still in flight.
        record.state = 'rejected';
        remove(record);
      }
    },
    async end(id, ownerId) { await close(owned(id, ownerId)); },
    async closeOwner(ownerId) {
      for (const record of records.values()) if (record.ownerId === ownerId) await close(record);
    },
    stopAdmission,
    async shutdown() {
      stopAdmission();
      await Promise.allSettled([...connections]);
      for (const record of records.values()) {
        try { await close(record); } catch {}
        clearTimeout(record.timer);
      }
    },
  };
}
