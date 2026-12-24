function makeStudio(T, canvas) {
  const logo=new Image();
  logo.src='AKM_3_cream.png';
  const adventure=new Image();
  adventure.src='AbuShakra-Adventure.png';
  function paintBrand(c){
    c.save();
    c.imageSmoothingQuality='high';
    c.shadowColor='#010b1d';c.shadowBlur=6;
    if(logo.complete&&logo.naturalWidth)c.drawImage(logo,36,20,326,326*logo.naturalHeight/logo.naturalWidth);
    if(adventure.complete&&adventure.naturalWidth){
      // Screen the light lettering onto the scene while keeping the supplied PNG intact.
      c.shadowBlur=0;
      c.globalCompositeOperation='screen';
      c.filter='contrast(150%)';
      c.drawImage(adventure,1339,1,269,269*adventure.naturalHeight/adventure.naturalWidth);
    }
    c.restore();
  }
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.1,120);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  renderer.setClearColor(0,0);
  renderer.outputColorSpace=T.SRGBColorSpace;
  const V=T.Vector3, matCache=new Map(), units=new Map();
  const geom=(tag,f)=>{if(!units.has(tag))units.set(tag,f());return units.get(tag)};
  function mat(c,lit=false) {
    if(c.isMaterial)return c;
    const k=c+'|'+lit;
    if(!matCache.has(k))matCache.set(k,lit?new T.MeshBasicMaterial({color:c}):new T.MeshStandardMaterial({color:c,roughness:.65,metalness:.09}));
    return matCache.get(k);
  }
  function group(parent,x=0,y=0,z=0) { const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g; }
  function add(p,g,c,x=0,y=0,z=0) {const m=new T.Mesh(g,mat(c));p.add(m);m.position.set(x,y,z);return m;}
  function box(p,c,x,y,z,w,h,d) {const m=add(p,geom('cube',()=>new T.BoxGeometry()),c,x,y,z);m.scale.set(w,h,d);return m;}
  function cyl(p,c,x,y,z,r,h,rt=r) {return add(p,geom([r,h,rt].join(':'),()=>new T.CylinderGeometry(rt,r,h,48)),c,x,y,z);}
  function ball(p,c,x,y,z,w,h=w,d=w) {const m=add(p,geom('ball',()=>new T.SphereGeometry(1,20,16)),c,x,y,z);m.scale.set(w,h,d);return m;}
  function slab(p,c,x,y,z,w,h,d,r=.12) {
    const geo=geom('slab'+[w,h,d,r].join(':'),()=>{
      const a=w/2-r,b=d/2-r,shape=new T.Shape();
      shape.moveTo(-a,b+r);shape.lineTo(a,b+r);shape.quadraticCurveTo(a+r,b+r,a+r,b);
      shape.lineTo(a+r,-b);shape.quadraticCurveTo(a+r,-b-r,a,-b-r);shape.lineTo(-a,-b-r);shape.quadraticCurveTo(-a-r,-b-r,-a-r,-b);
      shape.lineTo(-a-r,b);shape.quadraticCurveTo(-a-r,b+r,-a,b+r);
      const u=Math.min(.013,h*.24);
      const geo=new T.ExtrudeGeometry(shape,{depth:h-u*2,bevelSegments:2,steps:1,bevelSize:u,bevelThickness:u,curveSegments:5});
      geo.center();geo.rotateX(-Math.PI/2);return geo;
    });
    return add(p,geo,c,x,y,z);
  }
  function canvasMap(w,h,draw) {
    const a=document.createElement('canvas');a.width=w;a.height=h;draw(a.getContext('2d'),w,h);
    const tex=new T.CanvasTexture(a);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex;
  }
  const alphaMap=canvasMap(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.4,'rgba(255,255,255,.55)');g.addColorStop(1,'rgba(255,255,255,0)');
    c.fillStyle=g;c.fillRect(0,0,128,128);
  });
  function shade(p,x,y,z,w,d,a=.56) {
    const o=add(p,geom('spot',()=>new T.PlaneGeometry(1,1)),new T.MeshBasicMaterial({map:alphaMap,color:0x071429,transparent:true,opacity:a,depthWrite:false}),x,y,z);
    o.rotation.x=-Math.PI/2;o.scale.set(w,d,1);
  }
  function halo(p,x,y,z,w,h,accent,a) {
    const s=new T.Sprite(new T.SpriteMaterial({map:alphaMap,color:accent,blending:T.AdditiveBlending,opacity:a,transparent:true,depthWrite:false}));
    s.position.set(x,y,z);s.scale.set(w,h,1);p.add(s);return s;
  }
  function ring(p,c,x,y,z,r,size) {
    const m=add(p,geom('r'+r+'-'+size,()=>new T.TorusGeometry(r,size,8,72)),mat(c,true),x,y,z);m.rotation.x=-Math.PI/2;return m;
  }
  scene.add(new T.HemisphereLight(0xfffbf4,0x737fa7,1.66));
  for(const [color,x,y,z,intensity] of [[0xffeee0,5,9,7,2.1],[0x8ddfff,-7,4,-7,2.4],[0xa8cfff,-7,4,2,.56]]) {
    const l=new T.DirectionalLight(color,intensity);l.position.set(x,y,z);scene.add(l);
  }
  const navy=0x10213a,ivory=0xe6edf2,gold=0xffb145,teal=0x3ceae8;
  const colors=[teal,0xff5569,0xb085ff,0x47caff,0x2ae0c0,0x5688ff,0xa7df63,gold];
  const floor=makeOfficeFloor({T,scene,group,add,box,ball,cyl,mat,slab,shade,canvasMap,leafPot,colors});
  const islands=floor.rooms,office=islands[0];
  const sara=makeActor(true,gold),nadim=makeActor(false,teal),leen=makeActor(true,colors[3],true);
  office.add(nadim.root);
  islands[7].add(sara.root);islands[3].add(leen.root);
  const departments=[];
  for(const id of [1,2,4,5,6]){
    const team=makeDepartment(id,colors[id]);
    departments[id]=team;
    team.scale.setScalar(1.11);team.position.y=.031;islands[id].add(team);
  }
  function leafPot(p,x,z,s) {
    const b=group(p,x,0,z);b.scale.setScalar(s);
    shade(b,0,.008,0,.69,.65);
    cyl(b,ivory,0,.15,0,.13,.30,.18);cyl(b,navy,0,.302,0,.154,.02);
    for(let i=0;i<15;i++){
      const a=i*2.39,y=.5+.09*Math.sin(i*12.23),r=.085+.042*Math.cos(i*1.56);
      const leaf=ball(b,[0x2f8063,0x4ab786,0x679c4b,0x98c868][i%4],Math.sin(a)*r,y,Math.cos(a)*r,.056,.17+.11*(i%3)*.65,.042);
      leaf.quaternion.setFromUnitVectors(new V(0,1,0),new V(Math.sin(a)*r,.19,Math.cos(a)*r).normalize());
    }
    return b;
  }
  function shelves(p,x,z,s,acc){
    const b=group(p,x,0,z);b.scale.setScalar(s);
    shade(b,0,.002,0,1.06,.65);box(b,0x694529,0,.9,-.17,.77,1.8,.045);
    for(const dir of [-1,1])box(b,0x945c35,.384*dir,.90,0,.05,1.8,.37);
    for(let row=0;row<5;row++){
      box(b,0xcca370,0,row*.44+.033,0,.8,.052,.39);
      if(row===4)break;
      for(let j=0;j<6;j++){
        const x=-.30+.108*j,h=.24+.11*(.5+.5*Math.sin(3.71*j+row*6.8));
        box(b,[0x23405c,acc,0xe7d8ba,0x2a8589,0xc96a49][(j+row*2)%5],x,.06+row*.44+h/2,.016,.093,h,.223);
        box(b,0xf6e1ba,x,.11+row*.44,.131,.057,.018,.012);
      }
    }
  }
  function display(p,x,y,z,angle,acc,w,h,frontOnly=false) {
    const a=group(p,x,y,z);a.rotation.y=angle;
    box(a,navy,0,0,0,w,h,.064);box(a,0x58718b,0,-.015,.031,w*.15,h*.68,.027);
    cyl(a,0x3e536b,0,-h*.35,0,.034,h*.7);
    cyl(a,navy,0,-h*.736,0,w*.2,.042);
    const tex=canvasMap(360,216,(c,W,H)=>{
      c.fillStyle='#061730';c.fillRect(0,0,W,H);c.fillStyle='#194060';c.fillRect(0,0,W,30);
      const color='#'+acc.toString(16).padStart(6,'0');
      c.fillStyle=color;c.fillRect(12,10,40,9);
      c.fillStyle='#c2dfeb';c.font='600 14px Segoe UI';c.fillText(frontOnly?'STUDIO     /     00':'OFFICE    /    07',76,21);
      for(let i=0;i<6;i++) {c.fillStyle=i===2?color:'#476688';c.fillRect(15,48+i*25,48+i%3*8,6)}
      for(let i=0;i<10;i++){c.fillStyle=i%2?'#427597':color;c.fillRect(101+i*23,188-(i%3*9+17),13,i%3*9+17)}
      c.strokeStyle=color;c.lineWidth=4;c.beginPath();for(let i=0;i<9;i++)c.lineTo(99+i*29,105+Math.cos(i*2.2)*16-i*6);c.stroke();
    });
    const screen=add(a,new T.PlaneGeometry(w*.945,h*.902),new T.MeshBasicMaterial({map:tex}),0,0,-.034);screen.rotation.y=Math.PI;
    if(!frontOnly){const sig=ring(a,acc,0,.026,.057,h*.075,.005);sig.rotation.x=0}
    return a;
  }
  function workstation(p,fem) {
    const a=fem?gold:teal;
    shade(p,0,.008,.28,2.9,1.6,.59);
    for(const x of [-1.04,1.04]){
      slab(p,0x26374c,x,.372,.648,.195,.70,.64,.04);
      slab(p,mat(a,true),x,.073,.648,.202,.03,.64,.03);
    }
    box(p,fem?0x925636:0x12354e,0,.464,.913,2.13,.495,.089);
    for(let i=0;i<17;i++)box(p,fem?0xb68051:0x215870,(i-8)*.119,.46,.962,.033,.46,.022);
    slab(p,fem?0xf2d6ae:0xd9e4ed,0,.717,.65,2.48,.085,.74,.075);
    slab(p,mat(a,true),0,.668,.65,2.445,.012,.718,.068);
    slab(p,navy,0,.777,.49,.66,.013,.21,.019);
    for(let j=0;j<4;j++)for(let k=0;k<11;k++)box(p,j===0?0x496884:0x8597ae,(k-5)*.056,.792,.426+j*.041,.043,.013,.027);
    ball(p,navy,.432,.792,.433,.056,.023,.084);
    if(fem) {
      display(p,.841,1.107,.774,-.43,a,.665,.427);
      shelves(p,1.124,-.787,.936,a);leafPot(p,-1.207,-.56,1.4);
      leafPot(p,-1.089,.841,.301);
    } else {
      const monitor=display(p,.785,1.088,.766,-.43,a,.735,.4);
      const plaque=canvasMap(768,320,(c,w,h)=>{
        c.fillStyle='#061d32';c.fillRect(0,0,w,h);
        c.lineWidth=5;c.strokeStyle='#4ae8e2';c.strokeRect(5,5,w-10,h-10);
        c.textAlign='center';c.fillStyle='#c9fffc';c.font='bold 142px Segoe UI, sans-serif';
        c.fillText('نديم',w/2,146);
        c.fillStyle='#89d6ef';c.font='600 64px Segoe UI, sans-serif';
        c.fillText('مكتب أبو شقرا',w/2,262);
      });
      add(monitor,new T.PlaneGeometry(.66,.275),new T.MeshBasicMaterial({map:plaque}),0,0,.065);
      shelves(p,-1.51,-.806,1.01,a);leafPot(p,1.67,-.64,1.55);
      leafPot(p,-1.65,.718,1.12);
      const wall=group(p,.687,1.416,-1.085);
      wall.rotation.y=-.12;
      for(let i=0;i<2;i++)display(wall,i*.82-.41,0,0,Math.PI+(i?-.14:.14),a,.791,.438,true);
      box(p,0x253d55,.64,.6,-1.037,1.66,1.08,.15);
      box(p,mat(teal,true),.64,1.094,-.95,1.5,.015,.05);
    }
    cyl(p,fem?0x926749:0x11375b,fem?.34:-.837,.863,.854,.061,.17);
    cyl(p,0x4a2d23,fem?.34:-.837,.953,.854,.052,.004);
  }
  workstation(office,false);workstation(islands[7],true);
  const caller=makePhoneView();
  workstation(islands[3],true);
  const lens=new T.OrthographicCamera(-1.18,1.18,.664,-.664,.1,15);
  function drawAcademy(c,t,age,talking){
    // Show Leen at her actual desk in room 03.
    const {x,z}=islands[3].position;
    lens.position.set(x-.65,1.65,z+5);lens.lookAt(x,1.135,z+.19);
    const lift=T.MathUtils.smoothstep(age,.3,1.2)*(1-T.MathUtils.smoothstep(age,10.4,11.5));
    leen.update(t,lift,talking?1:0,age<.55);
    floor.prepare(t,{focus:3,on:[3]},2.36);
    renderer.render(scene,lens);
    c.drawImage(renderer.domElement,0,0,480,270);
  }
  function view(x,y,z,span,yaw,pitch,aspect) {
    const b=span/2;
    camera.left=-b;camera.right=b;camera.top=b/aspect;camera.bottom=-b/aspect;
    const s=Math.cos(pitch);
    camera.position.set(x+52*Math.sin(yaw)*s,y+52*Math.sin(pitch),z+52*Math.cos(yaw)*s);
    camera.lookAt(x,y,z);camera.updateProjectionMatrix();camera.updateMatrixWorld();
  }
  function draw(t,state,v,aspect) {
    view(...v,aspect);
    floor.prepare(t,state,v[3],v);
    if(islands[3].visible)leen.update(t,state.focus===3?state.lift:0,state.leen||0,false);
    departments.forEach((team,id)=>team.userData.talk(t,state.focus===id?state.deskTalk||0:0));
    sara.update(t,state.focus===7?state.lift:0,state.sara,state.focus===7&&state.ring);
    nadim.update(t,state.focus===0?state.lift:0,state.nadim,state.focus===0&&state.ring);
    renderer.render(scene,camera);
  }
  const at=(p,x,y,z)=>new V(x,y,z).applyMatrix4(p.matrixWorld);
  function composite(c,t,state){
    const shift=(255-202*(state.consult||0))*(state.split||0);
    c.drawImage(renderer.domElement,shift,0,1600,900);
    caller.paint(c,t,state);
    return shift;
  }
  return {renderer,draw,camera,islands,colors,at,composite,paintBrand,drawAcademy,caller,floor};
}
