import { randomUUID } from 'node:crypto';

export const SARA_REMINDER_RESULTS = Object.freeze({
  confirmed: 'أكّد حضوره',
  change_requested: 'طلب تغيير',
  cancel_requested: 'طلب إلغاء',
  no_answer: 'ما ردّ',
  unconfirmed: 'بلا تأكيد',
  failed: 'الاتصال ما اكتمل',
  missed: 'مرق وقت التذكير',
  scheduled: 'ناطر التذكير',
  dialing: 'عم تتصل',
  none: 'ما في تذكير',
});

const VOICE_RESULTS = new Set(['confirmed', 'change_requested', 'cancel_requested', 'unconfirmed']);

export function createSaraReminderStore(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS sara_reminders (
      appointment_id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE,
      phone TEXT, opens_ms INTEGER NOT NULL, closes_ms INTEGER NOT NULL,
      state TEXT NOT NULL DEFAULT 'scheduled', attempted_ms INTEGER,
      provider_call_sid TEXT, sip_call_id TEXT UNIQUE, result TEXT
    ) STRICT
`);
  const add = database.prepare('INSERT INTO sara_reminders (appointment_id, token, phone, opens_ms, closes_ms) VALUES (?, ?, ?, ?, ?)');
  const expire = database.prepare("UPDATE sara_reminders SET state = 'missed', phone = NULL WHERE state = 'scheduled' AND closes_ms <= ?");
  const active = database.prepare("SELECT token, provider_call_sid, attempted_ms FROM sara_reminders WHERE state = 'dialing' LIMIT 1");
  const take = database.prepare(`
    UPDATE sara_reminders SET state = 'dialing', attempted_ms = ?
    WHERE token = (
      SELECT token FROM sara_reminders
      WHERE state = 'scheduled' AND opens_ms <= ? AND closes_ms > ?
      ORDER BY closes_ms, opens_ms, appointment_id LIMIT 1
    ) AND NOT EXISTS (SELECT 1 FROM sara_reminders WHERE state = 'dialing')
    RETURNING token, phone, attempted_ms
`);
  const saveSid = database.prepare("UPDATE sara_reminders SET provider_call_sid = ? WHERE token = ? AND state = 'dialing'");
  const finish = database.prepare("UPDATE sara_reminders SET state = COALESCE(result, ?), phone = NULL WHERE token = ? AND state = 'dialing'");
  const bind = database.prepare(`
    UPDATE sara_reminders SET sip_call_id = ?
    WHERE token = ? AND state = 'dialing' AND attempted_ms > ? AND (sip_call_id IS NULL OR sip_call_id = ?)
    RETURNING appointment_id
`);
  const appointment = database.prepare('SELECT alias AS customer_name, start_ms FROM sara_appointments WHERE session_id = ?');
  const saveResult = database.prepare("UPDATE sara_reminders SET result = ? WHERE token = ? AND sip_call_id = ? AND state = 'dialing' AND result IS NULL");
  const resultFor = database.prepare('SELECT result FROM sara_reminders WHERE token = ? AND sip_call_id = ?');

  return {
    add: (appointmentId, phone, opens, closes) => add.run(appointmentId, randomUUID(), phone, opens, closes),
    expire: now => expire.run(now),
    active: () => active.get(),
    take: now => take.get(now, now, now + 60_000),
    saveSid: (token, sid) => saveSid.run(sid, token),
    finish: (token, result) => finish.run(result, token),
    forCall(token, callId, now) {
      const match = bind.get(callId, token, now - 180_000, callId);
      if (!match) return null;
      const details = appointment.get(match.appointment_id);
      if (!details) return null;
      return {
        details,
        record(outcome) {
          if (!VOICE_RESULTS.has(outcome)) return { status: 'invalid_result' };
          saveResult.run(outcome, token, callId);
          const saved = resultFor.get(token, callId)?.result;
          return saved === outcome ? { status: 'saved' } : { status: 'not_saved' };
        },
      };
    },
  };
}
