function makeAbu(T) {
  const body=makeAbuBody(T),face=makeAbuHead(T);
  const root=new T.Group();
  root.name='Abu Shakra';
  root.add(body.root,face.root);
  face.root.position.set(0,1.688,0);
  function update(t,lift=0,talk=0){
    body.update(t,lift,talk);
    face.update(t,talk,lift);
  }
  update(0);
  return {root,update};
}

// The same figure is used in the office overview and the private-call closeup.
function makeOwnerView(T,renderer,platform) {
  const abu=makeAbu(T);
  const peaks=new Image();
  peaks.src='drei-zinnen.png';
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(23,16/9,.05,30);
  const mini=new T.Group();
  mini.position.set(.66,.035,.15);mini.rotation.y=.33;mini.scale.setScalar(1.81);platform.add(mini);
  const pivot=new T.Group();scene.add(pivot);
  scene.add(new T.HemisphereLight(0xfffaf3,0x8296ae,1.31));
  for(const [color,x,y,z,power] of [[0xffe6ce,-3,4,5,2.18],[0xc4e4ff,4,2,3,.78],[0x82c4fc,2,3,-4,2.2],[0xffb56b,-3,1,-2,2.35]]){
    const light=new T.DirectionalLight(color,power);
    light.position.set(x,y,z);scene.add(light);
  }
  function update(t,split=0,lift=0,talk=0){
    const parent=split>0?pivot:mini;
    if(abu.root.parent!==parent)parent.add(abu.root);
    if(!split&&!platform.visible)return;
    abu.update(t,lift,talk);
    pivot.rotation.y=.26+.047*Math.sin(t*.84);
    // Keep the skyline above his head as the camera moves in on the call.
    const approach=lift*lift*(3-2*lift),target=1.555+.065*approach;
    camera.position.set(0,target+.11,4.36-.8*approach+.038*Math.cos(t*.75));
    camera.lookAt(0,target,0);
  }
  function paint(c,t,split,active){
    if(split<=0)return;
    renderer.render(scene,camera);
    c.save();
    c.translate(-690*(1-split),0);
    c.beginPath();c.moveTo(0,0);c.lineTo(692,0);c.lineTo(592,900);c.lineTo(0,900);c.closePath();c.clip();
    if(peaks.complete && peaks.naturalWidth){
      c.drawImage(peaks,-12,0,705,705*peaks.naturalHeight/peaks.naturalWidth);
    }else{
      c.fillStyle='#153950';c.fillRect(0,0,700,900);
    }
    const shade=c.createLinearGradient(0,0,0,900);
    shade.addColorStop(0,'#031229a6');shade.addColorStop(.11,'#06163100');
    shade.addColorStop(.26,'#09173409');shade.addColorStop(.61,'#04183152');
    shade.addColorStop(1,'#05132a99');
    c.fillStyle=shade;c.fillRect(0,0,700,900);
    c.drawImage(renderer.domElement,-477,0,1600,900);
    if(active){
      c.save();
      c.fillStyle='#071426ef';c.strokeStyle='#ffbc8f';c.lineWidth=2;
      c.beginPath();c.roundRect(213,649,210,56,28);c.fill();c.stroke();
      c.fillStyle='#ffbc8f';
      for(let j=0;j<5;j++){
        const h=7+(10+14*Math.sin(Math.PI*j/4))*(.5+.5*Math.sin(16*t+j*1.7));
        c.beginPath();c.roundRect(235+8*j,677-h/2,4.7,h,2);c.fill();
      }
      c.fillStyle='#fff6ea';c.textAlign='center';c.textBaseline='middle';c.direction='rtl';
      c.font='600 26px "Segoe UI",Tahoma,sans-serif';c.fillText('أبو شقرا',345,676);
      c.restore();
    }
    c.beginPath();c.moveTo(692,0);c.lineTo(592,900);
    c.strokeStyle=active?'#ffbf90':'#6dc9dd';c.lineWidth=5;c.shadowBlur=15;c.shadowColor=c.strokeStyle;c.stroke();
    c.restore();
  }
  return {update,paint};
}
