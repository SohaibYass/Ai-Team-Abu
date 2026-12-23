import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {connectOfficeVoices} from '../src/services/officeVoices.js';
import {createOffice} from '../../nadim-office.mjs';

// No network, profile, real phone numbers, Tailscale or microphones.
function fixture(test){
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
    audio(){
      this.created();
      const fields={response_id:this.id,item_id:'item-'+this.id};
      this.event('response.output_audio.delta',{...fields,delta:Buffer.alloc(16000,255).toString('base64')});
      this.event('response.output_audio_transcript.done',{...fields,transcript:'private simulated words'});
    }
    done(reason,output=[]){
      this.event('response.done',{response:{id:this.id,output,
        status:reason?'incomplete':'completed',status_details:{reason}}});
    }
    ask(){
      const item_id='caller-'+this.sent.length;
      this.event('input_audio_buffer.speech_started',{item_id});
      this.event('input_audio_buffer.speech_stopped',{item_id});
      this.event('input_audio_buffer.committed',{item_id});
    }
  }
  const peer=new Socket();
  const office=createOffice({caller:'demo',model:'mock',academy:{refresh(){},consult(){return {message:'Academy data',courses:[]}}}});
  const backend=connectOfficeVoices({
    config:{openaiApiKey:'dummy',realtimeModel:'mock'},office:office.selectOfficeCall('demo',0,{duet:true}),
    peer,streamSid:'mock',WebSocketImpl:Socket,hangup:why=>stops.push(why),log:line=>log.push(line)
  });
  test.after(()=>{
    backend.close();
    assert.deepEqual(stops,[]);
    assert.doesNotMatch(log.join(' '),/private simulated words|Academy data/);
  });
  const ack=()=>{
    const name=peer.sent.at(-1).mark.name;
    assert.match(name,/-end$/);backend.mark(name);
  };
  const host=sockets[1];
  host.start();host.audio();host.done();ack();
  host.ask();host.created();
  host.done(null,[{type:'function_call',name:'consult_academy',call_id:'test'}]);
  host.audio();host.done();ack();
  const leen=sockets[2];leen.start();
  assert.equal(leen.sent[0].session.audio.output.voice,'marin');
  assert.equal(host.sent[0].session.audio.output.voice,'cedar');
  assert.equal(office.snapshot().briefing.duet,true);
  return {host,leen,peer,backend,ack,office,log,sockets};
}

test('A clipped reply plays before Leen continues and Nadim returns',t=>{
  const {leen,host,peer,office,ack,log}=fixture(t);
  const first=leen.request();
  leen.audio();leen.done('max_output_tokens');
  assert.equal(office.snapshot().speaker,'leen');
  assert.equal(leen.request(),first);
  ack();
  assert.notEqual(leen.request(),first);
  leen.audio();leen.done();ack();
  assert.equal(office.snapshot().briefing,null);
  host.audio();assert.equal(office.snapshot().speaker,'nadim');host.done();ack();
  assert.equal(office.snapshot().phase,'listening');
  assert.ok(log.some(line=>line.includes('max_output_tokens')));
  assert.ok(!peer.sent.some(e=>e.event==='clear'));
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
  host.ask();assert.equal(host.request().tool_choice,'auto');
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
  assert.equal(host.request().tool_choice,'auto');
});

test('An empty guest and failed fallback return to listening without looping',t=>{
  const {leen,host,office}=fixture(t);
  leen.created();leen.done();
  host.created();host.done();
  host.created();host.done();
  assert.equal(office.snapshot().phase,'listening');
  host.ask();assert.equal(host.request().tool_choice,'auto');
});

test('A dropped host session can reconnect on the same carrier stream',async t=>{
  const {host,leen,office,sockets,ack}=fixture(t);
  leen.audio();host.terminate();
  await delay(410);
  assert.equal(leen.readyState,3);
  const replacement=sockets[3];replacement.start();
  replacement.audio();replacement.done();ack();
  assert.equal(office.snapshot().phase,'listening');
  replacement.ask();assert.equal(replacement.request().tool_choice,'auto');
});
