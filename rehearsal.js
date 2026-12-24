(()=>{
  const $=s=>document.querySelector(s),screen=$('canvas'),c=screen.getContext('2d',{alpha:false});
  const layer=document.createElement('canvas'),studio=makeStudio(THREE,layer);
  const call=new OfficeCall(),trigger=$('#trigger'),end=$('#end'),pause=$('#pause');
  const live=location.protocol==='http:'&&location.pathname==='/live';
  const portable=!live&&document.body.hasAttribute('data-portable');
  if(live||portable||new URLSearchParams(location.search).get('role')==='owner')call.select('owner');
  const roles=[...document.querySelectorAll('[data-role]')];
  const demo=$('#academyDemo'),adButton=$('#directDemo');
  const trailer=makeTrailer(studio.floor);
  let playing=false,card=0;
  const audio=$('#leenAudio'),synth=window.speechSynthesis;
  let voice,reading;
  function chooseVoice(){
    const arabic=synth?.getVoices().filter(v=>v.localService&&/^ar\b/i.test(v.lang))||[];
    voice=arabic.find(v=>/Hoda/i.test(v.name))||arabic[0];
  }
  chooseVoice();
  synth?.addEventListener('voiceschanged',chooseVoice);
  function silence(){
    if(!reading)return;
    reading=null;synth.cancel();
  }
  function currentReport(){return live?(receiving&&liveView?.report()):preview}
  audio.onclick=()=>{
    if(reading)return silence();
    const report=currentReport();
    if(!voice||!report)return;
    const phrase=new SpeechSynthesisUtterance(report.message);
    phrase.lang=voice.lang;phrase.voice=voice;
    reading={report,at:Date.now()};
    phrase.onend=phrase.onerror=()=>{if(reading?.report===report)reading=null};
    synth.speak(phrase);
  };
  window.addEventListener('pagehide',silence);
  let preview=null,dialAt=0,connectedAt=0;
  const floor=studio.floor;
  floor.bind(screen);
  const colors=['#ffc677','#6bffed'];
  const activeRole=()=>call.role==='company'?0:1;
  const accent=()=>colors[activeRole()];
  const person=()=>activeRole()?'نديم':'سارة';
  const step={idle:'incoming',incoming:'connected',listening:'output_audio_buffer.started',thinking:'output_audio_buffer.started',speaking:'input_audio_buffer.speech_started'};
  let prev='',status='',elapsed=0,sampleUntil=0,liveView,liveTitle='',receiving=false;
  function controls(){
    if(live){liveView?.refresh();return}
    const p=call.phase,a=person(),external=!activeRole();
    const [label,action,hint]={
      idle:['ناطرين المكالمة','جرّب الرنّة','فيك تفوت عأيّ غرفة أو تبلّش مكالمة.'],
      incoming:['عم يرنّ التليفون',external?'سارة بتردّ':'نديم بيردّ','المشهد بينطر إشارة الردّ.'],
      listening:[a+(external?' عم تسمع':' عم يسمع'),external?'سارة بتحكي':'نديم بيحكي',sampleUntil?'أبو شقرا عم يسأل عن مواعيده.':'فينا نضلّ ساكتين قدّ ما بدّنا.'],
      thinking:[a+(external?' عم تحضّر الجواب':' عم يحضّر الجواب'),a+(external?' بتحكي':' بيحكي'),'المشهد ناطر إشارة الصوت.'],
      speaking:[a+(external?' عم تحكي':' عم يحكي'),'قاطع '+a,'جرّب تقاطع الجواب بنصّه.'],
      closing:['خلِصت المكالمة','عم نرجع عالمكتب','بعد شوي فيك تختار دور تاني.']
    }[p];
    prev=p;status=label;
    adButton.hidden=external||p!=='idle';
    trigger.hidden=playing;
    if(playing){
      status='إعلان تجريبي، ٢٥ ثانية';
      $('#status').textContent=status;
      $('#hint').textContent='الأرقام للعرض بس. فيك توقف الإعلان بأيّ لحظة.';
      for(const b of roles)b.disabled=true;
      demo.hidden=pause.hidden=true;
      end.textContent='وقّف الإعلان';end.hidden=false;
      return;
    }
    end.textContent='سكّر الخطّ';
    demo.hidden=external||!['idle','listening','thinking'].includes(p);
    demo.textContent=p==='idle'?'جرّب مكالمة نديم ولين':'شو عنا عالروزنامة؟';
    if(preview&&p==='thinking'){
      status='نديم عم يراجع لين بمكتب الأكاديميّة';
    }
    $('#status').textContent=status;$('#hint').textContent=hint;
    $('main').style.setProperty('--tone',accent());
    roles.forEach(b=>{b.disabled=p!=='idle';b.setAttribute('aria-pressed',String(b.dataset.role===call.role))});
    trigger.textContent=action;trigger.disabled=p==='closing';end.hidden=['idle','closing'].includes(p);pause.hidden=p!=='speaking';
  }
  function simulate(event){
    if(event==='ended'&&playing){
      playing=false;
      call.phase='idle';call.zoom=call.lift=call.talk=call.ownerTalk=0;call.callerSpeaking=false;
      controls();return;
    }
    if(event==='ended'||event==='input_audio_buffer.speech_started'){preview=null;dialAt=0}
    if(event==='incoming')elapsed=0;
    if(event==='connected')connectedAt=elapsed;
    if(!call.apply({role:call.role,event,epoch:call.epoch+(event==='incoming'?1:0),seq:event==='incoming'?1:call.seq+1}))return;
    // In the manual rehearsal the caller asks a short question after pickup or interruption.
    if(activeRole()&&event==='connected')return simulate('input_audio_buffer.speech_started');
    sampleUntil=activeRole()&&event==='input_audio_buffer.speech_started'?elapsed+2.35:0;
    controls();
  }
  if(live){
    document.querySelectorAll('.manual').forEach(el=>el.remove());
    document.title='أبو شقرا ونديم | الخطّ الخاص';
    $('#subtitle').textContent='أبو شقرا ونديم عالخطّ الخاص';
    if(typeof startOfficeLive==='function'){
      liveView=startOfficeLive(call,(label,title,signal)=>{
        prev=call.phase;status=label;liveTitle=title;receiving=signal;
      });
    }else{
      status='تعذّر فتح العرض المباشر';
      $('#status').textContent=status;
    }
  }else{
    document.title='مكتب أبو شقرا | بروفة التليفون';
    $('#subtitle').textContent=portable?'عرض تفاعلي عالكمبيوتر، بلا اتّصال حقيقي':'بروفة محليّة، خطّ التليفون مش موصول';
    document.querySelectorAll('.manual').forEach(el=>el.hidden=false);
    roles.forEach(b=>b.onclick=()=>{call.select(b.dataset.role);controls()});
    trigger.onclick=()=>simulate(step[call.phase]);
    adButton.onclick=()=>{playing=true;simulate('incoming')};
    demo.onclick=()=>{
      if(call.phase==='idle'){
        simulate('incoming');dialAt=elapsed+1.25;
      }else if(!call.callerSpeaking)simulate('input_audio_buffer.speech_started');
      else sampleUntil=elapsed+2.35;
      if(!dialAt)preview=demoBrief();
    };
    pause.onclick=()=>simulate('output_audio_buffer.stopped');
    end.onclick=()=>simulate('ended');
  }
  studio.caller.bind(screen,()=>{
    if(live)liveView?.hangup();
    else simulate('ended');
  });
  const W=1600,H=900;
  function demoBrief(){
    return {at:Date.now()+8100,demo:true,message:'الجمعة تصوير للمبتدئين، من الساعة ستّة للساعة تسعة ونصّ المسا. والسبت للمتقدّمين، من ستّة لتسعة بتوقيت بيروت. الدورتين مباشرة على زوم.',courses:[
      {day:'الجمعة 25 كانون الأول 2026',title:'أسس التصوير الفوتوغرافي للمبتدئين',from:'18:00',to:'21:30'},
      {day:'السبت 26 كانون الأول 2026',title:'أسس التصوير الفوتوغرافي للمتقدّمين',from:'18:00',to:'21:00'}
    ]};
  }
  function resize(){
    const scale=Math.min(1.25,Math.max(.63,screen.clientWidth*devicePixelRatio/W));
    screen.width=Math.round(W*scale);screen.height=Math.round(H*scale);
    studio.renderer.setSize(screen.width,screen.height,false);
    c.setTransform(screen.width/W,0,0,screen.height/H,0,0);
  }
  const sky=c.createRadialGradient(800,390,40,800,400,960);
  sky.addColorStop(0,'#16436b');sky.addColorStop(.55,'#081f3a');sky.addColorStop(1,'#020a17');
  const lower=c.createLinearGradient(0,700,0,H);
  lower.addColorStop(0,'#02102100');lower.addColorStop(.56,'#031022e8');lower.addColorStop(1,'#030d1c');
  const topShade=c.createLinearGradient(0,0,0,146);
  topShade.addColorStop(0,'#020c1bf5');topShade.addColorStop(.55,'#031227a6');topShade.addColorStop(1,'#03122700');
  function caption(txt,x,y,color,size,align='center',dir='rtl'){
    c.font='600 '+size+'px "Segoe UI", Tahoma, sans-serif';c.fillStyle=color;
    c.textAlign=align;c.direction=dir;c.textBaseline='middle';c.fillText(txt,x,y);
  }
  function drawSubtitles(row){
    const color=row.speaker==='أبو شقرا'?'#ffba88':'#6bffed';
    const raw=row.text.trim().replace(/\s+/gu,' ');
    if(!raw)return;
    c.save();
    c.font='600 40px "Segoe UI", Tahoma, sans-serif';
    const lines=[];
    let tail='';
    for(const word of raw.split(' ').reverse()){
      const part=word+(tail?' '+tail:'');
      if(tail&&c.measureText(part).width>1460){
        lines.unshift(tail);tail=word;
        if(lines.length===2)break;
      }else tail=part;
    }
    if(lines.length<2)lines.unshift(tail);
    if(lines.join(' ')!==raw)lines[0]='… '+lines[0];
    caption(row.speaker,800,lines.length===2?749:785,color,29);
    c.font='600 40px "Segoe UI", Tahoma, sans-serif';
    c.fillStyle='#fff';
    lines.forEach((s,i)=>{c.direction=/^[a-z]/i.test(s)?'ltr':'rtl';c.fillText(s,800,843-48*(lines.length-i-1),1500)});
    c.restore();
  }
  function at(i,x,y,z){
    const v=studio.at(studio.islands[i],x,y,z).project(studio.camera);
    return [(v.x+1)*800,(1-v.y)*450];
  }
  function academyPanel(t,brief,age,amount){
    c.save();
    c.translate(1088+(1-amount)*540,109);c.globalAlpha=amount;
    const blue='#81dcff';
    c.fillStyle='#06162bf9';c.strokeStyle='#4bc6fd';c.lineWidth=2;
    c.beginPath();c.roundRect(0,0,480,582,24);c.fill();c.stroke();c.clip();
    const talking=brief.duet?liveView.speaker()==='leen':age>1.2&&age<9.5;
    studio.drawAcademy(c,t,age,talking);
    c.fillStyle='#06172ce8';c.fillRect(0,215,480,55);
    const desk=talking?'لين عم تجاوب نديم':brief.duet&&liveView.speaker()==='nadim'?'نديم عم يسأل لين':
      age<1.15?'عم يرنّ بمكتب الأكاديميّة':'لين  /  مسؤولة الدورات';
    caption(desk,453,242,'#ffffff',26,'right');
    caption('03',33,242,blue,24);
    c.fillStyle=blue;
    for(let i=0;i<6;i++){
      const h=talking?6+22*Math.abs(Math.sin(t*7+i*.62)):5;
      c.fillRect(68+8*i,242-h/2,4,h);
    }
    if(brief.enrollment){
      c.translate(0,268);
      registration(true);
      c.restore();return;
    }
    caption(brief.demo?'بروفة محفوظة':brief.current?'جدول الأكاديميّة':'نسخة محفوظة',456,299,brief.current?blue:'#ffcc8f',23,'right');
    caption('زوم بتوقيت بيروت',22,299,'#c6def2',21,'left');
    if(!brief.courses.length)caption('ما في مواعيد فينا نأكّدها هلّق',240,425,'#fff',26);
    brief.courses.slice(0,2).forEach((course,i)=>{
      const y=326+i*122;
      c.fillStyle='#102b48';c.beginPath();c.roundRect(16,y,448,111,12);c.fill();
      c.fillStyle=blue;c.fillRect(451,y+14,3,83);
      c.textBaseline='middle';c.textAlign='right';c.direction='rtl';
      c.font='600 25px "Segoe UI",Tahoma,sans-serif';c.fillStyle='#fff';
      c.fillText(course.title,435,y+32,398);
      c.font='600 20px "Segoe UI",Tahoma,sans-serif';c.fillStyle='#bdd5eb';
      c.fillText(course.day,435,y+76,229);
      caption(course.from+' إلى '+course.to,113,y+76,blue,21,'center','rtl');
    });
    c.restore();
  }
  function registration(compact=false){
    const {course,total,confirmed,pending}=officeDemo.enrollment;
    const mint='#70efd8',gold='#ffcc85';
    c.save();
    const h=compact?306:444;
    c.fillStyle='#06192df7';c.strokeStyle='#528bb2';c.lineWidth=2;
    c.beginPath();c.roundRect(0,0,480,h,28);c.fill();c.stroke();
    caption('أرقام تجريبيّة',240,37,gold,23);
    caption(course,240,83,'#fff8e9',36);
    const y=compact?143:178;
    caption(total+' مسجّل',240,y,'white',compact?43:67);
    const bar=compact?190:258;
    c.beginPath();c.roundRect(38,bar,404,17,9);c.fillStyle=gold;c.fill();
    c.save();c.clip();c.fillStyle=mint;c.fillRect(442-404*confirmed/total,bar,404*confirmed/total,17);c.restore();
    const y2=bar+(compact?44:71);
    caption(String(confirmed),351,y2,mint,compact?36:55);
    caption(String(pending),129,y2,gold,compact?36:55);
    caption('أكّدوا',351,y2+(compact?39:57),'#eaf6ff',27);
    caption('ناطرين التأكيد',129,y2+(compact?39:57),'#eaf6ff',27);
    c.restore();
  }
  function paint(t,q,dt){
    const report=currentReport();
    const canPlay=voice&&report&&!report.duet&&!call.callerSpeaking&&(!live||call.phase==='listening')&&Date.now()>report.at+1150;
    if(reading&&(!canPlay||reading.report.at!==report.at))silence();
    audio.hidden=!canPlay;
    const buttonText=reading?'وقّف صوت لين':'سمّعني ردّ لين عالكمبيوتر';
    if(audio.textContent!==buttonText)audio.textContent=buttonText;
    const brief=reading?.report||report;
    const age=reading?Math.min(9,1.3+(Date.now()-reading.at)/1000):brief?Math.min(brief.duet?9:Infinity,(Date.now()-brief.at)/1000):0;
    if(brief?.duet&&liveView.speaker()==='leen')q.nadim=0;
    if(brief?.demo&&age<9.5)q.nadim=(age>=-5.75&&age<-3.95)||(age>=-3.1&&age<1.6)?1:0;
    if(!q.ad)q.consult=brief&&!call.callerSpeaking&&call.phase!=='closing'&&call.phase!=='idle'
      ?Math.max(0,Math.min(1,age*2.7,(12-age)*2.7)):0;
    if(!q.ad){
      const desk=live&&receiving&&liveView?.directDesk();
      const target=desk===3&&liveView.numbers()?1:0;
      card+=Math.sign(target-card)*Math.min(Math.abs(target-card),dt*2.8);
      if(desk){
        q.focus=desk;q.on=[desk];q.deskTalk=q.nadim;
        q.leen=desk===3?q.deskTalk:0;q.sara=desk===7?q.deskTalk:0;q.nadim=0;
        q.consult=desk===3?card:0;
      }
      q.seconds=live?liveView?.seconds():elapsed-connectedAt;
      q.ended=call.phase==='closing';
    }
    const path=floor.flight(t,Math.min(dt,.1),q,call.zoom,call.phase==='idle'&&!q.ad);
    const camera=q.camera||path;
    studio.draw(t,q,camera,W/H);
    c.fillStyle=sky;c.fillRect(0,0,W,H);
    for(let i=0;i<220;i++){
      c.fillStyle='rgba(120,214,254,'+(.22+.12*Math.sin(i+t))+')';c.fillRect((i*137.1)%W,((i*i+1)*33.51)%H,2,2);
    }
    const offset=studio.composite(c,t,q);
    if(q.ring){
      const [phoneX,y]=at(q.focus,-.54,.94,.52),x=phoneX+offset;
      for(let i=0;i<3;i++){
        const a=(t*1.25+i/3)%1;
        c.globalAlpha=.88*(1-a);c.strokeStyle=accent();c.lineWidth=3;
        c.beginPath();c.ellipse(x,y,50+135*a,25+78*a,0,0,Math.PI*2);c.stroke();
      }
      c.globalAlpha=1;
    }
    c.fillStyle=lower;c.fillRect(0,700,1600,200);
    c.fillStyle=topShade;c.fillRect(0,0,1600,146);
    floor.directory(c,studio.camera,t,q,THREE.MathUtils.smoothstep(camera[3],15,22),call.phase==='idle'&&!q.ad);
    if(q.consult>0&&brief)academyPanel(t,brief,age,q.consult);
    else if(q.consult>0){
      c.save();c.translate(1088+(1-q.consult)*535,182);c.globalAlpha=q.consult;
      registration();c.restore();
    }
    c.save();c.shadowBlur=8;c.shadowColor='#030c19';
    studio.paintBrand(c);
    caption(q.ad?q.title:live?liveTitle:call.phase==='idle'?'فريق أبو شقرا':portable?(activeRole()?'الخطّ الخاص':'الاستقبال'):'بروفة محليّة',800,48,accent(),30);
    c.restore();
    let row=live&&receiving&&liveView?.caption();
    if(!live&&preview){
      if(age<-5.75)row={speaker:'أبو شقرا',text:'نديم، شو عنا هالأسبوع؟'};
      else if(age<-3.1)row={speaker:'نديم',text:'خلّيني راجعلك جدول المواعيد.'};
      else if(age<0)row={speaker:'نديم',text:'في عنا مواعيد بالأكاديميّة. خلّينا ندقّ للين نتأكّد من التفاصيل.'};
      else if(age<1.6)row={speaker:'نديم',text:'أهلين لين، شو عنّا دورات؟'};
      else if(age<9.5)row={speaker:'لين، مكتب الأكاديميّة',text:age<5.4?'الجمعة تصوير للمبتدئين، من الستّة للتسعة ونصّ المسا.':'والسبت للمتقدّمين، من الستّة للتسعة بتوقيت بيروت.'};
      else if(age<15)row={speaker:'نديم',text:'الأولويّة للجمعة. بقترح نفحص زوم عالخمسة ونصّ. بدّك حضّر مسوّدة تذكير؟'};
    }
    if(q.ad){
      if(q.row&&!q.row.speaker)caption(q.row.text,800,819,'#fff5dc',49);
      else if(q.row&&studio.caller.captions)drawSubtitles(q.row);
    }else if(call.phase==='idle'){
      const visiting=floor.selected>=0;
      if(visiting){
        caption(floor.names[floor.selected],800,727,'#ffdea4',31);
        caption('«'+floor.questions[floor.selected]+'»',800,777,'#ffffff',32);
      }else{
        caption(floor.hovered>=0?'فوت عَ '+floor.names[floor.hovered]:'اختار غرفة لتفوت عليها',800,831,'#f9f1dd',34);
      }
    }else if(row&&studio.caller.captions)drawSubtitles(row);
    else{
      const desk=live&&receiving&&officeDemo.desks[liveView?.directDesk()];
      caption(desk?'أبو شقرا  /  '+desk.label:activeRole()?'أبو شقرا  /  نديم':'سارة  /  الاستقبال',800,792,accent(),29);
      caption(status,800,841,'#eefaff',43);
    }
    if(!live&&!activeRole()&&!['idle','closing'].includes(call.phase)){
      const tm=String(Math.floor(elapsed/60)).padStart(2,'0')+':'+String(Math.floor(elapsed%60)).padStart(2,'0');
      caption(tm,56,831,accent(),30,'left','ltr');
    }
  }
  let last=0;
  function loop(ms){
    requestAnimationFrame(loop);
    if(ms-last<(call.phase==='idle'?62:24))return;
    const dt=last?(ms-last)/1000:0;last=ms;
    if(!live){
      if(call.phase!=='idle')elapsed+=dt;
      if(playing){
        if(elapsed>=25)simulate('ended');
        else return paint(elapsed,trailer(elapsed),dt);
      }
      if(dialAt&&elapsed>=dialAt){dialAt=0;simulate('connected');preview=demoBrief()}
      if(sampleUntil&&elapsed>=sampleUntil)simulate('input_audio_buffer.speech_stopped');
      if(!reading&&preview&&Date.now()-preview.at>9500&&call.phase==='thinking')simulate('output_audio_buffer.started');
      if(!reading&&preview&&Date.now()-preview.at>15000){preview=null;if(call.phase==='speaking')simulate('output_audio_buffer.stopped')}
    }
    const q=call.tick(dt,live);
    if(live&&!receiving){q.ring=false;q.abu=0;q.nadim=0}
    if(prev!==call.phase)controls();
    paint(ms/1000,q,dt);
  }
  resize();controls();new ResizeObserver(resize).observe(screen);
  if(portable&&location.hash==='#export'){
    screen.makeFrame=t=>paint(t,trailer(t),1/24);
  }else requestAnimationFrame(loop);
})();
