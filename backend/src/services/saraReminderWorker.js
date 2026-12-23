const TERMINAL = Object.freeze({
  'no-answer': 'no_answer', busy: 'no_answer',
  completed: 'unconfirmed', failed: 'failed', canceled: 'failed',
});
const POLL_INTERVAL = 10_000;
const STALE_ATTEMPT_MS = 180_000;

export function createSaraReminderWorker({ store, voice, registry, now = Date.now }) {
  let timer;
  let running;
  async function tick() {
    const time = now();
    store.expire(time);
    const active = store.active();
    if (active) {
      registry.holdReminder(active.token);
      let outcome;
      try {
        if (active.provider_call_sid) {
          const status = await voice.status(active.provider_call_sid);
          if (Object.hasOwn(TERMINAL, status)) outcome = TERMINAL[status];
        }
      } catch { /* Reconcile on the next poll without redialing. */ }
      if (!outcome && time - active.attempted_ms >= STALE_ATTEMPT_MS) outcome = 'failed';
      if (outcome) {
        store.finish(active.token, outcome);
        registry.releaseReminder(active.token);
      }
      return;
    }
    if (!registry.canHoldReminder()) return;
    const reminder = store.take(time);
    if (!reminder) return;
    if (!registry.holdReminder(reminder.token)) {
      store.finish(reminder.token, 'failed');
      return;
    }
    try {
      const sid = await voice.dial(reminder);
      store.saveSid(reminder.token, sid);
    } catch { /* Creation may have succeeded. Keep the claim without retrying. */ }
  }

  function runOnce() {
    running ??= tick().catch(() => console.error('Sara reminder processing was interrupted.')).finally(() => { running = undefined; });
    return running;
  }

  return {
    runOnce,
    start() {
      if (timer) return;
      void runOnce();
      timer = setInterval(() => { void runOnce(); }, POLL_INTERVAL);
      timer.unref();
    },
    async stop() { clearInterval(timer); timer = undefined; await running; },
  };
}
