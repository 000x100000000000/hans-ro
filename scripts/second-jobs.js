// Shared by the preserved browser module and its server-side rules adapter.
// A promotion becomes an actual rank-2 job; first-job data remains recoverable.
function localSecondJobId(c) {return c.promotion??(Ie(c.job).rank===2?c.job:null);}
function localActivateSecond(c) {
  const next=c.promotion&&Ie(c.promotion);
  if(!next||next.rank!==2||next.base!==c.job||c.jobLevel<Wi(c.job))return false;
  c.localSecondJob={version:1,base:c.job,baseJobLevel:c.jobLevel,baseJobExp:c.jobExp??0};
  c.job=next.id;c.jobLevel=1;c.jobExp=0;
  delete c.promotion;delete c.spec;
  return true;
}

async function localResetSpecialization(c) {
  await Ys();
  const reply=await et('POST','op',{op:'secondSpecReset',char:c.id});
  Qo(se.id,reply.rev,reply.doc);
  const fresh=it(c.id);
  delete c.spec;Object.assign(c,fresh);
}

export const localSecondJobs={version:1,jobs:za.filter(c=>c.rank===2).map(c=>({id:c.id,base:c.base,name:c.name,nameF:c.nameF})),activate:localActivateSecond};
