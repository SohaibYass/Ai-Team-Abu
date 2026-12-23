// Standalone offline fixture. No .env access, no provider connection, no real phone ledger.
import {createOffice} from './nadim-office.mjs';
import {createDisplay} from './nadim-display.mjs';
import {createHmac,randomBytes} from 'node:crypto';
import {EventEmitter,once} from 'node:events';
import {createInterface} from 'node:readline';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const dir=process.argv[2];
if(!dir)throw Error('Provide a temporary directory');
const lib=name=>import(new URL('./backend/src/'+name,import.meta.url).href);
const {loadConfig}=await lib('config.js');
const {createApp}=await lib('app.js');
const {connectPhoneControl}=await lib('services/phoneControl.js');
const {createPhoneGateway}=await lib('services/phoneGateway.js');
const phone='+15555550123',secret=randomBytes(32);
const config=loadConfig({PHONE_ENABLED:'true',SARA_DEMO_ENABLED:'true',OPENAI_API_KEY:'fixture',
  OPENAI_WEBHOOK_SECRET:'whsec_'+secret.toString('base64'),PHONE_ALLOWED_CALLERS:phone,SARA_CAPTION_DEMO_CALLER:phone,
  CALL_STATE_PATH:join(dir,'journal.json'),PHONE_LEDGER_PATH:join(dir,'ledger.json')});
const office=createOffice({caller:phone,model:config.realtimeModel});
const screen=createDisplay({office});
let ws,session,opening,clinical,delivery,release,accepted=0,rejected=0;
class Socket extends EventEmitter{
  constructor(){super();ws=this;queueMicrotask(()=>this.emit('open'))}
  send(raw,done){
    const e=JSON.parse(raw);
    if(e.type==='response.create')opening=e.response.instructions;
    done();
    if(e.type==='session.update')queueMicrotask(()=>this.emit('message',JSON.stringify({type:'session.updated',session:e.session}),false));
  }
  terminate(){}
}
const app=createApp(config,{saraStoragePath:join(dir,'fake.sqlite'),selectOfficeCall:office.selectOfficeCall,
  connectControl:(id,opts)=>{
    clinical=Boolean(opts.saraTools);
    return connectPhoneControl(config,id,{...opts,WebSocketImpl:Socket});
  },
  fetchImpl:async(url,params)=>{
    if(url.endsWith('/reject')){
      assert.equal(JSON.parse(params.body).status_code,603);
      rejected++;
    }
    if(url.endsWith('/accept')){
      accepted++;session=JSON.parse(params.body);
      if(accepted===1)await new Promise(r=>release=r);
    }
    return new Response('{}',{status:200});
  }});
const local=async server=>{server.listen(0,'127.0.0.1');await once(server,'listening');return 'http://127.0.0.1:'+server.address().port};
await app.locals.start();
const phoneServer=(await import('node:http')).createServer(app);
const backendOrigin=await local(phoneServer);
const gateway=createPhoneGateway({backendOrigin});
const ingress=await local(gateway);
const origin=await local(screen.server);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function incoming(number,id){
  const stamp=Math.floor(Date.now()/1000);
  const event={object:'event',id:'evt_'+id,type:'realtime.call.incoming',created_at:stamp,
    data:{call_id:'sip_'+id,sip_headers:[{name:'From',value:'<sip:'+number+'@provider.example>'}]}};
  const raw=JSON.stringify(event);
  const sig=createHmac('sha256',secret).update('wh_'+id+'.'+stamp+'.'+raw).digest('base64');
  const r=await fetch(ingress+'/webhooks/openai/realtime',{method:'POST',
    headers:{'content-type':'application/json','webhook-id':'wh_'+id,'webhook-timestamp':String(stamp),'webhook-signature':'v1,'+sig},body:raw});
  assert.equal(r.status,200);
}
function expectNadim(){
  assert.equal(clinical,false);
  assert.equal(session.audio.output.voice,'cedar');
  assert.deepEqual(session.tools.map(tool=>tool.name),['consult_academy']);
  assert.equal(session.tool_choice,'auto');
  assert.equal(session.audio.input.transcription.model,'gpt-4o-mini-transcribe');
  assert(opening.includes('نديم'));
  assert(!opening.includes('سارة من عيادة'));
  assert.equal(office.snapshot().phase,'listening');
}
try{
  assert.equal((await fetch(ingress+'/live')).status,404);
  assert.equal((await fetch(origin+'/events')).status,403);
  office.online(true);
  console.log(origin+'/live#'+screen.key);
  for await (const cmd of createInterface({input:process.stdin})){
    if(cmd==='quit')break;
    if(cmd==='ring'){
      await incoming('+15555550000','other');
      assert.equal(rejected,1);assert.equal(accepted,0);assert.equal(office.snapshot().phase,'idle');
      delivery=incoming(phone,'owner');
      for(let i=0;i<200&&!release;i++)await pause(15);
      assert(release);assert.equal(accepted,1);assert.equal(office.snapshot().phase,'incoming');
    }else if(cmd==='answer'){
      release();await delivery;
      expectNadim();
    }else if(cmd==='end'){
      ws.emit('close');await pause(200);assert.equal(office.snapshot().phase,'idle');
    }else if(cmd==='repeat-without-display'){
      const previousEpoch=office.snapshot().epoch;
      opening=clinical=session=ws=undefined;
      await incoming(phone,'owner_again');
      assert.equal(accepted,2);assert.equal(office.snapshot().epoch,previousEpoch+1);
      assert.deepEqual(office.snapshot().lines,[]);
      expectNadim();
    }else if(cmd==='captions'){
      const emit=event=>ws.emit('message',JSON.stringify(event),false);
      emit({type:'conversation.item.input_audio_transcription.delta',item_id:'owner1',delta:'شو'});
      emit({type:'response.output_audio_transcript.done',item_id:'agent1',transcript:'عندك درس.'});
      emit({type:'conversation.item.input_audio_transcription.completed',item_id:'owner1',transcript:'شو عندي الخميس؟'});
      assert.deepEqual(office.snapshot().lines.map(r=>[r.speaker,r.text]),[['abu','شو عندي الخميس؟'],['nadim','عندك درس.']]);
      assert(!JSON.stringify(office.snapshot()).includes('owner1'));
    }else{
      ws.emit('message',JSON.stringify({type:cmd,item_id:'owner1',transcript:'discard-me'}),false);
      assert(!JSON.stringify(office.snapshot()).includes('discard-me'));
    }
    console.log('ok '+cmd);
  }
}finally{
  process.stdin.destroy();
  release?.();
  screen.closeStreams();
  const listeners=[screen.server,gateway,phoneServer];
  await Promise.all(listeners.map(s=>new Promise(resolve=>{s.close(resolve);s.closeAllConnections()})));
  await app.locals.close();
  console.log('Offline listeners and storage closed.');
}
