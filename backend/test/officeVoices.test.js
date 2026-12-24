import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {connectOfficeVoices} from '../src/services/officeVoices.js';
import {createOffice} from '../../nadim-office.mjs';
import {officeIntent} from '../src/services/officeIntent.js';
import {directRequest,wantsNumbers} from '../src/services/officeDesks.js';
import {createOfficeMic} from '../src/services/officeAudio.js';

function assertOnlyTransfer(response){
  assert.equal(response.tool_choice,'auto');
  assert.deepEqual(response.tools.map(tool=>tool.name),['transfer_to_desk']);
}

test('Common spoken requests cover both languages without rerouting a repeat or calendar question',()=>{
  for(const s of ['بدي لين','ممكن إحكي مع لين؟','وصلني بلين','نديم حوّلني ع لين','دق للين خليني احكي معها',
    'Can I speak to Leen please?', 'I want to go directly to Lean', 'put Leen on'])assert.equal(directRequest(s),3,s);
  for(const s of ['رجعيني ع نديم','رجّعني لنديم','back to Nadeem'])assert.equal(directRequest(s,true),0,s);
  for(const s of ['شو قالت لين','what did Lean say','دق للين','ask Leen','كيفك نديم؟'])assert.equal(directRequest(s),undefined,s);
  assert.equal(wantsNumbers('شو ناطرني هالأسبوع؟'),false);
});

test('Both registered callers can reach Nadim one at a time without sharing the last call',()=>{
  const office=createOffice({callers:['owner-demo','guest-demo'],model:'mock'});
  const dial=number=>office.selectOfficeCall(number,0,{duet:true});
  assert.equal(dial('unknown'),undefined);
  const first=dial('owner-demo');
  first.display.connected();
  first.display.event({type:'response.output_audio_transcript.done',item_id:'a',transcript:'private simulated words'});
  assert.equal(dial('guest-demo'),undefined);
  first.display.end();
  assert.equal(office.snapshot().lines.length,1);
  const second=dial('guest-demo');
  assert.equal(second.session.audio.output.voice,'cedar');
  assert.deepEqual(office.snapshot().lines,[]);
  assert.equal(dial('owner-demo'),undefined);
  second.display.end();
  assert.equal(dial('unknown'),undefined);
  dial('owner-demo').display.end();
  assert.throws(()=>createOffice({callers:[],model:'mock'}));
});

// No network, profile, real phone numbers, Tailscale or microphones.
function fixture(test,stopAfterOpening=false){
  const sockets=[],stops=[],log=[];
  class Socket extends EventEmitter{
    readyState=1;
    bufferedAmount=0;
    sent=[];
    constructor(){super();sockets.push(this)}
    terminate(){this.readyState=3;this.emit('close')}
    send(json,cb){this.sent.push(JSON.parse(json));cb?.()}
    event(type,fields={}){this.emit('message',JSON.stringify({type,...fields}))}
    start(){this.emit('open');this.event('session.updated')}
    request(){return this.sent.filter(e=>e.type==='response.create').at(-1)?.response}
    created(){
      const {metadata}=this.request();
      this.id='response-'+metadata.turn;
      this.event('response.created',{response:{id:this.id,metadata}});
    }
    audio(transcript='private simulated words'){
      this.created();
      const fields={response_id:this.id,item_id:'item-'+this.id};
      this.event('response.output_audio.delta',{...fields,delta:Buffer.alloc(16000,255).toString('base64')});
      this.event('response.output_audio_transcript.done',{...fields,transcript});
    }
    done(reason,output=[]){
      this.event('response.done',{response:{id:this.id,output,
        status:reason?'incomplete':'completed',status_details:{reason}}});
    }
    transfer(desk){
      this.created();
      this.done(null,[{type:'function_call',name:'transfer_to_desk',call_id:'test-'+this.id,arguments:JSON.stringify({desk})}]);
    }
    ask(transcript='خبرني أكتر',start,end){
      const item_id='caller-'+sockets.indexOf(this)+'-'+this.sent.length;
      this.event('input_audio_buffer.speech_started',{item_id,audio_start_ms:start});
      this.event('input_audio_buffer.speech_stopped',{item_id,audio_end_ms:end});
      this.event('input_audio_buffer.committed',{item_id});
      if(transcript!==null)this.event('conversation.item.input_audio_transcription.completed',{item_id,transcript});
      return item_id;
    }
  }
  const peer=new Socket();
  const reviews=[];
  const office=createOffice({caller:'demo',model:'mock',academy:{refresh(){},consult(period){
    reviews.push(period);
    return {message:'Academy data',current:false,courses:[{title:'Photography',prep:'17:30',prepAhead:true}]};
  }}});
  const backend=connectOfficeVoices({
    config:{openaiApiKey:'dummy',realtimeModel:'mock'},office:office.selectOfficeCall('demo',0,{duet:true}),
    peer,streamSid:'mock',WebSocketImpl:Socket,hangup:why=>stops.push(why),log:line=>log.push(line)
  });
  test.after(()=>{
    backend.close();
    assert.deepEqual(stops,[]);
    assert.doesNotMatch(log.join(' '),/private simulated words|Academy data|guest sample|summary sample/);
  });
  const ack=()=>{
    const name=peer.sent.at(-1).mark.name;
    assert.match(name,/-end$/);backend.mark(name);
  };
  const host=sockets[1];
  host.start();host.audio();host.done();ack();
  if(stopAfterOpening)return {host,peer,backend,ack,office,log,sockets,reviews};
  host.ask('دق للين');
  host.audio();host.done();ack();
  const leen=sockets[2];leen.start();
  assert.equal(leen.sent[0].session.audio.output.voice,'marin');
  assert.equal(host.sent[0].session.audio.output.voice,'cedar');
  assert.equal(office.snapshot().briefing.duet,true);
  return {host,leen,peer,backend,ack,office,log,sockets,reviews};
}

test('Split interruption during recap keeps the guest answer and does not repeat the lookup',t=>{
  const {host,leen,peer,ack,sockets,office,log,reviews,backend}=fixture(t);
  leen.audio('guest sample');leen.done();
  assert.notEqual(host.request().tool_choice,'auto');
  ack();
  assert.match(host.request().instructions,/guest sample/);
  host.audio('summary sample');host.done();
  const lateMark=peer.sent.at(-1).mark.name;
  const recap=host.request();
  host.ask('مع');
  backend.mark(lateMark);
  assert.equal(host.request(),recap);
  host.ask('معك يا نديم شو قلتين؟');
  assert.ok(host.sent.some(e=>e.type==='conversation.item.truncate'));
  assert.equal(host.request().tool_choice,'none');
  assert.equal(office.snapshot().review,'recall');
  assert.match(host.request().instructions,/summary sample/);
  assert.match(host.request().instructions,/"complete":false/);
  assert.match(host.request().instructions,/guest sample/);
  assert.match(host.request().instructions,/Academy data/);
  assert.equal(log.at(-1),'voice repeat requested');
  host.audio();host.done(null,[{type:'function_call',name:'consult_academy',call_id:'unexpected'}]);ack();
  assert.equal(office.snapshot().phase,'listening');
  assert.equal(office.snapshot().review,null);
  host.ask('بس إنت اتصلت بلين وسألتها، مش هيك؟');
  assert.equal(log.at(-1),'voice repeat requested');
  assert.match(host.request().instructions,/guest sample/);
  assert.equal(host.request().tool_choice,'none');
  assert.equal(office.snapshot().briefing,null);
  assert.equal(office.snapshot().review,'recall');
  assert.equal(sockets.length,3);
  assert.equal(reviews.length,1);
  assert.equal(log.filter(x=>x==='voice question requested').length,1);
});

test('Interrupting before the recap starts preserves dates, uncertainty and the planned next step',t=>{
  const {host,leen,ack,reviews,log}=fixture(t);
  leen.audio('');
  leen.done(null,[{type:'message',content:[{type:'audio',transcript:'guest sample from final output'}]}]);
  ack();
  assert.equal(log.at(-1),'voice recap requested');
  host.ask('ما سمعتك منيح، فيك تعيدلي؟');
  const replay=host.request();
  assert.equal(replay.tool_choice,'none');
  assert.match(replay.instructions,/guest sample from final output/);
  assert.match(replay.instructions,/"current":false/);
  assert.match(replay.instructions,/"prep":"17:30"/);
  assert.match(replay.instructions,/Zoom check/);
  assert.match(replay.instructions,/"stage":"recap","complete":false/);
  assert.equal(reviews.length,1);
});

test('An ordinary question after a complete summary uses the briefing and keeps Leen off the line',t=>{
  const {host,leen,ack,sockets,office,reviews}=fixture(t);
  leen.audio('guest sample');leen.done();ack();
  host.audio('summary sample');host.done();ack();
  host.ask('وشو وقت دورة الجمعة؟');
  assertOnlyTransfer(host.request());
  assert.match(host.request().instructions,/guest sample/);
  assert.match(host.request().instructions,/summary sample/);
  assert.equal(office.snapshot().briefing,null);
  host.audio();host.done();ack();
  host.ask('شو قالت لين؟ ما ترجع تدقّلها');
  assert.equal(host.request().tool_choice,'none');
  assert.match(host.request().instructions,/guest sample/);
  assert.equal(sockets.length,3);
  assert.equal(reviews.length,1);
});

test('A missed reply is distinct from a request for a new consultation',()=>{
  for(const text of ['ما سمعتك منيح فيك تعيدلي؟','عِيد شو عنا هالأسبوع','شو قلتلي؟','Can you tell me? I didn’t hear you well.','Please repeat the schedule','Can you tell me?']){
    assert.equal(officeIntent(text,true),'repeat',text);
  }
  for(const text of ['شو قالت لين؟','لما اتصلت باللين شو صار؟','What did Lean say?', 'What was her answer?', 'Did you call Leen?', 'You already asked her, right?']){
    assert.equal(officeIntent(text,true),'recall',text);
  }
  for(const text of ['دقّ للين من جديد','عيد الاتصال بلين','Call Leen again','Check again with Leen']){
    assert.equal(officeIntent(text,true),'leen',text);
  }
  assert.equal(officeIntent('ما ترجع تدق للين',true),'private');
  assert.equal(officeIntent('شو وقت دورة الجمعة؟',true),'reply');
  assert.equal(officeIntent('Check the schedule again for this week',true),'week');
});

test('Missing recognition and a follow-up stay with Nadim. An explicit new invitation still works',async t=>{
  const {host,leen,ack,sockets,reviews,log}=fixture(t);
  leen.audio('guest sample');leen.done();ack();
  host.audio('summary sample');
  const item_id=host.ask(null);
  assert.ok(host.sent.some(e=>e.type==='response.cancel'));
  await delay(1340);
  const delayed=host.request();
  assertOnlyTransfer(delayed);
  assert.match(delayed.instructions,/guest sample/);
  host.event('conversation.item.input_audio_transcription.completed',{item_id,transcript:'دق للين'});
  assert.equal(host.request(),delayed);
  host.audio();host.done();ack();
  host.ask('What did she say about this week?');
  assert.equal(host.request().tool_choice,'none');
  assert.match(host.request().instructions,/guest sample/);
  assert.equal(reviews.length,1);
  host.audio();host.done();ack();
  host.ask('دق للين مرة تانية');
  assert.equal(log.at(-1),'voice question requested');
  assert.equal(reviews.length,2);
  host.audio();host.done();ack();
  const newGuest=sockets[3];newGuest.start();
  assert.doesNotMatch(newGuest.request().instructions,/guest sample|summary sample/);
  newGuest.audio('unplayed words');
  host.ask('شو قالت لين؟');
  assert.match(host.request().instructions,/guest sample/);
  assert.doesNotMatch(host.request().instructions,/unplayed words/);
  assert.match(host.request().instructions,/"leenStatus":"incomplete"/);
  assert.equal(host.request().tool_choice,'none');
});

test('Memory survives replacement of the host socket but is isolated from other calls',async t=>{
  const {host,leen,sockets,ack,backend}=fixture(t);
  leen.audio('guest sample');leen.done();ack();
  host.audio('summary sample');host.terminate();
  await delay(410);
  const replacement=sockets[3];replacement.start();
  replacement.audio();replacement.done();ack();
  replacement.ask('ما سمعتك');
  assert.match(replacement.request().instructions,/guest sample/);
  assert.match(replacement.request().instructions,/summary sample/);
  assert.equal(replacement.request().tool_choice,'none');
  backend.close();
  const next=fixture(t,true);
  next.host.ask('شو قالت لين؟');
  assert.equal(next.host.request().tool_choice,'none');
  assert.doesNotMatch(next.host.request().instructions,/guest sample|summary sample|Academy data/);
  assert.deepEqual(next.reviews,[]);
});

test('A clipped reply plays before Leen continues and Nadim returns',t=>{
  const {leen,host,peer,office,ack,log}=fixture(t);
  const first=leen.request();
  leen.audio('guest sample one');leen.done('max_output_tokens');
  assert.equal(office.snapshot().speaker,'leen');
  assert.equal(leen.request(),first);
  ack();
  assert.notEqual(leen.request(),first);
  leen.audio('guest sample two');leen.done();ack();
  assert.match(host.request().instructions,/guest sample one guest sample two/);
  assert.equal(office.snapshot().briefing,null);
  host.audio();assert.equal(office.snapshot().speaker,'nadim');host.done();ack();
  assert.equal(office.snapshot().phase,'listening');
  assert.ok(log.some(line=>line.includes('max_output_tokens')));
  assert.ok(!peer.sent.some(e=>e.event==='clear'));
});

test('Small talk stays with Nadim. Weekly check waits for phone playback before adding the academy',async t=>{
  const {host,office,sockets,ack,reviews,log}=fixture(t,true);
  host.ask('كيفك نديم؟ شو عم تعمل؟');
  assert.equal(host.request().tool_choice,'none');
  assert.match(host.request().instructions,/إنت كيفك/);
  host.audio();host.done();ack();
  assert.deepEqual(reviews,[]);
  host.ask('What do we have for this week?');
  assert.equal(office.snapshot().review,'checking');
  assert.doesNotMatch(host.request().instructions,/لين/);
  host.audio();host.done();
  assert.deepEqual(reviews,[]);
  ack();
  assert.equal(office.snapshot().briefing,null);
  await delay(910);
  assert.deepEqual(reviews,['week']);
  assert.equal(office.snapshot().review,'decision');
  assert.match(host.request().instructions,/ندقّ للين/);
  host.audio();host.done();ack();
  assert.equal(office.snapshot().review,'calling');
  assert.equal(office.snapshot().briefing.duet,true);
  host.audio();host.done();
  assert.equal(office.snapshot().speaker,'nadim');
  assert.equal(sockets.length,2);
  ack();
  const guest=sockets[2];guest.start();
  assert.equal(guest.sent[0].session.audio.output.voice,'marin');
  guest.audio();guest.done();
  assert.equal(office.snapshot().speaker,'leen');
  assert.equal(office.snapshot().lines.at(-1).speaker,'leen');
  ack();
  assert.equal(office.snapshot().briefing,null);
  host.audio();host.done();ack();
  assert.deepEqual(log.filter(x=>x.endsWith(' requested')).map(x=>x.split(' ')[1]),
    ['opening','greeting','check','decision','question','answer','recap']);
});

test('Interrupting the pause cancels the consultation, including tool-routed requests',async t=>{
  const {host,office,ack,sockets,reviews}=fixture(t,true);
  host.ask();host.created();
  host.done(null,[{type:'function_call',name:'consult_academy',call_id:'test',arguments:'{"period":"week"}'}]);
  assert.equal(office.snapshot().review,'checking');
  host.audio();host.done();ack();
  host.ask('ما تدق للين');
  assert.equal(host.request().tool_choice,'none');
  host.audio();host.done();ack();
  await delay(920);
  assert.deepEqual(reviews,[]);
  assert.equal(sockets.length,2);
  assert.equal(office.snapshot().review,null);
});

test('Arabic and English calendar questions are distinct from greetings and refusals',()=>{
  for(const text of ['كيفك يا نديم وشو عم تعمل؟','How are you Nadim? What are you doing?'])assert.equal(officeIntent(text),'greeting');
  for(const text of ['شو عنّا هالأسبوع؟','شو عندنا هيدا الأسبوع؟','What we have for this week?'])assert.equal(officeIntent(text),'week');
  assert.equal(officeIntent('شو عنا عالروزنامة؟'),'schedule');
  assert.equal(officeIntent('Don’t call Leen, check the calendar'),'private');
  assert.equal(officeIntent('Call Lean'),'leen');
});

test('Leen disconnects after two seconds, then Nadim is cut short, caller still gets another turn',t=>{
  const {leen,host,peer,office,ack}=fixture(t);
  const question=host.request();
  leen.audio();leen.terminate();
  assert.equal(host.request(),question);
  ack();
  assert.match(host.request().instructions,/missing public course/);
  host.audio();host.done('max_output_tokens');ack();
  assert.match(host.request().instructions,/Finish/);
  host.audio();host.done('max_output_tokens');ack();
  assert.ok(!peer.sent.some(e=>e.event==='clear'));
  host.ask();assertOnlyTransfer(host.request());
  assert.match(host.request().instructions,/"leenStatus":"incomplete"/);
  host.audio();host.done();ack();
  assert.equal(office.snapshot().phase,'listening');
});

test('An interruption discards queued guest audio and late marks cannot restart the handoff',t=>{
  const {leen,host,peer,backend,office}=fixture(t);
  leen.audio();leen.done('max_output_tokens');
  const late=peer.sent.at(-1).mark.name;
  host.ask();backend.mark(late);
  assert.equal(peer.sent.at(-1).event,'clear');
  assert.equal(office.snapshot().briefing,null);
  assert.equal(leen.readyState,3);
  assertOnlyTransfer(host.request());
  assert.doesNotMatch(host.request().instructions,/private simulated words/);
  assert.match(host.request().instructions,/"leenStatus":"incomplete"/);
});

test('An empty guest and failed fallback return to listening without looping',t=>{
  const {leen,host,office}=fixture(t);
  leen.created();leen.done();
  host.created();host.done();
  host.created();host.done();
  assert.equal(office.snapshot().phase,'listening');
  host.ask();assertOnlyTransfer(host.request());
  assert.match(host.request().instructions,/"leenStatus":"incomplete"/);
});

test('A dropped host session can reconnect on the same carrier stream',async t=>{
  const {host,leen,office,sockets,ack}=fixture(t);
  leen.audio();host.terminate();
  await delay(410);
  assert.equal(leen.readyState,3);
  const replacement=sockets[3];replacement.start();
  replacement.audio();replacement.done();ack();
  assert.equal(office.snapshot().phase,'listening');
  replacement.ask();assertOnlyTransfer(replacement.request());
  assert.match(replacement.request().instructions,/"leenStatus":"incomplete"/);
});

test('Leen stays on the line for follow ups and Nadim can recall delivered figures',t=>{
  const {host,sockets,office,ack,reviews,backend}=fixture(t,true);
  assert.equal(host.sent[0].session.audio.output.speed,1.12);
  const first=Buffer.alloc(8000,177).toString('base64');
  backend.input(first);
  host.ask('يا نديم، حوّلني عَ لين، قديش في مسجّلين؟',0,1000);
  assert.equal(office.snapshot().directDesk,3);
  assert.equal(office.snapshot().numbers,true);
  const guest=sockets[2];guest.start();
  assert.equal(guest.sent[0].session.audio.output.voice,'marin');
  assert.equal(guest.sent[0].session.audio.output.speed,1.09);
  assert.match(guest.request().instructions,/25.*3.*22/);
  assert.deepEqual(guest.sent.at(-2).item.content[0],{type:'input_audio',audio:first});
  guest.audio('بهالمثال خمسة وعشرين');guest.done();ack();
  backend.input(first);
  guest.ask('قديش بعد ناطرين؟',0,1000);
  assert.equal(sockets.length,3);
  assert.equal(guest.sent.at(-2).type,'input_audio_buffer.append');
  assertOnlyTransfer(guest.request());
  guest.audio('تلاتة بعدن ناطرين التأكيد');guest.done();ack();
  assert.equal(office.snapshot().lines.at(-1).speaker,'leen');
  guest.ask('تمام، رجّعيني لنديم.');guest.transfer('nadim');
  assert.equal(guest.readyState,3);
  assert.equal(office.snapshot().directDesk,null);
  host.audio();host.done();ack();
  host.ask('شو قالت لين؟');
  assert.match(host.request().instructions,/تلاتة بعدن/);
  assert.match(host.request().instructions,/خمسة وعشرين/);
  assert.equal(reviews.length,1);
  assert.equal(sockets.length,3);
  host.audio();host.done();ack();
  host.ask('شو ناطرني هالأسبوع؟');
  assert.equal(office.snapshot().review,'checking');
});

test('Switch between all desks, interrupt and recover from a voice failure',t=>{
  const {host,sockets,office,ack,backend}=fixture(t,true);
  let listening=host;
  for(const [request,id] of [['let me talk to Lean',3],['وصلني بسارة',7],['حولني ع قسم الضرائب',1],
    ['بدي إحكي مع مكتب السفر',2],['transfer me to affiliate marketing',4],['حوّلني عالمحتوى',5],['حوّلني للشراكات',6]]){
    listening.ask(request);
    if(listening!==host)listening.transfer(['nadim','tax','travel','leen','affiliate','content','partners','sara'][id]);
    assert.equal(office.snapshot().directDesk,id,request);
    const guest=sockets.at(-1);guest.start();
    assert.equal(guest.sent[0].session.audio.input.format.type,'audio/pcmu');
    assert.equal(guest.sent[0].session.audio.input.turn_detection.create_response,false);
    const hostEvents=host.sent.length;
    backend.input('////');
    assert.equal(guest.sent.at(-1).type,'input_audio_buffer.append');
    assert.equal(host.sent.length,hostEvents);
    listening=guest;
    guest.audio();
    assert.equal(office.snapshot().speaker,office.snapshot().lines.at(-1).speaker);
    guest.done();ack();
  }
  const guest=sockets.at(-1);
  guest.ask('شو رأيك؟');guest.audio();
  guest.ask('ما سمعتك عيدلي');
  assert.ok(guest.sent.some(e=>e.type==='conversation.item.truncate'));
  assert.equal(office.snapshot().directDesk,6);
  guest.terminate();
  assert.equal(office.snapshot().directDesk,null);
  assert.match(host.request().instructions,/رجعت معك/);
});

test('Do not switch on a negative request. Ask Leen for a sample once and return to Nadim.',t=>{
  const {host,office,sockets,ack,reviews}=fixture(t,true);
  host.ask('ما تحوّلني ع لين');
  assert.equal(sockets.length,2);
  assert.equal(host.request().tool_choice,'none');
  host.audio();host.done();ack();
  host.ask('اسأل لين كم طالب مسجل');
  assert.equal(office.snapshot().briefing.enrollment,true);
  host.audio();host.done();ack();
  const guest=sockets[2];guest.start();
  assert.match(guest.request().instructions,/25.*3.*22/);
  guest.audio();guest.done();ack();
  assert.equal(office.snapshot().directDesk,null);
  assert.equal(guest.readyState,3);
  assert.equal(reviews.length,0);
  assert.match(host.request().instructions,/reminder/);
});

test('The live voice, not a bad, late or absent caption, reaches the direct desk',t=>{
  const {backend,host,office,sockets,ack,log}=fixture(t,true);
  host.ask('يا نديم وصلني بلين');
  const leen=sockets[2];
  const pending=Buffer.alloc(960,149).toString('base64');
  backend.input(pending);
  assert.equal(leen.sent.length,0);
  leen.start();
  assert.equal(leen.sent[1].audio,pending);
  leen.audio('أهلين معك لين');leen.done();ack();
  const priorHost=host.sent.length;
  const previous=leen.request();
  const input=Buffer.alloc(4800,193).toString('base64');
  backend.input(input);
  const item_id=leen.ask(null,120,720);
  const answer=leen.request();
  assert.notEqual(answer,previous);
  assertOnlyTransfer(answer);
  assert.equal(leen.sent.at(-2).audio,input);
  assert.equal(leen.sent.at(-2).type,'input_audio_buffer.append');
  assert.match(answer.instructions,/كيفك يا لين/);
  const wrong='وين بلاقي المحطّة؟';
  leen.event('conversation.item.input_audio_transcription.completed',{item_id,transcript:wrong});
  assert.equal(office.snapshot().lines.at(-1).text,wrong);
  assert.equal(answer,leen.request());
  assert.equal(host.sent.length,priorHost);
  assert.ok(!JSON.stringify(leen.sent).includes(wrong));
  assert.ok(!JSON.stringify(leen.sent).includes('input_text'));
  leen.audio('تمام، إنت كيفك؟');leen.done();ack();
  const before=leen.request();
  const next=leen.ask(null);
  leen.event('conversation.item.input_audio_transcription.failed',{item_id:next});
  assert.notEqual(before,leen.request());
  assert.equal(office.snapshot().directDesk,3);
  assert.ok(!log.join('').includes(input));
});

test('Audio-selected transfer by role forwards just the latest request and handles a natural return',t=>{
  const {host,backend,sockets,office,ack,reviews}=fixture(t,true);
  backend.input(Buffer.alloc(1600,130).toString('base64'));
  host.ask('كيفك نديم؟',0,200);
  host.audio();host.done();ack();
  const second=Buffer.alloc(6400,141).toString('base64');
  backend.input(second);
  host.ask('ممكن إقعد شوي مع المسؤولة عن الدورات؟',200,1000);
  assert.ok(host.request().tools.some(x=>x.name==='transfer_to_desk'));
  host.transfer('leen');
  const leen=sockets[2];leen.start();
  assert.deepEqual(leen.sent.at(-2).item.content,[{type:'input_audio',audio:second}]);
  assert.equal(leen.request().tool_choice,'none');
  assert.equal(office.snapshot().directDesk,3);
  assert.equal(office.snapshot().briefing,null);
  assert.equal(reviews.length,1);
  leen.audio();leen.done();ack();
  const returned=Buffer.alloc(3200,190).toString('base64');
  backend.input(returned);
  leen.ask('خلص بدي كمّل مع المدير',0,400);leen.transfer('nadim');
  assert.equal(office.snapshot().directDesk,null);
  assert.equal(leen.readyState,3);
  assert.deepEqual(host.sent.at(-2).item.content,[{type:'input_audio',audio:returned}]);
  backend.input('////');assert.equal(host.sent.at(-1).audio,'////');
});

test('Stale socket events cannot interrupt or route, even when a caption looks like a transfer',t=>{
  const {host,backend,sockets,office,ack}=fixture(t,true);
  host.ask('بدي لين');
  const leen=sockets[2];leen.start();leen.audio();leen.done();ack();
  host.ask('حوّلني عمكتب السفر');
  assert.equal(office.snapshot().phase,'listening');
  leen.ask('رجعيني لنديم');
  assert.equal(office.snapshot().directDesk,3);
  leen.transfer('travel');
  const travel=sockets[3];travel.start();
  leen.ask('رجعيني لنديم');
  assert.equal(office.snapshot().directDesk,2);
  travel.audio();travel.done();ack();
  travel.ask('حكيني مع المدير');
  travel.transfer('not-a-local-desk');
  assert.equal(office.snapshot().directDesk,2);
  assert.equal(travel.request().tool_choice,'none');
  assert.equal(sockets.length,4);
  travel.audio();travel.done();ack();
  travel.terminate();
  assert.equal(office.snapshot().directDesk,null);
  backend.input('////');
  assert.equal(host.sent.at(-1).type,'input_audio_buffer.append');
});

test('An interruption revokes a queued transfer and the active guest keeps listening',t=>{
  const {host,sockets,office,peer,backend,ack}=fixture(t,true);
  host.ask('ممكن إحكي مع لين؟');
  const leen=sockets[2];leen.start();leen.audio();leen.done();ack();
  leen.ask('ممكن نرجع لنديم؟');leen.audio();
  leen.done(null,[{type:'function_call',name:'transfer_to_desk',call_id:'delayed',arguments:'{"desk":"nadim"}'}]);
  const late=peer.sent.at(-1).mark.name;
  leen.ask('لا بعد عندي سؤال');
  backend.mark(late);
  assert.equal(office.snapshot().directDesk,3);
  assert.equal(peer.sent.at(-1).event,'clear');
  assert.ok(leen.sent.some(e=>e.item?.call_id==='delayed'&&e.item.output.includes('interrupted')));
  assert.ok(!host.sent.some(e=>e.item?.call_id==='delayed'));
  leen.audio();leen.done();ack();
  backend.close();
  assert.equal(leen.readyState,3);assert.equal(host.readyState,3);
});

test('The PCMU handoff window handles wraparound and never replays old speech',()=>{
  const mic=createOfficeMic();
  mic.append(Buffer.alloc(239200,7).toString('base64'));
  const phrase=Buffer.alloc(1600,12).toString('base64');
  mic.append(phrase);
  assert.equal(mic.capture(29900,30100),phrase);
  assert.equal(mic.capture(29900,30100),undefined);
  assert.equal(mic.capture(0,200),undefined);
  mic.append(phrase);mic.clear();
  assert.equal(mic.capture(30100,30300),undefined);
  assert.equal(mic.capture(undefined,30300),undefined);
});

test('A direct desk can hear a correction while a clipped answer is playing',t=>{
  const {host,office,sockets,peer,backend,ack}=fixture(t,true);
  host.ask('بدي لين');
  const leen=sockets[2];leen.start();
  leen.audio('أهلين');leen.done('max_output_tokens');
  const late=peer.sent.at(-1).mark.name;
  const first=leen.request();
  backend.input('////');
  leen.ask(null);
  backend.mark(late);
  assert.notEqual(leen.request(),first);
  assert.equal(leen.readyState,1);
  assert.equal(office.snapshot().directDesk,3);
  assert.equal(peer.sent.at(-1).event,'clear');
  leen.audio('أهلين، تمام وإنت؟');leen.done();ack();
  assert.equal(office.snapshot().phase,'listening');
});

test('A natural yes after a suggested transfer still works after a schedule review',async t=>{
  const {host,leen,ack,sockets,office,reviews}=fixture(t);
  leen.audio('guest sample');leen.done();ack();
  host.audio();host.done();ack();
  host.ask('وين لين؟');
  assertOnlyTransfer(host.request());
  host.audio('بدك وصلك فيها؟');host.done();ack();
  host.ask('إيه');
  await delay(500);
  assertOnlyTransfer(host.request());
  assert.match(host.request().instructions,/accepted a transfer/);
  host.transfer('leen');
  assert.equal(office.snapshot().directDesk,3);
  assert.equal(sockets.length,4);
  assert.deepEqual(reviews,[undefined,'upcoming']);
});
