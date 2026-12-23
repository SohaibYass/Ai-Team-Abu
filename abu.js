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
