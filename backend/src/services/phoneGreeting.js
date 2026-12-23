import { closeSync, fstatSync, linkSync, lstatSync, openSync, readSync, renameSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createAssistantSession, PHONE_GREETING_INSTRUCTIONS } from './assistantProfile.js';

const MAX_BYTES = 8192;
const MAX_INSTRUCTIONS = 3000;
const MAX_HORIZON_MS = 10 * 60 * 1000;
const validCaller = value => typeof value === 'string' && /^\+[1-9]\d{6,14}$/.test(value);

export function takePhoneGreeting(config, callerNumber, { now = Date.now } = {}) {
  if (!config.phoneLedgerPath || !validCaller(callerNumber)) return PHONE_GREETING_INSTRUCTIONS;
  const path = config.phoneLedgerPath + '.next-greeting.json';
  let claimed;
  try {
    if (!lstatSync(path).isFile()) return PHONE_GREETING_INSTRUCTIONS;
    const candidate = path + '.claimed-' + randomUUID() + '.tmp';
    // Own this file version before reading. A new publication at path stays separate.
    renameSync(path, candidate);
    claimed = candidate;
    const fd = openSync(claimed, 'r');
    let raw;
    try {
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.size > MAX_BYTES) return PHONE_GREETING_INSTRUCTIONS;
      const bytes = Buffer.alloc(MAX_BYTES + 1);
      const length = readSync(fd, bytes, 0, bytes.length, 0);
      if (length > MAX_BYTES) return PHONE_GREETING_INSTRUCTIONS;
      raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length));
    } finally { closeSync(fd); }
    const plan = JSON.parse(raw);
    const timestamp = now();
    if (!plan || !validCaller(plan.callerNumber) || !Number.isSafeInteger(plan.expiresAt) ||
        plan.expiresAt <= timestamp || plan.expiresAt > timestamp + MAX_HORIZON_MS ||
        typeof plan.instructions !== 'string' || !plan.instructions.trim() || plan.instructions.length > MAX_INSTRUCTIONS) {
      return PHONE_GREETING_INSTRUCTIONS;
    }
    if (plan.callerNumber !== callerNumber) {
      // Restore only if no newer plan was published. linkSync never overwrites it.
      linkSync(claimed, path);
      return PHONE_GREETING_INSTRUCTIONS;
    }
    // Failed consumption must never deliver a custom opening that could replay.
    unlinkSync(claimed);
    claimed = undefined;
    return createAssistantSession(config, { transport: 'phone' }).instructions +
      'For this first response, follow the operator opening below in its exact order. Do not precede it with the ordinary greeting or introduction. ' +
      plan.instructions;
  } catch {
    // Operator files are optional. Never expose their content in a log or response.
    return PHONE_GREETING_INSTRUCTIONS;
  } finally {
    if (claimed) try { unlinkSync(claimed); } catch {}
  }
}