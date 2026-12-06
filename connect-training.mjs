// Read-only profile matching and import planning. No writes or XP awards.
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
export function planRun(run, profile, projects, owners) {
  if(!profile || typeof profile.id!=='string' || !profile.id) return {state:'no-profile'};
  if(!run || typeof run.uid!=='string'||!/^[a-f0-9]{32}$/.test(run.uid)||
      !Number.isSafeInteger(run.levelId)||run.levelId<=0 ||
      !Number.isSafeInteger(run.timestamp)||run.timestamp<=0 ||
      !Number.isFinite(run.from)||!Number.isFinite(run.to)||run.from<0||run.to>100||run.from>run.to ||
      typeof run.practice!=='boolean'||typeof run.startPos!=='boolean') return {state:'invalid'};
  if(own(owners,run.uid))return {state:owners[run.uid]===profile.id?'duplicate':'other-profile'};
  const key='g'+run.levelId, project=own(projects,key)?projects[key]:null;
  if(!project || project.key!==key)return {state:'untracked'};
  if(project.paused||project.arch)return {state:'paused'};
  if(!Number.isFinite(project.created)||project.created<=0||run.timestamp*1000<project.created)return {state:'before-training'};
  if(run.reportedIntegrity==='assisted')return {state:'assisted'};
  if(run.reportedIntegrity!=='clear')return {state:'unknown'};
  if(!['death','complete'].includes(run.end))return {state:'unfinished'};
  const from=Math.ceil(run.from), to=Math.floor(run.to);
  if(to-from<3)return {state:'short'};
  if(from===0&&to===100&&(run.practice||run.startPos||run.end!=='complete'))return {state:'practice-full'};
  // The diagnostic stream does not certify integrity. Never enable credit
  // merely because an externally supplied field claims it is verified.
  return {state:'awaiting-verification',key,from,to,uid:run.uid};
}
export function planSnapshot(snapshot, profile, projects, owners={}) {
  const seen=new Set();
  return (snapshot?.runs||[]).map(run=>{
    if(run.uid&&seen.has(run.uid))return {run,decision:{state:'duplicate'}};
    if(run.uid)seen.add(run.uid);
    return {run,decision:planRun(run,profile,projects,owners)};
  });
}
