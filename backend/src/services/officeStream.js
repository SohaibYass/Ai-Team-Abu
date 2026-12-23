import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { createPhoneLedger } from './phoneLedger.js';
import { connectOfficeVoices } from './officeVoices.js';

const route='/voice/office',stream='/voice/media';
const reject='<Response><Reject reason="busy"/></Response>';
// Twilio signs the public URL and the sorted form fields. Never trust a forwarded Host.
function signed(token,signature,url,params=new URLSearchParams()){
  if(typeof signature!=='string')return false;
  let data=url;
  for(const key of [...new Set(params.keys())].sort()){
    const values=params.getAll(key);
    if(values.length!==1)return false;
    data+=key+values[0];
  }
  const expected=Buffer.from(createHmac('sha1',token).update(data).digest('base64'));
  const actual=Buffer.from(signature);
  return actual.length===expected.length&&timingSafeEqual(actual,expected);
}

export function createOfficeStream({profile,config,office,log}){
  const {account,token,number,origin}=profile;
  if(!/^AC[\da-f]{32}$/i.test(account)||!/^\+[1-9]\d{6,14}$/.test(number)||
     !/^[\da-f]{32}$/i.test(token)||!/^https:\/\/[a-z\d.-]+\.ts\.net$/.test(origin))throw Error('Invalid voice profile');
  const wss=origin.replace('https:','wss:')+stream;
  const ledger=createPhoneLedger(config.phoneLedgerPath+'.twilio',{maxCallsPerHour:config.phoneMaxCallsPerHour});
  const sockets=new WebSocketServer({noServer:true,maxPayload:16384,perMessageDeflate:false});
  let active,closing=false;
  async function handle(req,res){
    const reply=(status,xml='')=>{
      if(res.destroyed||res.writableEnded)return;
      res.writeHead(status,{'Content-Type':'text/xml; charset=utf-8','Cache-Control':'no-store'});res.end(xml);
    };
    try{
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')){
        req.resume();return reply(400);
      }
      const chunks=[];
      let size=0;
      for await(const part of req){
        if((size+=part.length)>16384)return reply(413);
        chunks.push(part);
      }
      const form=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
      if(!signed(token,req.headers['x-twilio-signature'],origin+route,form))return reply(403);
      const id=form.get('CallSid'),caller=form.get('From');
      if(closing||form.get('AccountSid')!==account||form.get('To')!==number||form.get('Direction')!=='inbound'||
         !/^CA[a-f\d]{32}$/i.test(id))return reply(200,reject);
      if(!config.phoneAllowedCallers.includes(caller)){
        log('office-call-rejected unlisted-caller');
        return reply(200,reject);
      }
      if(active?.id===id&&!active.peer)return reply(200,active.xml);
      if(active||office.snapshot().phase!=='idle'){
        log('office-call-rejected line-in-use');
        return reply(200,reject);
      }
      if(ledger.claim(id,id,{attempt:true})!=='new')return reply(200,reject);
      const selected=office.selectOfficeCall(caller,undefined,{duet:true});
      if(!selected)return reply(200,reject);
      const ticket=randomBytes(32).toString('base64url');
      const xml='<Response><Connect><Stream url="'+wss+'"><Parameter name="ticket" value="'+ticket+'"/></Stream></Connect><Hangup/></Response>';
      const call=active={id,ticket,xml,selected};
      call.timer=setTimeout(()=>end(call,'stream-start-timeout'),15000);
      reply(200,xml);
    }catch{reply(503)}
  }
  function end(call,reason='service-stop'){
    if(!call||active!==call)return;
    active=null;clearTimeout(call.timer);
    log('office-call-ended '+reason);
    call.voices?.close();
    call.selected.display.end();
    call.peer?.close();
    try{ledger.finish(call.id)}catch{log('office-ledger-unavailable')}
  }
  function upgrade(req,socket,head){
    const sig=req.headers['x-twilio-signature'];
    if(closing||!active||active.peer||req.url!==stream||sockets.clients.size>=3||
       ![origin+stream,wss,origin+stream+'/',wss+'/'].some(url=>signed(token,sig,url)))return socket.destroy();
    const call=active;
    sockets.handleUpgrade(req,socket,head,peer=>{
      const timeout=setTimeout(()=>peer.terminate(),5000);
      const close=()=>{clearTimeout(timeout);if(call.peer===peer)end(call,'carrier-disconnected')};
      peer.on('close',close);peer.on('error',close);
      peer.on('message',(data,binary)=>{
        try{
          if(binary||active!==call)return peer.terminate();
          const e=JSON.parse(data);
          if(e.event==='connected')return;
          if(!call.peer){
            const s=e.start;
            if(e.event!=='start'||s?.accountSid!==account||s.callSid!==call.id||s.customParameters?.ticket!==call.ticket||
               !/^MZ[\da-f]{32}$/i.test(s.streamSid)||s.mediaFormat?.encoding!=='audio/x-mulaw'||
               s.mediaFormat.sampleRate!==8000||s.mediaFormat.channels!==1)return peer.terminate();
            clearTimeout(timeout);clearTimeout(call.timer);
            call.peer=peer;call.streamSid=s.streamSid;
            call.timer=setTimeout(()=>end(call,'duration-limit'),config.sessionMaxMinutes*60000);
            call.voices=connectOfficeVoices({peer,streamSid:s.streamSid,config,office:call.selected,log,hangup:why=>end(call,why)});
            return;
          }
          if(call.peer!==peer||e.streamSid!==call.streamSid)return peer.terminate();
          if(e.event==='stop')return end(call,'carrier-stop');
          if(e.event==='mark')call.voices.mark(e.mark?.name);
          if(e.event==='media'&&e.media?.track==='inbound'&&typeof e.media.payload==='string')call.voices.input(e.media.payload);
        }catch{if(call.peer===peer)end(call,'stream-event-error');peer.terminate();close()}
      });
    });
  }
  return {route,handle,upgrade,hangup(){
    if(!active)return false;
    end(active,'display-hangup');
    return true;
  },close(){
    closing=true;end(active);for(const socket of sockets.clients)socket.terminate();sockets.close();ledger.close();
  }};
}
