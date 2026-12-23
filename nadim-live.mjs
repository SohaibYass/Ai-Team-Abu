import {appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createOffice} from './nadim-office.mjs';
import {createAcademy} from './academy.mjs';
import {createDisplay} from './nadim-display.mjs';

const dir=join(process.env.LOCALAPPDATA,'AiKnowmads','Nadim');
const root=fileURLToPath(new URL('./backend/',import.meta.url));
const moduleAt=name=>import(new URL('./backend/src/'+name,import.meta.url).href);
const ts=join(process.env.ProgramFiles,'Tailscale','tailscale.exe');
const key=process.env.NADIM_STAGE_KEY;
delete process.env.NADIM_STAGE_KEY;
const log=text=>{try{appendFileSync(join(dir,'status.log'),new Date().toISOString()+' '+text+'\n')}catch{}};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const serve=async()=>JSON.parse((await promisify(execFile)(ts,['serve','status','--json'],{windowsHide:true,timeout:5000})).stdout);
const uses443=s=>s.TCP?.['443'] || Object.keys(s.Web||{}).some(k=>k.endsWith(':443'));
function hasRoute(cfg,target){
  const owners=Object.values(cfg.Foreground||{}).filter(uses443);
  if(uses443(cfg)||owners.length!==1)return false;
  const s=owners[0];
  return s.TCP?.['443']?.HTTPS===true && Object.entries(s.Web||{}).some(([host,web])=>
    host.endsWith(':443') && s.AllowFunnel?.[host]===true &&
    Object.keys(web.Handlers||{}).length===1 && web.Handlers['/']?.Proxy===target);
}
function listen(server,port){
  return new Promise((ok,fail)=>{
    server.once('error',fail);
    server.listen(port,'127.0.0.1',()=>{server.removeListener('error',fail);ok()});
  });
}
let office,display,app,gateway,phone,ingress,poll,officeStream,stopping=false,step='starting';
async function stop(){
  if(stopping)return;
  stopping=true;
  clearInterval(poll);
  office?.online(false);
  officeStream?.close();
  display?.closeStreams();
  if(ingress && ingress.exitCode===null)ingress.kill();
  for(const s of [display?.server,gateway,phone]){
    if(s?.listening){s.close();s.closeAllConnections()}
  }
  try{await app?.locals.close()}catch{log('shutdown-cleanup-pending')}
  log('stopped');
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
try{
  if(!/^[a-zA-Z0-9_-]{43}$/.test(key||''))throw Error();
  process.chdir(root);
  step='loading-phone';
  const [{loadBackendConfig},{createApp},{createPhoneGateway},{createServer}]=await Promise.all([
    moduleAt('environment.js'),moduleAt('app.js'),moduleAt('services/phoneGateway.js'),import('node:http')
  ]);
  const config=loadBackendConfig(process.env.NADIM_PHONE_SETTINGS);
  delete process.env.NADIM_PHONE_SETTINGS;
  const twilio=process.env.NADIM_TWILIO?JSON.parse(process.env.NADIM_TWILIO):null;
  delete process.env.NADIM_TWILIO;
  if(!config.phoneEnabled||config.phoneOpenToAll||!config.phoneAllowedCallers.length||
    config.phoneGatewayPort!==3002||config.port!==3001||config.saraReminderVoice)throw Error();
  step='checking-existing-route';
  const current=await serve();
  if([current,...Object.values(current.Foreground||{})].some(uses443))throw Error();
  const target='http://127.0.0.1:'+config.phoneGatewayPort;
  office=createOffice({callers:config.phoneAllowedCallers,model:config.realtimeModel,academy:createAcademy()});
  display=createDisplay({office,key,onStop:stop,onHangup:()=>officeStream?.hangup()});
  step='opening-screen';
  await listen(display.server,4178);
  step='opening-phone';
  app=createApp(config,{selectOfficeCall:office.selectOfficeCall});
  if((await app.locals.start()).blocked)throw Error();
  // The phone-only launcher never serves clinic browser endpoints, even to the gateway.
  phone=createServer((req,res)=>{
    if(req.url!=='/webhooks/openai/realtime'||req.method!=='POST'){
      req.resume();res.writeHead(404);res.end();return;
    }
    app(req,res);
  });
  await listen(phone,config.port);
  if(twilio){
    const {createOfficeStream}=await moduleAt('services/officeStream.js');
    officeStream=createOfficeStream({profile:twilio,config,office,log});
  }
  gateway=createPhoneGateway({backendOrigin:'http://127.0.0.1:'+config.port,officeStream});
  await listen(gateway,config.phoneGatewayPort);
  step='starting-funnel';
  ingress=spawn(ts,['funnel','--https=443',target],{windowsHide:true,stdio:['ignore','ignore','ignore']});
  ingress.on('error',()=>{if(!stopping){log('funnel-error');void stop()}});
  ingress.once('exit',()=>{if(!stopping){log('funnel-ended');void stop()}});
  let up=false;
  for(let i=0;i<30 && !stopping;i++){
    await delay(500);
    if(hasRoute(await serve(),target)){up=true;break}
  }
  if(!up || stopping)throw Error();
  if(twilio){
    const route=Object.values((await serve()).Foreground||{}).find(uses443);
    if(!route?.Web?.[new URL(twilio.origin).hostname+':443'])throw Error();
    log('office-bridge-listening');
  }
  office.online(true);
  log('ready');
  let checking=false,last=true;
  poll=setInterval(async()=>{
    if(checking || stopping)return;
    checking=true;
    let ok=false;
    try{ok=hasRoute(await serve(),target)}catch{}
    if(!stopping && last!==ok){office.online(ok);last=ok;log(ok?'ready':'route-offline')}
    checking=false;
  },10000);
}catch(error){
  if(!stopping)log('failed '+step+(error.code==='EADDRINUSE'?' port-in-use':''));
  await stop();
  process.exitCode=1;
}
