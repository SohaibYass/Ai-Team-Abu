// The PC preview and the exported cut advance through the same phone conversation.
function makeTrailer(floor){
  const {total,pending,confirmed}=officeDemo.enrollment;
  const lines=[
    [0,2,'','تمن غرف. قديش بدّك وقت لتعرف شو ناطرَك؟'],
    [2,3.55,'نديم','أهلين أبو شقرا، معك نديم.'],
    [3.65,5.75,'أبو شقرا','نديم، حوّلني عَ لين.'],
    [6.45,8,'لين','أهلا أبو شقرا، معك لين.'],
    [8.15,10.45,'أبو شقرا','قدّيش سجّلوا بدورة التصوير للمبتدئين؟'],
    [10.6,13.3,'لين','عنا '+total+' مسجّل، منّن '+confirmed+' أكّدوا.'],
    [13.45,15.2,'أبو شقرا','وقدّيش بعد ناطرين؟'],
    [15.3,17.1,'لين','بعد في '+pending+' ناطرين التأكيد.'],
    [17.25,19.1,'أبو شقرا','تمام، رجّعيني لنديم.'],
    [19.9,22.55,'نديم','بدّك حضّر مسوّدة تذكير للتلاتة؟'],
    [22.65,25,'','فريقك كلّه، بمكالمة وحدة.']
  ];
  const clamp=k=>Math.min(1,Math.max(0,k));
  const ease=k=>clamp(k)**2*(3-2*clamp(k));
  return function frame(t){
    const row=lines.find(([a,b])=>t>=a&&t<b);
    const speaker=row?.[2];
    const direct=t>=5.75&&t<19.1,focus=direct?3:0;
    const enter=clamp((t-.75)/1.32),exit=clamp((t-22.22)/1.26);
    const switchIn=clamp((t-5.75)/.86),switchOut=clamp((t-19.1)/.86);
    const amount=ease((t-10.43)/.48)-ease((t-18.64)/.48);
    const split=ease((t-1.42)/.73)-ease((t-22.35)/.56);
    const phone=ease((t-1.4)/.86)-ease((t-22.1)/.78);
    const nadim=floor.inside(0,t),leen=floor.inside(3,t),home=floor.home();
    const camera=exit>0?floor.travel(nadim,home,exit):switchOut>0?floor.travel(leen,nadim,switchOut):
      switchIn>0?floor.travel(nadim,leen,switchIn):floor.travel(home,nadim,enter);
    const talk=Number(speaker==='نديم'||speaker==='لين');
    return {camera,focus,on:[focus],lift:phone,split,seconds:Math.max(0,t-2),
      ring:t<1.6&&t>.6,abu:Number(speaker==='أبو شقرا'),sara:0,nadim:direct?0:talk,leen:direct?talk:0,
      consult:amount,ended:t>22.35,ad:true,
      title:t<1.8||t>22.62?'مكتب أبو شقرا':direct?'مباشرة مع لين':'مباشرة مع نديم',
      row:row&&{speaker,text:row[3]}};
  };
}
