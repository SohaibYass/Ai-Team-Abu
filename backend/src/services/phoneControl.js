import WebSocket from 'ws';
import { captionTranscription } from './liveCallDisplay.js';
import { AppError } from './errors.js';
import { takePhoneGreeting } from './phoneGreeting.js';
import { reminderOpening } from './saraReminderVoice.js';
import { PHONE_GREETING_INSTRUCTIONS } from './assistantProfile.js';
import { SARA_CAPTION_GREETING, SARA_GREETING, SARA_TURN_DETECTION, SARA_VOICE_DELIVERY } from './saraProfile.js';

const SARA_TURN_EVENTS = new Set([
  'input_audio_buffer.speech_started', 'input_audio_buffer.speech_stopped',
  'output_audio_buffer.started', 'output_audio_buffer.stopped', 'output_audio_buffer.cleared',
  'response.done', 'error',
]);
const RESPONSE_STATUSES = new Set(['completed', 'cancelled', 'failed', 'incomplete']);

export function connectPhoneControl(config, callId, { onFailure, callerNumber, browser = false, saraTools, reminder, display, officeOpening, officeTool, autoCaptions = false, WebSocketImpl = WebSocket, connectTimeoutMs = 10000 } = {}) {
  if (typeof callId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(callId)) throw new AppError(400, 'INVALID_CALL_ID', 'Invalid incoming call identifier.');
  let socket;
  let timer;
  let openingTimer;
  let stopped = false;
  let greeted = false;
  let settled = false;
  let protectedOpening = false;
  let openingResponseId;
  let openingInstructions;
  let openingQueued = false;
  let openingDiagnostics = false;
  let diagnosticEvents = 0;
  let saraTurnEvents = 0;
  const traceSaraTurns = config.saraPhoneTurnDiagnostics && saraTools && !browser;
  let callerSpeaking = false;
  const answeredTools = new Set();
  const connectedAt = Date.now();
  function traceOpening(event, detail = {}) {
    if (!openingDiagnostics || diagnosticEvents++ >= 32) return;
    console.info(JSON.stringify({ component: 'phone-opening', event, elapsedMs: Date.now() - connectedAt, ...detail }));
  }
  let resolveReady;
  let rejectReady;
  const ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  // Ownership can be cancelled synchronously before the caller reaches await ready.
  void ready.catch(() => {});
  const controlError = () => new AppError(503, 'PHONE_CONTROL_UNAVAILABLE', 'Telephone control is unavailable.');
  function stopSocket() {
    clearTimeout(timer);
    clearTimeout(openingTimer);
    try { socket?.terminate(); } catch {}
  }
  function markReady() {
    if (!stopped && !settled) { settled = true; clearTimeout(timer); resolveReady(); }
  }
  function fail() {
    if (stopped) return;
    stopped = true;
    stopSocket();
    if (!settled) { settled = true; rejectReady(controlError()); }
    try { Promise.resolve(onFailure?.()).catch(() => {}); } catch {}
  }
  function enableConversation() {
    if (stopped) return;
    try {
      socket.send(JSON.stringify({ type: 'session.update', session: { type: 'realtime', audio: { input: {
        turn_detection: saraTools ? SARA_TURN_DETECTION : { type: 'server_vad', create_response: true, interrupt_response: true },
      } } } }), error => { if (error) fail(); else markReady(); });
    } catch { fail(); }
  }
  function queueOpening() {
    if (stopped || openingQueued) return;
    openingQueued = true;
    if (protectedOpening) {
      openingTimer = setTimeout(fail, 30000);
      openingTimer.unref();
    }
    traceOpening('opening.queued', { protected: protectedOpening });
    try {
      socket.send(JSON.stringify({ type: 'response.create', response: { instructions: openingInstructions } }), error => {
        if (error) return fail();
        if (stopped) return;
        if (protectedOpening) markReady();
        else enableConversation();
      });
    } catch { fail(); }
  }
  function respondToTools(event) {
    const tools = officeOpening ? officeTool : saraTools;
    if (!tools) return;
    if (event.type === 'input_audio_buffer.speech_started') callerSpeaking = true;
    if (event.type === 'input_audio_buffer.speech_stopped') callerSpeaking = false;
    if (event.type !== 'response.done' || event.response?.status !== 'completed' || !Array.isArray(event.response.output)) return;
    let returnedOutput = false;
    for (const item of event.response.output) {
      if (item.type !== 'function_call' || typeof item.call_id !== 'string' || answeredTools.has(item.call_id)) continue;
      if (answeredTools.size >= 64) { fail(); return; }
      answeredTools.add(item.call_id);
      let result;
      try {
        const args = JSON.parse(item.arguments);
        if (!officeOpening && item.name === 'share_live_captions' && display && display.share(args.enabled)) {
          socket.send(JSON.stringify({ type: 'session.update', event_id: 'caption_' + item.call_id, session: {
            type: 'realtime', audio: { input: { transcription: args.enabled ? captionTranscription : null } },
          } }), error => { if (error) display.share(false); });
          result = { status: args.enabled ? 'enabled' : 'disabled' };
        } else result = tools(item.name, args);
      }
      catch { result = { status: 'unavailable' }; }
      socket.send(JSON.stringify({
        type: 'conversation.item.create',
        item: { type: 'function_call_output', call_id: item.call_id, output: JSON.stringify(result) },
      }), error => { if (error) fail(); });
      returnedOutput = true;
    }
    if (returnedOutput && !callerSpeaking) {
      socket.send(JSON.stringify({ type: 'response.create', response: {
        tool_choice: 'none',
      } }), error => { if (error) fail(); });
    }
  }

  timer = setTimeout(fail, connectTimeoutMs);
  timer.unref();
  try {
    socket = new WebSocketImpl('wss://api.openai.com/v1/realtime?call_id=' + encodeURIComponent(callId), {
      headers: { Authorization: 'Bearer ' + config.openaiApiKey },
      handshakeTimeout: connectTimeoutMs, maxPayload: 65536, followRedirects: false,
    });
    socket.on('error', () => { traceOpening('socket.error'); fail(); });
    socket.on('close', () => { traceOpening('socket.close'); fail(); });
    socket.on('open', () => {
      if (stopped || greeted) return;
      greeted = true;
      try {
        if (browser) { markReady(); return; }
        openingInstructions = officeOpening || (reminder ? reminderOpening() : saraTools
          ? SARA_VOICE_DELIVERY + ' Say the following greeting exactly once, then wait for the caller: ' + (display && !autoCaptions ? SARA_CAPTION_GREETING : SARA_GREETING)
          : takePhoneGreeting(config, callerNumber));
        protectedOpening = !officeOpening && openingInstructions !== PHONE_GREETING_INSTRUCTIONS;
        openingDiagnostics = protectedOpening && !saraTools;
        if (protectedOpening) {
          // Disable VAD itself, and wait for provider confirmation before speaking.
          traceOpening('opening.awaiting_vad_disabled');
          socket.send(JSON.stringify({ type: 'session.update', session: { type: 'realtime', audio: { input: {
            turn_detection: null,
          } } } }), error => { if (error) fail(); });
        } else queueOpening();
      } catch { fail(); }
    });
    socket.on('message', (data, isBinary) => {
      if (stopped) return;
      if (isBinary || Buffer.byteLength(data) > 65536) return fail();
      try {
        const event = JSON.parse(data.toString());
        if (!officeOpening && display && event.type === 'error' && event.error?.event_id?.startsWith('caption_')) {
          display.share(false);
          return;
        }
        if (officeOpening) {
          // Keep raw audio, session data and provider errors out of the local display.
          const type = event.type;
          const item_id = event.item_id ?? event.item?.id;
          if (type?.startsWith('conversation.item.input_audio_transcription.') ||
              type?.startsWith('response.output_audio_transcript.')) {
            display?.event({ type, item_id, delta: event.delta, transcript: event.transcript });
          } else if (type !== 'response.output_item.added' || event.item?.role === 'assistant') {
            display?.event({ type, item_id });
          }
        } else display?.event(event);
        if (traceSaraTurns && saraTurnEvents < 128 && SARA_TURN_EVENTS.has(event.type)) {
          saraTurnEvents++;
          const detail = event.type === 'response.done' ? {
            status: RESPONSE_STATUSES.has(event.response?.status) ? event.response.status : null,
            reason: event.response?.status_details?.reason === 'turn_detected' ? 'turn_detected' : null,
          } : {};
          console.info(JSON.stringify({ component: 'sara-phone-turn', event: event.type, elapsedMs: Date.now() - connectedAt, ...detail }));
        }
        if (['session.created', 'session.updated'].includes(event.type)) {
          const vad = event.session?.audio?.input?.turn_detection;
          traceOpening(event.type, { vadDisabled: vad === null, createResponse: vad?.create_response ?? null, interruptResponse: vad?.interrupt_response ?? null });
          if (event.type === 'session.updated' && protectedOpening && !openingQueued && vad === null) {
            traceOpening('opening.vad_disabled');
            queueOpening();
          }
        } else if (['response.created', 'response.done', 'output_audio_buffer.started', 'output_audio_buffer.stopped', 'output_audio_buffer.cleared', 'input_audio_buffer.speech_started', 'input_audio_buffer.speech_stopped'].includes(event.type)) {
          const parts = event.response?.output?.flatMap(item => item.content ?? []) ?? [];
          traceOpening(event.type, {
            responseStatus: event.response?.status ?? null,
            openingResponse: (event.response?.id ?? event.response_id) === openingResponseId,
            generatedTextCharacters: event.type === 'response.done' ? parts.reduce((total, part) => total + (part.transcript?.length ?? part.text?.length ?? 0), 0) : null,
            audioOutputTokens: event.response?.usage?.output_token_details?.audio_tokens ?? null,
          });
        } else if (event.type === 'error') {
          traceOpening('provider.error');
        }
        if (event.type === 'error' || (event.type === 'response.done' && event.response?.status === 'failed')) return fail();
        respondToTools(event);
        if (!protectedOpening) return;
        if (event.type === 'response.created' && !openingResponseId) openingResponseId = event.response?.id;
        if (event.type === 'output_audio_buffer.started' && !openingResponseId) openingResponseId = event.response_id;
        if (event.type === 'response.done' && event.response?.id === openingResponseId && event.response?.status !== 'completed') return fail();
        if (event.type === 'output_audio_buffer.stopped' && openingResponseId && event.response_id === openingResponseId) {
          traceOpening('opening.unlocked');
          protectedOpening = false;
          clearTimeout(openingTimer);
          enableConversation();
        }
      } catch { fail(); }
    });
  } catch { fail(); }
  return {
    ready,
    close() {
      if (stopped) return;
      stopped = true;
      stopSocket();
      if (!settled) { settled = true; rejectReady(controlError()); }
    },
  };
}
