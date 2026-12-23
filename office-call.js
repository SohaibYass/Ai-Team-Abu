// Presentation state only. Authorization and role selection for real calls belong on the server.
class OfficeCall {
  constructor(){
    this.role='company';
    this.phase='idle';
    this.epoch=0;
    this.seq=0;
    this.zoom=0;
    this.lift=0;
    this.release=0;
    this.talk=0;
    this.mobile=0;
    this.callerSpeaking=false;
    this.ownerTalk=0;
  }
  select(role){
    if(this.phase!=='idle'||!['company','owner'].includes(role))return false;
    this.role=role;
    return true;
  }
  apply({epoch,seq,role,event}){
    if(role!==this.role||!Number.isSafeInteger(epoch)||!Number.isSafeInteger(seq)||seq<1)return false;
    if(event==='incoming'){
      if(this.phase!=='idle'||epoch<=this.epoch)return false;
      this.epoch=epoch;
      this.seq=seq;
      this.phase='incoming';
      return true;
    }
    if(epoch!==this.epoch||seq<=this.seq||this.phase==='idle'||this.phase==='closing')return false;
    switch(event){
      case 'connected':
        if(this.phase!=='incoming')return false;
        this.phase='listening';break;
      case 'output_audio_buffer.started':
        if(this.phase==='incoming')return false;
        this.phase='speaking';break;
      case 'output_audio_buffer.stopped':
      case 'output_audio_buffer.cleared':
      case 'input_audio_buffer.speech_started':
        if(this.phase==='incoming')return false;
        this.phase='listening';break;
      case 'input_audio_buffer.speech_stopped':
        if(this.phase!=='listening')return false;
        this.phase='thinking';break;
      case 'ended':
      case 'failed':
        this.phase='closing';this.release=0;break;
      default:return false;
    }
    this.callerSpeaking=event==='input_audio_buffer.speech_started';
    this.seq=seq;
    return true;
  }
  // Each server message is a complete pose. A fresh stream can resume mid-call.
  sync(snapshot,fresh=false){
    if(!snapshot||this.role!=='owner')return false;
    const {epoch,seq,phase,callerSpeaking}=snapshot;
    if(!Number.isSafeInteger(epoch)||epoch<0||!Number.isSafeInteger(seq)||seq<0||
        typeof callerSpeaking!=='boolean'||!['idle','incoming','listening','thinking','speaking'].includes(phase))return false;
    if(!fresh&&(epoch<this.epoch||(epoch===this.epoch&&seq<this.seq)))return false;
    this.epoch=epoch;
    this.seq=seq;
    this.callerSpeaking=callerSpeaking&&phase==='listening';
    if(phase==='idle'){
      if(this.phase!=='idle'&&this.phase!=='closing'){
        this.phase='closing';
        this.release=0;
      }
    }else{
      this.phase=phase;
      this.release=0;
    }
    return true;
  }
  tick(seconds,live=false){
    const dt=Math.max(0,Math.min(seconds,.1));
    const toward=(x,target,speed)=>x+Math.sign(target-x)*Math.min(Math.abs(target-x),dt*speed);
    const external=this.role==='company',off=this.phase==='idle'||this.phase==='closing';
    const ringing=this.phase==='incoming';
    this.lift=toward(this.lift,off?0:ringing?.28:1,off?1.06:live?2.45:this.phase==='speaking'?2.9:1.55);
    this.talk=toward(this.talk,this.phase==='speaking'?1:0,14);
    if(off)this.release+=dt;
    if(!off)this.zoom=toward(this.zoom,1,live?2.35:1.05);
    else if(this.lift<.18||this.release>.84)this.zoom=toward(this.zoom,0,1.03);
    if(this.phase==='closing'&&!this.zoom&&!this.lift)this.phase='idle';
    const focus=external?7:0;
    const u=external?0:Math.min(1,Math.max(0,(this.zoom-.35)/.48));
    const split=u*u*(3-2*u);
    this.mobile=toward(this.mobile,!external&&!off&&this.zoom>(live?.33:.56)?1:0,live?2.35:1.3);
    this.ownerTalk=toward(this.ownerTalk,this.callerSpeaking&&this.mobile>.35&&!off?1:0,18);
    return {focus,on:off?[]:[focus],lift:this.lift,ring:ringing,split,mobile:this.mobile,abu:this.ownerTalk,
      sara:external?this.talk:0,nadim:external?0:this.talk};
  }
}
if(typeof module!=='undefined'&&module.exports)module.exports=OfficeCall;
