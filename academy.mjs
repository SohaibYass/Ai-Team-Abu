// Office 03 uses only public Zoom listings. No caller or conversation data goes to the site.
const url='https://www.abushakraadventure.com/events-1';
const verified=[
  {title:'أسس التصوير الفوتوغرافي للمبتدئين',start:'2026-12-25T16:00:00Z',end:'2026-12-25T19:30:00Z'},
  {title:'أسس التصوير الفوتوغرافي للمتقدّمين',start:'2026-12-26T16:00:00Z',end:'2026-12-26T19:00:00Z'}
];
const date=new Intl.DateTimeFormat('ar-LB-u-nu-latn',{timeZone:'Asia/Beirut',weekday:'long',day:'numeric',month:'long',year:'numeric'});
const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Beirut',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Beirut',year:'numeric',month:'2-digit',day:'2-digit'});
function monday(timestamp){
  const parts=Object.fromEntries(localDate.formatToParts(timestamp).map(({type,value})=>[type,Number(value)]));
  const day=Date.UTC(parts.year,parts.month-1,parts.day)/86400000;
  return day-(day+3)%7;
}

function listings(html){
  const json=html.match(/<script\b[^>]*\bid=["']wix-warmup-data["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if(!json)throw Error('Missing calendar');
  const apps=JSON.parse(json).appsWarmupData;
  const courses=new Map();
  let found=false,invalid=false;
  for(const app of Object.values(apps)){
    for(const widget of Object.values(app??{})){
      const events=widget?.events?.events;
      if(!Array.isArray(events))continue;
      found=true;
      for(const event of events){
        if(event?.status!==0||!/^Zoom(?: Meeting)?$/i.test(event.location?.name))continue;
        const config=event.scheduling?.config;
        if(config?.scheduleTbd)continue;
        const start=Date.parse(config?.startDate),end=Date.parse(config?.endDate);
        const title=typeof event.title==='string'?event.title.replace(/[\s/]+/gu,' ').trim():'';
        // Only a short plain title and absolute time range can reach the briefing.
        if(!/^[\p{L}\p{M}\p{N} ()،:.,!+&'-]{1,110}$/u.test(title)||!(end>start)||end-start>86400000){
          invalid=true;continue;
        }
        courses.set(start+title,{title,start:new Date(start).toISOString(),end:new Date(end).toISOString()});
      }
    }
  }
  if(!found||(!courses.size&&invalid))throw Error('Unknown calendar format');
  return [...courses.values()];
}

async function download(){
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(4500),headers:{Accept:'text/html'}});
  if(!response.ok||!response.body)throw Error('Calendar unavailable');
  const parts=[];
  let size=0;
  for await(const part of response.body){
    size+=part.length;
    if(size>6000000)throw Error('Oversized calendar');
    parts.push(part);
  }
  return listings(Buffer.concat(parts).toString('utf8'));
}

export function createAcademy(){
  let entries=verified,checked='2026-12-23',fresh=false,pending,attempt=0;
  function refresh(){
    if(pending||Date.now()-attempt<60000)return;
    attempt=Date.now();
    pending=download().then(data=>{
      entries=data;checked=new Date().toISOString();fresh=true;
    }).catch(()=>{fresh=false}).finally(()=>{pending=null});
  }
  function consult(period='upcoming'){
    const now=Date.now();
    const week=monday(now);
    const courses=entries.filter(e=>Date.parse(e.end)>now&&
      (period!=='week'||monday(Date.parse(e.start))===week))
      .sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)).slice(0,2)
      .map(e=>{
        const start=Date.parse(e.start),end=Date.parse(e.end);
        return {title:e.title,day:date.format(start),from:time.format(start),to:time.format(end),
          ongoing:start<=now,prep:time.format(start-1800000),prepAhead:now<start-1800000};
      });
    const current=fresh&&now-Date.parse(checked)<300000;
    const summary=courses.map(c=>c.day+'، '+c.title+' من '+c.from+' لـ '+c.to).join('. ');
    const message=(current?'حسب جدول الدورات':'حسب آخر نسخة محفوظة، ما قدرت أكّد التحديث')+
      (summary?'، عنا عَ زوم بتوقيت بيروت. '+summary+'.':'، ما عندي مواعيد زوم جايي فيني أكّدها.');
    return {source:url,checked,current,courses,message,zone:'Asia/Beirut',platform:'Zoom'};
  }
  return {refresh,consult};
}
