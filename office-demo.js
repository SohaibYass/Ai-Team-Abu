// Shared by the portable presentation and the local call service. Fictional data only.
const officeDemo=(()=>{
  const course='التصوير للمبتدئين',total=25,pending=3;
  const enrollment=Object.freeze({course,total,pending,confirmed:total-pending});
  const desks=[
    ['nadim','نديم','cedar'],
    ['tax','الضرائب','sage'],
    ['travel','السفر','ash'],
    ['leen','لين، الأكاديميّة','marin'],
    ['affiliate','العمولات','echo'],
    ['content','المحتوى','verse'],
    ['partners','الشراكات','ballad'],
    ['sara','سارة، الاستقبال','coral']
  ].map(([speaker,label,voice],id)=>Object.freeze({id,speaker,label,voice}));
  return Object.freeze({desks:Object.freeze(desks),enrollment});
})();
if(typeof module!=='undefined'&&module.exports)module.exports=officeDemo;
