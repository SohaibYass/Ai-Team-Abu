// Coordinates are in metres. The corridor runs east-west at z=0.
function makeOfficeFloor({T,scene,group,add,box,ball,cyl,mat,slab,shade,canvasMap,leafPot,colors}){
  const width=4.8,depth=4.1,hall=2.6,mid=(depth+hall)/2,half=width/2;
  const order=[2,0,3,5,1,4,7,6];
  const titles=['نديم','الضرائب','السفر','لين، الأكاديميّة','العمولات','المحتوى','الشراكات','سارة، الاستقبال'];
  const names=['مكتب نديم','قسم الضرائب','مكتب السفر','أكاديميّة لين','التسويق بالعمولة','استوديو المحتوى','الشراكات','استقبال سارة'];
  const questions=['شو أهمّ شي عندي هالأسبوع؟','أيّ فواتير بعد ناقصها إيصال؟','شو لازم حضّر للسفرة الجايي؟','إمتى أقرب دورة تصوير؟','أيّ رابط جاب أكتر مبيعات؟','شو الفيديو الجاهز للنشر؟','مين ناطر جواب عَ عرض تعاون؟','مين اتّصل فينا اليوم؟'];
  const rooms=[],backs=[],entries=[],lamps=[],leaves=[];
  const structure=group(scene),hallway=group(structure);
  const wood=0xb47d56,walnut=0x613e33,brass=0xc19b68,frame=0x172b37,linen=0xe6d4ae;
  const glass=new T.MeshStandardMaterial({color:0x9acae0,transparent:true,opacity:.2,roughness:.2,depthWrite:false});
  const lit=mat(0xffdf9a,true);
  const wallColors=[0x23515a,0x844845,0x475078,0x335579,0x356454,0x404966,0x52654d,0x93553e];
  const rugColors=[0x387070,0xb06554,0x68688e,0x527398,0x568274,0x535f83,0x768759,0xaf7052];
  const accents=colors.map(n=>'#'+n.toString(16).padStart(6,'0'));
  function plane(p,x,y,z,w,h,texture,floor=false){
    const material=new T.MeshBasicMaterial({map:texture});
    const mesh=add(p,new T.PlaneGeometry(w,h),material,x,y,z);
    if(floor)mesh.rotation.x=-Math.PI/2;
    return mesh;
  }
  // Draw the oak grain and the dim edges once, instead of drawing hundreds of planks per frame.
  const parquet=canvasMap(768,656,(c,w,h)=>{
    let seed=123;
    const random=()=>((seed=seed*16807%2147483647)/2147483647);
    c.fillStyle='#77503e';c.fillRect(0,0,w,h);
    for(let j=0;j<21;j++)for(let k=-1;k<4;k++){
      const x=k*236+(j%3)*78,y=j*32;
      c.fillStyle='hsl('+(28+random()*5)+' 39% '+(54+random()*12)+'%)';
      c.fillRect(x,y,235,31);
      for(let b=0;b<11;b++){
        c.fillStyle=random()>.5?'#5c32211a':'#ffe3bd29';
        c.fillRect(x+random()*67,y+1+random()*29,24+random()*138,.5+random()*1.1);
      }
    }
    const g=c.createRadialGradient(w/2,h*.55,70,w/2,h*.55,490);
    g.addColorStop(0,'#ffecb939');g.addColorStop(.64,'#45291b13');g.addColorStop(1,'#231514ae');
    c.fillStyle=g;c.fillRect(0,0,w,h);
    const shadow=c.createLinearGradient(0,0,0,110);
    shadow.addColorStop(0,'#27170ec5');shadow.addColorStop(1,'#28191600');
    c.fillStyle=shadow;c.fillRect(0,0,w,110);
  });
  const avenue=canvasMap(1536,208,(c,w,h)=>{
    c.fillStyle='#75848b';c.fillRect(0,0,w,h);
    for(let i=0;i<24;i++)for(let j=0;j<3;j++){
      c.fillStyle=['#a4a8a2','#b1b1a6','#a5aba8','#afb1a7'][(i*7+j*j)%4];
      c.fillRect(i*64,j*69.34,63,68.4);
    }
    c.fillStyle='#254254';c.fillRect(0,80,w,75);
    for(const y of [83,150]){
      c.fillStyle='#c8ad79';c.fillRect(0,y,w,2);
    }
    for(let i=0;i<8;i++){
      const x=269+i*384;
      c.save();c.translate(x,117);c.rotate(Math.PI/4);
      c.lineWidth=2;c.strokeStyle='#e7c585';c.strokeRect(-11,-11,22,22);
      c.fillStyle='#c9ac71';c.fillRect(-6,-6,12,12);c.restore();
    }
    const g=c.createLinearGradient(0,0,0,h);
    for(const [k,v] of [[0,'#0d1b32b8'],[.22,'#1b324222'],[.66,'#fff4d716'],[1,'#49433e40']])g.addColorStop(k,v);
    c.fillStyle=g;c.fillRect(0,0,w,h);
  });
  const city=canvasMap(768,280,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'#28577d');g.addColorStop(.68,'#ed9377');g.addColorStop(1,'#ecb778');
    c.fillStyle=g;c.fillRect(0,0,w,h);
    for(let j=0;j<3;j++)for(let n=0;n<27;n++){
      const x=n*32-8*j,y=70+j*60+(.5+.5*Math.sin(n*12.57+n*.749+j*7.3))*75;
      c.fillStyle=['#7c7185','#344863','#172d48'][j];c.fillRect(x,y,36,260);
      for(let i=0;i<3;i++)for(let a=0;a<8;a++){
        if(Math.sin(x+i*15+a*5)>.15){
          c.fillStyle=j%2?'#facc8399':'#ffd89c77';c.fillRect(x+4+i*9,y+7+a*13,5,5);
        }
      }
    }
  });
  function windowBay(p,i){
    const x=i===0?-.44:0;
    const w=i===0?1.18:2.08;
    box(p,frame,x,1.52,-1.944,w+.14,1.41,.10);
    plane(p,x,1.52,-1.88,w,1.29,city);
    for(const f of [-1,1])box(p,frame,x+f*w/6,1.52,-1.862,.035,1.32,.047);
    box(p,frame,x,1.88,-1.858,w,.036,.047);
    box(p,wood,x,.82,-1.87,w+.2,.075,.22);
  }
  function wallPrint(p,i){
    const poster=canvasMap(512,320,(c,w,h)=>{
      c.fillStyle=i===3?'#1a3e45':'#132d42';c.fillRect(0,0,w,h);
      c.fillStyle=accents[i];c.fillRect(25,28,67,6);
      c.font='600 25px Segoe UI, sans-serif';c.fillStyle='#f7ebd8';
      c.fillText(['NADIM','FINANCE','TRAVEL','ACADEMY','GROWTH','STUDIO','PARTNERS','RECEPTION'][i],27,74);
      c.strokeStyle=accents[i];c.lineWidth=5;c.lineCap='round';c.lineJoin='round';
      if(i===3){
        c.beginPath();c.arc(130,192,71,0,Math.PI*2);c.stroke();
        for(let n=0;n<6;n++){
          const a=Math.PI*n/3;
          c.beginPath();c.moveTo(130+70*Math.cos(a),192+70*Math.sin(a));
          c.lineTo(130+34*Math.cos(a+1.5),192+34*Math.sin(a+1.5));c.stroke();
        }
        for(let n=0;n<4;n++)c.fillRect(255,132+n*35,180-(n%2)*52,5);
      }else if(i===5||i===6){
        for(let j=0;j<35;j++){
          const y=7+Math.abs(Math.cos(j*.5)*Math.sin(j*.14))*138;
          c.fillStyle=j%4?'#9ccde2':accents[i];c.fillRect(36+j*13,193-y/2,7,y);
        }
      }else{
        c.beginPath();
        for(let j=0;j<9;j++){
          const x=35+j*55,y=254-j*13+19*Math.sin(i+j*3);
          c.lineTo(x,y);c.fillStyle='#c2dae64a';c.fillRect(x-9,y,18,283-y);
        }
        c.stroke();
      }
    });
    box(p,brass,.05,1.55,-1.935,2.13,1.34,.08);
    plane(p,.05,1.55,-1.887,2.06,1.28,poster);
  }
  function pendant(p,x,z){
    cyl(p,frame,x,2.37,z,.012,.33);
    cyl(p,brass,x,2.18,z,.055,.12);
    cyl(p,frame,x,2.065,z,.23,.16,.098);
    cyl(p,lit,x,1.98,z,.217,.015);ball(p,lit,x,1.956,z,.072,.062,.072);
  }
  function furnishings(p,id){
    if(id===3){
      // The academy's graduation cap sits on the bookcase.
      const cap=group(p,1.12,1.76,-.77);cap.rotation.y=.35;
      cyl(cap,frame,0,.088,0,.21,.176);
      box(cap,0x162338,0,.19,0,.62,.042,.62);
      cyl(cap,brass,.26,.067,.25,.016,.29);
      cyl(cap,lit,.26,-.063,.25,.029,.085);
      box(p,walnut,-1.85,.56,-1.14,.7,1.1,.52);
      for(let j=0;j<4;j++)box(p,[0xab5740,linen,0x285783,brass][j],-1.85,1.15+j*.081,-1.14,.5,.078,.36);
    }else if(id===5){
      const lamp=group(p,-1.82,0,.61);lamp.rotation.y=.74;
      cyl(lamp,frame,0,.78,0,.023,1.56);
      for(let k=0;k<3;k++){
        const leg=group(lamp);leg.rotation.y=k*2.094;
        cyl(leg,frame,0,.17,.13,.024,.44).rotation.x=-.72;
      }
      const head=group(lamp,0,1.56,0);head.rotation.x=.16;
      cyl(head,frame,0,0,0,.37,.31,.16).rotation.x=-Math.PI/2;
      cyl(head,lit,0,0,.158,.345,.013).rotation.x=Math.PI/2;
    }else if(id===7||id===6){
      const chair=group(p,-1.78,.02,.8);chair.rotation.y=.96;
      const textile=id===7?0xc26946:0x326954;
      shade(chair,0,.007,0,1.14,1.2);
      for(const x of [-.28,.28])for(const z of [-.25,.25])cyl(chair,brass,x,.125,z,.041,.25);
      slab(chair,textile,0,.29,0,.84,.184,.78,.13);
      slab(chair,textile,0,.54,-.304,.84,.62,.185,.09);
      for(const x of [-.359,.359])slab(chair,textile,x,.43,0,.135,.32,.78,.06);
      ball(chair,linen,0,.546,-.137,.25,.166,.082);
    }else if(id===1){
      for(let a=0;a<3;a++){
        box(p,frame,1.856,.235+a*.435,-1.21,.704,.42,.55);
        box(p,0x879a9d,1.856,.235+a*.435,-.92,.649,.351,.027);
        box(p,walnut,1.856,.27+a*.435,-.89,.217,.033,.059);
      }
    }else if(id===2||id===4){
      leafPot(p,1.812,-1.11,1.51);
    }
  }
  function room(id,col,row){
    const x=(col-1.5)*width,z=row?mid:-mid;
    const p=rooms[id]=group(scene,x,0,z);
    plane(p,0,-.008,0,width,depth,parquet,true);
    const w=id===0||id===7?3.4:2.75;
    slab(p,rugColors[id],0,.003,.035,w,.016,2.35,.15);
    slab(p,mat(0xdac6a0,true),0,.014,.035,w-.145,.006,2.18,.13);
    slab(p,rugColors[id],0,.022,.035,w-.174,.009,2.15,.12);
    shade(p,0,.033,.08,w+.32,2.59,.78);
    shade(p,-.13,.036,.52,3,.99,.67);
    for(const s of [-1,1]){
      shade(p,1.32*s,.036,-.74,2.2,1.42,.82);
      shade(p,2.36*s,.006,0,.76,5.45,.64);
    }
    const back=backs[id]=group(p);
    box(back,wallColors[id],0,1.218,-2.05,width,2.45,.12);
    box(back,walnut,0,.129,-1.97,width,.25,.06);
    for(const sign of [-1,1]){
      const x=sign*1.84;
      box(back,walnut,x,1.23,-1.952,1.02,2.42,.09);
      for(let j=0;j<9;j++)box(back,j%3===0?0x92614c:wood,x+(j-4)*.115,1.24,-1.888,.075,2.4,.066);
      box(back,lit,x-sign*.49,1.28,-1.841,.018,2.14,.02);
      box(back,frame,sign*(half-.04),1.22,-1.72,.1,2.46,.65);
    }
    if([0,2,4,7].includes(id))windowBay(back,id);
    else wallPrint(back,id);
    box(back,frame,0,2.46,-2.04,width+.015,.1,.24);
    box(back,lit,0,2.363,-1.896,4.52,.026,.046);
    if(!row){
      pendant(back,id===0?-1.35:1.55,-.2);
      pendant(back,id===0?-1.76:1.96,-.24);
    }
    const border=entries[id]=group(p);
    const door=group(border,0,0,row?-1.99:1.99);
    for(const [a,b] of [[-2.37,.37],[1.56,2.37]]){
      const size=b-a,center=(a+b)/2;
      box(door,frame,center,.094,0,size,.19,.1);
      box(door,glass,center,.47,0,size,.58,.038);
      box(door,brass,center,.78,0,size,.044,.075);
      for(const end of [a,b])box(door,frame,end,.45,0,.055,.89,.08);
    }
    const opening=group(door,1.553,0,0);
    box(opening,glass,-.57,.411,0,1.14,.82,.043);
    for(const y of [.04,.797])box(opening,frame,-.57,y,0,1.16,.037,.067);
    box(opening,frame,-1.12,.42,0,.044,.82,.063);
    box(opening,brass,-1.022,.42,.064,.03,.24,.055);
    leaves[id]=opening;
    const light=lamps[id]=mat(colors[id],true).clone();
    box(door,light,.965,.017,0,1.17,.028,.09);
    furnishings(p,id);
  }
  order.forEach((id,n)=>room(id,n%4,n>=4));
  box(structure,0x102331,0,-.242,0,19.55,.43,11.06);
  box(structure,brass,0,-.35,0,19.57,.035,11.08);
  plane(hallway,0,.002,0,19.24,hall,avenue,true);
  for(const s of [-1,1]){
    box(hallway,frame,0,.013,s*.984,19.23,.021,.044);
    box(hallway,brass,0,.014,s*.90,19.23,.02,.018);
    box(structure,frame,0,s===1?.146:1.226,s*5.435,19.44,s===1?.32:2.48,.13);
    box(structure,wood,0,.323,s*5.435,19.44,.05,.16);
    for(let col=0;col<=4;col++){
      const x=(col-2)*width;
      box(structure,frame,x,.582,mid*s,.142,1.19,depth+.045);
      box(structure,wood,x,1.18,mid*s,.165,.058,depth+.05);
      box(structure,glass,x,1.545,mid*s,.052,.68,depth+.01);
      box(structure,frame,x,1.926,mid*s,.092,.057,depth+.04);
      for(const front of [-1,1])box(structure,frame,x,1,mid*s+front*2.02,.16,2,.12);
    }
    for(const x of [-9.17,9.17])leafPot(hallway,x,s*.53,1.25);
  }
  for(const x of [-4.78,0,4.78]){
    // Wood benches between doorways.
    const seat=group(hallway,x,0,-.65);
    shade(seat,0,.032,0,2.1,1.14,.84);
    for(const k of [-.54,.54])box(seat,frame,k,.14,0,.103,.28,.37);
    for(const z of [-.16,0,.16])box(seat,wood,0,.316,z,1.45,.09,.13);
    leafPot(hallway,x+.988,-.63,.88);
  }
  function home(){return [0,.8,-.17,22.9,0,.805]}
  function inside(id,t,inspect=false){
    const {x,z}=rooms[id].position;
    if(inspect)return [x,1.02,z+.08,4.54,.095+.056*Math.sin(.53*t),.46];
    if(id===7)return [x,1.074,z+.2,3.21,-.3+.067*Math.sin(t*.47),.148];
    if(id!==0&&id!==3)return [x-.16,1.17,z+.1,3.67,.16+.05*Math.sin(t*.52),.18];
    return [x,1.06,z+.195,3.54,-.073+.045*Math.sin(t*.55),.15];
  }
  function interpolate(a,b,k){
    const e=k*k*(3-2*k);
    const span=a[3]*Math.pow(b[3]/a[3],e);
    const f=Math.abs(a[3]-b[3])<.001?e:(a[3]-span)/(a[3]-b[3]);
    return a.map((v,i)=>i===3?span:v+(b[i]-v)*(i<3?f:e));
  }
  function prepare(t,state,span,eye){
    structure.visible=span>5.22;
    const close=1-T.MathUtils.smoothstep(span,5,14);
    const nearest=eye&&span<7?order.find(id=>{
      const {x,z}=rooms[id].position;
      return Math.abs(x-eye[0])<half&&Math.abs(z-eye[2])<mid;
    }):undefined;
    for(const id of order){
      const focus=(nearest??state.focus)===id,active=state.on.includes(id);
      rooms[id].visible=focus||span>5.22;
      const south=rooms[id].position.z>0;
      backs[id].visible=!south||focus&&close>.01;
      backs[id].scale.y=south?Math.max(.001,close):1;
      entries[id].visible=!focus||span>6.2;
      const angle=(south?1:-1)*(active?1.48:.59);
      leaves[id].rotation.y+=(angle-leaves[id].rotation.y)*.31;
      lamps[id].color.setHex(colors[id]).multiplyScalar(active?1.65+.24*Math.cos(t*6):.68);
    }
  }
  function project(p,x,y,z,camera){
    const v=new T.Vector3(x,y,z).applyMatrix4(p.matrixWorld).project(camera);
    return [(v.x+1)*800,(1-v.y)*450];
  }
  let hot=-1,selected=-1,latest,departure,progress=1,nav;
  const targets=[];
  function go(id){
    if(!latest)return;
    departure=latest.slice();selected=id;progress=0;hot=-1;
    if(nav)nav.hidden=id<0;
    for(const button of targets)button.hidden=true;
  }
  function travel(from,to,k){
    if(from[3]<7&&to[3]<7&&Math.hypot(from[0]-to[0],from[2]-to[2])>2){
      const through=home();
      through[0]=(from[0]+to[0])*.5;through[2]=(from[2]+to[2])*.5;
      through[3]=Math.min(22,Math.max(12,Math.hypot(from[0]-to[0],from[2]-to[2])*1.5));
      return k<.5?interpolate(from,through,k*2):interpolate(through,to,k*2-1);
    }
    return interpolate(from,to,k);
  }
  function bind(canvas){
    const wrap=canvas.parentElement;
    const style=document.createElement('style');
    style.textContent=`
      .call-frame .visit-room{position:absolute;background:transparent;color:transparent;border:none;border-radius:8px;
        min-height:0;cursor:pointer;padding:0;touch-action:manipulation}
      .call-frame .visit-room:focus-visible{outline:2px solid #fff}
      .room-nav{position:absolute;left:50%;bottom:3.3%;transform:translateX(-50%);direction:rtl;
        display:flex;align-items:center;gap:8px;white-space:nowrap;z-index:2}
      .room-nav[hidden],.visit-room[hidden]{display:none}
      .room-nav button{background:#071822ec;color:#ffeed5;padding:.45em 1em;
        border:1px solid #c9ab7f99;border-radius:30px;font:600 clamp(12px,1.3vw,19px) "Segoe UI",sans-serif;cursor:pointer}
      .room-nav button:hover,.room-nav button:focus-visible{border-color:white;color:white}
    `;
    document.head.append(style);
    for(const id of order){
      const b=document.createElement('button');
      b.className='visit-room';b.hidden=true;b.type='button';b.setAttribute('aria-label',names[id]);
      b.onpointerenter=b.onfocus=()=>{hot=id};
      b.onpointerleave=b.onblur=()=>{if(hot===id)hot=-1};
      b.onclick=()=>go(id);
      wrap.append(b);targets[id]=b;
    }
    nav=document.createElement('div');nav.className='room-nav';nav.hidden=true;
    for(const [name,step] of [['الغرفة السابقة',-1],['كلّ الغرف',0],['الغرفة الجايي',1]]){
      const b=document.createElement('button');b.type='button';b.textContent=name;
      b.onclick=()=>go(step?order[(order.indexOf(selected)+step+8)%8]:-1);nav.append(b);
    }
    wrap.append(nav);
    document.addEventListener('keydown',e=>{
      if(nav.hidden)return;
      if(e.key==='Escape')go(-1);
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
        e.preventDefault();go(order[(order.indexOf(selected)+(e.key==='ArrowRight'?1:7))%8]);
      }
    });
  }
  let callRoom,transit,entry;
  function flight(t,dt,state,zoom,idle){
    if(!idle){
      if(selected>=0||progress<1){
        departure=latest;selected=-1;progress=1;
      }
      if(nav)nav.hidden=true;
      for(const b of targets)if(!b.hidden)b.hidden=true;
      hot=-1;
      if(state.ended&&callRoom!=null)state.focus=callRoom;
      if(callRoom!=null&&callRoom!==state.focus){transit=0;entry=latest}
      callRoom=state.focus;
      const dest=inside(state.focus,t);
      if(entry&&!state.ended){
        transit=Math.min(1,transit+dt*1.33);
        latest=travel(entry,dest,transit);
        if(transit>=1)entry=null;
      }else latest=travel(departure||home(),dest,zoom);
      if(zoom>=1||state.ended)departure=null;
      return latest;
    }
    callRoom=entry=null;
    progress=Math.min(1,progress+dt*1.35);
    const dest=selected<0?home():inside(selected,t,true);
    if(selected>=0){state.focus=selected;state.on=[selected]}
    else if(hot>=0)state.on=[hot];
    if(progress>=1){departure=null;latest=dest}
    else latest=travel(departure,dest,progress);
    return latest;
  }
  function directions(c,camera,id,t){
    const p=rooms[id],x=p.position.x+.965,z=Math.sign(p.position.z)*1.31;
    const a=project(hallway,0,.03,.16,camera),b=project(hallway,x,.03,.16,camera),d=project(hallway,x,.03,z,camera);
    c.save();c.beginPath();c.moveTo(...a);c.lineTo(...b);c.lineTo(...d);
    c.strokeStyle=accents[id];c.shadowColor=accents[id];c.shadowBlur=10;c.lineWidth=4;c.lineCap='round';c.lineJoin='round';c.stroke();
    c.setLineDash([2,22]);c.lineDashOffset=-t*82;c.strokeStyle='#fff';c.lineWidth=3;c.stroke();c.restore();
  }
  function directory(c,camera,t,state,opacity,interactive=false){
    if(opacity<=0)return;
    c.save();c.globalAlpha=opacity;c.direction='rtl';c.textBaseline='middle';
    const route=interactive?hot:state.ring?state.focus:-1;
    if(route>=0)directions(c,camera,route,t);
    // The signs and native click targets follow each room's projected position.
    for(const id of order){
      const p=rooms[id], [x,y]=project(p,0,.06,1.54,camera);
      const b=targets[id],visible=interactive&&progress===1&&selected<0;
      if(b){
        if(b.hidden===visible)b.hidden=!visible;
        if(visible&&!b.style.width){
          const [a,d]=project(p,-2.31,p.position.z<0?2.36:.52,-2,camera);
          const [e,f]=project(p,2.31,0,1.99,camera);
          Object.assign(b.style,{left:a/16+'%',top:d/9+'%',width:(e-a)/16+'%',height:(f-d)/9+'%'});
        }
      }
      const active=state.on.includes(id),color=accents[id];
      if(active){
        c.beginPath();
        for(const [dx,dz] of [[-2.27,-1.89],[2.27,-1.89],[2.27,1.90],[-2.27,1.90]])c.lineTo(...project(p,dx,.05,dz,camera));
        c.closePath();c.strokeStyle=color;c.shadowBlur=14;c.shadowColor=color;c.lineWidth=3;c.stroke();c.shadowBlur=0;
      }
      c.font='600 25px "Segoe UI",Tahoma,sans-serif';
      const w=Math.max(155,c.measureText(titles[id]).width+88);
      c.fillStyle=active?'#fff5db':'#10202df7';c.shadowColor='#050e19a8';c.shadowBlur=8;c.shadowOffsetY=3;
      c.beginPath();c.roundRect(x-w/2,y-21,w,42,7);c.fill();c.shadowBlur=c.shadowOffsetY=0;
      c.fillStyle=active?'#0c2434':color;c.font='600 19px "Segoe UI",sans-serif';c.textAlign='center';
      c.fillText('0'+id,x-w/2+26,y);
      c.fillStyle=active?'#182d37':'#fff6df';c.font='600 25px "Segoe UI",Tahoma,sans-serif';
      c.fillText(titles[id],x+19,y);
      c.fillStyle=active?'#253442':color;c.fillRect(x-w/2+48,y-10,2,20);
    }
    c.restore();
  }
  return {rooms,names,questions,home,inside,prepare,bind,flight,travel,directory,
    get selected(){return selected},get hovered(){return hot}};
}
