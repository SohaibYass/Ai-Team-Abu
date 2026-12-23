import WebSocket from 'ws';
import {officeIntent} from './officeIntent.js';
import {createCallMemory} from './officeMemory.js';

const format={type:'audio/pcmu'};
const noTools={tool_choice:'none'};
const say=line=>'Use your own male voice in Lebanese Arabic. Say only «'+line+'» with no additions. Then stop.';
const question=say('أهلين لين، شو عنا دورات وشو لازم نجهّز؟');
const preparation=' For the first upcoming course, if prepAhead is true, suggest a Zoom check at its prep time in Beirut. Make clear this is your suggestion. Never suggest a time that has passed or invent a course.';
const recap='In Lebanese Arabic, thank Leen briefly if she finished. Address Abu Shakra and give one practical next step in one short sentence. Do not repeat the list or claim tasks were performed.'+preparation;
const followUp=' Stay with the caller. Answer directly in your own voice. Do not start, offer or describe a new check or call.';

// Twilio plays PCMU at 8 kHz. Only the main session hears the caller.
// Each reply owns the output until the carrier confirms its last playback mark.
export function connectOfficeVoices({peer,streamSid,config,office,hangup,log,WebSocketImpl=WebSocket}){
  const {display,session,opening,officeTool,leenInstructions}=office;
  const memory=createCallMemory();
  const endpoint='wss://api.openai.com/v1/realtime?model='+encodeURIComponent(config.realtimeModel);
  const options={headers:{Authorization:'Bearer '+config.openaiApiKey},handshakeTimeout:8000,maxPayload:1048576};
  let closed=false,ready=false,serial=0,turn,caller=false,timer,waiting,reviewTimer;
  let host,reconnects=0;
  const reason=value=>/^[a-z_]{1,60}$/.test(value||'')?value:'unknown';
  const emit=(type,data={})=>display.event({type,...data});
  function failedSend(socket){
    if(closed)return;
    if(socket===peer)return hangup('carrier-send');
    if(socket===host)return lostHost(socket);
    if(turn?.socket===socket)failTurn(turn,'guest_send');
  }
  const send=(socket,event)=>{
    if(closed)return;
    if(socket?.readyState!==WebSocket.OPEN||socket.bufferedAmount>1048576)return failedSend(socket);
    try{socket.send(JSON.stringify(event),error=>{if(error)failedSend(socket)})}
    catch{failedSend(socket)}
  };
  const play=event=>send(peer,{...event,streamSid});
  function timeout(ms,fn){
    clearTimeout(timer);
    timer=setTimeout(()=>{if(!closed)fn()},ms);
  }
  function respondToCaller(){
    if(!waiting?.committed||caller||closed||!ready||turn)return;
    clearTimeout(timer);
    const intent=officeIntent(waiting.text,memory.hasBriefing);
    waiting=null;
    if(intent==='greeting')return begin('greeting',say('منيح يا أبو شقرا، معك عالخطّ. إنت كيفك؟'));
    // Let the caller finish a split phrase before acknowledging a fragment.
    if(intent==='ack')return timeout(450,()=>begin('ack',say('إيه، معك.')));
    if(intent==='repeat'||intent==='recall'){
      if(memory.hasBriefing)emit('office.memory.recall');
      const task=intent==='recall'
        ?'Summarize what Leen told you in this call. If asked whether she answered, confirm only if supported by the memory.'
        :'The caller missed your words. Repeat the last useful answer slowly. Skip filler, thanks and introductions. Only for a missed recap, give the relevant course details and the preparation suggestion, even if you were interrupted before stating it.'+preparation;
      return begin('repeat',session.instructions+followUp+' '+task+' If there is no relevant answer yet, ask which part he means.'+memory.context());
    }
    if(intent==='leen')return callLeen(officeTool('consult_academy'));
    if(intent==='week'||intent==='schedule')return checkSchedule(intent);
    // Recognition may be late or fail. Once a result exists, only a new explicit
    // request above can start another consultation, even on a new host socket.
    if(intent==='private'||memory.hasBriefing)return begin('reply',session.instructions+followUp+memory.context());
    begin('reply');
  }
  function checkSchedule(period){
    emit('office.schedule.checking');
    begin('check',say('خلّيني راجعلك جدول المواعيد.'),{period});
  }
  function callLeen(report){
    if(!report?.message){
      emit('office.consultation.finished');
      return begin('fallback',say('ما قدرت إتأكّد من مواعيد الأكاديميّة هلّق.'));
    }
    memory.start(report);
    emit('office.academy.calling',{report});
    begin('question',question,report);
  }
  function begin(stage,instructions,report,existingGuest){
    if(closed||caller||turn||!ready)return;
    const speaker=stage==='answer'||stage==='continue'?'leen':'nadim';
    const t=turn={id:++serial,stage,speaker,report,sent:0,played:0,done:false,mark:0,transcript:''};
    t.canConsult=stage==='reply'&&!instructions;
    if(speaker==='leen')instructions=leenInstructions+' '+instructions;
    const response=t.canConsult?{tool_choice:'auto'}:{...noTools,instructions};
    log('voice '+stage+' requested');
    response.metadata={turn:String(t.id)};
    timeout(15000,()=>failTurn(t,'response_timeout'));
    if(speaker==='nadim'){
      t.socket=host;
      send(host,{type:'response.create',response});
      return;
    }
    if(existingGuest){
      t.socket=existingGuest;
      send(existingGuest,{type:'response.create',response});
      return;
    }
    let guest;
    try{guest=t.socket=new WebSocketImpl(endpoint,options)}
    catch{return failTurn(t,'guest_connect')}
    const guestFailed=()=>{if(turn?.socket===guest)failTurn(turn,'guest_disconnected')};
    guest.on('error',guestFailed);
    guest.on('close',guestFailed);
    guest.on('open',()=>{
      if(turn!==t)return;
      send(guest,{type:'session.update',session:{
        type:'realtime',audio:{input:{turn_detection:null},output:{voice:'marin',format}},
        instructions:leenInstructions,
        max_output_tokens:2048
      }});
    });
    guest.on('message',raw=>{
      if(turn?.socket!==guest||closed)return;
      try{
        const event=JSON.parse(raw);
        if(event.type==='session.updated'&&turn===t&&!t.started){
          t.started=true;send(guest,{type:'response.create',response});
        }else if(event.type==='error')failTurn(turn,reason(event.error?.code));
        else receive(turn,event);
      }catch{guestFailed()}
    });
  }
  // Model generation can end seconds before the phone finishes playing the audio.
  // Drain queued speech even on a partial response. Only a caller interruption clears it.
  function drain(t){
    if(turn!==t||closed||t.done)return;
    t.done=true;
    if(!t.sent)return complete(t);
    timeout(Math.ceil((t.sent-t.played)/8)+5000,()=>{
      log('voice '+t.stage+' missing-playback-mark');
      complete(t);
    });
    play({event:'mark',mark:{name:t.id+'-end'}});
  }
  function failTurn(t,why){
    if(!t||turn!==t||closed||t.done)return;
    t.failure=why;
    log('voice '+t.stage+' '+why+' queued-ms='+Math.floor(t.sent/8)+' played-ms='+Math.floor(t.played/8));
    if(why==='response_timeout'&&t.socket===host&&t.response){
      send(host,{type:'response.cancel',response_id:t.response});
    }
    drain(t);
  }
  function retire(t,cut=false,keepGuest=false){
    turn=null;
    clearTimeout(timer);
    if(cut&&t.sent)play({event:'clear'});
    if(t.failure)emit('office.voice.partial');
    if(t.sent)emit(cut?'output_audio_buffer.cleared':'output_audio_buffer.stopped');
    if(t.socket!==host&&!keepGuest)t.socket?.terminate();
  }
  function complete(t,played=false){
    if(turn!==t||closed)return;
    memory.remember(t,played);
    log('voice '+t.stage+' '+(t.failure?'partial':'finished')+' audio-ms='+Math.floor(t.sent/8));
    const resume=t.stage==='answer'&&t.failure==='max_output_tokens'&&t.socket?.readyState===WebSocket.OPEN;
    retire(t,false,resume);
    if(resume){
      return begin('continue','In Lebanese Arabic finish the missing course details in one short sentence. Do not start over or repeat details you already said. Schedule data: '+JSON.stringify(t.report.message),t.report,t.socket);
    }
    if(t.failure){
      emit('office.consultation.finished');
      if(['content_filter','client_cancelled','turn_detected'].includes(t.failure))return;
      if(t.speaker==='leen'||t.stage==='question'){
        return begin('fallback','In Lebanese Arabic say that Leen could not finish her live reply. Give only the missing public course times in one sentence, noting any uncertainty. Do not speak as Leen.'+memory.context());
      }
      if(t.stage!=='recovery'&&(!t.sent||t.failure==='max_output_tokens')){
        begin('recovery',t.sent?'Finish your interrupted answer in one short Lebanese Arabic sentence, without repeating the beginning.'+memory.context():'In Lebanese Arabic ask Abu briefly to repeat the last question. Stay on the line.');
      }
      return;
    }
    if(t.tool){
      send(host,{type:'conversation.item.create',item:{type:'function_call_output',call_id:t.tool.call_id,output:'{"status":"review_started"}'}});
      checkSchedule(t.tool.period==='week'?'week':'upcoming');
    }else if(t.stage==='check'){
      // Start the pause only once Twilio has played the acknowledgement.
      reviewTimer=setTimeout(()=>{
        reviewTimer=null;
        if(closed||caller||!ready||turn)return;
        const report=officeTool('consult_academy',t.report.period);
        const line=report?.courses?.length
          ?'في عنا مواعيد بالأكاديميّة. خلّينا ندقّ للين نتأكّد من التفاصيل.'
          :'خلّينا ندقّ للين نتأكّد إذا في شي بالأكاديميّة.';
        emit('office.schedule.decision');
        begin('decision',say(line),report);
      },850);
    }else if(t.stage==='decision'){
      callLeen(t.report);
    }else if(t.stage==='question'){
      begin('answer','Start with «أهلين نديم». Give the schedule only. Data: '+JSON.stringify(t.report.message),t.report);
    }else if(t.speaker==='leen'){
      emit('office.consultation.finished');
      begin('recap',recap+memory.context());
    }
  }
  function receive(t,e){
    if(turn!==t||closed||t.done)return;
    if(e.type==='response.created'&&(!e.response.metadata?.turn||e.response.metadata.turn===String(t.id)))t.response=e.response.id;
    if(!t.response||t.response!==(e.response_id??e.response?.id))return;
    if(e.type==='response.output_audio.delta'&&e.delta){
      if(!t.sent){
        t.item=e.item_id;
        emit('response.output_item.added',{item_id:t.item,speaker:t.speaker});
        emit('output_audio_buffer.started',{speaker:t.speaker});
      }
      const bytes=Buffer.from(e.delta,'base64').length;
      if(t.sent+bytes>8000*75)return failTurn(t,'response_timeout');
      t.sent+=bytes;
      play({event:'media',media:{payload:e.delta}});
      if(t.sent-t.mark>=1600){
        t.mark=t.sent;
        play({event:'mark',mark:{name:t.id+'-'+t.sent}});
      }
      if(turn===t)timeout(15000,()=>failTurn(t,'response_timeout'));
    }else if(e.type==='response.output_audio_transcript.delta'||e.type==='response.output_audio_transcript.done'){
      t.transcript=(e.transcript||(t.transcript+(e.delta||''))).slice(0,2048);
      display.event({type:e.type,item_id:e.item_id,speaker:t.speaker,delta:e.delta,transcript:e.transcript});
    }else if(e.type==='response.done'){
      const finalText=e.response.output?.find(o=>o.type==='message')?.content?.find(c=>c.transcript)?.transcript;
      if(finalText)t.transcript=finalText.slice(0,2048);
      if(e.response.status!=='completed'){
        const detail=e.response.status_details;
        return failTurn(t,reason(detail?.reason||detail?.error?.code||e.response.status));
      }
      if(t.canConsult)t.tool=e.response.output?.find(o=>o.type==='function_call'&&o.name==='consult_academy');
      if(t.tool){
        try{t.tool.period=JSON.parse(t.tool.arguments||'{}').period}catch{}
      }
      if(!t.sent&&!t.tool)return failTurn(t,'empty_response');
      drain(t);
    }
  }
  function interrupt(){
    clearTimeout(reviewTimer);reviewTimer=null;
    clearTimeout(timer);
    const t=turn;
    if(!t)return;
    memory.remember(t,false);
    log('voice '+t.stage+' interrupted played-ms='+Math.floor(t.played/8));
    retire(t,true);
    if(t.socket===host){
      if(!t.done)send(host,{type:'response.cancel',...(t.response?{response_id:t.response}:{})});
      if(t.item)send(host,{type:'conversation.item.truncate',item_id:t.item,content_index:0,audio_end_ms:Math.floor(t.played/8)});
      if(t.tool)send(host,{type:'conversation.item.create',item:{type:'function_call_output',call_id:t.tool.call_id,output:'{"status":"interrupted"}'}});
    }
  }
  function lostHost(socket){
    if(closed||host!==socket)return;
    ready=false;waiting=null;caller=false;clearTimeout(timer);clearTimeout(reviewTimer);
    if(turn){memory.remember(turn,false);retire(turn,true)}
    host=null;
    socket.terminate();
    if(reconnects++>=1)return hangup('host-disconnected');
    log('voice host-reconnect');
    emit('office.voice.reconnecting');
    timeout(350,connectHost);
  }
  function connectHost(){
    if(closed)return;
    const socket=host=new WebSocketImpl(endpoint,options);
    timeout(12000,()=>lostHost(socket));
    socket.on('open',()=>{if(host===socket)send(socket,{type:'session.update',session:{
    ...session,model:undefined,max_output_tokens:2048,
    audio:{input:{...session.audio.input,format,turn_detection:{type:'server_vad',create_response:false,interrupt_response:false}},output:{voice:'cedar',format}}
    }})});
    socket.on('error',()=>lostHost(socket));
    socket.on('close',()=>lostHost(socket));
    socket.on('message',raw=>{
    if(closed||socket!==host)return;
    try{
      const e=JSON.parse(raw);
      if(e.type==='session.updated'&&!ready){
        ready=true;display.connected();
        if(reconnects)begin('recovery','Say only in Lebanese Arabic «رجعت معك أبو شقرا، فيك تعيدلي آخر سؤال؟»');
        else begin('opening',opening);
      }else if(e.type==='input_audio_buffer.speech_started'){
        caller=true;waiting={id:e.item_id};interrupt();emit(e.type,{item_id:e.item_id});
      }else if(e.type==='input_audio_buffer.speech_stopped'){
        caller=false;emit(e.type);
      }else if(e.type==='input_audio_buffer.committed'){
        emit(e.type,{item_id:e.item_id});
        if(waiting&&(!waiting.id||waiting.id===e.item_id)){
          waiting.id=e.item_id;waiting.committed=true;
          if(waiting.text!==undefined)respondToCaller();
          else timeout(1250,respondToCaller);
        }
      }else if(e.type.startsWith('conversation.item.input_audio_transcription.')){
        display.event({type:e.type,item_id:e.item_id,delta:e.delta,transcript:e.transcript});
        if(waiting&&e.item_id===waiting.id&&(e.type.endsWith('.completed')||e.type.endsWith('.failed'))){
          waiting.text=e.transcript||'';
          respondToCaller();
        }
      }else if(e.type==='error'){
        if(e.error?.code==='response_cancel_not_active')return;
        const code=reason(e.error?.code);
        log('voice host-error '+code);
        if(!ready)return lostHost(socket);
        if(turn?.socket===host)failTurn(turn,code);
      }else if(turn?.socket===host)receive(turn,e);
    }catch{log('voice host-event-error');lostHost(socket)}
    });
  }
  connectHost();
  return {
    input(payload){if(ready)send(host,{type:'input_audio_buffer.append',audio:payload})},
    mark(name){
      if(!turn||typeof name!=='string')return;
      const [id,value]=name.split('-');
      if(id!==String(turn.id))return;
      if(value==='end'&&turn.done)return complete(turn,true);
      const pos=Number(value);
      if(Number.isInteger(pos)&&pos>turn.played&&pos<=turn.sent)turn.played=pos;
    },
    close(){
      if(closed)return;
      closed=true;clearTimeout(timer);clearTimeout(reviewTimer);
      memory.clear();
      if(turn&&turn.socket!==host)turn.socket?.terminate();
      host?.terminate();
    }
  };
}
