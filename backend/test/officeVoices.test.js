import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {connectOfficeVoices} from '../src/services/officeVoices.js';
import {createOffice} from '../../nadim-office.mjs';
import {officeIntent} from '../src/services/officeIntent.js';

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
    ask(transcript='خبرني أكتر'){
      const item_id='caller-'+this.sent.length;
      this.event('input_audio_buffer.speech_started',{item_id});
      this.event('input_audio_buffer.speech_stopped',{item_id});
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
  assert.equal(host.request().tool_choice,'none');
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
  assert.equal(delayed.tool_choice,'none');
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
  host.ask();assert.equal(host.request().tool_choice,'none');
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
  assert.equal(host.request().tool_choice,'none');
  assert.doesNotMatch(host.request().instructions,/private simulated words/);
  assert.match(host.request().instructions,/"leenStatus":"incomplete"/);
});

test('An empty guest and failed fallback return to listening without looping',t=>{
  const {leen,host,office}=fixture(t);
  leen.created();leen.done();
  host.created();host.done();
  host.created();host.done();
  assert.equal(office.snapshot().phase,'listening');
  host.ask();assert.equal(host.request().tool_choice,'none');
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
  replacement.ask();assert.equal(replacement.request().tool_choice,'none');
  assert.match(replacement.request().instructions,/"leenStatus":"incomplete"/);
});
