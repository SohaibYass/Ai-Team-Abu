import {readFileSync} from 'node:fs';
import demo from './office-demo.js';
const speakerFor=value=>demo.desks.find(d=>d.speaker===value)?.speaker||'nadim';

// Role instructions are versioned. No call content is written to these files.
const nadimInstructions=readFileSync(new URL('./agents/nadim/VOICE.md',import.meta.url),'utf8').trim();
const leenInstructions=readFileSync(new URL('./agents/leen/VOICE.md',import.meta.url),'utf8').trim();

function officeInstructions(duet){
  return [
  nadimInstructions,
  duet
    ? 'Use consult_academy only to check a new course schedule or ask Leen on the caller’s behalf. To talk directly to a colleague, including Leen, use transfer_to_desk instead. For follow-up questions use the supplied call memory.'
    : 'For a schedule request, first say «خلّيني راجعلك جدول المواعيد» and call consult_academy. On this single voice line summarize the public course schedule yourself. If current is false, disclose that the dates are unconfirmed.',
  ].join(' ');
}
const courseTool={
  type:'function',name:'consult_academy',
  description:'Start a new schedule review for upcoming academy classes or ask Leen on the caller’s behalf. Never for direct transfers, repeats, follow-ups, past calls, greetings or general status questions.',
  parameters:{type:'object',properties:{period:{type:'string',enum:['week','upcoming'],description:'Use week for this week. Otherwise use upcoming.'}},additionalProperties:false}
};
export function nadimProfile(model,duet=false) {
  return {
    leenInstructions,
    session: {
      type:'realtime', model, instructions:officeInstructions(duet), max_output_tokens:512,
      audio:{input:{turn_detection:null,transcription:{
        model:'gpt-4o-mini-transcribe',
        prompt:'حوار لبناني بين أبو شقرا ونديم وفريقه، منّن لين بالأكاديميّة وسارة بالاستقبال. اكتب بس الكلام المسموع متل ما انقال، بالعربي وبالأحرف العربية. Keep English words and proper names in their original language. Do not translate.'
      }},output:{voice:'cedar'}},
      tools:[courseTool],tool_choice:'auto'
    },
    opening: 'In Lebanese Arabic say only «أهلين أبو شقرا، معك نديم.» Then listen.'
  };
}

export function createOffice({caller,callers=[caller],model,academy}) {
  if(!Array.isArray(callers)||!callers.length||callers.some(n=>typeof n!=='string'||!n.trim())||!model)
    throw new Error('Missing office configuration');
  const allowedCallers=new Set(callers);
  const viewers=new Set();
  const state={epoch:0,seq:0,phase:'idle',callerSpeaking:false,online:false,lines:[],briefing:null};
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
  function selectOfficeCall(number,createdAt,{duet=false}={}){
    if(!allowedCallers.has(number)||state.phase!=='idle')return;
    clearTimeout(expires);
    const epoch=state.epoch+1,rows=new Map();
    let updateTimer,lastReply;
    academy?.refresh();
    publish({epoch,phase:'incoming',callerSpeaking:false,lines:[],briefing:null,speaker:null,review:null,directDesk:null,connectedAt:null,canHangup:duet});
    const current=()=>state.epoch===epoch && state.phase!=='idle';
    function rowFor(speaker,id){
      if(typeof id!=='string'||!id)return;
      const key=speaker+':'+id;
      if(!rows.has(key)){
        if(rows.size>=200)rows.delete(rows.keys().next().value);
        const row={speaker,text:'',partial:true};
        rows.set(key,row);
        if(speaker!=='abu')lastReply=row;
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
    function caption({type,item_id,delta,transcript,speaker}){
      const input=type.startsWith('conversation.item.input_audio_transcription.');
      if(!input&&!type.startsWith('response.output_audio_transcript.'))return;
      const row=rowFor(input?'abu':speakerFor(speaker),item_id);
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
      connected(){if(current() && state.phase==='incoming')publish({phase:'listening',connectedAt:Date.now()})},
      event(event){
        const {type,item_id}=event;
        if(!current()||typeof type!=='string')return;
        switch(type){
          case 'input_audio_buffer.speech_started':
            interrupted();
            rowFor('abu',item_id);
            publish({phase:'listening',callerSpeaking:true,briefing:null,speaker:null,review:null});break;
          case 'input_audio_buffer.committed':
            rowFor('abu',item_id);break;
          case 'response.output_item.added':
            rowFor(speakerFor(event.speaker),item_id);break;
          case 'input_audio_buffer.speech_stopped':
            if(state.callerSpeaking)publish({phase:'thinking',callerSpeaking:false});break;
          case 'output_audio_buffer.started':
            if(!state.callerSpeaking)publish({phase:'speaking',speaker:speakerFor(event.speaker)});break;
          case 'office.direct':
            publish({directDesk:demo.desks[event.desk]?.id||null,numbers:false,review:null,briefing:null,speaker:null});break;
          case 'office.numbers':
            if(state.directDesk===3)publish({numbers:true});break;
          case 'office.schedule.checking':
            publish({review:'checking',briefing:null});break;
          case 'office.schedule.decision':
            publish({review:'decision'});break;
          case 'office.memory.recall':
            publish({review:'recall',briefing:null});break;
          case 'office.academy.calling':
            publish({review:'calling',briefing:{...event.report,at:Date.now(),duet:true}});break;
          case 'office.consultation.finished':
            publish({briefing:null,review:null,...(state.phase==='thinking'?{phase:'listening'}:{})});break;
          case 'office.voice.partial':
            interrupted();break;
          case 'office.voice.reconnecting':
            publish({briefing:null,review:null,phase:'listening',callerSpeaking:false,speaker:null});break;
          case 'output_audio_buffer.cleared':
            interrupted();
            if(state.phase==='speaking')publish({phase:'listening',speaker:null});break;
          case 'output_audio_buffer.stopped':
            if(state.phase==='speaking')publish({phase:'listening',speaker:null,review:state.review==='recall'?null:state.review});
            lastReply=undefined;break;
          default:caption(event);
        }
      },
      end(){
        if(!current())return;
        clearTimeout(updateTimer);
        publish({phase:'idle',callerSpeaking:false,lines:lines(),briefing:null,speaker:null,review:null,directDesk:null,connectedAt:null,canHangup:false});
        rows.clear();lastReply=undefined;
        expires=setTimeout(clearTranscript,10*60_000);
        expires.unref();
      }
    };
    function officeTool(name,period){
      if(!current()||!academy||name!=='consult_academy')return {status:'unavailable'};
      const report=academy.consult(period);
      if(duet)return report;
      rows.set(Symbol(),{speaker:'leen',text:report.message,partial:false});
      publish({briefing:{...report,at:Date.now(),duet},lines:lines()});
      return report;
    }
    return {...nadimProfile(model,duet), display,officeTool};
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
