import { mkdirSync, readFileSync, openSync, writeFileSync, fsyncSync, closeSync, renameSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import lockfile from 'proper-lockfile';

const unavailable = () => new Error('Durable call state is unavailable. New connections are blocked.');
function normalize(value) {
  if (value === null) return null;
  if (!value || typeof value !== 'object' || typeof value.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value.id) ||
      !(value.callId === null || (typeof value.callId === 'string' && /^(?:[A-Za-z0-9_-]{1,128}|rtc_[A-Za-z0-9_-]{1,128})$/.test(value.callId))) ||
      !Number.isSafeInteger(value.deadlineAt) || value.deadlineAt < 1) throw unavailable();
  return { id: value.id, callId: value.callId, deadlineAt: value.deadlineAt };
}

export function createCallJournal(filePath) {
  const path = resolve(filePath);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  let usable = true;
  let closed = false;
  let release;
  try {
    release = lockfile.lockSync(path, {
      realpath: false, stale: 30_000, update: 10_000, retries: 0,
      onCompromised: () => { usable = false; console.error('Durable call-state lock was lost. New connections remain blocked.'); },
    });
  } catch { throw new Error('Durable call state is already in use or cannot be locked.'); }

  function assertUsable() { if (!usable || closed) throw unavailable(); }
  function read() {
    assertUsable();
    try {
      const data = JSON.parse(readFileSync(path, 'utf8'));
      if (data.version !== 1 || !Object.hasOwn(data, 'record')) throw unavailable();
      return normalize(data.record);
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw unavailable();
    }
  }
  function save(record) {
    assertUsable();
    const temporary = path + '.' + process.pid + '.tmp';
    let descriptor;
    try {
      descriptor = openSync(temporary, 'w', 0o600);
      writeFileSync(descriptor, JSON.stringify({ version: 1, record: normalize(record) }) + '\n');
      fsyncSync(descriptor);
      closeSync(descriptor);
      descriptor = undefined;
      renameSync(temporary, path);
    } catch {
      if (descriptor !== undefined) try { closeSync(descriptor); } catch {}
      try { unlinkSync(temporary); } catch {}
      throw unavailable();
    }
  }
  try {
    read();
  } catch (error) {
    try { release(); } catch {}
    throw error;
  }
  return {
    read,
    write(record) {
      const existing = read();
      if (existing && existing.id !== record.id) throw unavailable();
      save(record);
    },
    clear(id) {
      const existing = read();
      if (existing && existing.id !== id) throw unavailable();
      if (existing) save(null);
    },
    close() {
      if (closed) return;
      closed = true;
      try { release(); } catch {}
    },
  };
}
