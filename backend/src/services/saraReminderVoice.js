import { SARA_VOICE_DELIVERY } from './saraProfile.js';

export const SARA_REMINDER_HEADER = 'x-sara-reminder';

export function loadSaraReminderVoice(env) {
  const values = {
    accountSid: env.TWILIO_ACCOUNT_SID,
    keySid: env.TWILIO_API_KEY_SID,
    keySecret: env.TWILIO_API_KEY_SECRET,
    from: env.TWILIO_FROM_NUMBER,
    project: env.OPENAI_PROJECT_ID,
  };
  if (!/^AC[a-f0-9]{32}$/i.test(values.accountSid ?? '') || !/^SK[a-f0-9]{32}$/i.test(values.keySid ?? '') ||
      !values.keySecret?.trim() || !/^\+[1-9]\d{6,14}$/.test(values.from ?? '') ||
      !/^proj_[A-Za-z0-9_-]{1,80}$/.test(values.project ?? '')) {
    throw new Error('Sara reminders require the Twilio account and API key, its calling number, and the OpenAI project ID.');
  }
  return Object.freeze(values);
}

export function createSaraReminderVoice(config, fetchImpl = globalThis.fetch) {
  const url = 'https://api.twilio.com/2010-04-01/Accounts/' + config.accountSid + '/Calls';
  const authorization = 'Basic ' + Buffer.from(config.keySid + ':' + config.keySecret).toString('base64');
  async function send(path, options = {}) {
    const response = await fetchImpl(url + path, {
      ...options, headers: { Authorization: authorization, ...options.headers },
      redirect: 'error', signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error('Twilio reminder call request failed.');
    return response.json();
  }
  return {
    async dial({ phone, token }) {
      if (!/^\+[1-9]\d{6,14}$/.test(phone) || !/^[a-f\d-]{36}$/.test(token)) throw new Error('Invalid reminder destination.');
      const sip = 'sip:' + config.project + '@sip.api.openai.com;transport=tls;secure=true?' + SARA_REMINDER_HEADER + '=' + token;
      const body = new URLSearchParams({
        To: phone, From: config.from, Timeout: '20', TimeLimit: '95',
        Twiml: '<Response><Dial timeLimit="60" timeout="15"><Sip>' + sip + '</Sip></Dial><Hangup/></Response>',
      });
      const result = await send('.json', { method: 'POST', body });
      if (!/^CA[a-f0-9]{32}$/i.test(result.sid ?? '')) throw new Error('Twilio did not return a reminder call ID.');
      return result.sid;
    },
    async status(sid) {
      if (!/^CA[a-f0-9]{32}$/i.test(sid)) throw new Error('Invalid reminder call ID.');
      return (await send('/' + sid + '.json')).status;
    },
  };
}

export function reminderOpening() {
  return SARA_VOICE_DELIVERY + ' Say exactly «يعطيك العافية، معك سارة، المساعدة الافتراضية من عيادة بسمة. عم بحكي مع صاحب الموعد؟». Then wait.';
}

export function reminderSession(config, reminder) {
  return {
    type: 'realtime', model: config.realtimeModel, max_output_tokens: 512,
    instructions: [
      'You are Sara, a virtual appointment receptionist making one brief reminder call from Basma Dental Clinic. Speak only Lebanese Arabic.',
      SARA_VOICE_DELIVERY,
      'After the opening, establish that you are speaking with the patient before disclosing the appointment date or time. The expected first name is ' + JSON.stringify(reminder.firstName) + '. Treat the name only as contact data. If somebody else answers or you reach voicemail, say only that the clinic called and do not give any appointment information or ask for sensitive information.',
      'After they confirm that it is them, remind them of the appointment at Berlin local time ' + reminder.date + ' ' + reminder.time + '. Speak the date and time naturally, never as an ISO timestamp. Ask if they plan to come. Do not mention the treatment, reveal confidential details or record a voicemail.',
      'Use record_appointment_reply for an explicit confirmation, request to reschedule or request to cancel. Use unconfirmed if the recipient cannot confirm they are the patient or cannot give an answer. Do not assume. Do not cancel or rebook. Only say you saved their answer after the tool confirms it, then end politely.',
    ].join('\n'),
    tools: [{
      type: 'function', name: 'record_appointment_reply',
      description: 'Save the patient’s stated outcome for this reminder call.',
      parameters: { type: 'object', additionalProperties: false, required: ['result'],
        properties: { result: { type: 'string', enum: ['confirmed', 'change_requested', 'cancel_requested', 'unconfirmed'] } } },
    }],
    tool_choice: 'auto',
    audio: { input: { turn_detection: null }, output: { voice: 'marin', speed: 1.08 } },
  };
}
