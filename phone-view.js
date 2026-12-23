// The photo stays intact. The call screen and the map use the same circular viewport.
function makePhoneView(){
  const photo=new Image();
  photo.src='Abu-Shakra-Contact.png';
  const left=148,top=95,width=326,height=650;
  const center=width/2,actionsY=537;
  const controls=[];
  let captions=true,full=false;
  const ready=img=>img.complete&&img.naturalWidth;
  function box(c,x,y,w,h,r,color){
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();
  }
  function disc(c,x,y,r,color){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
  }
  function stroke(c,color,lineWidth=1){
    c.strokeStyle=color;c.lineWidth=lineWidth;c.stroke();
  }
  function label(c,text,x,y,size,weight=500,color='#fff'){
    c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';c.direction='ltr';
    c.font=weight+' '+size+'px "Segoe UI", -apple-system, Arial, sans-serif';
    c.fillText(text,x,y);
  }
  function portrait(c,x,y,r){
    c.save();
    disc(c,x,y,r,'#33485e');c.clip();
    if(ready(photo)){
      const side=photo.naturalWidth*.82;
      c.drawImage(photo,photo.naturalWidth*.044,photo.naturalHeight*.091,side,side,x-r,y-r,2*r,2*r);
    }else label(c,'AS',x,y,r*.75);
    c.restore();
  }
  function overview(c,x,y,scale){
    c.save();c.translate(x,y);c.scale(scale,scale);
    c.imageSmoothingQuality='high';
    c.shadowBlur=22;c.shadowColor='#36aaffab';
    disc(c,0,-80,73,'#88daff');c.shadowBlur=0;
    disc(c,0,-80,70,'#07162b');portrait(c,0,-80,66);
    c.restore();
  }
  function systemBar(c,t,active){
    const now=new Date();
    label(c,(now.getHours()%12||12)+':'+String(now.getMinutes()).padStart(2,'0'),60,36,14,650);
    box(c,111,22,104,28,14,'#030304');
    disc(c,128,36,3.3,'#ff9944');
    for(let i=0;i<6;i++){
      const h=active?4+11*Math.abs(Math.sin(t*9+i)):3+(i%3)*1.7;
      box(c,177+i*4,36-h/2,2.4,h,1.2,'#58e988');
    }
    for(let i=0;i<4;i++)box(c,232+i*4,41-2.7*(i+1),3,2.7*(i+1),.8,'#fff');
    for(let i=0;i<3;i++){
      c.beginPath();c.arc(258,41,2+i*3.5,Math.PI*1.25,Math.PI*1.75);stroke(c,'white',2.2);
    }
    c.beginPath();c.roundRect(270,31,20,10,3);stroke(c,'#ffffffaa',1);
    box(c,272,33,15,6,1.3,'#fff');box(c,291,34,1.7,4,1,'#ffffffab');
  }
  function actionIcons(c){
    c.save();c.translate(center,actionsY);
    c.lineJoin=c.lineCap='round';
    disc(c,-92,0,31,captions?'#ffffffed':'#ffffff32');
    const ink=captions?'#21212a':'#fff';
    c.beginPath();c.roundRect(-106,-10,28,20,4);stroke(c,ink,2.4);
    for(const [x,y,w] of [[-101,-3,6],[-91,-3,8],[-101,3,11],[-86,3,3]]){
      c.beginPath();c.moveTo(x,y);c.lineTo(x+w,y);stroke(c,ink,2.4);
    }
    disc(c,92,0,31,'#ffffff32');
    for(const x of [-1,1])for(const y of [-1,1]){
      c.save();c.translate(92,0);c.scale(x,y);c.beginPath();
      const corner=full?4:11;
      c.moveTo(full?11:4,corner);c.lineTo(corner,corner);c.lineTo(corner,full?11:4);
      stroke(c,'#fff',2.7);c.restore();
    }
    c.shadowColor='#ff282550';c.shadowBlur=13;disc(c,0,0,41,'#ff3632');c.shadowBlur=0;
    c.fillStyle='#fff';c.beginPath();
    c.moveTo(-22,5);c.bezierCurveTo(-22,-13,22,-13,22,5);
    c.quadraticCurveTo(22,9,18,9);c.lineTo(12,7);c.quadraticCurveTo(10,6,10,2);
    c.bezierCurveTo(10,-2,-10,-2,-10,2);c.quadraticCurveTo(-10,6,-12,7);
    c.lineTo(-18,9);c.quadraticCurveTo(-22,9,-22,5);c.fill();
    c.restore();
  }
  function phone(c,t,state){
    c.save();c.translate(left,top);c.imageSmoothingQuality='high';
    c.shadowColor='#000b';c.shadowBlur=34;c.shadowOffsetY=14;
    box(c,0,0,width,height,54,'#11141a');c.shadowBlur=c.shadowOffsetY=0;
    const edge=c.createLinearGradient(0,0,width,height);
    ['#f9f8f2','#6e6f73','#ebebef','#50545a','#eeeae6','#777a80'].forEach((col,i)=>edge.addColorStop(i/5,col));
    for(const [x,y,h] of [[-3,124,27],[-3,173,47],[-3,231,47],[width-2,191,79]])box(c,x,y,5,h,2,edge);
    box(c,0,0,width,height,54,edge);box(c,3,3,width-6,height-6,51,'#050608');
    box(c,10,10,width-20,height-20,44,'#212733');c.clip();
    const wallpaper=c.createLinearGradient(44,0,257,height);
    wallpaper.addColorStop(0,'#616674');wallpaper.addColorStop(.38,'#303a4d');
    wallpaper.addColorStop(.67,'#342631');wallpaper.addColorStop(1,'#10151f');
    c.fillStyle=wallpaper;c.fillRect(0,0,width,height);
    const glow=c.createRadialGradient(49,335,0,49,335,285);
    glow.addColorStop(0,'#cf806589');glow.addColorStop(1,'#c6644900');
    c.fillStyle=glow;c.fillRect(0,0,width,height);
    const active=state.abu>.1;
    systemBar(c,t,active);
    label(c,'Abu Shakra',center,102,36,600);
    const secs=Math.max(0,Math.floor(state.seconds||0));
    const timer=[Math.floor(secs/60),secs%60].map(n=>String(n).padStart(2,'0')).join(':');
    label(c,state.ring?'Calling…':state.ended?'Call Ended':timer,center,143,21,500,'#f1f3f5de');
    const y=292,r=105;
    if(active||state.ring){
      for(let j=0;j<2;j++){
        const k=(t*.9+j*.5)%1;
        c.beginPath();c.arc(center,y,r+3+32*k,0,Math.PI*2);
        stroke(c,'rgba(151,255,224,'+(.82*(1-k))+')',2);
      }
    }
    disc(c,center,y,r+2,active?'#97ffe0':'#ffffff91');portrait(c,center,y,r);
    for(let j=-12;j<=12;j++){
      const h=active?5+(40-Math.abs(j)*2.8)*Math.abs(Math.sin(t*9+.27*j)*Math.cos(.72*j+t*3)):3.4;
      box(c,center+j*6.4-1.7,450-h/2,3.4,h,1.7,active?'#94ffdf':'#ffffff70');
    }
    actionIcons(c);
    box(c,103,620,120,4.7,2.35,'#fffffff2');c.restore();
  }
  function paint(c,t,state){
    const split=state.split||0;
    const hide=split<.99||!!state.ended;
    for(const el of controls)if(el.hidden!==hide)el.hidden=hide;
    if(hide&&full&&document.fullscreenElement){
      full=false;
      document.exitFullscreen().catch(()=>{});
    }
    if(split<=0)return;
    c.save();
    c.globalAlpha=split;
    const edge=575-115*(state.consult||0);
    const fade=c.createLinearGradient(edge,0,edge+185,0);
    fade.addColorStop(0,'#06162b');fade.addColorStop(.24,'#06162bdc');fade.addColorStop(1,'#06162b00');
    c.fillStyle=fade;c.fillRect(0,0,edge+185,900);
    const glow=c.createRadialGradient(315,390,80,315,390,430);
    glow.addColorStop(0,'#296c93b0');glow.addColorStop(1,'#21537b00');
    c.fillStyle=glow;c.fillRect(0,0,750,900);
    c.translate(-520*(1-split),0);
    phone(c,t,state);
    c.restore();
  }
  // Transparent native buttons keep pointer and keyboard hit targets aligned with the canvas.
  function bind(canvas,hangup,refresh=()=>{}){
    const frame=canvas.parentElement;
    const style=document.createElement('style');
    style.textContent=`
      .call-frame{position:relative;width:100%;aspect-ratio:16/9}
      .call-viewer:fullscreen{display:grid;place-items:center;background:#020914}
      .call-viewer:fullscreen .call-frame{width:min(100vw,177.77778vh)}
      .call-viewer .call-action{position:absolute;transform:translate(-50%,-50%);aspect-ratio:1;min-height:0;
        background:transparent;border:0;border-radius:50%;padding:0;cursor:pointer;touch-action:manipulation}
      .call-viewer .call-action:hover{background:#ffffff24}
      .call-viewer .call-action:focus-visible{outline:3px solid #fff;outline-offset:3px}
      .call-viewer .call-action[hidden]{display:none}
    `;
    document.head.append(style);
    function button(name,offset,size,action){
      const el=document.createElement('button');
      el.type='button';el.hidden=true;el.className='call-action';el.title=name;el.setAttribute('aria-label',name);
      Object.assign(el.style,{left:(left+center+offset)/16+'%',top:(top+actionsY)/9+'%',width:size/16+'%'});
      el.onclick=action;frame.append(el);controls.push(el);
      return el;
    }
    const cc=button('فرجي أو خبّي نصّ الحكي',-92,62,()=>{
      captions=!captions;cc.setAttribute('aria-pressed',String(captions));refresh();
    });
    cc.setAttribute('aria-pressed','true');
    button('سكّر المكالمة',0,82,hangup);
    button('كبّر أو صغّر الشاشة',92,62,async()=>{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await frame.parentElement.requestFullscreen();
    });
    document.addEventListener('fullscreenchange',()=>{full=document.fullscreenElement===frame.parentElement;refresh()});
  }
  return {overview,paint,bind,get captions(){return captions}};
}
