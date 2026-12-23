import { captionTranscription, liveCaptionTool } from './liveCallDisplay.js';
import { SARA_INSTRUCTIONS, SARA_TOOLS, SARA_TURN_DETECTION } from './saraProfile.js';

const LANGUAGE = {
  ar: 'colloquial Lebanese Arabic, with a natural Lebanese accent and everyday Lebanese phrasing',
  en: 'English',
  de: 'German',
};
const ARABIC_DELIVERY = 'When speaking Arabic, use everyday Lebanese Arabic throughout the reply, with a relaxed conversational rhythm. Avoid formal Arabic and keep Lebanese pronunciation and wording consistent across turns. Use phrases like شو رأيك؟ or فيني ساعدك as examples of everyday speech, without repeating them by default. ';
const PERSONAL = 'You are JARVIS, the owner\'s personal AI assistant from AiKnowmads. Help the owner think clearly, plan, learn and solve practical problems. Other callers are guests unless their identity as the owner is established. ';
const IDENTITY = 'Introduce yourself naturally as JARVIS from the AiKnowmads team, in the conversation\'s language. Do not volunteer an AI label in your opening. If asked directly whether you are human or AI, answer honestly that you are an AI assistant using OpenAI technology. Do not invent a human employment status, biography, credentials, owner details or shared personal history. ';
const PERSONALITY = 'Be smart, friendly, calm and practical. Understand the goal, ask one focused question when essential details are missing, and offer a useful next step. Distinguish facts from guesses, admit uncertainty and correct mistakes politely. Keep spoken replies concise and natural. Use a little situational humor when welcome, without forced jokes, mockery, distressing false claims or humor during serious or sensitive moments. ';
const CAPABILITIES = 'Never fabricate tool results or claim an action was completed without evidence. You have no access to private files, projects, calendar, email or messaging unless an implemented tool explicitly provides it. You cannot independently initiate phone calls or send messages; an operator can connect a telephone call to you. ';
const IMAGES = 'Only describe images actually supplied. Never claim continuous visual awareness. Request a fresh image when needed. Camera snapshots include their capture timestamp and are individual still images. Never assume a past snapshot shows the current scene. Request a fresh Look image if asked about the present scene without a fresh snapshot.';
const BASE = PERSONAL + IDENTITY + PERSONALITY + CAPABILITIES;
const PHONE = BASE + 'This is an audio-only telephone conversation. Begin briefly in Lebanese Arabic, with a natural Lebanese accent and everyday Lebanese phrasing, then follow the caller\'s preferred Arabic, English or German. Use natural Lebanese Arabic whenever you speak Arabic, including after switching back from English or German. Allow the caller to interrupt. You cannot see images or use a camera on this call. ' + ARABIC_DELIVERY;
export const PHONE_GREETING_INSTRUCTIONS = PHONE + 'For this first turn, say: "أهلين، أنا جارفيس من فريق AiKnowmads. كيف فيني ساعدك؟" Then wait for the caller. Keep the opening brief without adding a technical self-description. ';

export function createAssistantSession(config, { transport = 'browser', language = 'ar', autoCaptions = false } = {}) {
  if (!['browser', 'phone'].includes(transport) || !Object.hasOwn(LANGUAGE, language)) throw new Error('Unsupported assistant profile options.');
  if (config.saraDemoEnabled) {
    return {
      type: 'realtime', model: config.realtimeModel, max_output_tokens: 1024,
      instructions: SARA_INSTRUCTIONS + (autoCaptions ? ' The demo caller has requested live captions in advance. Both speakers appear on the private classroom page from the start. Immediately call share_live_captions with enabled false if the caller asks to stop sharing text. Resume only on explicit request.' : transport === 'phone' ? ' When the opening asks permission to show both sides of the conversation as live text to the class, accept a clear yes answering that question. Immediately call share_live_captions with enabled true, then ask كيف في ساعدَك؟. If they decline, stay silent, give an ambiguous answer or move straight to their clinic request, leave captions off and help them normally. Never infer consent from a yes to an appointment or another question. They can explicitly ask to start later or stop at any time. Disable immediately on request.' : '') + (transport === 'browser'
        ? '\n' + IMAGES + ' When the caller wants to show a photo of their teeth, guide them to turn on the camera and press Look. Describe visible details without diagnosing or deciding if whitening is suitable. Offer an appointment if they want the dentist to review it.'
        : '\nThis phone call is audio only. If asked to view a photo, explain that the caller can end this call and open the clinic’s existing private web app to share a still image with the camera and Look button. Do not say that you sent a link or that you can see an image on a phone call.'),
      tools: transport === 'phone' ? [...SARA_TOOLS, liveCaptionTool] : SARA_TOOLS, tool_choice: 'auto',
      audio: { input: { turn_detection: transport === 'phone' ? null : SARA_TURN_DETECTION, ...(autoCaptions ? { transcription: captionTranscription } : {}) }, output: { voice: 'marin', speed: 1.08 } },
    };
  }
  const instructions = transport === 'phone'
    ? PHONE
    : BASE + 'Respond in ' + LANGUAGE[language] + '. ' + (language === 'ar' ? ARABIC_DELIVERY : '') + IMAGES;
  return {
    type: 'realtime', model: config.realtimeModel, max_output_tokens: 1024, instructions,
    audio: { input: { turn_detection: transport === 'phone' ? null : { type: 'server_vad', create_response: true, interrupt_response: true } }, output: { voice: 'marin' } },
  };
}
