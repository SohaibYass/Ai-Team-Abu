function makeDepartment(id, accent) {
  const T=THREE, room=new T.Group(), V=T.Vector3, pi=Math.PI;
  const ink=0x172b46, slate=0x35516b, ivory=0xfff6df, oak=0xb8784a, brass=0xf5b643, mint=0x51e9cf;
  const skin=[0,0xcc855d,0xf1ad81,0xa56446,0xffcb9c,0xc17a53,0xefaf7d][id];
  const hair=[0,0x362327,0x4a2d24,0x231821,0x673323,0x231c23,0x352231][id];
  const mats=new Map(), ball=new T.SphereGeometry(1,14,10), block=new T.BoxGeometry(), rod=new T.CylinderGeometry(1,1,1,12);
  function group(x,y,z,parent=room) {
    const g=new T.Group(); g.position.set(x,y,z); parent.add(g); return g;
  }
  function obj(geo,c,x,y,z,p=room) {
    if(!mats.has(c)) mats.set(c,new T.MeshStandardMaterial({color:c,roughness:.6,metalness:c===brass ? .4 : .03,emissive:c===accent||c===mint?c:0,emissiveIntensity:.23}));
    const o=new T.Mesh(geo,mats.get(c)); o.position.set(x,y,z); p.add(o); return o;
  }
  function box(c,x,y,z,w,h,d,p) {
    const o=obj(block,c,x,y,z,p); o.scale.set(w,h,d); return o;
  }
  function oval(c,x,y,z,w,h,d,p) {
    const o=obj(ball,c,x,y,z,p); o.scale.set(w,h,d); return o;
  }
  function bar(c,r,a,b,p) {
    const u=new V(...a), v=new V(...b), mid=u.clone().lerp(v,.5), o=obj(rod,c,...mid.toArray(),p);
    o.scale.set(r,u.distanceTo(v),r); o.quaternion.setFromUnitVectors(new V(0,1,0),v.sub(u).normalize()); return o;
  }
  function slab(c,x,y,z,w,h,d,p,r=.025) {
    const a=w/2,b=h/2,s=new T.Shape();
    s.moveTo(r-a,-b); s.lineTo(a-r,-b); s.quadraticCurveTo(a,-b,a,r-b);
    s.lineTo(a,b-r);s.quadraticCurveTo(a,b,a-r,b);s.lineTo(r-a,b);
    s.quadraticCurveTo(-a,b,-a,b-r);s.lineTo(-a,r-b);s.quadraticCurveTo(-a,-b,r-a,-b);
    const geo=new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:false,curveSegments:4});
    return obj(geo.translate(0,0,-d/2),c,x,y,z,p);
  }
  function symbol(c,xy,z,p) {
    const shape=new T.Shape(xy.map(v=>new T.Vector2(...v)));
    return obj(new T.ExtrudeGeometry(shape,{depth:.025,bevelEnabled:false}),c,0,0,z,p);
  }
  function hoop(c,x,y,z,r,t,p) {
    return obj(new T.TorusGeometry(r,t,8,36),c,x,y,z,p);
  }
  // Open-backed shelf, colour-coded files and a potted plant.
  const shelf=group(-1.16,0,-.55); shelf.rotation.y=.27;
  for(const a of [-1,1]) box(oak,a*.285,.74,0,.045,1.48,.33,shelf);
  for(let i=0;i<5;i++) box(oak,0,.055+i*.35,0,.54,.04,.32,shelf);
  for(let i=0;i<4;i++) for(let k=0;k<4;k++){
    const h=.205+.026*((i+k+id)%4);
    box([ivory,slate,accent,brass,ink][(i+2*k+id)%5],-.178+k*.115,.075+i*.35+h/2,.01,.101,h,.246,shelf);
  }
  const pot=group(-1.16,0,.346);
  bar(ivory,.164,[0,.018,0],[0,.32,0],pot);bar(brass,.17,[0,.29,0],[0,.325,0],pot);
  for(let i=0;i<9;i++){
    const a=2.4*i,d=.038+.012*i;
    const leaf=oval([0x178377,0x49b867,0x87ce53][i%3],d*Math.cos(a),.62-.021*i,d*Math.sin(a),.075,.284,.052,pot);
    leaf.rotation.set(0,-a,-.16-i*.089,'YXZ');
  }
  // Chair and seated colleague. The screen sits off-axis to show the face.
  const desk=group(-.255,0,0);
  for(const a of [-1,1]) {
    box(slate,a*.55,.333,.425,.065,.663,.423,desk);
    box(ink,a*.55,.036,.425,.117,.072,.583,desk);
  }
  box(oak,0,.654,.418,1.34,.056,.644,desk);
  box(ivory,0,.702,.418,1.37,.054,.662,desk);
  box(accent,0,.6,.639,1.03,.095,.045,desk);
  box(ink,-.123,.748,.336,.461,.031,.169,desk);
  for(let i=0;i<3;i++) box(slate,-.128,.769,.29+i*.043,.406,.01,.021,desk);
  const screen=group(.319,.73,.507,desk);screen.rotation.y=.36;
  box(slate,0,.023,0,.274,.035,.152,screen);
  box(ink,0,.143,0,.061,.259,.062,screen);
  slab(ink,0,.333,0,.643,.391,.059,screen);
  box(mint,0,.333,-.033,.588,.33,.008,screen);
  box(accent,0,.333,.034,.092,.032,.01,screen);
  bar(ivory,.069,[-.54,.73,.531],[-.54,.91,.531],desk);
  bar(accent,.066,[-.54,.907,.531],[-.54,.915,.531],desk);
  const worker=group(-.135,0,-.214,desk);worker.rotation.y=.183;
  oval(slate,0,.842,-.167,.305,.44,.087,worker);
  box(ink,0,.434,0,.45,.115,.39,worker);
  bar(ink,.052,[0,.044,0],[0,.43,0],worker);oval(ink,0,.048,0,.273,.047,.246,worker);
  for(const a of [-1,1]){
    bar(ink,.09,[a*.103,.52,.014],[a*.103,.466,.32],worker);
    bar(ink,.074,[a*.103,.466,.32],[a*.112,.104,.39],worker);
    oval(slate,a*.112,.079,.432,.084,.063,.133,worker);
  }
  const shirt=id%2?accent:slate;
  oval(shirt,0,.814,0,.249,.372,.162,worker);
  oval(ivory,0,1.071,.079,.104,.11,.061,worker);
  for(const a of [-1,1]){
    bar(shirt,.078,[a*.16,1.011,.036],[a*.27,.816,.224],worker);
    bar(shirt,.065,[a*.27,.816,.224],[a*.154,.803,.439],worker);
    oval(skin,a*.144,.802,.488,.068,.049,.089,worker);
  }
  const face=group(0,1.321,.041,worker);face.rotation.set(.122,.196,0);
  if(!(id%2)) oval(hair,0,0,-.101,.218,.26,.17,face);
  if(id===2||id===6) oval(hair,0,.217,-.13,.14,.133,.132,face);
  oval(skin,0,0,0,.205,.239,.2,face);
  oval(hair,0,.133,-.049,.229,.153,.211,face);
  oval(hair,-.071,.155,.109,.147,.068,.096,face).rotation.z=.28;
  for(const a of [-1,1]){
    oval(skin,a*.199,-.011,0,.038,.06,.044,face);
    oval(ink,a*.077,0,.187,.017,.024,.012,face);
    if(id===1||id===3) hoop(ink,a*.074,0,.193,.057,.009,face);
  }
  const mouth=oval(0x9d4541,0,-.09,.184,.036,.01,.01,face);
  const mic=group(0,0,0,face);
  for(const a of [-1,1])oval(ink,a*.22,0,0,.039,.079,.075,mic);
  bar(ink,.009,[.23,0,.042],[.132,-.103,.216],mic);
  oval(ink,.117,-.101,.216,.034,.02,.018,mic);
  room.userData.talk=(t,k)=>{
    face.rotation.x=.122+k*(-.093+.044*Math.sin(t*5));
    face.rotation.y=.196+k*(-.21+.055*Math.sin(t*2.7));
    mouth.scale.y=.01+k*.016*Math.pow(Math.sin(t*14.5),2);
  };
  // A different physical prop occupies each department's right-hand bay.
  const bay=group(.958,0,-.421);bay.rotation.y=-.192;
  box(slate,0,.348,0,.867,.696,.59,bay);
  box(ivory,0,.706,0,.935,.054,.641,bay);
  for(let y of [.205,.507]){
    box(oak,0,y,.307,.805,.275,.04,bay);
    box(brass,0,y+.031,.342,.185,.021,.037,bay);
  }
  if(id===1){
    const calc=group(0,1.267,0,bay);calc.rotation.x=-.26;
    slab(ink,0,0,0,.792,1.071,.142,calc,.081);
    slab(0xbde9ca,0,.303,.076,.658,.245,.019,calc);
    for(let i=0;i<5;i++) box(slate,.229-.087*i,.299,.09,.045,.112,.017,calc);
    for(let i=0;i<4;i++)for(let j=0;j<4;j++) slab(i===3?accent:j===0?brass:ivory,(i-1.5)*.167,.062-j*.146,.096,.136,.112,.061,calc);
    for(let i=0;i<4;i++)box(i%2?accent:ivory,1.017,.055+.092*i,.428,.604,.09,.382).rotation.y=i*.154;
  } else if(id===2){
    const globe=group(0,1.253,.04,bay);globe.rotation.z=-.277;
    oval(0x027bd6,0,0,0,.44,.44,.44,globe);
    hoop(brass,0,0,0,.473,.021,globe);
    for(let i=-1;i<=1;i++)hoop(0x8ddafd,0,.213*i,0,i ? .386 : .447,.006,globe).rotation.x=pi/2;
    for(const [x,y,a,b] of [[-.17,.177,.155,.142],[-.094,-.08,.078,.164],[.167,.11,.144,.085],[.11,-.028,.092,.115],[.254,-.162,.078,.049]]){
      const z=Math.sqrt(.436**2-x*x-y*y),o=oval(0x74c751,x,y,z,a,b,.027,globe);
      o.quaternion.setFromUnitVectors(new V(0,0,1),new V(x,y,z).normalize());
    }
    const bag=group(.971,.363,.523);bag.rotation.y=-.3;
    slab(accent,0,0,0,.49,.609,.286,bag,.079);
    for(let x of [-.118,0,.118])box(ivory,x,0,.142,.019,.479,.022,bag);
    for(let a of [-1,1]){
      box(slate,.092*a,.424,0,.021,.281,.024,bag);
      oval(ink,.156*a,-.312,0,.049,.05,.06,bag);
    }
    box(ink,0,.553,0,.24,.048,.045,bag);
    const plane=group(.459,1.682,-.219);plane.rotation.z=.401;
    symbol(ivory,[[-.38,0],[-.268,.038],[-.198,.164],[-.131,.166],[-.14,.033],[.04,.04],[.176,.224],[.226,.229],[.138,.039],[.299,.03],[.369,0],[.27,-.052],[-.19,-.043]],0,plane);
  } else if(id===3){
    for(let i=0;i<4;i++)box([ink,accent,brass,ivory][i],0,.793+i*.129,0,.738,.12,.46,bay).rotation.y=i*.128;
    const cap=group(0,1.389,0,bay);cap.rotation.z=.106;
    bar(ink,.297,[0,-.108,0],[0,.171,0],cap);
    box(ink,0,.163,0,.835,.082,.835,cap).rotation.y=.49;
    bar(brass,.018,[0,.214,0],[.381,.214,.199],cap);
    bar(brass,.018,[.381,.214,.199],[.381,-.154,.199],cap);
    oval(brass,.381,-.173,.199,.052,.082,.052,cap);
    const scroll=group(.966,.132,.543);scroll.rotation.y=.39;
    bar(ivory,.117,[-.398,0,0],[.398,0,0],scroll);bar(accent,.127,[-.073,0,0],[.073,0,0],scroll);
  } else if(id===4){
    for(let i=0;i<3;i++){
      const h=.24+.223*i;
      box([ivory,accent,mint][i],-.308+i*.304,.743+h/2,0,.231,h,.226,bay);
    }
    const pts=[[-.449,1.188,.141],[-.115,1.545,.141],[.047,1.44,.141],[.41,1.886,.141]];
    for(let i=1;i<4;i++)bar(brass,.038,pts[i-1],pts[i],bay);
    symbol(brass,[[.217,1.88],[.46,1.94],[.43,1.706]],.126,bay);
    for(let i of [-1,1]){
      const link=hoop(i===1?accent:brass,.965+.13*i,.319+.086*i,.558,.196,.054);
      link.rotation.set(i*.27,i*.47,.52);link.scale.x=1.28;
    }
  } else if(id===5){
    const play=group(0,1.399,0,bay);
    slab(0xfa203d,0,0,0,.978,.675,.132,play,.139);
    symbol(0xffffff,[[-.104,-.185],[.199,0],[-.104,.185]],.068,play);
    bar(ink,.061,[0,.743,0],[0,1.37,0],bay);
    const cam=group(.965,.786,.489);cam.rotation.y=-.4;
    for(let i=0;i<3;i++)bar(ink,.03,[0,0,0],[.37*Math.sin(i*2.094),-.769,.37*Math.cos(i*2.094)],cam);
    slab(slate,0,.15,0,.478,.302,.232,cam,.052);
    box(ink,0,.31,0,.193,.094,.141,cam);
    bar(ink,.134,[0,.15,.087],[0,.15,.311],cam);bar(mint,.085,[0,.15,.31],[0,.15,.326],cam);
    oval(accent,.179,.235,.12,.026,.026,.026,cam);
  } else {
    const contract=group(0,1.283,0,bay);contract.rotation.x=-.22;
    slab(ivory,0,0,0,.759,1.073,.089,contract);
    box(ink,-.095,.346,.05,.387,.072,.019,contract);
    for(let i=0;i<5;i++)box(slate,0,.19-i*.09,.05,.574,.022,.021,contract);
    oval(brass,.155,-.322,.063,.113,.113,.021,contract);
    bar(accent,.031,[-.267,-.316,.088],[-.197,-.389,.088],contract);
    bar(accent,.031,[-.197,-.389,.088],[-.039,-.227,.088],contract);
    const brief=group(.973,.302,.504);brief.rotation.y=-.218;
    slab(ink,0,0,0,.802,.581,.253,brief,.051);
    slab(oak,0,.119,.122,.786,.31,.06,brief,.047);
    for(let a of [-1,1]){
      box(brass,a*.224,-.025,.165,.099,.136,.052,brief);
      box(ink,a*.131,.35,0,.043,.15,.064,brief);
    }
    box(brass,0,.416,0,.302,.051,.07,brief);
  }
  return room;
}
