function makeActor(female, accent, academy=false) {
  const T=THREE, F=female, root=new T.Group(), V=(...p)=>new T.Vector3(...p);
  const skin=academy?0xd89a73:F?0xf3b591:0xd89a73, hair=academy?0x171628:F?0x352030:0x262537, sheen=academy?0x333353:F?0x553040:0x39394c;
  const coat=academy?0x3945a0:F?0x17475a:0x142946, lap=academy?0x7388e4:F?0x236078:0x224064, ivory=0xffecd4;
  const gold=0xf5b64c, black=0x101b2c, white=0xfff9f1, chair=0x1e2b42;
  const sphere=new T.SphereGeometry(1,20,14), cube=new T.BoxGeometry(1,1,1), mats=new Map();
  function add(p,o,x=0,y=0,z=0){p.add(o);o.position.set(x,y,z);return o}
  const group=(p,...xyz)=>add(p,new T.Group(),...xyz);
  function obj(p,g,c,x,y,z){
    if(!mats.has(c)) mats.set(c,new T.MeshStandardMaterial({color:c,roughness:c===gold?.28:.64,metalness:c===gold?.45:0}));
    return add(p,new T.Mesh(g,mats.get(c)),x,y,z);
  }
  function ell(p,c,x,y,z,a,b,d){const o=obj(p,sphere,c,x,y,z);o.scale.set(a,b,d);return o}
  function box(p,c,x,y,z,a,b,d){const o=obj(p,cube,c,x,y,z);o.scale.set(a,b,d);return o}
  function cyl(p,c,x,y,z,r,h,b=r){return obj(p,new T.CylinderGeometry(r,b,h,24),c,x,y,z)}
  function shape(p,c,rows){
    const geo=new T.LatheGeometry(rows.map(([y,w])=>new T.Vector2(w,y)),36);
    const a=geo.attributes.position;
    for(let i=0;i<a.count;i++){const [,w,d,z=0]=rows[i%rows.length];a.setZ(i,a.getZ(i)*d/(w||1)+z)}
    geo.computeVertexNormals();
    const n=geo.attributes.normal;
    for(let i=0;i<rows.length;i++){
      const j=i+36*rows.length, avg=V().fromBufferAttribute(n,i).add(V().fromBufferAttribute(n,j)).normalize();
      n.setXYZ(i,avg.x,avg.y,avg.z);n.setXYZ(j,avg.x,avg.y,avg.z);
    }
    return obj(p,geo,c,0,0,0);
  }
  function arc(p,c,r,...pts){
    const curve=new T.CatmullRomCurve3(pts.map(a=>V(...a)));
    return obj(p,new T.TubeGeometry(curve,Math.max(8,pts.length*3),r,7,false),c,0,0,0);
  }
  function panel(p,c,...pts){
    const g=new T.BufferGeometry().setFromPoints(pts.map(a=>V(...a)));
    g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();
    const m=obj(p,g,c,0,0,0);m.material.side=T.DoubleSide;return m;
  }
  // Ergonomic chair and seated lower body.
  cyl(root,black,0,.26,0,.045,.36);
  for(let i=0;i<5;i++){
    const leg=group(root);leg.rotation.y=i*Math.PI*.4;
    ell(leg,chair,0,.095,.15,.035,.025,.18).rotation.x=.15;
    cyl(leg,black,0,.045,.29,.042,.044).rotation.z=Math.PI/2;
  }
  ell(root,chair,0,.427,0,.318,.074,.29);
  ell(root,black,0,.81,-.238,.305,.436,.075).rotation.x=-.14;
  ell(root,chair,0,.85,-.198,.287,.396,.059).rotation.x=-.14;
  ell(root,black,0,.541,0,.227,.128,.203);
  for(const s of [-1,1]){
    ell(root,black,s*.113,.538,.225,.103,.096,.292);
    ell(root,black,s*.12,.308,.426,.076,.26,.081).rotation.x=.15;
    ell(root,ivory,s*.12,.055,.487,.087,.038,.15);
    ell(root,F?coat:lap,s*.12,.093,.473,.084,.063,.15);
  }
  shape(root,coat,[[.54,.199,.152],[.72,.171,.144],[.92,.201,.166],[1.018,.219,.136],[1.07,.146,.1],[1.092,.075,.078],[1.094,0,0]]);
  cyl(root,skin,0,1.121,.019,.082,.177,.067);
  for(const s of [-1,1]){
    panel(root,F?ivory:white,[0,.785,.161],[s*.048,.921,.169],[0,.921,.18],[0,.785,.161]);
    panel(root,F?ivory:white,[0,.921,.18],[s*.048,.921,.169],[s*.079,1.067,.129],[0,1.066,.14]);
    if(!F)panel(root,0xe3ecfd,[s*.077,1.095,.087],[s*.028,1.063,.151],[s*.046,1.013,.16],[s*.083,1.05,.14]);
    panel(root,lap,[s*.09,1.092,.089],[s*.154,1.023,.113],[s*.09,.973,.164],[0,.765,.163]);
    panel(root,lap,[s*.081,.99,.157],[s*.135,.97,.135],[s*.037,.794,.158],[0,.75,.162]);
    arc(root,F?gold:accent,.003,[s*.102,1.077,.104],[s*.05,.92,.17],[0,.76,.164]);
  }
  for(let i=0;i<2;i++)ell(root,gold,0,.73-i*.083,.148,.012,.012,.006);
  if(F)arc(root,gold,.006,[-.068,1.093,.069],[0,1.03,.14],[.068,1.093,.069]);
  else {
    panel(root,0x098485,[-.026,1.067,.15],[.026,1.067,.15],[.013,1.027,.162],[-.013,1.027,.162]);
    panel(root,0x076568,[-.01,1.027,.162],[.01,1.027,.162],[.023,.924,.184],[-.023,.924,.184]);
    panel(root,0x076568,[-.023,.924,.184],[.023,.924,.184],[0,.797,.169],[0,.797,.169]);
    box(root,0xb6ccd4,0,.933,.187,.055,.008,.004);
  }
  box(root,accent,.134,.98,.131,.041,.018,.012).rotation.z=.22;

  const head=group(root,0,1.323,.026);
  shape(head,skin,[[-.208,0,0,.058],[-.194,.067,.08,.063],[-.151,.127,.123,.039],[-.083,.169,.158,.021],[.005,.177,.177,.004],[.102,.171,.161],[.178,.123,.118],[.201,0,0]]);
  ell(head,hair,0,.067,-.062,.193,.199,.166);
  ell(head,hair,0,.142,-.008,.19,.122,.177);
  if(F){
    ell(head,hair,0,.139,-.207,.126,.118,.1);
    ell(head,sheen,0,.177,-.17,.102,.069,.056);
    ell(head,hair,-.075,.149,.106,.145,.075,.073).rotation.z=.42;
    ell(head,hair,.126,.139,.085,.081,.055,.092).rotation.z=-.73;
    arc(head,sheen,.01,[.022,.19,.168],[-.066,.133,.178],[-.155,.076,.106],[-.181,.036,.046]);
    arc(head,sheen,.007,[.075,.19,.153],[.134,.136,.154],[.175,.07,.092]);
  }else{
    ell(head,hair,-.046,.171,.089,.161,.097,.113).rotation.z=.28;
    ell(head,sheen,.113,.167,.064,.089,.067,.111).rotation.z=-.61;
    for(let i=0;i<4;i++)arc(head,i===1?0x514b55:sheen,.006,
      [.11-i*.013,.209+i*.014,.143-i*.009],[.034,.163+i*.024,.191-i*.005],
      [-.085,.128+i*.024,.181+i*.002],[-.172,.108+i*.019,.092]);
    shape(head,hair,[[-.219,0,0,.049],[-.205,.078,.095,.05],[-.162,.138,.131,.034],[-.145,.147,.129,.027],[-.135,.121,.092,.03]]);
  }
  const lids=[];
  for(const s of [-1,1]){
    ell(head,skin,s*.173,-.041,-.001,.039,.053,.027);
    ell(head,0xc57860,s*.182,-.039,.021,.017,.029,.009);
    ell(head,hair,s*.164,.067,0,.034,F?.125:.093,.094).rotation.z=-s*.12;
    if(F) {
      obj(head,new T.TorusGeometry(.026,.0055,8,24),gold,s*.187,-.104,.022);
      ell(head,gold,s*.182,-.079,.024,.011,.011,.009);
    }else{
      ell(head,0x777684,s*.171,.038,.016,.026,.057,.058).rotation.z=-s*.12;
      arc(head,hair,.021,[s*.165,-.005,.037],[s*.147,-.092,.095],[s*.107,-.151,.117],[s*.064,-.174,.134]);
      ell(head,hair,s*.034,-.103,.174,.039,.012,.011).rotation.z=-s*.15;
      const rim=group(head,s*.077,-.012,.192);
      rim.rotation.y=s*.25;
      arc(rim,black,.006,[-.061,.026,0],[-.047,.042,0],[.044,.042,0],[.059,.028,0],[.053,-.024,0],[.036,-.041,0],[-.037,-.041,0],[-.055,-.023,0],[-.061,.026,0]);
      arc(head,black,.005,[s*.135,.01,.178],[s*.181,.003,.106],[s*.181,.001,-.017]);
      box(head,0xbcc4cc,s*.129,.018,.181,.012,.005,.006);
    }
    const eye=group(head,s*.069,-.012,.164);lids.push(eye);
    eye.rotation.y=s*.37;
    ell(eye,white,0,0,0,.038,.028,.011);
    ell(eye,0x522d21,-s*.005,0,.01,.021,.024,.009);
    ell(eye,0x171427,-s*.005,0,.016,.014,.017,.006);
    ell(eye,white,-.007-s*.005,.009,.023,.0055,.0055,.003);
    arc(eye,hair,.0045,[-s*.032,.011,.007],[0,.027,.008],[s*.03,.016,.006],[s*(F?.046:.038),.009,.003]);
    arc(head,hair,F?.009:.013,[s*.034,.04,.173],[s*.075,.055,.157],[s*.113,.041,.131]);
  }
  if(!F)arc(head,black,.005,[-.022,0,.206],[0,.007,.21],[.022,0,.206]);
  ell(head,skin,0,-.055,.177,.026,.037,.025);
  const mouth=group(head,0,-.126,.171);
  ell(mouth,F?0xad3f51:0x964739,0,0,0,.046,.014,.007);
  ell(mouth,0x4c2631,0,.002,.006,.04,.01,.005);
  ell(mouth,ivory,0,.008,.01,.033,.004,.002);
  arc(head,F?0xa03249:0x703529,.003,[-.048,-.119,.165],[0,-.127,.18],[.048,-.119,.165]);

  // Arms use a shoulder-to-wrist reach and a bend pole to keep the elbows out.
  const up=V(0,1,0);
  function arm(s){
    const shoulder=V(s*.197,1.004,.003), sleeve=ell(root,coat,0,0,0,.083,1,.084);
    const elbow=ell(root,coat,0,0,0,.068,.07,.068), fore=ell(root,coat,0,0,0,.065,1,.064);
    const cuff=cyl(root,ivory,0,0,0,.051,.041,.054);
    const hand=group(root), fingers=[];
    ell(hand,skin,0,0,0,.066,.032,.066);
    for(let i=0;i<4;i++){
      const finger=group(hand,(i-1.5)*.029,0,.037);
      ell(finger,skin,0,0,.031,.016,.019,.046-i*.0015);fingers.push(finger);
    }
    ell(hand,skin,-s*.058,-.017,.014,.022,.023,.051).rotation.y=-s*.35;
    return (at,rot,grip)=>{
      hand.position.copy(at);hand.quaternion.copy(rot);
      fingers.forEach(f=>f.rotation.x=.16+grip*1.04);
      const wrist=V(0,0,-.061).applyQuaternion(rot).add(at);
      const axis=wrist.clone().sub(shoulder), d=axis.length();axis.normalize();
      const pole=V(s*.74,-1,grip*.92);pole.addScaledVector(axis,-axis.dot(pole)).normalize();
      const e=elbow.position.lerpVectors(shoulder,wrist,.495).addScaledVector(pole,Math.sqrt(Math.max(.003,.101-d*d/4)));
      if(e.z>.17)e.y=Math.max(e.y,.83);
      function fit(o,a,b){
        const v=b.clone().sub(a);
        o.position.lerpVectors(a,b,.5);o.scale.y=v.length()/2+.049;
        o.quaternion.setFromUnitVectors(up,v.normalize());
      }
      fit(sleeve,shoulder,e);fit(fore,e,wrist);
      cuff.position.lerpVectors(e,wrist,.924);cuff.quaternion.copy(fore.quaternion);
    }
  }
  const right=arm(-1),left=arm(1);
  const rest=V(-.54,.932,.498),held=V(-.224,1.175,.191);
  const gripRot=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(
    V(-.32,.53,-.79).normalize(),V(-.947,-.178,.265).normalize(),V(0,.83,.557).normalize())).normalize();
  const receiver=group(root);
  let led;
  {
    const base=group(root,-.54,.77,.53);
    box(base,black,0,.039,0,.298,.078,.226);
    box(base,accent,0,.024,0,.302,.008,.227);
    box(base,chair,0,.069,0,.278,.047,.20);
    for(const s of [-1,1]){
      box(base,black,s*.116,.11,-.032,.04,.052,.09);
      for(let j=0;j<3;j++)for(let i=0;i<2;i++)cyl(base,ivory,s*(i+.5)*.034,.095,.012+j*.031,.011,.009);
    }
    led=ell(base,accent,.104,.101,.063,.013,.008,.013);
    led.material=new T.MeshBasicMaterial({color:accent});
    arc(receiver,black,.029,[-.17,-.036,0],[-.123,0,0],[0,.009,0],[.123,0,0],[.17,-.036,0]);
    for(const s of [-1,1]){
      cyl(receiver,black,s*.17,-.034,0,.039,.057,.061);
      cyl(receiver,accent,s*.17,-.056,0,.059,.009);
      cyl(receiver,chair,s*.17,-.074,0,.063,.026);
    }
  }
  const clamp=x=>Math.min(1,Math.max(0,x)), smooth=x=>(x=clamp(x),x*x*(3-2*x));
  function update(t,pickup=0,talk=0,ring=false){
    const p=clamp(pickup), reach=smooth(p/.31), lift=smooth((p-.31)/.69);
    const gaze=(F?-.16:.17)*(1-reach)-.41*reach;
    head.rotation.y=gaze*(1-lift)+Math.sin(t*1.35)*.065+.03*lift;
    head.rotation.x=.065+.067*Math.sin(t*2.7)+.14*(reach-lift);
    head.rotation.z=.023*Math.sin(t*1.4)+.065*lift;
    const blink=1-.97*Math.pow(Math.max(0,Math.cos(t*1.93+(F?2:1.04))),330);
    lids.forEach(l=>l.scale.y=blink);
    mouth.scale.y=.35+talk*(.87+.67*Math.sin(t*24)+.34*Math.sin(t*16));
    const a=V(-.139,.837+.006*Math.sin(10*t),.439),q=new T.Quaternion();
    receiver.position.lerpVectors(rest,held,lift);
    receiver.position.y+=.083*Math.sin(lift*Math.PI)+(ring?.004*Math.sin(70*t):0);
    receiver.position.x-=.056*Math.sin(lift*Math.PI);
    receiver.quaternion.identity().slerp(gripRot,lift);
    led.material.color.setHex(ring&&Math.sin(17*t)>.1?0xfffa99:lift>.6?0x48ffd1:0xd55623);
    a.lerp(V(0,.053,-.01).applyQuaternion(receiver.quaternion).add(receiver.position),reach);
    a.y+=.083*Math.sin(reach*Math.PI);q.copy(receiver.quaternion);
    right(a,q,smooth((p-.21)/.15));
    const gesture=F?0:talk*(.68+.21*Math.sin(t*3));
    left(V(.139+.25*gesture,.837+.005*Math.cos(t*11)+.24*gesture,.435-.03*gesture),
      new T.Quaternion().setFromEuler(new T.Euler(-.7*gesture,.14,2.7*gesture)),0);
  }
  update(0);return {root,update};
}
