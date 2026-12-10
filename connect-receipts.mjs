// Prepare a draft that the profile editor can apply and commit in one write.
import {planRun} from './connect-training.mjs';
import {resolveStartPosRun} from './connect-startpos.mjs';
import {decodeModeTrace,isFullClear,mergeRecords,updateRecords,validActiveMs} from './training-performance.mjs';
export * as performance from './training-performance.mjs';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
const uidOK=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
export const ledgerLimit=100000;

// Independent evidence, never a training reward. Bounded for browser storage.
export const attemptLimit=3000;
const pct=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
function validAttempt(r){
  return r&&typeof r.profileId==='string'&&r.profileId.length>0&&r.profileId.length<=200&&
    Number.isSafeInteger(r.levelId)&&r.levelId>22&&Number.isSafeInteger(r.timestamp)&&r.timestamp>0&&r.timestamp<=253402300799&&
    pct(r.from)&&pct(r.to)&&r.from<=r.to&&['death','complete'].includes(r.end)&&
    typeof r.practice==='boolean'&&typeof r.startPos==='boolean';
}
export function readAttempts(db){
  const raw=db?.connectAttempts, entries=Object.create(null);
  if(raw===undefined)return entries;
  if(!raw||raw.v!==1||!raw.entries||typeof raw.entries!=='object'||Array.isArray(raw.entries))throw Error('Ungültige Attempt-Historie');
  const pairs=Object.entries(raw.entries);
  if(pairs.length>attemptLimit)throw Error('Attempt-Historie zu groß');
  for(const [id,r] of pairs){
    if(!uidOK(id)||!validAttempt(r))throw Error('Ungültiger Attempt');
    entries[id]=attemptEvidence(r,r.profileId);
    if(Array.isArray(r.goals)){
      const goals=r.goals.slice(0,300).filter(g=>g&&pct(g.a)&&pct(g.b)&&g.b>g.a&&['learn','cons'].includes(g.mode));
      if(goals.length)entries[id].goals=goals.map(({a,b,mode})=>({a,b,mode}));
    }
  }
  return entries;
}
export function attemptsFor(db,profileId,levelId,{includeApproximate=false}={}){
  return Object.entries(readAttempts(db)).filter(([,r])=>r.profileId===profileId&&(levelId==null||r.levelId===levelId)&&(includeApproximate||!r.approximate))
    .map(([uid,r])=>({uid,...r})).sort((a,b)=>a.timestamp-b.timestamp||a.uid.localeCompare(b.uid));
}
function observeAttempt(run,p,owners,entries){
  if(!run||!uidOK(run.uid)||run.reportedIntegrity!=='clear'||(run.eligible!==true&&!(run.startPosEvidence===true&&run.startPos===true&&run.practice===false)))return null;
  const r=attemptEvidence({...run,approximate:run.eligible!==true},p.id);
  if(!validAttempt(r)||own(entries,run.uid)||(own(owners,run.uid)&&owners[run.uid]!==p.id))return null;
  const key='g'+r.levelId,projects=p.train?.projects||{};
  const project=own(projects,key)?projects[key]:null;
  if(!project||project.key!==key||project.paused||project.arch||!Number.isFinite(project.created)||project.created<=0||r.timestamp*1000<project.created)return null;
  return r;
}
function attemptEvidence(run,profileId){
  const {levelId,timestamp,from,to,end,practice,startPos}=run;
  const modeTrace=!practice&&decodeModeTrace(run.modeTrace,from,to);
  return {profileId,levelId,timestamp,from,to,end,practice,startPos,
    ...(run.approximate===true&&startPos&&!practice?{approximate:true}:{}),
    ...(modeTrace?{modeTrace}:{}),...(validActiveMs(run.activeMs)?{activeMs:run.activeMs}:{})};
}
// Practice checkpoint jumps are not guaranteed contiguous; exclude from these metrics.
export function deathHeatmap(attempts,step=5,{mode='normal',minSamples=5}={}){
  if(!Number.isInteger(step)||step<1||step>100||100%step!==0||!Number.isInteger(minSamples)||minSamples<1||!['normal','startpos'].includes(mode))throw Error('Ungültige Heatmap-Parameter');
  const bins=Array.from({length:100/step},(_,i)=>({from:i*step,to:(i+1)*step,reached:0,deaths:0}));
  const seen=new Set();
  for(const r of attempts){
    if(!validAttempt(r)||!uidOK(r.uid)||seen.has(r.uid)||r.practice||r.startPos!==(mode==='startpos'))continue;
    seen.add(r.uid);
    const first=Math.min(bins.length-1,Math.floor(r.from/step));
    const last=Math.min(bins.length-1,Math.floor(r.to/step));
    for(let i=first;i<=last;i++)bins[i].reached++;
    if(r.end==='death')bins[last].deaths++;
  }
  return bins.map(b=>({...b,rate:b.reached?b.deaths/b.reached:null,reliable:b.reached>=minSamples}));
}

export function readLedger(db){
  const raw=db?.connectReceipts;
  const owners=Object.create(null);
  if(raw===undefined)return owners;
  if(!raw||raw.v!==1||!raw.owners||typeof raw.owners!=='object'||Array.isArray(raw.owners))throw Error('Ungültiger Buchungsnachweis');
  const entries=Object.entries(raw.owners);
  if(entries.length>ledgerLimit)throw Error('Buchungsnachweis zu groß');
  for(const [id,p] of entries){
    if(!uidOK(id)||typeof p!=='string'||!p||p.length>200)throw Error('Ungültiger Buchungsnachweis');
    owners[id]=p;
  }
  return owners;
}
export function mergeLedgers(backup,current){
  for(const [id,p] of Object.entries(backup.profiles||{})){
    const latest=current.profiles?.[id]?.connectRecords;
    if(p.connectRecords||latest)p.connectRecords=mergeRecords(p.connectRecords,latest);
  }
  if(backup.connectReceipts===undefined&&current.connectReceipts===undefined&&backup.connectAttempts===undefined&&current.connectAttempts===undefined)return;
  const owners={...readLedger(backup),...readLedger(current)};
  if(Object.keys(owners).length>ledgerLimit)throw Error('Buchungsnachweis zu groß');
  backup.connectReceipts={v:1,owners};
  if(backup.connectAttempts!==undefined||current.connectAttempts!==undefined){
    const entries={...readAttempts(backup),...readAttempts(current)};
    if(Object.keys(entries).length>attemptLimit)throw Error('Attempt-Historie zu groß');
    for(const [id,r] of Object.entries(entries))if(own(owners,id)&&owners[id]!==r.profileId)delete entries[id];
    backup.connectAttempts={v:1,entries};
  }
}
export function adjustTrainingGoals(project,attempts,paid={}){
  if(!project||project.paused||project.arch||!Array.isArray(project.tasks)||!Array.isArray(project.runs))return 0;
  // New plans adapt section lengths, not learning repetition requirements.
  if(project.planV===4)return 0;
  let changed=0;
  const levelId=Number(project.key?.slice(1)),seen=new Set();
  if(!/^g[0-9]+$/.test(project.key)||levelId<=22)return 0;
  const recent=attempts.filter(r=>{
    if(!r||r.levelId!==levelId||r.practice!==false||typeof r.startPos!=='boolean'||!['death','complete'].includes(r.end)||!Number.isFinite(r.timestamp)||r.timestamp*1000<project.created||!Number.isFinite(r.from)||!Number.isFinite(r.to)||r.from<0||r.to>100||r.to<r.from||typeof r.uid!=='string'||seen.has(r.uid))return false;
    seen.add(r.uid);return true;
  }).sort((a,b)=>b.timestamp-a.timestamp||a.uid.localeCompare(b.uid));
  for(const t of project.tasks){
    if(t.s!=='open'||t.custom||t.optional||t.paid||t.autoReason==='strong'||!Number.isInteger(t.autoBase)||
      t.n!==t.autoBase+(t.autoReason==='hard'?1:0)||!Number.isInteger(t.a)||!Number.isInteger(t.b)||t.a<0||t.b>100||t.b<=t.a)continue;
    if(t.m==='learn'?(project.lpDone||![1,2].includes(t.n)||t.b-t.a>25):(t.m!=='cons'||!project.lpDone||project.cpDone||![5,6].includes(t.n)))continue;
    const key=n=>project.key+'|'+t.m+'|'+t.a+'-'+t.b+'|'+n;
    if(paid[key(t.n)]||paid[key(t.autoBase)])continue;
    const credit=project.runs.reduce((n,r)=>n+(r.a<=t.a&&r.b>=t.b?Math.max(0,Number(r.c)||0):0),0);
    // Compare modes separately; use only attempts starting at/before the target.
    const windows=[false,true].map(mode=>recent.filter(r=>r.startPos===mode&&r.from<=t.a&&r.to>=t.a).slice(0,20)).filter(w=>w.length>=8).map(w=>({n:w.length,passes:w.filter(r=>r.to>=t.b&&(t.b!==100||r.end==='complete')).length}));
    if(!windows.length)continue;
    const hard=windows.some(w=>w.n-w.passes>=6&&w.passes/w.n<=.25);
    const recovering=t.autoReason==='hard'||t.m==='learn';
    const minSuccessRate=recovering ? 0.83 : 0.75;
    const strong=windows.every(w=>w.passes/w.n>=minSuccessRate)&&
      (!recovering||windows.some(w=>w.n>=12&&w.passes>=10));
    let next=t.n,reason='';
    if(hard&&!t.autoReason&&credit===0&&t.n<(t.m==='learn'?2:6)){next++;reason='hard';}
    else if(!hard&&strong&&t.n===(t.m==='learn'?2:6)){next--;reason='strong';}
    if(next===t.n||paid[key(next)])continue;
    t.n=next;t.autoReason=reason;changed++;
  }
  return changed;
}

export function prepareBookings(db,profileId,snapshot,{acceptCompletion=()=>false}={}){
  if(snapshot?.version!==3||snapshot.historySaved!==true)return {state:'diagnostic'};
  const owners=readLedger(db);
  const p=own(db?.profiles,profileId)?db.profiles[profileId]:null;
  if(!p||p.id!==profileId)return {state:'no-profile'};
  let receiptSlots=ledgerLimit-Object.keys(owners).length;
  const bookings=[],completions=[],affectedLevels=new Set(),recordAttempts=[],latestAttempts=new Map();
  const entries=readAttempts(db);
  let remaining=attemptLimit-Object.keys(entries).length,attemptsAdded=0,attemptsFull=false;
  let full=false;
  for(const rawRun of snapshot.runs){
    const run=resolveStartPosRun(rawRun);
    if(!run)continue;
    if(own(entries,run?.uid)&&entries[run.uid].profileId!==profileId)continue;
    const completion=run&&validAttempt({...run,profileId})&&uidOK(run.uid)&&run.reportedIntegrity==='clear'&&run.eligible===true&&
      isFullClear(run)&&(!p.created||run.timestamp*1000>=p.created)&&!own(owners,run.uid)&&acceptCompletion(run.levelId);
    const decision=planRun(run,p,p.train?.projects||{},owners);
    const canReserve=receiptSlots>0;
    const observed=observeAttempt(run,p,owners,entries)||
      (completion&&canReserve&&!own(entries,run.uid)?attemptEvidence(run,profileId):null);
    if(observed){
      if(!observed.approximate)recordAttempts.push(observed);
      if(remaining>0){
        entries[run.uid]=observed;remaining--;attemptsAdded++;affectedLevels.add(observed.levelId);
        const latest=latestAttempts.get(observed.levelId);
        if(!latest||observed.timestamp>=latest.timestamp)latestAttempts.set(observed.levelId,{uid:run.uid,timestamp:observed.timestamp});
      }
      else attemptsFull=true;
    }
    if(!completion&&decision.state!=='eligible')continue;
    if(!canReserve){full=true;continue;}
    owners[run.uid]=profileId;
    receiptSlots--;
    if(completion){
      completions.push({levelId:run.levelId,timestamp:run.timestamp});
      recordAttempts.push(run);
    }
    if(decision.state!=='eligible')continue;
    bookings.push({key:decision.key,record:{
      t:run.timestamp*1000,a:decision.from,b:decision.to,c:1,
      connectUid:run.uid,practice:run.practice,startPos:run.startPos
    }});
  }
  let records;
  if(recordAttempts.some(r=>!r.practice)){
    const profile={connectRecords:mergeRecords(p.connectRecords)};
    if(!p.connectRecords)for(const r of Object.values(entries))if(r.profileId===profileId&&!r.approximate)updateRecords(profile,r);
    for(const r of recordAttempts)updateRecords(profile,r);
    if(JSON.stringify(profile.connectRecords)!==JSON.stringify(p.connectRecords))records=profile.connectRecords;
  }
  if(!bookings.length&&!attemptsAdded&&!completions.length&&!records)return {state:full?'ledger-full':'unchanged',attemptsFull};
  const draft=structuredClone(db);
  draft.connectReceipts={v:1,owners:{...owners}};
  if(attemptsAdded)draft.connectAttempts={v:1,entries:{...entries}};
  if(records)draft.profiles[profileId].connectRecords=records;
  bookings.sort((a,b)=>a.record.t-b.record.t);
  return {state:'prepared',draft,bookings,completions,full,attemptsAdded,attemptsFull,affectedLevels:[...affectedLevels],latestAttempts};
}

export function attachSessionGoals(draft,uid,goals){
  if(!goals.length||!uidOK(uid))return;
  const attempt=draft.connectAttempts?.entries?.[uid];
  if(attempt)attempt.goals=[...(attempt.goals||[]),...goals].slice(0,300);
}

export function hotspotGoals(bins) {
  // Conservative 90% Wilson lower bound, for prioritization rather than a forecast.
  const z=1.6448536269514722;
  const candidates=bins.filter(b=>Number.isInteger(b.reached)&&Number.isInteger(b.deaths)&&b.reached>=8&&b.deaths>=3&&b.deaths<=b.reached&&Number.isInteger(b.from)&&Number.isInteger(b.to)&&b.from>=0&&b.to<=100&&b.to-b.from===5).map(b=>{
    const n=b.reached,p=b.deaths/n,z2=z*z;
    const score=(p+z2/(2*n)-z*Math.sqrt((p*(1-p)+z2/(4*n))/n))/(1+z2/n);
    return {...b,score};
  }).filter(b=>b.score>=0.15).sort((a,b)=>b.score-a.score||b.reached-a.reached||a.from-b.from);
  const goals=[];
  for(const b of candidates){
    const from=Math.max(0,Math.min(85,b.from-5)),to=from+15;
    if(goals.some(g=>from<g.to&&to>g.from))continue;
    goals.push({from,to,hotspotFrom:b.from,hotspotTo:b.to,deaths:b.deaths,reached:b.reached,score:b.score});
    if(goals.length===2)break;
  }
  return goals;
}

export function trainingHotspots(db,profileId,levelId){
  const attempts=attemptsFor(db,profileId,levelId);
  const candidates=['normal','startpos'].flatMap(mode=>
    hotspotGoals(deathHeatmap(attempts,5,{mode})).map(goal=>({...goal,mode}))
  ).sort((a,b)=>b.score-a.score||b.reached-a.reached||a.hotspotFrom-b.hotspotFrom);
  const selected=[];
  for(const candidate of candidates){
    if(selected.some(goal=>candidate.from<goal.to&&candidate.to>goal.from))continue;
    selected.push(candidate);
    if(selected.length===2)break;
  }
  return selected;
}

export function heatmapHtml(db,profileId,levelId,mode="both",{since=0,performance=false}={}){
  const attempts=attemptsFor(db,profileId,levelId,{includeApproximate:true}).filter(r=>r.timestamp>=since);
  const scope=Object.keys(readAttempts(db)).length;
  const panel=(mode,label)=>{
    const bins=deathHeatmap(attempts,5,{mode,minSamples:5});
    const count=attempts.filter(r=>!r.practice&&r.startPos===(mode==='startpos')).length;
    const approximate=mode==='startpos'?attempts.filter(r=>r.approximate&&!r.practice&&r.startPos).length:0;
    const reliable=bins.filter(b=>b.reliable&&b.deaths>0).sort((a,b)=>b.rate-a.rate||b.reached-a.reached||a.from-b.from).slice(0,3);
    const suggestions=hotspotGoals(bins);
    const suggestedHtml=suggestions.length?'<div style="margin-top:8px"><b>Empfohlene Lernruns</b>'+suggestions.map(g=>`<div class="row"><b>${g.from}–${g.to} %</b><span class="note">Schwachstelle ${g.hotspotFrom}–${g.hotspotTo} % · ${g.deaths}/${g.reached} Tode</span></div>`).join('')+'<p class="note">15-%-Vorschläge mit Vor- und Nachlauf, am Levelrand verschoben. Statistische Schwachstellen, keine erkannten Drops oder Gamemodes. Bestehende Ziele bleiben unverändert.</p></div>':'<p class="note">Noch kein belastbarer Lernrun-Vorschlag (mind. 8 Beobachtungen, 3 Tode und konservative Fehlerrate).</p>';
    const color=b=>b.rate===null?'#596174':`hsl(${Math.round(120*(1-b.rate))} 65% ${b.reliable?42:31}%)`;
    const cells=bins.map(b=>{
      const rate=b.rate===null?'keine Daten':Math.round(b.rate*100)+' %';
      const desc=b.from+'–'+b.to+' %: '+b.deaths+' Tode / '+b.reached+' erreicht · '+rate+(b.reached&&!b.reliable?' · kleine Stichprobe':'');
      return `<span aria-label="${desc}" title="${desc}" style="display:block;min-width:0;height:26px;border-radius:3px;background:${color(b)};${b.reached&&!b.reliable?'opacity:.65;border:1px dashed currentColor':''}"></span>`;
    }).join('');
    return `<div style="margin-top:12px"><div class="row"><b>${label}</b><span class="note">${count} beobachtete Attempts${approximate?` · ${approximate} ungefähr zugeordnet (ohne XP)`:""}</span></div><div style="display:grid;grid-template-columns:repeat(20,minmax(0,1fr));gap:2px;margin:6px 0" role="group" aria-label="Heatmap ${label}">${cells}</div><div style="display:flex;justify-content:space-between" class="note"><span>0 %</span><span>25 %</span><span>50 %</span><span>75 %</span><span>100 %</span></div><details style="margin-top:8px"><summary class="note">Schwachstellen und Lernrun-Vorschläge${reliable.length?` · ${reliable.length} auffällig`:""}</summary>${reliable.length?`<p class="note" style="margin-bottom:4px">Höchste beobachtete Fehlerquoten (mind. 5 erreichte Attempts):</p>${reliable.map(b=>`<div class="row"><b>${b.from}–${b.to} %</b><span class="note">${b.deaths}/${b.reached} Tode · ${Math.round(b.rate*100)} %</span></div>`).join('')}`:'<p class="note">Noch keine ausreichend belegte Schwachstelle.</p>'}${suggestedHtml}</details><details><summary class="note">Alle Abschnitte und Stichproben</summary><div style="max-height:240px;overflow:auto">${bins.map(b=>`<div class="row"><span>${b.from}–${b.to} %</span><span class="note">${b.deaths}/${b.reached} Tode · ${b.rate===null?'–':Math.round(b.rate*100)+' %'}${b.reached&&!b.reliable?' · vorläufig':''}</span></div>`).join('')}</div></details></div>`;
  };
  return `<div class="box" id="${performance?'performanceDeathHeatmap':'deathHeatmap'}" style="margin-bottom:14px"><h3 style="margin-top:0">Death Heatmap</h3><div class="row note" style="gap:8px;flex-wrap:wrap"><span>🟩 niedrig</span><span>🟥 hoch</span><span>Grau: keine Daten</span><span>Gestrichelt: &lt;5 Beobachtungen</span></div><details><summary class="note">Wie wird die Heatmap berechnet?</summary><p class="note">Tode relativ zu erreichten 5-%-Abschnitten. Gespeicherte, cheatfreie Versuche; kein vollständiger Attempt-Zähler. Ungefähr zugeordnete StartPos-Kopien sind nur Trainingsbeobachtungen, keine verifizierten Rekorde oder XP-Runs. Practice mit Checkpoint-Sprüngen wird nicht als durchgehender Run gewertet.</p></details>${scope>=attemptLimit?'<p class="warn">Attempt-Historie voll. Neue Versuche können fehlen; Trainingsbuchungen bleiben unabhängig.</p>':''}${mode==='startpos'?'':panel('normal','Normal Mode')}${mode==='normal'?'':panel('startpos','Startpos')}</div>`;
}
