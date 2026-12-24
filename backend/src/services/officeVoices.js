import WebSocket from 'ws';
import {officeIntent} from './officeIntent.js';
import {createCallMemory} from './officeMemory.js';
import {directRequest,deskInstructions,wantsNumbers,sample,transferTool,transferTarget,naturalConversation} from './officeDesks.js';
import {createOfficeMic} from './officeAudio.js';
import demo from '../../../office-demo.js';

const format={type:'audio/pcmu'};
const noTools={tool_choice:'none'};
const say=line=>'Use your own male voice in Lebanese Arabic. Say only «'+line+'» with no additions. Then stop.';
const question=say('أهلين لين، شو عنا دورات وشو لازم نجهّز؟');
const preparation=' For the first upcoming course, if prepAhead is true, suggest a Zoom check at its prep time in Beirut. Make clear this is your suggestion. Never suggest a time that has passed or invent a course.';
const recap='In Lebanese Arabic, thank Leen briefly if she finished. Address Abu Shakra and give one practical next step in one short sentence. Do not repeat the list or claim tasks were performed.'+preparation;
const followUp=' Stay with the caller. Answer directly in your own voice. Do not start, offer or describe a new check or call.';

// Route inbound PCMU to exactly one listening session. A one-off consultation
// is output only. A transferred colleague becomes the listener until a switch.
// Each reply owns the output until the carrier confirms its last playback mark.
export function connectOfficeVoices({peer,streamSid,config,office,hangup,log,WebSocketImpl=WebSocket}){
  const {display,session,opening,officeTool,leenInstructions}=office;
  const memory=createCallMemory();
  const endpoint='wss://api.openai.com/v1/realtime?model='+encodeURIComponent(config.realtimeModel);
  const options={headers:{Authorization:'Bearer '+config.openaiApiKey},handshakeTimeout:8000,maxPayload:1048576};
  let closed=false,ready=false,serial=0,turn,caller=false,timer,waiting,reviewTimer;
  let host,reconnects=0,direct,lastSpeech;
  const mics=new WeakMap();
  const activeSocket=()=>direct?direct.socket:host;
  const micSettings=()=>({...session.audio.input,format,turn_detection:{
    type:'server_vad',silence_duration_ms:400,create_response:false,interrupt_response:false
  }});
  function pushAudio(socket,payload){
    mics.get(socket)?.append(payload);
    send(socket,{type:'input_audio_buffer.append',audio:payload});
  }
  const reason=value=>/^[a-z_]{1,60}$/.test(value||'')?value:'unknown';
  const emit=(type,data={})=>display.event({type,...data});
  function failedSend(socket){
    if(closed)return;
    if(socket===peer)return hangup('carrier-send');
    if(socket===host)return lostHost(socket);
    if(turn?.socket===socket)failTurn(turn,'guest_send');
    else if(direct&&socket===direct.socket)lostDesk(socket);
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
  function leaveDesk(){
    if(!direct)return;
    const socket=direct.socket;
    direct.queue.length=0;
    direct=undefined;
    mics.get(socket)?.clear();
    socket?.terminate();
    emit('office.direct',{desk:null});
  }
  function lostDesk(socket){
    if(closed||!direct||direct.socket!==socket)return;
    if(turn?.socket===socket&&!turn.done)return failTurn(turn,'guest_disconnected');
    if(turn?.socket===socket){
      // Play any queued audio before returning the caller to Nadim.
      turn.failure='guest_disconnected';
      return;
    }
    if(caller)emit('input_audio_buffer.speech_stopped');
    caller=false;waiting=lastSpeech=undefined;
    leaveDesk();
    begin('fallback',say('رجعت معك أنا نديم. فيك تعيدلي آخر سؤال؟'));
  }
  function switchDesk(id,text=''){
    const audio=lastSpeech;
    lastSpeech=undefined;
    leaveDesk();
    if(id===0)return begin('back',session.instructions+' Resume as Nadim. Greet Abu very briefly. If the transfer request also contained a question, answer it now.'+memory.context(),undefined,undefined,{audio});
    mics.get(host)?.clear();
    const report=id===3?officeTool('consult_academy','upcoming'):undefined;
    direct={...demo.desks[id],instructions:deskInstructions(id,report),queue:[],queued:0,ready:false};
    emit('office.direct',{desk:id});
    if(id===3&&wantsNumbers(text))emit('office.numbers');
    begin('direct','You just picked up. The transfer to you is complete. Briefly identify yourself. If the caller included a question, answer it. Otherwise just greet Abu and listen.',undefined,undefined,{audio,text});
  }
  function respondToCaller(){
    if(!waiting?.committed||caller||closed||!ready||turn)return;
    clearTimeout(timer);
    const text=waiting.text?.trim()||'';
    const intent=officeIntent(text,memory.hasSchedule);
    const target=directRequest(text,!!direct);
    waiting=null;
    if(Number.isInteger(target)&&target!==0)return switchDesk(target,text);
    if(target===null)return begin('reply',session.instructions+followUp+memory.context());
    if(intent==='greeting')return begin('greeting',say('منيح يا أبو شقرا، معك عالخطّ. إنت كيفك؟'));
    // Let the caller finish a split phrase before acknowledging a fragment.
    if(intent==='ack')return timeout(450,()=>begin('followup',session.instructions+' If Abu accepted a transfer you just offered, connect him. Otherwise acknowledge him briefly and listen.'+memory.context()));
    if(intent==='repeat'||intent==='recall'){
      if(memory.hasBriefing)emit('office.memory.recall');
      const task=intent==='recall'
        ?'Summarize what Leen told you in this call. If asked whether she answered, confirm only if supported by the memory.'
        :'The caller missed your words. Repeat the last useful answer slowly. Skip filler, thanks and introductions. Only for a missed recap, give the relevant course details and the preparation suggestion, even if you were interrupted before stating it.'+preparation;
      return begin('repeat',session.instructions+followUp+' '+task+' If there is no relevant answer yet, ask which part he means.'+memory.context());
    }
    if(wantsNumbers(text)){
      if(intent==='leen')return callLeen({enrollment:true,message:JSON.stringify(demo.enrollment),courses:[]});
      return begin('followup',session.instructions+sample+' Answer directly unless the caller wants a transfer.'+memory.context());
    }
    if(intent==='leen')return callLeen(officeTool('consult_academy'));
    if(intent==='week'||intent==='schedule')return checkSchedule(intent);
    // Keep transfer available after a briefing but never launch a second
    // schedule review automatically on a follow-up.
    if(intent==='private')return begin('reply',session.instructions+followUp+memory.context());
    if(memory.hasBriefing)return begin('followup',session.instructions+' Use call memory. Do not start a new review. Transfer only if Abu is asking to speak to another colleague.'+memory.context());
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
    begin('question',report.enrollment?say('لين، قديش في مسجّلين بدورة التصوير، وقدّيش بعد ناطرين؟'):question,report);
  }
  function begin(stage,instructions,report,existingGuest,handoff){
    if(closed||caller||turn||!ready)return;
    const desk=stage==='direct'?direct:null;
    const speaker=desk?desk.speaker:stage==='answer'||stage==='continue'?'leen':'nadim';
    const t=turn={id:++serial,stage,speaker,report,sent:0,played:0,done:false,mark:0,transcript:''};
    t.canConsult=stage==='reply'&&!instructions;
    t.canTransfer=t.canConsult||stage==='followup'||Boolean(desk&&existingGuest&&!handoff);
    if(desk){
      t.intro=!!handoff&&!wantsNumbers(handoff.text)&&!/(?:شو|كيف|قديش|كم|متى|ايمتى|what|how|when)/iu.test(handoff.text);
      instructions=desk.instructions+' '+instructions+(existingGuest?'':memory.forDesk(speaker));
    }else if(speaker==='leen')instructions=(report.enrollment?deskInstructions(3):leenInstructions)+' '+instructions;
    else if(stage==='followup')instructions+=naturalConversation;
    const response=t.canTransfer?{tool_choice:'auto',instructions,tools:t.canConsult?[...session.tools,transferTool]:[transferTool]}:{...noTools,instructions};
    log('voice '+stage+' requested');
    response.metadata={turn:String(t.id)};
    timeout(15000,()=>failTurn(t,'response_timeout'));
    function ask(socket){
      t.started=true;
      if(handoff?.audio)send(socket,{type:'conversation.item.create',item:{
        type:'message',role:'user',content:[{type:'input_audio',audio:handoff.audio}]
      }});
      handoff=undefined;
      if(turn===t)send(socket,{type:'response.create',response});
    }
    if(speaker==='nadim')return ask(t.socket=host);
    if(existingGuest)return ask(t.socket=existingGuest);
    let guest;
    try{guest=t.socket=new WebSocketImpl(endpoint,options)}
    catch{return failTurn(t,'guest_connect')}
    if(desk){
      desk.socket=guest;
      mics.set(guest,createOfficeMic());
    }
    const guestFailed=()=>{
      if(desk)return lostDesk(guest);
      if(turn?.socket===guest)failTurn(turn,'guest_disconnected');
    };
    guest.on('error',guestFailed);
    guest.on('close',guestFailed);
    guest.on('open',()=>{
      if(turn!==t)return;
      send(guest,{type:'session.update',session:{
        type:'realtime',audio:{input:desk?micSettings():{turn_detection:null},output:{voice:desk?.voice||'marin',speed:1.09,format}},
        tools:desk?[transferTool]:[],
        instructions:desk?.instructions||(report.enrollment?deskInstructions(3):leenInstructions),
        max_output_tokens:2048
      }});
    });
    guest.on('message',raw=>{
      if(closed||(desk?activeSocket()!==guest:turn?.socket!==guest))return;
      try{
        const event=JSON.parse(raw);
        if(event.type==='session.updated'&&turn===t&&!t.started){
          if(desk){
            desk.ready=true;
            for(const payload of desk.queue){
              if(activeSocket()!==guest)return;
              pushAudio(guest,payload);
            }
            desk.queue.length=0;
          }
          if(turn===t)ask(guest);
        }else if(event.type==='error'){
          if(event.error?.code==='response_cancel_not_active')return;
          if(turn?.socket===guest)failTurn(turn,reason(event.error?.code));
          else guestFailed();
        }
        else if(desk&&listen(guest,event))return;
        else if(turn?.socket===guest)receive(turn,event);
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
    if(t.socket!==host&&!keepGuest){
      if(direct&&t.socket===direct.socket){
        mics.get(t.socket)?.clear();
        direct.socket=undefined;
      }
      t.socket?.terminate();
    }
  }
  function complete(t,played=false){
    if(turn!==t||closed)return;
    if(!t.tool)memory.remember(t,played);
    log('voice '+t.stage+' '+(t.failure?'partial':'finished')+' audio-ms='+Math.floor(t.sent/8));
    if(!t.failure&&t.tool?.name==='transfer_to_desk'){
      const target=transferTarget(t.tool,direct?.id||0);
      retire(t,false,true);
      if(t.tool.call_id)send(t.socket,{type:'conversation.item.create',item:{
        type:'function_call_output',call_id:t.tool.call_id,
        output:JSON.stringify({status:target===undefined?'unavailable':'connected'})
      }});
      if(closed||!ready||activeSocket()!==t.socket)return;
      if(target!==undefined)return switchDesk(target);
      lastSpeech=undefined;
      if(direct)return begin('direct','Stay with Abu and ask one brief clarification. Do not retry the transfer.',undefined,direct.socket,{});
      return begin('recovery',say('مع مين حابب تحكي؟'));
    }
    lastSpeech=undefined;
    if(t.stage==='direct'){
      retire(t,false,!t.failure);
      if(!t.failure)return;
      leaveDesk();
      return begin('fallback',say('انقطع الردّ، رجعت معك أنا نديم. فيك تعيدلي السؤال؟'));
    }
    const resume=t.stage==='answer'&&t.failure==='max_output_tokens'&&t.socket?.readyState===WebSocket.OPEN;
    retire(t,false,resume);
    if(resume){
      return begin('continue','In Lebanese Arabic finish the missing course details in one short sentence. Do not start over or repeat details you already said. Schedule data: '+JSON.stringify(t.report.message),t.report,t.socket);
    }
    if(t.failure){
      emit('office.consultation.finished');
      if(['content_filter','client_cancelled','turn_detected'].includes(t.failure))return;
      if(t.speaker==='leen'||t.stage==='question'){
        const detail=t.report?.enrollment?'Give the sample counts yourself, as demo data.'+sample:'Give only the missing public course times in one sentence, noting any uncertainty.';
        return begin('fallback','In Lebanese Arabic say that Leen could not finish her live reply. '+detail+' Do not speak as Leen.'+memory.context());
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
      },520);
    }else if(t.stage==='decision'){
      callLeen(t.report);
    }else if(t.stage==='question'){
      begin('answer',t.report.enrollment?'Answer Nadim. Give all three sample counts for the beginner course in one short Lebanese sentence, making clear this is a demo.':'Start with «أهلين نديم». Give the schedule only. Data: '+JSON.stringify(t.report.message),t.report);
    }else if(t.speaker==='leen'){
      emit('office.consultation.finished');
      begin('recap',(t.report.enrollment?'In Lebanese Arabic suggest drafting a reminder for those waiting. Do not claim to send it.':recap)+memory.context());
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
      t.tool=e.response.output?.find(o=>o.type==='function_call'&&(
        (t.canTransfer&&o.name==='transfer_to_desk')||(t.canConsult&&o.name==='consult_academy')));
      if(t.tool?.name==='consult_academy'){
        try{t.tool.period=JSON.parse(t.tool.arguments||'{}').period}catch{}
      }
      if(!t.tool&&direct?.id===3&&wantsNumbers(t.transcript)){
        t.intro=false;emit('office.numbers');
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
    // A clipped model answer can still be draining when the caller resumes.
    // Keep the live microphone even if that answer ended at the token limit.
    const reuse=t.stage==='direct'&&t.started&&t.socket===direct?.socket&&t.socket.readyState===WebSocket.OPEN;
    retire(t,true,reuse);
    if(t.socket===host||reuse){
      if(!t.done||t.failure==='response_timeout')send(t.socket,{type:'response.cancel',...(t.response?{response_id:t.response}:{})});
      if(t.item)send(t.socket,{type:'conversation.item.truncate',item_id:t.item,content_index:0,audio_end_ms:Math.floor(t.played/8)});
      if(t.tool)send(t.socket,{type:'conversation.item.create',item:{type:'function_call_output',call_id:t.tool.call_id,output:'{"status":"interrupted"}'}});
    }
  }
  // Only the active listener owns VAD. An inserted handoff audio item must
  // not create a second caller caption or trigger another reply.
  const liveItems=new Map();
  function listen(socket,e){
    const id=e.item_id;
    if(e.type.startsWith('conversation.item.input_audio_transcription.')){
      if(liveItems.get(id)!==socket)return true;
      display.event({type:e.type,item_id:id,delta:e.delta,transcript:e.transcript});
      if(e.type.endsWith('.completed')||e.type.endsWith('.failed')){
        liveItems.delete(id);
        if(socket===activeSocket()&&direct?.id===3&&wantsNumbers(e.transcript))emit('office.numbers');
        if(socket===host&&socket===activeSocket()&&waiting?.id===id){
          waiting.text=e.transcript||'';
          respondToCaller();
        }
      }
      return true;
    }
    if(!e.type.startsWith('input_audio_buffer.'))return false;
    if(socket!==activeSocket())return true;
    if(e.type==='input_audio_buffer.speech_started'){
      lastSpeech=undefined;
      caller=true;waiting={id,start:e.audio_start_ms};
      if(liveItems.size>=32)liveItems.delete(liveItems.keys().next().value);
      liveItems.set(id,socket);
      interrupt();emit(e.type,{item_id:id});
    }else if(e.type==='input_audio_buffer.speech_stopped'){
      if(!waiting||(id&&waiting.id!==id))return true;
      caller=false;waiting.end=e.audio_end_ms;emit(e.type);
    }else if(e.type==='input_audio_buffer.committed'&&waiting&&!waiting.committed&&waiting.id===id){
      caller=false;
      emit(e.type,{item_id:id});
      lastSpeech=mics.get(socket)?.capture(waiting.start,waiting.end);
      waiting.committed=true;
      if(direct){
        // The user audio is already in this model's conversation. Do not
        // wait for the caption, inject it as a message or route based on it.
        waiting=undefined;
        begin('direct','Respond to the latest audio naturally. Skip introductions. If interrupted and asked to repeat, restate the useful answer.',undefined,socket);
      }else if(waiting.text!==undefined)respondToCaller();
      else timeout(1250,respondToCaller);
    }
    return true;
  }
  function lostHost(socket){
    if(closed||host!==socket)return;
    ready=false;waiting=null;caller=false;clearTimeout(timer);clearTimeout(reviewTimer);
    lastSpeech=undefined;mics.get(socket)?.clear();
    if(turn){memory.remember(turn,false);retire(turn,true)}
    leaveDesk();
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
    mics.set(socket,createOfficeMic());
    timeout(12000,()=>lostHost(socket));
    socket.on('open',()=>{if(host===socket)send(socket,{type:'session.update',session:{
    ...session,model:undefined,max_output_tokens:2048,
    instructions:session.instructions+naturalConversation,tools:[...session.tools,transferTool],
    audio:{input:micSettings(),output:{voice:'cedar',speed:1.12,format}}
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
      }else if(listen(socket,e))return;
      else if(e.type==='error'){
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
    input(payload){
      if(!ready||closed)return;
      if(direct&&!direct.ready){
        // Keep speech spoken during a fresh websocket handshake, bounded to
        // about 9 seconds of phone audio. Nothing is sent to the old room.
        if((direct.queued+=payload.length)>100000)return failTurn(turn,'guest_connect_timeout');
        direct.queue.push(payload);
      }else pushAudio(activeSocket(),payload);
    },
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
      memory.clear();liveItems.clear();lastSpeech=waiting=undefined;
      mics.get(host)?.clear();mics.get(direct?.socket)?.clear();
      if(turn&&turn.socket!==host&&turn.socket!==direct?.socket)turn.socket?.terminate();
      direct?.socket?.terminate();
      direct=undefined;
      host?.terminate();
    }
  };
}
