import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';

const assets=['Office-Rehearsal.html','three-0.160.0.min.js','office-demo.js','cast.js','departments.js','phone-view.js','rooms.js','stage.js','office-call.js','live-scene.js','office-trailer.js','rehearsal.js','AKM_3_cream.png','AbuShakra-Adventure.png','Abu-Shakra-Contact.png'];
const makeKey=()=>randomBytes(32).toString('base64url');

export function createDisplay({office,key=makeKey(),onStop,onHangup}) {
  const page=new Map(assets.map(name=>[name.endsWith('.html')?'/live':'/'+name,readFileSync(new URL(name,import.meta.url))]));
  const cookie='nadim_stage='+makeKey();
  const streams=new Set();
  const server=createServer({maxHeaderSize:8192},(req,res)=>{
    const origin='http://127.0.0.1:'+server.address().port;
    const url=req.url;
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    const end=code=>{res.writeHead(code);res.end()};
    req.resume();
    if(req.headers.host!==origin.slice(7) || req.socket.remoteAddress!=='127.0.0.1' ||
       (req.headers.origin && req.headers.origin!==origin))return end(403);
    if(req.method==='GET' && page.has(url)){
      const type=url==='/live'?'text/html; charset=utf-8':url.endsWith('.png')?'image/png':'text/javascript; charset=utf-8';
      res.writeHead(200,{'Content-Type':type});
      return res.end(page.get(url));
    }
    const authorized=req.headers.authorization==='Bearer '+key;
    if(req.method==='POST' && url==='/stop' && authorized && onStop){
      if(office.snapshot().phase!=='idle')return end(409);
      end(204);setImmediate(onStop);return;
    }
    if(req.method==='POST' && req.headers.origin===origin && url==='/pair' && authorized){
      res.setHeader('Set-Cookie',cookie+'; HttpOnly; SameSite=Strict; Path=/');
      return end(204);
    }
    if(!(req.headers.cookie||'').split(/;\s*/).includes(cookie))return end(403);
    if(req.method==='POST' && url==='/call/end' && req.headers.origin===origin &&
       req.headers['x-office-action']==='hangup' && onHangup){
      const current=office.snapshot();
      if(!current.canHangup || current.phase==='idle' ||
         req.headers['x-office-epoch']!==String(current.epoch))return end(409);
      return end(onHangup()?204:409);
    }
    if(req.method==='POST' && url==='/transcript/clear' && req.headers.origin===origin &&
       req.headers['x-office-action']==='clear'){
      return end(office.clearTranscript()?204:409);
    }
    if(req.method==='GET' && url==='/events'){
      if(streams.size>=8)return end(429);
      res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Connection':'keep-alive'});
      res.write('retry: 1200\n\n');
      streams.add(res);
      const push=state=>{
        if(res.destroyed || res.writableLength>262144){res.destroy();return}
        res.write('data: '+JSON.stringify(state)+'\n\n');
      };
      const unsubscribe=office.subscribe(push);
      const heartbeat=setInterval(()=>push(office.snapshot()),5000);
      res.on('close',()=>{clearInterval(heartbeat);streams.delete(res);unsubscribe()});
      return;
    }
    end(404);
  });
  server.requestTimeout=10000;
  server.headersTimeout=8000;
  return {server,key,closeStreams(){for(const r of streams)r.end()}};
}
