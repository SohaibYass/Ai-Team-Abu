// Twilio inbound PCMU is one byte per sample at 8 kHz. Keep only a bounded
// window in RAM to pass a combined transfer + question to the next voice.
// VAD millisecond positions are relative to each Realtime socket, not the call.
export function createOfficeMic(){
  const ring=Buffer.alloc(8000*30);
  let position=0,earliest=0;
  return {
    append(payload){
      const bytes=Buffer.from(payload,'base64');
      const skip=Math.max(0,bytes.length-ring.length);
      const offset=(position+skip)%ring.length;
      const used=bytes.copy(ring,offset,skip);
      if(used+skip<bytes.length)bytes.copy(ring,0,used+skip);
      position+=bytes.length;
      earliest=Math.max(earliest,position-ring.length);
    },
    capture(startMs,endMs){
      const start=startMs*8,end=Math.min(position,endMs*8);
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<earliest||end<=start)return;
      const index=start%ring.length;
      const tail=Math.min(index+end-start,ring.length);
      const first=ring.subarray(index,tail);
      const remaining=end-start-first.length;
      earliest=end;
      return (remaining?Buffer.concat([first,ring.subarray(0,remaining)]):first).toString('base64');
    },
    clear(){
      ring.fill(0);
      earliest=position;
    }
  };
}
