import { mkdirSync, readFileSync, statSync, openSync, writeFileSync, fsyncSync, closeSync, renameSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import lockfile from 'proper-lockfile';

const unavailable = () => new Error('Telephone admission state is unavailable. New calls are blocked.');
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const DAY = 86400000;
const validRejectCode = value => value === null || (Number.isInteger(value) && value >= 400 && value <= 699);
export function createPhoneLedger(filePath, { now = Date.now, maxCallsPerHour = 3, maxEntries = 1024 } = {}) {
  if ((maxCallsPerHour !== null && (!Number.isInteger(maxCallsPerHour) || maxCallsPerHour < 1 || maxCallsPerHour > 12)) || !Number.isInteger(maxEntries) || maxEntries < 1 || maxEntries > 4096) throw unavailable();
  const path = resolve(filePath);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  let usable = true;
  let closed = false;
  let entries = [];
  let release;
  try {
    release = lockfile.lockSync(path, { realpath: false, stale: 30000, update: 10000, retries: 0,
      onCompromised: () => { usable = false; console.error('Telephone admission lock was lost. New calls are blocked.'); } });
  } catch { throw new Error('Telephone admission state is already in use or cannot be locked.'); }
  function assertUsable() { if (!usable || closed || !Number.isSafeInteger(now()) || now() < 0) throw unavailable(); }
  function fresh() { assertUsable(); return entries.filter(entry => entry.at > now() - DAY); }
  try {
    if (statSync(path).size > 1048576) throw unavailable();
    const saved = JSON.parse(readFileSync(path, 'utf8'));
    if (saved.version !== 1 || !Array.isArray(saved.entries) || saved.entries.length > maxEntries) throw unavailable();
    const eventIds = new Set();
    const callIds = new Set();
    entries = saved.entries.map(entry => {
      if (!entry || !validId(entry.eventId) || !validId(entry.callId) || !Number.isSafeInteger(entry.at) || entry.at < 0 ||
          typeof entry.attempt !== 'boolean' || typeof entry.finished !== 'boolean' || eventIds.has(entry.eventId) || callIds.has(entry.callId)) throw unavailable();
      const rejectCode = entry.rejectCode ?? null;
      const rejectionPending = entry.rejectionPending ?? false;
      if (!validRejectCode(rejectCode) || typeof rejectionPending !== 'boolean' ||
          (rejectionPending && (rejectCode === null || entry.finished || entry.attempt))) throw unavailable();
      eventIds.add(entry.eventId);
      callIds.add(entry.callId);
      return { eventId: entry.eventId, callId: entry.callId, at: entry.at, attempt: entry.attempt, finished: entry.finished, rejectCode, rejectionPending };
    });
  } catch (error) {
    if (error.code !== 'ENOENT') { try { release(); } catch {} throw unavailable(); }
  }
  function save(next) {
    assertUsable();
    const temporary = path + '.' + process.pid + '.tmp';
    let descriptor;
    try {
      descriptor = openSync(temporary, 'w', 0o600);
      writeFileSync(descriptor, JSON.stringify({ version: 1, entries: next }) + '\n');
      fsyncSync(descriptor);
      closeSync(descriptor);
      descriptor = undefined;
      renameSync(temporary, path);
      entries = next;
    } catch {
      usable = false;
      if (descriptor !== undefined) try { closeSync(descriptor); } catch {}
      try { unlinkSync(temporary); } catch {}
      throw unavailable();
    }
  }
  return {
    has(eventId, callId) {
      if (!validId(eventId) || !validId(callId)) throw unavailable();
      return fresh().some(entry => entry.eventId === eventId || entry.callId === callId);
    },
    pendingRejection(eventId, callId) {
      if (!validId(eventId) || !validId(callId)) throw unavailable();
      const entry = fresh().find(entry => entry.eventId === eventId || entry.callId === callId);
      return entry?.rejectionPending ? { callId: entry.callId, statusCode: entry.rejectCode } : null;
    },
    claim(eventId, callId, { attempt = false, rejectCode = null } = {}) {
      if (!validId(eventId) || !validId(callId) || typeof attempt !== 'boolean' || !validRejectCode(rejectCode) || (attempt && rejectCode !== null)) throw unavailable();
      const next = fresh();
      if (next.some(entry => entry.eventId === eventId || entry.callId === callId)) return 'duplicate';
      if (next.length >= maxEntries) throw new Error('Telephone admission capacity reached. New calls are blocked.');
      const limited = attempt && maxCallsPerHour !== null && next.filter(entry => entry.attempt && entry.at > now() - 3600000).length >= maxCallsPerHour;
      const code = limited ? 486 : rejectCode;
      next.push({ eventId, callId, at: now(), attempt: attempt && !limited,
        finished: !attempt && code === null, rejectCode: code, rejectionPending: code !== null });
      save(next);
      return limited ? 'limited' : 'new';
    },
    finish(callId) {
      if (!validId(callId)) throw unavailable();
      const next = fresh();
      const index = next.findIndex(entry => entry.callId === callId);
      if (index >= 0 && !next[index].finished) {
        next[index] = { ...next[index], finished: true, rejectionPending: false };
        save(next);
      }
    },
    close() {
      if (closed) return;
      closed = true;
      try { release(); } catch {}
    },
  };
}
