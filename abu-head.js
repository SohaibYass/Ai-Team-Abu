// Local coordinates are relative to the pivot between the ears. Front is +Z.
function makeAbuHead(T) {
  const root=new T.Group(),pi=Math.PI,turn=pi*2,V=T.Vector3;
  root.name='Abu / head';
  const hair=0x171719,shadow=0x121215,skin=0xd19868,cheek=0xc68a5f,ear=0x9b563c;
  const brown=0x4a2d21,materialCache=new Map();
  const sphere=new T.SphereGeometry(1,28,18);
  let seed=87342;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const clamp=x=>Math.max(0,Math.min(x,1));
  const S=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)};
  const mix=(a,b,t)=>a+(b-a)*t;
  function material(color){
    if(color.isMaterial)return color;
    if(!materialCache.has(color))materialCache.set(color,new T.MeshStandardMaterial({color,roughness:.78,side:T.DoubleSide}));
    return materialCache.get(color);
  }
  function mesh(p,g,c,x=0,y=0,z=0){
    const m=new T.Mesh(g,material(c));p.add(m);m.position.set(x,y,z);return m;
  }
  function oval(p,c,x,y,z,w,h,d){
    const o=mesh(p,sphere,c,x,y,z);o.scale.set(w,h,d);return o;
  }
  function stroke(p,c,r,pts){
    const spline=new T.CatmullRomCurve3(pts.map(a=>new V(...a)));
    return mesh(p,new T.TubeGeometry(spline,Math.max(10,pts.length*3),r,7,false),c);
  }
  function surface(color,n,m,point,parent=root) {
    const xyz=[],uv=[],ix=[];
    for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
      const u=i/n,v=j/m;
      xyz.push(...point(u,v));uv.push(u,v);
      if(i<n&&j<m){
        const k=j*(n+1)+i;
        ix.push(k,k+1,k+n+1,k+1,k+n+2,k+n+1);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(ix);g.computeVertexNormals();
    return mesh(parent,g,color);
  }
  // Smooth horizontal sections of the skull, jaw and cheekbones.
  const skull=[
    [-.213,.004,.005,.053],[-.201,.066,.079,.053],[-.17,.108,.107,.041],
    [-.12,.148,.14,.017],[-.065,.162,.163,.006],[-.028,.168,.17,.003],
    [.023,.166,.171,.001],[.075,.169,.177,0],[.143,.161,.163,-.009],
    [.193,.128,.145,-.013],[.229,.075,.09,-.014],[.247,.002,.003,-.012]
  ];
  function section(y){
    let i=0;
    while(i<skull.length-2&&skull[i+1][0]<y)i++;
    const a=skull[Math.max(i-1,0)],b=skull[i],c=skull[i+1],d=skull[Math.min(i+2,skull.length-1)];
    const length=c[0]-b[0],t=clamp((y-b[0])/length);
    return [1,2,3].map(k=>mix(b[k],c[k],t*t*(3-2*t))+t*(1-t)*length*((1-t)*(c[k]-a[k])/(c[0]-a[0])-t*(d[k]-b[k])/(d[0]-b[0])));
  }
  function anatomy(a,y){
    const [w,d,z]=section(y),x=w*Math.sin(a),k=Math.cos(a);
    const cheekbone=.016*Math.exp(-((Math.abs(x)-.096)**2/.0018+(y+.042)**2/.0014));
    const brow=.015*Math.exp(-((Math.abs(x)-.066)**2/.004+(y-.034)**2/.00042));
    const projection=.017*Math.exp(-(x*x/.007+(y+.108)**2/.0022));
    return [x,y,z+d*k+(cheekbone+brow+projection)*Math.max(0,k)];
  }
  surface(skin,96,60,(u,v)=>anatomy(turn*(u-.5),mix(-.213,.247,v)));
  for(const s of [-1,1]){
    oval(root,skin,.17*s,-.035,-.003,.034,.054,.03);
    oval(root,ear,.178*s,-.035,.021,.018,.036,.009);
    stroke(root,skin,.005,[[.17*s,-.056,.029],[.173*s,-.031,.03],[.185*s,-.018,.029],[.185*s,-.028,.03]]);
    oval(root,skin,.17*s,-.069,.008,.021,.021,.022);
  }
  // The beard wraps around the chin and grows higher at the sideburns.
  function beardLine(a){
    const u=Math.abs(a);
    return -.148+.042*S(.02,.31,u)+.025*S(.26,.64,u)+.098*S(.67,1.31,u)-.052*S(1.37,1.6,u);
  }
  function beardPoint(a,v) {
    const y=mix(-.232+.075*S(.3,1.6,Math.abs(a)),beardLine(a),v);
    const [x,_,z]=anatomy(a,Math.max(y,-.199));
    const f=Math.cos(a),nose=1-S(.5,1.5,Math.abs(a));
    const pad=(.011+.017*nose+.013*S(-.095,-.17,y))*(1-.59*S(.78,1,v));
    const taper=1-.6*(1-S(0,.18,v))*(1-S(.65,1.5,Math.abs(a)));
    return [(x+Math.sin(a)*pad*.64)*taper,y,.037+(z-.037+f*pad)*taper];
  }
  // The beard, chin and short curls swing together about the jaw hinge.
  const jaw=new T.Group(),chin=new T.Group();
  jaw.position.set(0,-.046,-.016);
  chin.position.copy(jaw.position).multiplyScalar(-1);
  root.add(jaw);jaw.add(chin);
  surface(hair,110,30,(u,v)=>beardPoint((u-.5)*3.27,v),chin);
  oval(chin,shadow,0,-.183,.035,.119,.052,.109);
  oval(chin,hair,0,-.183,.091,.102,.049,.075);
  for(const s of [-1,1]){
    oval(chin,hair,.115*s,-.133,.054,.04,.073,.072).rotation.z=-s*.51;
    oval(root,hair,.148*s,-.054,.052,.017,.07,.042).rotation.z=-s*.1;
  }
  // Short restrained curls break up silhouettes without a separate mesh per strand.
  function fibres(count,points,parent=root){
    const inst=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),material(hair),count);
    const part=new T.Object3D(),color=new T.Color();
    for(let i=0;i<count;i++){
      const [x,y,z,w,h,d,az,tilt,shade]=points(i);
      part.position.set(x,y,z);part.scale.set(w,h,d);part.rotation.set(tilt,0,az);
      part.updateMatrix();inst.setMatrixAt(i,part.matrix);
      inst.setColorAt(i,color.setScalar(shade));
    }
    parent.add(inst);
  }
  fibres(620,()=>{
    const a=(random()-.5)*3.23,v=.062+.91*random(),[x,y,z]=beardPoint(a,v);
    return [x,y,z,.0025+random()*.002,.007+random()*.009,.003,
      -.39*Math.sin(a)+random()*.24,.09,.75+random()*1.23];
  },chin);
  // The two lips and the opening share corners. Only the centre parts when speaking.
  const lips=new T.Group();lips.position.set(0,-.123,.188);root.add(lips);
  function lipStrip(color,band){
    const weights=[];
    const strip=surface(color,40,6,(u,v)=>{
      const x=2*u-1, arch=1-x*x;
      const line=-.0015*arch+.0006*Math.cos(2*Math.PI*x)*arch;
      const z=-.012*x*x+.003*arch;
      const width=band===1?.0055+.002*Math.sin(Math.PI*x)**2:.008;
      // Positive winding faces the camera. The lower lip follows the jaw.
      const y=band===1?width*v:band===-1?-.002-width*(1-v):-.002*(1-v);
      weights.push(arch*(band===1?-.08:band===-1?1:1-1.08*v));
      const depth=band===0?-.002:.0035;
      return [.046*x,line+y*arch,z+depth*Math.sin(pi*v)*arch];
    },lips);
    const pos=strip.geometry.attributes.position;
    const rest=pos.array.slice();
    return opening=>{
      for(let i=0;i<pos.count;i++){
        pos.setY(i,rest[3*i+1]-.014*weights[i]*opening);
        pos.setZ(i,rest[3*i+2]-.002*weights[i]*opening);
      }
      pos.needsUpdate=true;
      strip.geometry.computeVertexNormals();
    };
  }
  const mouth=[lipStrip(0x371b1a,0),lipStrip(0x884530,1),lipStrip(0xa96148,-1)];
  let lastOpening=-1;
  for(const s of [-1,1]){
    const side=oval(root,hair,s*.032,-.103,.176,.039,.015,.013);
    side.rotation.z=-s*.29;side.rotation.y=.23*s;
    stroke(root,hair,.008,[[.005*s,-.098,.18],[.035*s,-.104,.181],[.059*s,-.119,.165],[.076*s,-.138,.144]]);
    stroke(root,0x252120,.0025,[[.006*s,-.091,.184],[.035*s,-.098,.186],[.05*s,-.105,.18]]);
  }
  // Shaped bridge and tip with two nostrils.
  const nose=[[-.086,.008,.008,.175],[-.076,.024,.021,.181],[-.062,.029,.03,.184],[-.049,.022,.03,.18],[.011,.016,.018,.17],[.04,.015,.01,.159]];
  surface(skin,36,23,(u,v)=>{
    const d=v*(nose.length-1),k=Math.min(nose.length-2,Math.floor(d)),m=d-k;
    const [y,w,l,z]=nose[k].map((x,i)=>mix(x,nose[k+1][i],m));
    return [w*Math.sin(u*turn),y,z+l*Math.cos(u*turn)];
  });
  for(const s of [-1,1]){
    oval(root,cheek,.021*s,-.069,.182,.014,.011,.014);
    oval(root,0x744430,.019*s,-.076,.19,.007,.0037,.005);
  }
  const eyes=[];
  for(const s of [-1,1]){
    const eye=new T.Group();eye.position.set(.068*s,-.003,.157);eye.rotation.y=.35*s;root.add(eye);
    const lid=new T.Group();eye.add(lid);eyes.push(lid);
    oval(lid,0xfff0da,0,0,.001,.037,.018,.013);
    oval(lid,0x4c3019,-.0055*s,.001,.012,.0165,.017,.007);
    oval(lid,0x1b1314,-.0055*s,.001,.017,.0105,.012,.004);
    oval(lid,0xfff7dc,-.006-.0055*s,.007,.0205,.004,.0038,.002);
    stroke(lid,brown,.0037,[[-s*.036,.001,.005],[-s*.021,.014,.013],[s*.002,.019,.016],[s*.025,.013,.012],[s*.043,.004,.003]]);
    stroke(lid,cheek,.002,[[-.033,-.006,.004],[-.005,-.017,.012],[.023,-.013,.009],[.035,-.005,.003]]);
    const browPts=[[-.048,.029,.014],[-.02,.034,.018],[.006,.039,.013],[.028,.038,.008],[.057,.025,-.004]];
    const browPath=new T.CatmullRomCurve3(browPts.map(([x,y,z])=>new V(s*x,y,z)));
    surface(hair,40,12,(u,v)=>{
      const p=browPath.getPoint(u),w=.0125*(.25+.75*S(0,.1,u))*(1-.94*S(.43,1,u));
      return [p.x,p.y+w*Math.cos(v*turn),p.z+w*Math.sin(v*turn)];
    },eye);
  }
  // Hair cap and cropped temples.
  oval(root,hair,0,.144,-.02,.186,.126,.185);
  oval(root,hair,0,.056,-.117,.167,.16,.098);
  for(const s of [-1,1])oval(root,hair,s*.152,.044,-.028,.032,.091,.112);
  fibres(410,()=>{
    const a=turn*random(),b=random()*1.4;
    const r=.172*Math.sin(b);
    return [r*Math.cos(a),.145+.11*Math.cos(b),-.022+r*Math.sin(a),.01+random()*.011,.014+random()*.009,.016,random()-.5,random()-.5,.78+random()*1.8];
  });
  // Woven headband. The motif follows the forehead and falls behind the ears.
  const cloth=document.createElement('canvas');cloth.width=2048;cloth.height=192;
  const c=cloth.getContext('2d');
  c.fillStyle='#aa1918';c.fillRect(0,0,2048,192);
  function stripe(col,y,h){c.fillStyle=col;c.fillRect(0,y,2048,h)}
  stripe('#32233f',0,10);stripe('#e04322',13,17);stripe('#253450',31,32);
  stripe('#d69830',66,5);stripe('#29304e',72,39);stripe('#f26129',113,11);
  stripe('#edb841',127,5);stripe('#c92c1d',135,31);stripe('#30436a',168,15);stripe('#181b2a',183,9);
  function braid(y,size,color,width,shift){
    c.beginPath();c.strokeStyle=color;c.lineWidth=width;
    for(let j=-1;j<67;j++)c.lineTo(j*32+shift,y+(j%2===0?-size:size));
    c.stroke();
  }
  braid(47,11,'#57add2',6,16);braid(47,9,'#f3c878',4,0);
  braid(91,16,'#edeace',8,8);braid(91,11,'#2287b2',6,24);
  for(let i=0;i<64;i++){
    c.fillStyle=i%2?'#fbdfa3':'#172947';
    c.fillRect(i*32+7,146,16,5);
    c.fillStyle='#e7c04e';c.fillRect(i*32+2,18,8,6);
  }
  for(let k=0;k<192;k+=3){c.fillStyle='rgba(20,15,12,.11)';c.fillRect(0,k,2048,1)}
  const tex=new T.CanvasTexture(cloth);tex.anisotropy=8;tex.colorSpace=T.SRGBColorSpace;
  const weave=new T.MeshStandardMaterial({map:tex,side:T.DoubleSide,roughness:1});
  surface(weave,128,24,(u,v)=>{
    const a=(u-.5)*turn,fold=.004*Math.sin(6*pi*v+a*2)+.002*Math.sin(a*7);
    const y=.025+.061*Math.cos(a)+v*.101+.009*Math.sin(a*3+.3);
    // Let the woven band clear the hair at both temples and around the nape.
    const w=.193+fold-.008*(1-Math.sin(v*pi))+.028*S(1.48,2.18,Math.abs(a));
    return [w*Math.sin(a),y,-.012+(w+.01)*Math.cos(a)];
  });
  function update(t,talk,phone){
    const blink=1-.97*Math.pow(Math.max(0,Math.cos(1.79*t+.94)),245);
    for(const eye of eyes)eye.scale.y=blink*(.8+.028*Math.sin(t*1.6)+.06*talk);
    const syllable=.5+.5*Math.sin(16*t+.72*Math.sin(4.1*t));
    const part=clamp(talk)*syllable*(.74+.18*Math.cos(6.6*t)+.08*Math.sin(9*t));
    jaw.rotation.x=.043*part;
    if(part!==lastOpening){
      for(const move of mouth)move(part);
      lastOpening=part;
    }
    root.rotation.y=(1-phone)*(-.09+.055*Math.sin(t*1.25))+.019*Math.sin(t*1.6);
    root.rotation.z=.016*Math.sin(t*1.26)+phone*.042;
    root.rotation.x=.006+.022*Math.sin(t*2.36)+talk*.012*Math.sin(t*4.82)-.004*part;
  }
  return {root,update};
}
