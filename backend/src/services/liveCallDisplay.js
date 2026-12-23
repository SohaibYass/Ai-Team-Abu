export const captionTranscription = Object.freeze({
  model: 'gpt-4o-mini-transcribe',
  language: 'ar',
  prompt: 'مكالمة هاتفية مع عيادة بسمة للأسنان. المتّصل بيحكي عربي بلهجة لبنانية عن المواعيد والعلاجات. اكتب الكلام المسموع متل ما انقال، بالعربي وبالأحرف العربية. حافظ على الأسماء والأوقات والكلمات الأجنبية إذا قالها المتّصل، من دون ترجمة أو تخمين للكلام غير الواضح.',
});

export const liveCaptionTool = {
  type: 'function', name: 'share_live_captions',
  description: 'Enable only after the caller explicitly agrees to display both sides of this call on the private clinic classroom page. Disable immediately when asked.',
  parameters: { type: 'object', properties: { enabled: {type:'boolean'} }, required:['enabled'], additionalProperties:false },
};

export function createLiveCallDisplay() {
  let current;
  return {
    snapshot() {
      if (!current) return { phase: 'idle', sharing: false, lines: [] };
      return { phase: current.phase, sharing: current.sharing, lines: [...current.rows.values()].filter(row => row.text).map(row => ({ ...row })) };
    },
    incoming() {
      const state = { phase: 'incoming', sharing: false, rows: new Map() };
      current = state;
      return {
        connected(sharing = false) { state.phase = 'connected'; state.sharing = sharing; },
        end() { state.rows.clear(); state.sharing = false; if (current === state) current = undefined; },
        share(enabled) {
          if (current !== state || typeof enabled !== 'boolean') return false;
          state.sharing = enabled;
          if (!enabled) state.rows.clear();
          return true;
        },
        event(e) {
          if (!state.sharing || current !== state) return;
          const caller = e.type === 'input_audio_buffer.speech_started';
          const sara = e.type === 'response.output_item.added' && e.item?.role === 'assistant';
          const key = e.item_id ?? e.item?.id;
          if (typeof key !== 'string') return;
          if (caller || sara) {
            if (!state.rows.has(key)) state.rows.set(key, { speaker: caller ? 'Caller' : 'Sara', text: '' });
            if (state.rows.size > 32) state.rows.delete(state.rows.keys().next().value);
            return;
          }
          const row = state.rows.get(key);
          if (!row) return;
          const prefix = row.speaker === 'Sara' ? 'response.output_audio_transcript.' : 'conversation.item.input_audio_transcription.';
          // Caller partials can be revised substantially before the transcription completes.
          if (row.speaker === 'Sara' && e.type === prefix + 'delta' && typeof e.delta === 'string') row.text = (row.text + e.delta).slice(0, 1800);
          if ((e.type === prefix + 'done' || e.type === prefix + 'completed') && typeof e.transcript === 'string') row.text = e.transcript.slice(0, 1800);
        },
      };
    },
  };
}
