import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SARA_FEEDBACK, SARA_HOURS, SARA_SERVICES, SARA_WEEKDAYS } from './saraProfile.js';
import { createSaraReminderStore, SARA_REMINDER_RESULTS } from './saraReminderStore.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const DAYS_AHEAD = 14;
const OPEN_MINUTE = SARA_HOURS.open * 60;
const CLOSE_MINUTE = SARA_HOURS.close * 60;
const localClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
function localDateTime(ms) {
  const parts = Object.fromEntries(localClock.formatToParts(ms).map(({ type, value }) => [type, value]));
  return { date: parts.year + '-' + parts.month + '-' + parts.day, time: parts.hour + ':' + parts.minute };
}
function asUtc(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const ms = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date ? ms : NaN;
}
function berlinTime(dayUtc, minutes) {
  // At clinic hours the local UTC offset is unambiguous, including on DST change days.
  const guess = dayUtc + minutes * MINUTE;
  const { date, time } = localDateTime(guess);
  return 2 * guess - Date.parse(date + 'T' + time + ':00Z');
}
function minutesOfDay(time) {
  if (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}
function reminderPhone(value) {
  if (typeof value !== 'string' || value.length > 35) return null;
  const number = value.replace(/[\s()-]/g, '').replace(/^00/, '+').replace(/^0(?=\d)/, '+49');
  return /^\+[1-9]\d{6,14}$/.test(number) ? number : null;
}
function customerName(value) {
  if (typeof value !== 'string' || value.length > 200) return null;
  const name = value.normalize('NFC').trim();
  return name.length <= 100 && /^\p{L}[\p{L}\p{M} .'\u2019\u02BC\u00B7-]*$/u.test(name) ? name : null;
}
function describe(slot) {
  return { service: SARA_SERVICES[slot.service].label, ...localDateTime(slot.start_ms), end_time: localDateTime(slot.end_ms).time };
}

export function createSaraAppointments(path, now = Date.now) {
  mkdirSync(dirname(path), { recursive: true });
  const database = new DatabaseSync(path, { timeout: 1000 });
  try {
    database.exec('CREATE TABLE IF NOT EXISTS sara_appointments (session_id TEXT PRIMARY KEY, service TEXT NOT NULL, alias TEXT NOT NULL, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL CHECK (end_ms > start_ms)) STRICT');
    database.exec('CREATE TABLE IF NOT EXISTS sara_feedback (session_id TEXT PRIMARY KEY, rating TEXT NOT NULL) STRICT');
    const reminders = createSaraReminderStore(database);
    reminders.expire(now());
    const insertFeedback = database.prepare('INSERT INTO sara_feedback (session_id, rating) VALUES (?, ?) ON CONFLICT(session_id) DO NOTHING');
    const feedbackBySession = database.prepare('SELECT rating FROM sara_feedback WHERE session_id = ?');
    const feedbackCounts = database.prepare('SELECT rating, COUNT(*) AS count FROM sara_feedback GROUP BY rating');
    const overlap = database.prepare('SELECT 1 FROM sara_appointments WHERE start_ms < ? AND end_ms > ? LIMIT 1');
    // Keep the original storage column so earlier bookings remain readable.
    const bySession = database.prepare('SELECT service, alias AS customer_name, start_ms, end_ms FROM sara_appointments WHERE session_id = ?');
    const insert = database.prepare('INSERT INTO sara_appointments (session_id, service, alias, start_ms, end_ms) VALUES (?, ?, ?, ?, ?)');
    const upcoming = database.prepare(`
      SELECT a.session_id, a.service, a.alias AS customer_name, a.start_ms, a.end_ms,
        COALESCE(r.result, r.state, 'none') AS reminder_status, r.closes_ms
      FROM sara_appointments a LEFT JOIN sara_reminders r ON r.appointment_id = a.session_id
      ORDER BY a.start_ms
    `);

    function find({ service, date, day_offset: offset, weekday, time }) {
      if (typeof service !== 'string' || !Object.hasOwn(SARA_SERVICES, service)) return { status: 'invalid_service' };
      const current = now();
      const { date: todayDate } = localDateTime(current);
      const today = asUtc(todayDate);
      const limit = today + DAYS_AHEAD * DAY;
      const dayFields = [date, offset, weekday].filter(value => value !== undefined).length;
      if (dayFields > 1 || (offset !== undefined && (!Number.isInteger(offset) || offset < 0 || offset >= DAYS_AHEAD))) {
        return { status: 'invalid_date', today: todayDate };
      }
      let first = date !== undefined ? asUtc(date) : today + (offset ?? 0) * DAY;
      if (weekday !== undefined) {
        const target = SARA_WEEKDAYS.indexOf(weekday);
        if (target === -1) return { status: 'invalid_date', today: todayDate };
        first = today + ((target - new Date(today).getUTCDay() + 7) % 7) * DAY;
      }
      if (!(first >= today && first < limit)) return { status: 'invalid_date', today: todayDate };
      if (time !== undefined && dayFields === 0) return { status: 'date_required', today: todayDate };
      const requestedMinute = time === undefined ? undefined : minutesOfDay(time);
      if (Number.isNaN(requestedMinute)) return { status: 'invalid_time' };

      const duration = SARA_SERVICES[service].minutes;
      function at(day, minute) {
        const start_ms = berlinTime(day, minute);
        return { service, start_ms, end_ms: start_ms + duration * MINUTE };
      }
      function availability(slot) {
        if (slot.start_ms <= current) return 'past';
        return overlap.get(slot.end_ms, slot.start_ms) ? 'busy' : 'available';
      }

      let requested;
      const dateOnCalendar = new Date(first).toISOString().slice(0, 10);
      const firstWeekday = new Date(first).getUTCDay();
      if (dayFields && (firstWeekday === 0 || firstWeekday === 6)) {
        return { status: 'closed', date: dateOnCalendar };
      }
      if (requestedMinute !== undefined) {
        const fits = requestedMinute >= OPEN_MINUTE && requestedMinute + duration <= CLOSE_MINUTE;
        const slot = fits ? at(first, requestedMinute) : undefined;
        requested = { time, status: slot ? availability(slot) : 'outside_hours' };
        if (requested.status === 'available') return { status: 'available', date: dateOnCalendar, requested, slots: [slot] };
      }

      const slots = [];
      const startTimes = [];
      for (let minute = OPEN_MINUTE; minute + duration <= CLOSE_MINUTE; minute += 30) startTimes.push(minute);
      if (requestedMinute !== undefined) startTimes.sort((a, b) => Math.abs(a - requestedMinute) - Math.abs(b - requestedMinute));
      for (let day = first; day < (dayFields ? first + DAY : limit); day += DAY) {
        const dayOfWeek = new Date(day).getUTCDay();
        if (dayOfWeek === 0 || dayOfWeek === 6) continue;
        for (const minute of startTimes) {
          const slot = at(day, minute);
          if (availability(slot) === 'available') slots.push(slot);
          if (slots.length === 2) return { status: 'available', ...(requested && { date: dateOnCalendar, requested }), slots };
        }
      }
      return { status: slots.length ? 'available' : 'no_slots', ...(dayFields && { date: dateOnCalendar }), ...(requested && { requested }), slots };
    }
    function save(sessionId, slot, customer_name, phone) {
      reminders.expire(now());
      database.exec('BEGIN IMMEDIATE');
      try {
        const previous = bySession.get(sessionId);
        let result;
        if (previous) {
          const same = previous.start_ms === slot.start_ms && previous.service === slot.service && previous.customer_name === customer_name;
          result = { status: same ? 'booked' : 'already_booked', ...describe(previous), customer_name: previous.customer_name };
        } else if (slot.start_ms <= now() || overlap.get(slot.end_ms, slot.start_ms)) {
          result = { status: 'slot_unavailable' };
        } else {
          insert.run(sessionId, slot.service, customer_name, slot.start_ms, slot.end_ms);
          const dayBefore = asUtc(localDateTime(slot.start_ms).date) - DAY;
          const closes = berlinTime(dayBefore, 17 * 60);
          if (phone && now() + MINUTE < closes) reminders.add(sessionId, phone, berlinTime(dayBefore, 12 * 60), closes);
          result = { status: 'booked', ...describe(slot), customer_name };
        }
        database.exec('COMMIT');
        return result;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    }
    const lessonId = 'basma-classroom-reem-0900';
    function reserveLesson() {
      const current = now();
      const today = asUtc(localDateTime(current).date);
      const previous = bySession.get(lessonId);
      if (previous) return describe(previous);
      for (let offset = 1; offset < DAYS_AHEAD; offset++) {
        const day = today + offset * DAY;
        if ([0, 6].includes(new Date(day).getUTCDay())) continue;
        const start_ms = berlinTime(day, 9 * 60);
        const slot = { service: 'exam', start_ms, end_ms: start_ms + SARA_SERVICES.exam.minutes * MINUTE };
        if (save(lessonId, slot, 'ريم', null).status === 'booked') return describe(slot);
      }
      return null;
    }
    const occupied = database.prepare('SELECT start_ms, end_ms, session_id = ? AS lesson FROM sara_appointments WHERE start_ms < ? AND end_ms > ? ORDER BY start_ms');
    function availabilityBoard() {
      const current = now();
      const first = asUtc(localDateTime(current).date);
      const rows = occupied.all(lessonId, first + DAYS_AHEAD * DAY, first - DAY);
      return {
        services: Object.entries(SARA_SERVICES).map(([id, s]) => ({ id, minutes: s.minutes })),
        days: Array.from({ length: DAYS_AHEAD }, (_, offset) => {
          const day = first + offset * DAY;
          const date = new Date(day).toISOString().slice(0, 10);
          const closed = [0, 6].includes(new Date(day).getUTCDay());
          const bookings = rows.filter(row => localDateTime(row.start_ms).date === date).map(row => ({
            start: localDateTime(row.start_ms).time, end: localDateTime(row.end_ms).time, lesson: Boolean(row.lesson),
          }));
          return { date, closed, bookings };
        }),
        now: localDateTime(current), opens: OPEN_MINUTE, closes: CLOSE_MINUTE,
      };
    }
    return {
      reserveLesson, availabilityBoard,
      close: () => database.close(),
      list: () => upcoming.all().filter(row => row.end_ms > now()).map(row => ({ ...describe(row), customer_name: row.customer_name })),
      calendar: () => {
        const current = now();
        reminders.expire(current);
        return upcoming.all().map(row => {
          const status = row.reminder_status === 'scheduled' && row.closes_ms <= current ? 'missed' : row.reminder_status;
          return {
            ...describe(row), customer_name: row.customer_name,
            reminder_status: status, reminder_label: SARA_REMINDER_RESULTS[status],
          };
        });
      },
      reminders,
      reminderForCall(token, callId) {
        const reminder = reminders.forCall(token, callId, now());
        if (!reminder) return null;
        return {
          firstName: reminder.details.customer_name.split(/\s+/)[0],
          ...localDateTime(reminder.details.start_ms), record: reminder.record,
        };
      },
      feedback: () => feedbackCounts.all().map(row => ({ label: SARA_FEEDBACK[row.rating], count: row.count })),
      forSession(sessionId, callerNumber) {
        let offered = new Map();
        return function execute(name, args) {
          if (!args || typeof args !== 'object' || Array.isArray(args)) return { status: 'invalid_arguments' };
          if (name === 'find_dental_slots') {
            offered = new Map();
            const result = find(args);
            if (result.status !== 'available') return result;
            const slots = result.slots.map(slot => {
              const slot_id = randomUUID();
              offered.set(slot_id, slot);
              return { slot_id, ...describe(slot) };
            });
            return { ...result, slots };
          }
          if (name === 'record_dental_feedback') {
            if (typeof args.rating !== 'string' || !Object.hasOwn(SARA_FEEDBACK, args.rating)) return { status: 'invalid_rating' };
            insertFeedback.run(sessionId, args.rating);
            const { rating } = feedbackBySession.get(sessionId);
            return { status: rating === args.rating ? 'feedback_saved' : 'feedback_already_saved' };
          }
          if (name !== 'book_dental_slot') return { status: 'unknown_tool' };
          if (args.confirmed !== true) return { status: 'confirmation_required' };
          const confirmedName = customerName(args.customer_name);
          if (!confirmedName) return { status: 'invalid_name' };
          const slot = offered.get(args.slot_id);
          if (!slot) return { status: 'slot_must_be_offered' };
          const phone = args.reminder_consent === true ? reminderPhone(args.reminder_phone ?? callerNumber) : null;
          if (args.reminder_consent === true && !phone) return { status: 'reminder_phone_required' };
          return save(sessionId, slot, confirmedName, phone);
        };
      },
    };
  } catch (error) {
    database.close();
    throw error;
  }
}
