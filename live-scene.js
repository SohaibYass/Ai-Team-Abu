// Only the PC's dedicated live page pairs with the local operator service.
const startOfficeLive=(()=>{
  if(location.protocol!=='http:'||location.pathname!=='/live')return null;
  const key='office.live.pair';
  let token=location.hash.slice(1);
  if(location.hash)history.replaceState(null,'',location.pathname);
  try{
    if(token)sessionStorage.setItem(key,token);
    else token=sessionStorage.getItem(key)||'';
  }catch{}

  return function start(call,show){
    const $=s=>document.querySelector(s),main=$('main');
    const connection=$('#connection'),hint=$('#hint'),status=$('#status');
    connection.hidden=false;
    const transcript=$('#transcript'),turns=$('#turns'),download=$('#download');
    const toggle=$('#toggleTranscript'),clear=$('#clearText'),note=$('#transcriptNote');
    const speakers={abu:'أبو شقرا',...Object.fromEntries(officeDemo.desks.map(d=>[d.speaker,d.label]))};
    let direct=null,numbers=false;
    let rows=[],revision=-1,report=null,speaker=null,review=null;
    let connectedAt,canHangup=false,ending=false;
    function annotation(row){
      if(row.interrupted)return 'انقطع الجواب';
      if(row.failed)return 'تعذّر تفريغ الصوت';
      return row.partial?'نصّ أوّلي':'';
    }
    function renderText(snapshot){
      $('#transcriptTools').hidden=false;
      if(revision===snapshot.seq)return;
      revision=snapshot.seq;
      report=snapshot.briefing||null;
      speaker=snapshot.speaker;
      review=snapshot.review;
      direct=officeDemo.desks[snapshot.directDesk]||null;
      numbers=!!snapshot.numbers;
      connectedAt=snapshot.connectedAt;
      canHangup=!!snapshot.canHangup;
      rows=(snapshot.lines||[]).filter(r=>r&&Object.hasOwn(speakers,r.speaker)&&typeof r.text==='string');
      download.disabled=!rows.some(r=>r.text);
      clear.disabled=!rows.length||snapshot.phase!=='idle';
      const follow=turns.scrollHeight-turns.scrollTop-turns.clientHeight<45;
      while(turns.children.length>rows.length)turns.lastElementChild.remove();
      rows.forEach((row,i)=>{
        let li=turns.children[i];
        if(!li){
          li=document.createElement('li');
          li.append(document.createElement('strong'),document.createElement('small'),document.createElement('p'));
          li.lastElementChild.dir='auto';turns.append(li);
        }
        li.style.setProperty('--speaker',row.speaker==='abu'?'#ffba88':row.speaker==='leen'?'#82d9ff':'#6bffed');
        print(li.children[0],speakers[row.speaker]);
        print(li.children[1],annotation(row));
        print(li.children[2],row.text);
      });
      if(follow&&!transcript.hidden)turns.scrollTop=turns.scrollHeight;
      print(note,rows.length?'النصّ آلي وممكن يغلط. نزّله قبل المكالمة الجايي أو قبل ما يمرقوا عشر دقايق عالسكّرة.':'هون بيظهر نصّ المكالمة أوّل ما يوصل.');
    }
    toggle.onclick=()=>{
      transcript.hidden=!transcript.hidden;
      toggle.setAttribute('aria-expanded',String(!transcript.hidden));
      print(toggle,transcript.hidden?'شوف كلّ الحكي':'خبّي النصّ');
      if(!transcript.hidden){
        turns.scrollTop=turns.scrollHeight;
        transcript.scrollIntoView({block:'nearest'});
      }
    };
    download.onclick=()=>{
      const text=rows.map(r=>[speakers[r.speaker],r.text,annotation(r)].filter(Boolean).join('\n')).join('\n\n');
      const file=new Blob(['\uFEFF',text],{type:'text/plain;charset=utf-8'});
      const anchor=document.createElement('a');
      anchor.href=URL.createObjectURL(file);
      anchor.download='Abu-Nadim-'+new Date().toISOString().slice(0,19).replaceAll(':','-')+'.txt';
      document.body.append(anchor);anchor.click();anchor.remove();
      setTimeout(()=>URL.revokeObjectURL(anchor.href),1500);
    };
    clear.onclick=async()=>{
      clear.disabled=true;
      try{
        if(!(await post('/transcript/clear',{'X-Office-Action':'clear'})).ok)throw new Error();
      }catch{clear.disabled=call.phase!=='idle';print(note,'ما قدرنا نمسح النصّ. تأكّد إنّو الخطّ تسكّر.')}
    };
    let source,retry,request,staleAt=0;
    let link='connecting',paused=false;
    function print(el,value){if(el.textContent!==value)el.textContent=value}
    function refresh(){
      const receiving=link==='ready'||link==='offline';
      const active=call.phase!=='idle';
      const [tag,label,note]={
        connecting:['عم نوصل','عم نوصل المشهد بالخطّ','ناطرين إشارة من الجهاز.'],
        unpaired:['الشاشة بحاجة لربط','افتح مشغّل نديم للمشاهدة','فِيك تدقّ من موبايلك المسجّل حتى لو الشاشة مش مربوطة.'],
        lost:['البثّ مقطوع','انقطع البثّ عن الشاشة','عم نرجع نوصل تلقائيّاً. إذا كنت عالمكالمة كمّل من الموبايل.'],
        offline:['بوّابة التليفون مش موصولة','الخطّ مش جاهز','ناطرين ترجع بوّابة التليفون.'],
        ready:['الخطّ موصول','نديم جاهز يردّ','دقّ من موبايلك المسجّل واحكي عَ طبيعتك. فيك تطلب أيّ حدا باسمه أو بشغله.']
      }[link];
      let text=label,detail=note;
      if(receiving&&active){
        text={
          incoming:'عم يرنّ تليفون نديم',
          listening:call.callerSpeaking?'أبو شقرا عم يحكي، نديم عم يسمع':'نديم عم يسمع',
          thinking:'نديم عم يحضّر الجواب',
          speaking:speaker==='leen'?'لين عم تحكي، نديم عم يسمع':'نديم عم يحكي',
          closing:'خلِصت المكالمة'
        }[call.phase];
        detail=call.phase==='closing'?'عم نرجع عالمكتب.':'الحكي عم ينكتب تلقائيّاً. ممكن النصّ يتأخّر شوي عن الصوت.';
      }else if(rows.length&&link==='ready'){
        detail='نزّل النصّ قبل المكالمة الجايي أو خلال عشر دقايق من السكّرة.';
      }
      if(receiving&&active&&review&&!call.callerSpeaking){
        if(review==='checking')text='نديم عم يراجع جدول المواعيد';
        if(review==='decision')text='نديم عم يقترح الاتصال بلين';
        if(review==='calling')text=speaker==='leen'?'لين عم تجاوب نديم':speaker==='nadim'?'نديم عم يسأل لين':'ناطرين ردّ لين';
        if(review==='recall'){
          text='نديم عم يرجع لحكيكن';
          detail='من نفس المكالمة، من دون اتّصال جديد بلين.';
        }else detail=report?.enrollment?'أرقام تجريبيّة لدورة التصوير':'مكتب 03، جدول الأكاديميّة العام بتوقيت بيروت';
      }
      if(receiving&&active&&direct){
        text=call.callerSpeaking?'أبو شقرا عم يحكي':direct.label+(call.phase==='speaking'?' عالخطّ':' معك مباشرة');
        detail='صوتك واصل مباشرة. فيك تكمّل الحكي، تطلب حدا تاني أو ترجع لنديم.';
      }
      print(status,text);
      print(connection,tag);
      print(hint,detail);
      main.dataset.phase=call.phase;
      main.dataset.callerSpeaking=String(receiving&&call.callerSpeaking);
      main.dataset.connection=link;
      main.style.setProperty('--tone',link==='ready'?'#6bffed':'#ffc677');
      show(text,receiving&&direct?'مباشرة مع '+direct.label:receiving&&review?text:tag,receiving);
    }

    function post(path,headers){
      return fetch(path,{method:'POST',headers,credentials:'same-origin',mode:'same-origin',
        redirect:'error',cache:'no-store',signal:AbortSignal.timeout(7000)});
    }
    function disconnect(){
      clearTimeout(retry);
      request=null;
      source?.close();
      source=null;
      staleAt=0;
    }
    function recover(){
      disconnect();
      if(paused)return;
      link='lost';refresh();
      retry=setTimeout(connect,2200);
    }
    function unpaired(){
      disconnect();
      rows=[];turns.replaceChildren();transcript.hidden=true;$('#transcriptTools').hidden=true;
      try{sessionStorage.removeItem(key)}catch{}
      token='';link='unpaired';refresh();
    }
    async function connect(){
      if(paused)return;
      disconnect();
      const attempt=request={};
      try{
        if(token){
          const paired=await post('/pair',{Authorization:'Bearer '+token});
          if(request!==attempt)return;
          if(paired.status===401||paired.status===403)return unpaired();
          if(!paired.ok)return recover();
        }
        let fresh=true;
        const stream=source=new EventSource('/events',{withCredentials:true});
        staleAt=Date.now()+15000;
        stream.onmessage=event=>{
          if(source!==stream)return;
          let s;
          try{s=JSON.parse(event.data)}catch{return recover()}
          if(!s||typeof s.online!=='boolean')return recover();
          if(!call.sync(s,fresh))return;
          if(fresh)revision=-1;
          renderText(s);
          fresh=false;
          staleAt=Date.now()+15000;
          link=s.online?'ready':'offline';
          refresh();
        };
        stream.onerror=()=>{
          if(source!==stream)return;
          if(!token&&fresh&&stream.readyState===EventSource.CLOSED)return unpaired();
          recover();
        };
      }catch{if(request===attempt)recover()}
    }
    // The local service sends a complete snapshot at least once every five seconds.
    setInterval(()=>{
      if(paused)return;
      if(staleAt&&Date.now()>staleAt)return recover();
    },1000);
    window.addEventListener('pagehide',()=>{paused=true;disconnect()});
    window.addEventListener('pageshow',e=>{
      if(e.persisted){paused=false;link='connecting';refresh();connect()}
    });
    refresh();
    connect();
    async function hangup(){
      if(ending||call.phase==='idle'||call.phase==='closing')return;
      if(link!=='ready'||!canHangup){
        window.alert('سكّر هالمكالمة من الموبايل.');
        return;
      }
      const epoch=call.epoch;
      if(!window.confirm('بدّك تسكّر المكالمة الحيّة هلّق؟'))return;
      ending=true;
      try{
        const result=await post('/call/end',{'X-Office-Action':'hangup','X-Office-Epoch':String(epoch)});
        if(!result.ok)throw Error();
      }catch{
        if(epoch===call.epoch)window.alert('ما قدرنا نأكّد السكّرة. إذا الخطّ بعده مفتوح، سكّره من الموبايل.');
      }finally{ending=false}
    }
    return {refresh,hangup,directDesk:()=>direct?.id,numbers:()=>numbers,seconds:()=>connectedAt?(Date.now()-connectedAt)/1000:0,report:()=>report,speaker:()=>speaker,caption(){
      const latest=rows.at(-1);
      if(!latest?.text||call.phase==='idle'||call.phase==='incoming'||(review&&!speaker))return;
      if((call.callerSpeaking&&latest.speaker!=='abu')||(call.phase==='speaking'&&latest.speaker!==(speaker||'nadim')))return;
      return {speaker:speakers[latest.speaker],text:latest.text};
    }};
  };
})();
