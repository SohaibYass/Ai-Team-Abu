// The jacket and trousers are stitched from elliptical sections. +Z is the front.
function makeAbuBody(T) {
  const root=new T.Group(), V=(...xyz)=>new T.Vector3(...xyz);
  const red=0xb81320, vermilion=0xd31d25, wine=0x87121c, soot=0x15151c, ink=0x0b0c12,
    graphite=0x24242c, white=0xfaf5ef, grey=0x9297a1, steel=0x535968, skin=0xd19868;
  const mats=new Map(), sphere=new T.SphereGeometry(1,24,16), block=new T.BoxGeometry();
  function material(color){
    if(color.isMaterial)return color;
    if(!mats.has(color))mats.set(color,new T.MeshStandardMaterial({color,
      roughness:color===steel?.315:color===skin?.63:.78,metalness:color===steel?.57:0}));
    return mats.get(color);
  }
  function place(p,o,x=0,y=0,z=0){p.add(o);o.position.set(x,y,z);return o}
  const group=(p,x,y,z)=>place(p,new T.Group(),x,y,z);
  const mesh=(p,g,c,x,y,z)=>place(p,new T.Mesh(g,material(c)),x,y,z);
  function ball(p,c,x,y,z,w,h,d){
    const o=mesh(p,sphere,c,x,y,z);o.scale.set(w,h,d);return o;
  }
  function box(p,c,x,y,z,w,h,d){
    const o=mesh(p,block,c,x,y,z);o.scale.set(w,h,d);return o;
  }
  function path(p,c,r,pts){
    const curve=new T.CatmullRomCurve3(pts.map(pt=>V(...pt)));
    return mesh(p,new T.TubeGeometry(curve,Math.max(7,pts.length*3),r,7,false),c);
  }
  function surfaces(p,c,rows,point,from=-Math.PI,to=Math.PI,segments=40) {
    const pos=[],idx=[],w=segments+1;
    for(let i=0;i<rows.length;i++)for(let j=0;j<w;j++){
      const a=from+(to-from)*j/segments;
      pos.push(...point(rows[i],a,i));
      if(i&&j){
        const k=i*w+j;
        idx.push(k-w-1,k-w,k,k-w-1,k,k-1);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setIndex(idx);g.computeVertexNormals();
    if(Math.abs(to-from-2*Math.PI)<1e-5){
      const n=g.attributes.normal;
      for(let i=0;i<rows.length;i++){
        const k=i*w,j=k+segments;
        const v=V().fromBufferAttribute(n,k).add(V().fromBufferAttribute(n,j)).normalize();
        n.setXYZ(k,v.x,v.y,v.z);n.setXYZ(j,v.x,v.y,v.z);
      }
    }
    return mesh(p,g,c);
  }
  function ring([y,rx,rz=rx,x=0,z=0],a,offset=0){
    return [x+Math.sin(a)*(rx+offset),y,z+Math.cos(a)*(rz+offset)];
  }
  const loft=(p,c,rows)=>surfaces(p,c,rows,(r,a)=>ring(r,a));
  const plate=(p,c,rows,a,b,d=.0014)=>surfaces(p,c,rows,(r,t)=>ring(r,t,d),a,b,9);

  // Base layer. The neck goes behind the chin, into the collar.
  loft(root,skin,[[1.344,.119,.114,0,-.013],[1.443,.101,.099,0,-.014],[1.60,.096,.09,0,-.023]]);
  loft(root,graphite,[[.68,.17,.114],[.73,.227,.163],[.82,.246,.17],[.91,.222,.139]]);
  for(const s of [-1,1]){
    const leg=group(root);
    const rows=[
      [.077,.059,.059,s*.198,.017],[.128,.071,.068,s*.20,.015],[.145,.077,.077,s*.199,.012],
      [.161,.074,.071,s*.198,.013],[.176,.079,.081,s*.196,.012],[.253,.081,.09,s*.19],
      [.323,.088,.091,s*.185],[.39,.097,.097,s*.172,.018],[.425,.096,.104,s*.167,.025],
      [.446,.103,.112,s*.164,.021],[.484,.104,.11,s*.159,.018],[.56,.117,.125,s*.15],
      [.666,.122,.14,s*.14],[.698,.125,.146,s*.134],[.764,.123,.151,s*.127],[.834,.114,.135,s*.124]
    ];
    loft(leg,graphite,rows);
    plate(leg,soot,rows,.95*s-.40,.95*s+.4);
    plate(leg,grey,rows.slice(0,13),1.27*s-.028,1.27*s+.028,.003);
    const band=(r,a)=>{
      const f=.5+.5*s*a, pt=ring([.617+.108*f+r,.123,.143,s*.136],a,.006);
      return pt;
    };
    surfaces(leg,red,[0,.02],band,s>0?.02:-1.55,s>0?1.55:-.02,18);
    path(leg,ink,.003,[[s*.069,.75,.154],[s*.14,.807,.145],[s*.225,.848,.104]]);
    loft(leg,ink,[[.085,.064,.067,s*.2,.016],[.132,.074,.076,s*.2,.015]]);
    const shoe=group(leg,s*.2,0,.03);shoe.rotation.y=.118*s;
    loft(shoe,white,[[.004,.074,.131,0,.043],[.014,.08,.139,0,.043],[.036,.081,.140,0,.043],[.047,.078,.135,0,.042]]);
    loft(shoe,ink,[[.045,.079,.137,0,.043],[.069,.077,.133,0,.042],[.083,.076,.124,0,.037],
      [.094,.071,.097,0,.017],[.127,.063,.078,0,-.017],[.138,.061,.071,0,-.016],[.139,0,0]]);
    for(let j=0;j<4;j++)path(shoe,steel,.0035,[[-.032,.099+j*.006,.104-j*.016],[0,.102+j*.006,.106-j*.016],[.032,.099+j*.006,.104-j*.016]]);
    path(shoe,red,.006,[[s*.061,.065,.114],[s*.077,.067,.053],[s*.074,.082,.01],[s*.066,.097,-.03]]);
  }
  // A shaped seam, high at both sides and dipping in the middle.
  const lower=[
    [.816,.212,.142],[.818,.235,.159],[.835,.24,.161],[.846,.24,.16],[.864,.251,.166],
    [.888,.245,.164],[.906,.247,.166],[.929,.239,.159],[.962,.239,.163],[.996,.241,.163]
  ];
  const upper=[
    lower.at(-1),[1.078,.255,.176],[1.142,.268,.185],[1.22,.287,.192],[1.288,.303,.186],
    [1.341,.303,.17],[1.377,.281,.154],[1.409,.212,.132],[1.43,.123,.105]
  ];
  function cloth(row,angle,offset=0){
    const [y,rx,rz]=row;
    const side=Math.abs(Math.sin(angle)), f=Math.max(0,Math.cos(angle));
    const crease=(.0035*Math.sin(49*y+angle*3.2)+.0023*Math.sin(92*y-angle*4.4))*side;
    const delta=.087*side*Math.max(0,1-Math.abs(y-.996)/.22);
    return [Math.sin(angle)*(rx+crease+offset),y+delta,Math.cos(angle)*(rz+crease+offset)+f*.008];
  }
  const jacket=(r,a)=>cloth(r,a);
  surfaces(root,soot,lower,jacket,-Math.PI,Math.PI,72);
  surfaces(root,red,upper,jacket,-Math.PI,Math.PI,72);
  const bib=[...lower,...upper.slice(1)];
  surfaces(root,ink,lower.slice(0,4),(r,a)=>cloth(r,a,.002));
  surfaces(root,white,upper,(r,a)=>cloth(r,a+.036*Math.max(0,(r[0]-1.12)/.28),.0025),.041,.286,10);
  surfaces(root,ink,bib,(r,a)=>cloth(r,a,.0035),-.047,.048,5);
  surfaces(root,steel,bib,(r,a)=>cloth(r,a,.005),-.009,.009,3);
  box(root,steel,0,1.369,.178,.017,.024,.009);
  box(root,ink,0,1.339,.189,.012,.043,.01).rotation.x=-.31;
  for(const s of [-1,1]){
    const pocket=lower.slice(4);
    const pocketFace=(r,a,i)=>cloth(r,(1.17-.065*i)*s+a,.005);
    surfaces(root,white,pocket,pocketFace,-.045,.045,4);
    surfaces(root,ink,pocket,(r,a,i)=>pocketFace(r,a+.077*s,i),-.03,.03,3);
    surfaces(root,white,upper.slice(5),(r,a)=>cloth(r,a,.0024),s*1.52-.265,s*1.52+.265,10);
  }
  // The embroidered mountain on the wearer's left chest.
  const ridge=[[.114,1.239],[.136,1.253],[.145,1.248],[.172,1.279],[.192,1.256],[.196,1.263],[.226,1.238]];
  path(root,white,.0042,ridge.map(([x,y])=>[x,y,.013+.19*Math.sqrt(1-(x/.293)**2)]));
  path(root,white,.0034,[[.159,1.26,.175],[.172,1.267,.168],[.179,1.255,.165]]);
  // Hood drapes over the upper back with a black inset, white facing and red outer shell.
  ball(root,red,0,1.314,-.148,.215,.164,.115);
  const collar=[
    [1.368,.134,.139,0,-.006],[1.391,.177,.162,0,-.009],[1.411,.189,.163,0,-.017],
    [1.425,.191,.161,0,-.018],[1.435,.188,.156,0,-.018],[1.44,.169,.145,0,-.02],
    [1.428,.141,.129,0,-.02],[1.383,.115,.111,0,-.02]
  ];
  function rim(r,a){
    const [x,y,z]=ring(r,a);
    return [x,y-.055*Math.pow(Math.max(0,Math.cos(a)),7)+.032*(1-Math.cos(a)),z];
  }
  surfaces(root,vermilion,collar.slice(0,4),rim);
  surfaces(root,white,collar.slice(3,6),rim);
  surfaces(root,ink,collar.slice(5),rim);

  // Segment y points from the joint to its distal end. +x marks the outer seam.
  function aim(o,a,b,s,unit){
    const y=b.clone().sub(a),len=y.length();y.normalize();
    const z=V(s,0,0).cross(y).normalize(),x=y.clone().cross(z).normalize();
    o.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
    o.position.copy(a);o.scale.y=len/unit;
  }
  function sleeve(s){
    const upper=group(root),fore=group(root), S=V(s*.302,1.32,-.002);
    const shoulder=[
      [-.067,.006,.008,-.036],[-.059,.047,.051,-.03],[-.044,.069,.076,-.023],
      [-.012,.085,.092,-.008],[.026,.091,.098],[.095,.092,.096],[.166,.089,.092],
      [.208,.087,.089],[.244,.084,.085],[.266,.091,.087],[.288,.083,.086],[.315,.086,.084]
    ];
    function armline(r,a,d=0){
      const [x,y,z]=ring(r,a,d);
      return [x,y-.031*Math.sin(a)*Math.max(0,1-Math.abs(y-.208)/.161),z];
    }
    surfaces(upper,red,shoulder.slice(0,8),(r,a)=>armline(r,a));
    surfaces(upper,soot,shoulder.slice(7),(r,a)=>armline(r,a));
    const stripe=Math.PI/2+.52*s;
    surfaces(upper,white,shoulder.slice(0,8),(r,a)=>armline(r,a,.0016),stripe-.33,stripe+.33,10);
    const bend=ball(root,soot,0,0,0,.086,.086,.086);
    loft(fore,soot,[[-.01,.082],[.027,.087],[.042,.09],[.054,.083],[.071,.089],[.098,.089],
        [.18,.078],[.207,.075],[.221,.079],[.24,.073],[.257,.076],[.272,.071],[.281,.061],[.292,.059]]);
    loft(fore,ink,[[.278,.062],[.285,.064],[.321,.062],[.324,.051],[.325,0]]);
    return (e,w)=>{
      aim(upper,S,e,s,.315);aim(fore,e,w,s,.325);bend.position.copy(e);
    };
  }
  // Left hand tucked in the trouser pocket. Face of the watch turns towards camera.
  const left=sleeve(1);
  left(V(.435,1.04,.013),V(.301,.871,.143));
  ball(root,skin,.269,.84,.13,.048,.077,.041).rotation.z=-.66;
  ball(root,skin,.244,.837,.148,.023,.055,.022).rotation.z=-.48;
  const pocketLip=[[.204,.768,.145],[.239,.79,.162],[.272,.823,.157],[.276,.838,.121]];
  surfaces(root,graphite,[0,1],(r,a)=>{
    const i=Math.min(2,Math.floor(a)),t=a-i;
    const q=V(...pocketLip[i]).lerp(V(...pocketLip[i+1]),t);
    if(!r)q.add(V(-.022,-.043,-.063));
    return q.toArray();
  },0,3,9);
  path(root,ink,.006,pocketLip);
  const watch=group(root,.305,.862,.151);
  watch.rotation.z=-.665;watch.rotation.y=.36;
  box(watch,ink,0,0,.025,.065,.066,.049);
  const disc=(r,z,h,c)=>{const a=mesh(watch,new T.CylinderGeometry(r,r,h,40),c,0,0,z);a.rotation.x=Math.PI*.5;return a};
  disc(.052,.046,.023,steel);disc(.047,.06,.012,ink);disc(.039,.067,.003,0x102436);
  for(let i=0;i<12;i++){
    const a=2*Math.PI*i/12;
    box(watch,grey,.033*Math.sin(a),.033*Math.cos(a),.07,.0024,.006,.002).rotation.z=-a;
  }
  path(watch,white,.002,[[.017,.017,.071],[0,0,.071],[-.017,.005,.071]]);
  box(watch,red,.051,.003,.055,.008,.015,.013);

  // The phone, thumb and fingers move as one grip. The inner screen points at the ear.
  const hand=group(root),right=sleeve(-1);
  const phone=group(hand);
  function handset(w,h,depth,r,color,z){
    const a=w/2,b=h/2,path=new T.Shape();
    path.moveTo(-a+r,-b);path.lineTo(a-r,-b);path.quadraticCurveTo(a,-b,a,-b+r);
    path.lineTo(a,b-r);path.quadraticCurveTo(a,b,a-r,b);
    path.lineTo(-a+r,b);path.quadraticCurveTo(-a,b,-a,b-r);
    path.lineTo(-a,-b+r);path.quadraticCurveTo(-a,-b,-a+r,-b);
    mesh(phone,new T.ExtrudeGeometry(path,{depth,bevelSegments:2,bevelSize:.001,bevelThickness:.001,curveSegments:5}),color,0,0,z);
  }
  handset(.12,.24,.016,.018,steel,-.008);
  handset(.116,.236,.003,.017,0x162439,-.011);
  handset(.112,.231,.002,.013,0x081d2b,.008);
  box(phone,ink,.022,.079,-.014,.061,.066,.009);
  for(const pair of [[.038,.095],[.038,.064],[.009,.079]]){
    const [x,y]=pair;
    ball(phone,steel,x,y,-.021,.014,.014,.005);ball(phone,0x080c18,x,y,-.025,.011,.011,.004);
    ball(phone,0x4f87ab,x+.003,y+.003,-.029,.003,.003,.0015);
  }
  box(phone,grey,.061,.036,.001,.003,.031,.006);
  ball(hand,skin,.013,-.064,-.037,.067,.079,.035);
  ball(hand,skin,.022,-.107,-.045,.051,.047,.041);
  for(let i=0;i<4;i++){
    const y=-.006-i*.029,x=-.056+.004*i;
    path(hand,skin,.014-i*.0005,[[.036,y-.019,-.046],[x+.026,y,-.041],[x,y,-.032],[-.067,y,-.012],[-.062,y,.002]]);
    ball(hand,skin,-.062,y,.002,.013,.013,.013);
  }
  path(hand,skin,.018,[[.043,-.092,-.037],[.065,-.064,-.018],[.069,-.031,.003],[.066,-.008,.01]]);
  ball(hand,skin,.066,-.008,.01,.018,.018,.018);
  function orientation(up,inward){
    const y=V(...up).normalize(),x=y.clone().cross(V(...inward)).normalize(),z=x.clone().cross(y);
    return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
  }
  const idle=orientation([-.18,.78,.599],[.60,.55,-.77]);
  const held=orientation([.061,.898,-.436],[1,-.05,.03]);
  const rest=V(-.392,1.032,.338),ear=V(-.211,1.562,.061),shoulder=V(-.302,1.32,-.002);
  const wrist=V(),axis=V(),pole=V(),elbow=V();
  function update(t,lift=0,talk=0){
    const x=Math.min(1,Math.max(0,lift)),u=x*x*(3-2*x),curve=Math.sin(u*Math.PI);
    hand.position.lerpVectors(rest,ear,u);
    hand.position.x-=.056*curve;
    hand.position.y+=.036*curve+(1-u)*.005*Math.sin(t*1.86);
    hand.position.z+=.073*curve;
    hand.quaternion.copy(idle).slerp(held,u);
    wrist.set(.022,-.107,-.045).applyQuaternion(hand.quaternion).add(hand.position);
    axis.copy(wrist).sub(shoulder);
    const d=axis.length();axis.normalize();
    pole.set(-.46-.18*u,-1,.21+.48*u);
    pole.addScaledVector(axis,-axis.dot(pole)).normalize();
    const along=(d*d+.315**2-.325**2)/(2*d);
    elbow.copy(shoulder).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(.001,.315**2-along**2)));
    right(elbow,wrist);
  }
  update(0);
  return {root,update};
}
