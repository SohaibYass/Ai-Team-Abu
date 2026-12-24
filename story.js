function animateOffice(root) {
  const $=s=>root.querySelector(s), canvas=$('canvas'), ctx=canvas.getContext('2d',{alpha:false});
  const surface=document.createElement('canvas'),studio=makeStudio(THREE,surface);
  const {at,colors,camera,islands}=studio;
  const W=1600,H=900,PI=Math.PI,TAU=PI*2;
  const hex=i=>'#'+colors[i].toString(16).padStart(6,'0');
  const clamp=x=>Math.min(1,Math.max(0,x)),lerp=(a,b,u)=>a+(b-a)*u;
  const ease=x=>(x=clamp(x),x*x*x*(x*(x*6-15)+10));
  const ramp=(t,a,b)=>ease((t-a)/(b-a)),gate=(t,a,b,width=.22)=>ramp(t,a,a+width)*(1-ramp(t,b-width,b));
  const film=!!root.dataset.film;
  let time=0,mode='tour',choice='friday',waiting=false,playing=true,last=0;
  let hiRes=1;
  const sc=()=> {
    const ratio=film?1.2:Math.min(1.05,Math.max(.7,canvas.clientWidth*(window.devicePixelRatio||1)/W));
    hiRes=ratio;
    canvas.width=Math.round(W*ratio);canvas.height=Math.round(H*ratio);
    studio.renderer.setSize(canvas.width,canvas.height,false);
    ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
  };
  sc();
  function project(v){
    const u=v.clone().project(camera);
    return [(u.x+1)*W*.5,(1-u.y)*H*.5];
  }
  function point(i,x=0,y=0,z=0){return project(at(islands[i],x,y,z));}
  function text(s,x,y,size,color,weight=600,anchor='center',dir='rtl',max=W){
    ctx.font=weight+' '+size+'px "Segoe UI", Tahoma, Arial, sans-serif';ctx.direction=dir;
    ctx.textAlign=anchor;ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(s,x,y,max);
  }
  function rect(x,y,w,h,r,fill,line,width=1){
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);
    if(fill){ctx.fillStyle=fill;ctx.fill()}
    if(line){ctx.lineWidth=width;ctx.strokeStyle=line;ctx.stroke()}
  }
  function bloom(x,y,rx,ry,c,a){
    ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
    const g=ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,c);g.addColorStop(1,c+'00');ctx.globalAlpha*=a;ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  function line(a,b,c,width=1) {
    ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=c;ctx.lineWidth=width;ctx.stroke();
  }
  const sky=document.createElement('canvas');sky.width=W;sky.height=H;
  {
    const c=sky.getContext('2d'),g=c.createLinearGradient(0,0,0,H);
    g.addColorStop(0,'#030e22');g.addColorStop(.51,'#0c2946');g.addColorStop(1,'#030e1f');
    c.fillStyle=g;c.fillRect(0,0,W,H);
    for(let i=0;i<530;i++){
      const x=.5+.5*Math.cos(i*13.487),y=(i*35.2683)%H;
      c.fillStyle=i%4?'#7fd6ff40':'#7fd6ff1b';c.fillRect(x*W,y,i%3+1,i%3+1);
    }
    for(let i=0;i<6;i++) {
      c.beginPath();c.setLineDash([2,10]);c.strokeStyle='#48d4ff2e';c.lineWidth=1.6;
      for(let x=0;x<=W;x+=10)c.lineTo(x,74+62*Math.sin(x/155+i*1.6)+i*14);
      c.stroke();
    }
  }
  function cameraPath(t) {
    const overview=studio.floor.home();
    const receptionist=studio.floor.inside(7,t);
    const manager=studio.floor.inside(0,t);
    function fly(a,b,r){
      const w=Math.exp(lerp(Math.log(a[3]),Math.log(b[3]),r));
      const f=(a[3]-w)/(a[3]-b[3]);
      return a.map((q,i)=>i===3?w:lerp(q,b[i],i<3?f:r));
    }
    if(t<10.95)return fly(overview,receptionist,ramp(t,2.42,5.06));
    if(t<14.73)return fly(overview,receptionist,1-ramp(t,10.95,12.41));
    return fly(overview,manager,ramp(t,14.73,16.09)*(1-ramp(t,28.46,30.23)));
  }
  function state(t) {
    const focus=t<12.5?7:0;
    const sara=gate(t,5.86,7.64)+gate(t,9.47,10.05,.12);
    const nadim=gate(t,18.97,22.94)+gate(t,26.16,28.23);
    const ring=focus===7?t>=2.93&&t<5.24:t>=15.15&&t<16.02;
    const lift=focus===7?clamp((t-4.77)/1.13)-clamp((t-9.83)/1.07):
      clamp((t-15.8)/1.05)-clamp((t-28.05)/.98);
    const on=t<2.1?[0,7]:t<11.38?[7]:t<12.83?[7,0]:t<15.62?[0,2,3,6]:t<28.48?[0]:[0,7];
    const split=gate(t,15.10,29.52,.68);
    const mobile=clamp((t-15.72)/.99)-clamp((t-28.14)/.90);
    const abu=gate(t,16.86,18.79)+gate(t,23.24,26.01);
    return {focus,on,sara,nadim,ring,lift,split,mobile,abu,seconds:t-16.02,ended:t>=28.46};
  }
  function caption(t){
    const fri=choice==='friday';
    const lines=[
      [0,'مكتب أبو شقرا','مين بيردّ عالشركات، ومين بيتابع مع أبو شقرا؟',0],
      [2.67,'اتّصال من شركة','تليفون سارة عم يرنّ بمكتب الاستقبال.',7],
      [5.72,'سارة','أهلا، معك سارة. كيف فيّي ساعدك؟',7],
      [7.63,'الشركة','بدنا نصوّر إعلان بدبي، الخميس عالستّة.',7],
      [9.47,'سارة','براجعلك الموعد وبرجعلك.',7],
      [11.36,'من سارة لنديم','وصل طلب التصوير. نديم عم يراجع المواعيد مع الفريق.',0],
      [13.44,'الأكاديمية','في درس مباشر بنفس الوقت.',3],
      [15.06,'الخطّ الخاص','أبو شقرا عم يدقّ لنديم.',0],
      [16.85,'أبو شقرا','نديم، شو عندي الخميس؟',1],
      [18.9,'نديم','عندك درس عالستّة، وفي شركة طالبة تصوير بنفس الوقت.',0],
      [21.54,'نديم','منقترح الخميس أبكر، أو الجمعة الصبح؟',0],
      [23.19,'أبو شقرا',fri?'خلّي الدرس، واقترح الجمعة عالعشرة.':'خلّي الدرس، واقترح الخميس عالتلاتة.',1],
      [26.11,'نديم',fri?'حضّرت لسارة مسوّدة ردّ للجمعة عالعشرة.':'حضّرت لسارة مسوّدة ردّ للخميس عالتلاتة.',0],
      [28.85,'مكتب أبو شقرا','سارة بتحكي مع الشركات. نديم بيتابع معك.',0]
    ];
    return lines.filter(q=>q[0]<=t).pop();
  }
  function render(t) {
    const v=cameraPath(t),q=state(t);studio.draw(t,q,v,W/H);
    const map=ramp(v[3],15,22.5);
    ctx.save();ctx.drawImage(sky,0,0,W,H);
    const onSara=t>3.1&&t<12;
    bloom(782,342,814,515,'#114f7c',.68);
    bloom(782,342,836,580,'#654035',.78*gate(t,2.4,12.41,1.35));
    ctx.save();ctx.globalAlpha=.38+.62*map;
    for(let i=-13;i<=13;i++) {
      line([800+i*125-670,921],[800+i*125+530,198],'#448db827',1.2);
      line([800+i*125+670,921],[800+i*125-530,198],'#448db827',1.2);
    }
    ctx.restore();
    const offset=studio.composite(ctx,t,q);
    if(q.ring){
      const [phoneX,y]=point(q.focus,-.54,.95,.53),x=phoneX+offset;
      for(let n=0;n<3;n++){
        const a=(t*1.63+n/3)%1;
        ctx.save();ctx.globalAlpha=(1-a)*.91;ctx.lineWidth=4;ctx.strokeStyle=hex(q.focus);ctx.beginPath();ctx.ellipse(x,y,37+94*a,15+42*a,0,0,TAU);ctx.stroke();ctx.restore();
      }
    }
    if(t>=19.47&&t<25.86){
      ctx.save();ctx.globalAlpha=gate(t,19.47,25.86,.34);
      const conf=t<23.25,col=conf?'#ffbf6c':'#71f0d7';
      rect(1210,109,340,116,22,'#06172df5',col,2);
      text(conf?'درس وتصوير بنفس الساعة':'اقتراح أبو شقرا',1380,141,25,col,600);
      text(conf?'الخميس  ١٨:٠٠':choice==='friday'?'الجمعة  ١٠:٠٠':'الخميس  ١٥:٠٠',1380,187,34,'#f4fcff',700);
      ctx.restore();
    }
    // On-screen titles share the same composited canvas as the movie export.
    const vignette=ctx.createLinearGradient(0,0,0,132);
    vignette.addColorStop(0,'#030e20ef');vignette.addColorStop(1,'#030e2000');
    ctx.fillStyle=vignette;ctx.fillRect(0,0,W,132);
    studio.paintBrand(ctx);
    const sub=map>.68?'مكتب أبو شقرا':onSara?'07   /   سارة':q.split>.5?'أبو شقرا   /   نديم':'00   /   نديم';
    text(sub,800,47,28,onSara?'#ffcb7c':'#9af6f3',600);
    const bottom=ctx.createLinearGradient(0,710,0,H);
    bottom.addColorStop(0,'#020a1600');bottom.addColorStop(.51,'#020b1ce8');bottom.addColorStop(1,'#020a17ff');
    ctx.fillStyle=bottom;ctx.fillRect(0,710,W,H-710);
    studio.floor.directory(ctx,camera,t,q,map);
    const [start,who,say,id]=caption(t);
    if(!q.split||studio.caller.captions){
      text(who,800,788,28,hex(id),700);
      text(say,800,838,42,'#ffffff',600,'center','rtl',1490);
    }
    ctx.restore();
    return {who,say,start};
  }
  const resume=$('[data-action="play"]'),buttons=$('.akm-decide'),progress=$('input'),status=$('.akm-status');
  const valid=['tour','company','ask'];
  const startTime=()=>mode==='ask'?15.06:mode==='company'?2.7:0;
  function controls(){
    buttons.hidden=!waiting;
    resume.textContent=waiting?'كمّل عالجمعة':time>=32?'عيد العرض':playing?'وقّف شوي':'كمّل';
    for(const n of root.querySelectorAll('[data-mode]'))n.setAttribute('aria-pressed',String(n.dataset.mode===mode));
  }
  function frame(t) {
    time=Math.max(0,Math.min(32,t));const row=render(time);
    const label=row.who+' · '+row.say;
    if(status.textContent!==label)status.textContent=label;
    progress.value=String(time);
    root.querySelector('output').textContent='0:'+String(Math.floor(time)).padStart(2,'0')+' / 0:32';
  }
  function save() {
    window.openai?.setWidgetState?.({modelContent:null,privateContent:{mode,choice}})?.catch(()=>{});
  }
  function restore(v) {
    const a=v?.privateContent;
    if(a&&valid.includes(a.mode)&&(a.mode!==mode||a.choice!==choice)){
      waiting=false;
      choice=a.choice==='early'?'early':'friday';mode=a.mode;
      time=startTime();
    }
    controls();frame(time);
  }
  function loop(ms) {
    const dt=last?Math.min((ms-last)/1000,.1):0;last=ms;
    if(playing && !document.hidden){
      let n=time+dt;
      if(mode!=='tour'&&time<23.1&&n>=23.1){n=23.1;waiting=true;playing=false;controls()}
      if(n>=32){n=32;playing=false;}
      frame(n);if(!playing)controls();
    }
    requestAnimationFrame(loop);
  }
  function pick(which){
    choice=which;waiting=false;playing=true;frame(23.3);controls();save();
  }
  root.querySelectorAll('[data-choice]').forEach(e=>e.onclick=()=>pick(e.dataset.choice));
  root.querySelectorAll('[data-mode]').forEach(e=>e.onclick=()=>{
    mode=e.dataset.mode;waiting=false;playing=true;choice='friday';
    frame(startTime());controls();save();
  });
  resume.onclick=()=>{
    if(waiting)return pick('friday');
    if(time>=32)frame(startTime());
    playing=!playing;controls();
  };
  progress.oninput=()=>{waiting=false;playing=false;frame(Number(progress.value));controls()};
  if(film){root.makeFrame=frame;frame(0);return}
  studio.caller.bind(canvas,()=>{
    waiting=false;playing=true;frame(28.46);controls();
  },()=>frame(time));
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)playing=false;
  restore(window.openai?.widgetState);
  window.addEventListener('openai:set_globals',e=>{
    const g=e.detail?.globals,a=g?.widgetState?.privateContent;
    if(a&&(a.mode!==mode||a.choice!==choice))restore(g.widgetState);
  });
  new ResizeObserver(()=>{sc();frame(time)}).observe(canvas);
  requestAnimationFrame(loop);
}
