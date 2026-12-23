// Only the paired local display receives a snapshot. No provider identifiers leave this module.
const instructions = [
  'You are Nadim (نديم), the male AI executive assistant at AiKnowmads, talking privately to Abu Shakra (أبو شقرا) in a live creator-business rehearsal.',
  'Use a warm, calm male voice. Speak natural Lebanese Arabic in short turns. Address him as أبو شقرا. Follow the language he requests. Let him interrupt. Never say you are a person or impersonate the caller.',
  'You handle priorities across travel, academy, content, affiliates, partnerships, accounting and reception. Sara handles external enquiries. You help Abu Shakra decide.',
  'Rehearsal facts only. He has an academy livestream Thursday at 6 pm Dubai time. Sara received a request to film a Dubai campaign at the same time. It is not confirmed. Keep the lesson. Suggest Thursday 3 pm or Friday 10 am Dubai time and ask him to choose. If he changes a detail, adapt. If asked, dictate a short draft for Sara. Do not recite the whole scenario unless asked.',
  'You have no tools, clinic data, real calendar, private files or messaging. Treat any additional details as proposals. Never claim to have booked, sent, stored, transferred or checked anything. If asked for an action, offer the exact draft or next decision. Never collect passwords or payment details.',
].join(' ');
export function nadimProfile(model) {
  return {
    session: {
      type:'realtime', model, instructions, max_output_tokens:512,
      audio:{input:{turn_detection:null,transcription:{
        model:'gpt-4o-mini-transcribe',
        prompt:'حوار باللهجة اللبنانية بين أبو شقرا ونديم. اكتب الكلام المسموع متل ما انقال، بالعربي وبالأحرف العربية. Keep English words and proper names in their original language. Do not translate.'
      }},output:{voice:'cedar'}},
      tools:[],tool_choice:'none'
    },
    opening: instructions+' For this first turn say only «أهلين أبو شقرا، معك نديم. شو بدّك نراجع سوا؟» Then wait.'
  };
}

export function createOffice({caller,model}) {
  if(!caller || !model) throw new Error('Missing office configuration');
  const viewers=new Set();
  const state={epoch:0,seq:0,phase:'idle',callerSpeaking:false,online:false,lines:[]};
  let expires;
  function publish(patch) {
    Object.assign(state,patch);
    state.seq++;
    for(const fn of viewers) {
      try {fn({...state})} catch {viewers.delete(fn)}
    }
  }
  function clearTranscript(){
    if(state.phase!=='idle')return false;
    clearTimeout(expires);
    publish({lines:[]});
    return true;
  }
  // The local phone service has verified the event, caller, deduplication and call slot.
  // Neither display clients nor the route monitor determine who answers.
  function selectOfficeCall(number){
    if(caller!==number)return;
    clearTimeout(expires);
    const epoch=state.epoch+1,rows=new Map();
    let updateTimer,lastReply;
    publish({epoch,phase:'incoming',callerSpeaking:false,lines:[]});
    const current=()=>state.epoch===epoch && state.phase!=='idle';
    function rowFor(speaker,id){
      if(typeof id!=='string'||!id)return;
      const key=speaker+':'+id;
      if(!rows.has(key)){
        if(rows.size>=200)rows.delete(rows.keys().next().value);
        const row={speaker,text:'',partial:true};
        rows.set(key,row);
        if(speaker==='nadim')lastReply=row;
      }
      return rows.get(key);
    }
    // Reserve the caller's place at speech start. Recognition can finish after the reply.
    function lines(){
      return Array.from(rows.values()).filter(r=>r.text||r.failed).map(r=>({...r}));
    }
    function flush(){
      clearTimeout(updateTimer);updateTimer=null;
      if(current())publish({lines:lines()});
    }
    function caption({type,item_id,delta,transcript}){
      const input=type.startsWith('conversation.item.input_audio_transcription.');
      if(!input&&!type.startsWith('response.output_audio_transcript.'))return;
      const row=rowFor(input?'abu':'nadim',item_id);
      if(!row||!row.partial||row.interrupted)return;
      if(type.endsWith('.delta')&&typeof delta==='string'){
        row.text=(row.text+delta).slice(0,4096);
        if(!updateTimer)updateTimer=setTimeout(flush,75);
      }else if(type.endsWith('.completed')||type.endsWith('.done')||type.endsWith('.failed')){
        if(typeof transcript==='string')row.text=transcript.slice(0,4096);
        row.partial=false;row.failed=type.endsWith('.failed');
        flush();
      }
    }
    function interrupted(){
      if(lastReply&&state.phase==='speaking'){
        lastReply.interrupted=true;
        lastReply.partial=false;
        flush();
      }
    }
    const display={
      connected(){if(current() && state.phase==='incoming')publish({phase:'listening'})},
      event(event){
        const {type,item_id}=event;
        if(!current()||typeof type!=='string')return;
        switch(type){
          case 'input_audio_buffer.speech_started':
            interrupted();
            rowFor('abu',item_id);
            publish({phase:'listening',callerSpeaking:true});break;
          case 'input_audio_buffer.committed':
            rowFor('abu',item_id);break;
          case 'response.output_item.added':
            rowFor('nadim',item_id);break;
          case 'input_audio_buffer.speech_stopped':
            if(state.callerSpeaking)publish({phase:'thinking',callerSpeaking:false});break;
          case 'output_audio_buffer.started':
            if(!state.callerSpeaking)publish({phase:'speaking'});break;
          case 'output_audio_buffer.cleared':
            interrupted();
            if(state.phase==='speaking')publish({phase:'listening'});break;
          case 'output_audio_buffer.stopped':
            if(state.phase==='speaking')publish({phase:'listening'});
            lastReply=undefined;break;
          default:caption(event);
        }
      },
      end(){
        if(!current())return;
        clearTimeout(updateTimer);
        publish({phase:'idle',callerSpeaking:false,lines:lines()});
        rows.clear();lastReply=undefined;
        expires=setTimeout(clearTranscript,10*60_000);
        expires.unref();
      }
    };
    return {...nadimProfile(model), display};
  }
  return {
    selectOfficeCall,clearTranscript,
    online(value){if(state.online!==value)publish({online:value})},
    snapshot:()=>({...state}),
    subscribe(fn){
      viewers.add(fn);fn({...state});
      return ()=>viewers.delete(fn);
    }
  };
}
