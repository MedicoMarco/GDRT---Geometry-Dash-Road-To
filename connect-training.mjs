// Match an observed run to an existing training project.
import {resolveStartPosRun} from './connect-startpos.mjs';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
// Personal section training accepts a clean, explicitly associated StartPos copy.
// Require the bridge's durable evidence AND only the geometry booking veto; other
// mode restrictions are not overridden. Exact records and completions remain separate.
export function isAssociatedSection(run){
  return run?.eligible!==true&&run?.startPosEvidence===true&&run.startPos===true&&run.practice===false&&
    run.reportedIntegrity==='clear'&&['death','complete'].includes(run.end)&&
    Array.isArray(run.integrityReasons)&&run.integrityReasons.length===1&&
    run.integrityReasons[0]==='Buchung: Geometrie der Kopie nicht verifiziert';
}
export function planRun(run, profile, projects, owners) {
  if(!profile || typeof profile.id!=='string' || !profile.id) return {state:'no-profile'};
  if(!run || typeof run.uid!=='string'||!/^[a-f0-9]{32}$/.test(run.uid)||
      !Number.isSafeInteger(run.levelId)||run.levelId<=0 ||
      !Number.isSafeInteger(run.timestamp)||run.timestamp<=0 ||
      !Number.isFinite(run.from)||!Number.isFinite(run.to)||run.from<0||run.to>100||run.from>run.to ||
      typeof run.practice!=='boolean'||typeof run.startPos!=='boolean') return {state:'invalid'};
  if(own(owners,run.uid))return {state:owners[run.uid]===profile.id?'duplicate':'other-profile'};
  // The built-in GD level IDs can collide with GDRT's catalog aliases.
  if(run.levelId<=22)return {state:'official-level'};
  run=resolveStartPosRun(run);
  if(!run)return {state:'ambiguous-startpos'};
  const key='g'+run.levelId, project=own(projects,key)?projects[key]:null;
  if(!project || project.key!==key)return {state:'untracked'};
  if(project.paused||project.arch)return {state:'paused'};
  if(project.cpDone&&Array.isArray(project.tasks)&&project.tasks.some(t=>t.a===0&&t.b===100&&t.s==='done'))return {state:'completed-training'};
  if(!Number.isFinite(project.created)||project.created<=0||run.timestamp*1000<project.created)return {state:'before-training'};
  if(run.reportedIntegrity==='assisted')return {state:'assisted'};
  if(run.reportedIntegrity!=='clear')return {state:'unknown'};
  if(!['death','complete'].includes(run.end))return {state:'unfinished'};
  const from=Math.ceil(run.from), to=Math.floor(run.to);
  if(to-from<3)return {state:'short'};
  if(from===0&&to===100&&(run.practice||run.startPos||run.end!=='complete'))return {state:'practice-full'};
  return {state:run.eligible===true||isAssociatedSection(run)?'eligible':'awaiting-verification',key,from,to,uid:run.uid};
}
export function planSnapshot(snapshot, profile, projects, owners={}) {
  const seen=new Set();
  return (snapshot?.runs||[]).map(run=>{
    if(run.uid&&seen.has(run.uid))return {run,decision:{state:'duplicate'}};
    if(run.uid)seen.add(run.uid);
    return {run,decision:planRun(run,profile,projects,owners)};
  });
}
