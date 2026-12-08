export const modeNames=['Cube','Ship','Ball','UFO','Wave','Robot','Spider','Swing'];
export const validActiveMs=value=>Number.isSafeInteger(value)&&value>=0&&value<=86400000;

export function decodeModeTrace(trace,from,to){
  if(!Array.isArray(trace)||trace.length<1||trace.length>48)return null;
  let last=-1;
  const clean=[];
  for(const event of trace){
    if(!Array.isArray(event)||event.length!==2)return null;
    const [at,state]=event;
    if(!Number.isFinite(at)||at<from||at>to||at<=last||
      !Number.isInteger(state)||state<0||state>0x1ff||((state&16)===0&&(state&480)!==0))return null;
    clean.push([at,state]);last=at;
  }
  return clean;
}

export function modeLabel(state){
  const player=bits=>((bits&8)?'Mini ':'')+modeNames[bits&7];
  return (state&16)?'Dual: '+player(state)+' + '+player(state>>5):player(state);
}

export function observedModeSegments(attempts){
  const run=attempts.filter(r=>!r.practice&&!r.startPos&&r.modeTrace?.length)
    .sort((a,b)=>(b.to-b.from)-(a.to-a.from)||b.timestamp-a.timestamp)[0];
  if(!run)return [];
  return run.modeTrace.map(([from,state],i)=>({
    from,to:run.modeTrace[i+1]?.[0]??run.to,label:modeLabel(state)
  })).filter(segment=>segment.to>segment.from);
}

export function observedTransitions(attempts){
  const events=new Map();
  for(const run of attempts){
    if(run.practice||run.startPos)continue;
    for(const [at,state] of run.modeTrace?.slice(1)||[]){
      const key=Math.round(at);
      if(key===0||key===100)continue;
      const event=events.get(key)||{at:key,counts:new Map()};
      event.counts.set(state,(event.counts.get(state)||0)+1);
      events.set(key,event);
    }
  }
  return [...events.values()].sort((a,b)=>a.at-b.at).map(event=>{
    const states=[...event.counts].sort((a,b)=>b[1]-a[1]);
    return {at:event.at,label:states.filter(([,n])=>n===states[0][1]).map(([state])=>modeLabel(state)).join(' / ')};
  });
}

export function skillPerformance(attempts){
  const groups=new Map();
  for(const r of attempts){
    if(r.practice||r.startPos||!r.modeTrace?.length)continue;
    for(let i=0;i<r.modeTrace.length;i++){
      const [at,state]=r.modeTrace[i],next=r.modeTrace[i+1]?.[0];
      if(next!==undefined&&next-at<1)continue;
      if(next===undefined&&r.end!=='death'&&r.to-at<1)continue;
      const label=modeLabel(state);
      const levels=groups.get(label)||new Map();
      const level=levels.get(r.levelId)||{seen:0,passes:0};
      level.seen++;if(next!==undefined||r.end==='complete')level.passes++;
      levels.set(r.levelId,level);groups.set(label,levels);
    }
  }
  return [...groups].map(([label,levels])=>{
    const used=[...levels.values()].filter(r=>r.seen>=5);
    const seen=[...levels.values()].reduce((sum,r)=>sum+r.seen,0);
    const rate=used.length>=2?used.reduce((sum,r)=>sum+r.passes/r.seen,0)/used.length:null;
    return {label,levels:used.length,seen,rate};
  }).sort((a,b)=>(b.rate??-1)-(a.rate??-1)||b.seen-a.seen||a.label.localeCompare(b.label));
}

export function sessionStats(attempts,dayOf){
  const sessions=[];
  let bestStart=0,bestSpan=0;
  for(const r of [...attempts].sort((a,b)=>a.timestamp-b.timestamp)){
    const day=dayOf(r.timestamp),previous=sessions.at(-1);
    if(!previous||r.timestamp-previous.last>1800||day!==previous.day)
      sessions.push({day,first:r.timestamp,last:r.timestamp,count:0,best:null,longest:0,clears:0,
        measured:0,activeMs:0,goals:[],bestRun:null,newBest:null,newLongest:null,spanTotal:0,spanCount:0,progressTotal:0,progressCount:0,startposGroups:{}});
    const s=sessions.at(-1);
    s.last=r.timestamp;s.count++;
    if(validActiveMs(r.activeMs)){s.activeMs+=r.activeMs;s.measured++}
    if(r.goals?.length)s.goals.push(...r.goals);
    if(!r.startPos&&!r.practice&&r.from===0){
      s.best=Math.max(s.best??0,r.to);
      s.progressTotal+=r.to;s.progressCount++;
      if(r.to>bestStart){bestStart=r.to;s.newBest=r.to}
    }
    if(!r.practice){
      const span=r.to-r.from;
      s.spanTotal+=span;s.spanCount++;
      if(r.startPos&&Number.isFinite(r.from)&&r.from>=0&&r.from<100){
        const key=String(Math.round(r.from*2));
        const group=s.startposGroups[key]??={count:0,total:0};
        group.count++;group.total+=span;
      }
      s.longest=Math.max(s.longest,span);
      if(span>bestSpan){bestSpan=span;s.newLongest=span}
      const score=[Number(isFullClear(r)),r.goals?.length||0,span];
      if(!s.bestRun||score.some((v,i)=>score.slice(0,i).every((n,j)=>n===s.bestRun.score[j])&&v>s.bestRun.score[i]))
        s.bestRun={from:r.from,to:r.to,end:r.end,goalCount:r.goals?.length||0,score};
    }
    if(isFullClear(r))s.clears++;
  }
  return sessions;
}


/** Compare the latest session with up to five earlier comparable sessions.
 * Pool attempts rather than weighting tiny and large sessions equally.
 * Inputs must already be scoped to one level and one attempt mode.
 */
export function sessionBaseline(sessions,mode){
  if(!['normal','startpos'].includes(mode)||!Array.isArray(sessions)||sessions.length<3)return null;
  const latest=sessions.at(-1),earlier=sessions.slice(-6,-1);
  if(mode==='startpos')return startposBaseline(latest,earlier);
  const countKey=mode==='normal'?'progressCount':'spanCount';
  const totalKey=mode==='normal'?'progressTotal':'spanTotal';
  const valid=s=>Number.isSafeInteger(s?.[countKey])&&s[countKey]>=0&&
    Number.isFinite(s[totalKey])&&s[totalKey]>=0&&s[totalKey]<=s[countKey]*100;
  if(!valid(latest)||latest[countKey]<5)return null;
  const history=earlier.filter(s=>valid(s)&&s[countKey]>0);
  const attempts=history.reduce((sum,s)=>sum+s[countKey],0);
  if(history.length<2||attempts<10)return null;
  const current=latest[totalKey]/latest[countKey];
  const average=history.reduce((sum,s)=>sum+s[totalKey],0)/attempts;
  return {current,average,delta:current-average,currentAttempts:latest[countKey],priorAttempts:attempts,priorSessions:history.length};
}

// Match start positions to half-percentage-point buckets and standardize the
// historical mean to the current mix of start positions. Never compare a late
// start with an early start merely because both were labelled Startpos.
function startposBaseline(latest,earlier){
  const valid=g=>Number.isSafeInteger(g?.count)&&g.count>0&&Number.isFinite(g.total)&&g.total>=0&&g.total<=g.count*100;
  let currentAttempts=0,priorAttempts=0,currentTotal=0,expectedTotal=0;
  const priorSessions=new Set();
  for(const [key,g] of Object.entries(latest.startposGroups||{})){
    if(!/^\d{1,3}$/.test(key)||+key>200||!valid(g))continue;
    const history=earlier.map((s,i)=>({i,group:s.startposGroups?.[key]})).filter(x=>valid(x.group));
    const n=history.reduce((sum,x)=>sum+x.group.count,0);
    if(n<3)continue;
    const total=history.reduce((sum,x)=>sum+x.group.total,0);
    currentAttempts+=g.count;priorAttempts+=n;currentTotal+=g.total;expectedTotal+=g.count*total/n;
    for(const x of history)priorSessions.add(x.i);
  }
  if(currentAttempts<5||priorAttempts<10||priorSessions.size<2)return null;
  const current=currentTotal/currentAttempts,average=expectedTotal/currentAttempts;
  return {current,average,delta:current-average,currentAttempts,priorAttempts,priorSessions:priorSessions.size};
}

// Conditional success only when the entire interval was available in one attempt.
function coverage(attempts,a,b){
  const windows=[false,true].map(startPos=>{
    const reached=attempts.filter(r=>r.startPos===startPos&&r.from<=a&&r.to>=a).slice(0,20);
    const passed=reached.filter(r=>r.to>b||(r.end==='complete'&&r.to>=b)).length;
    return {startPos,reached:reached.length,passed,rate:reached.length>=5?passed/reached.length:null};
  });
  const rated=windows.filter(w=>w.rate!==null);
  return {a,b,windows,rate:rated.length?Math.min(...rated.map(w=>w.rate)):null};
}

export function trainingReadiness(attempts,points,transitions=[]){
  const seen=new Set();
  const usable=attempts.filter(r=>{
    if(r.practice||!['death','complete'].includes(r.end)||seen.has(r.uid))return false;
    seen.add(r.uid);return true;
  }).sort((a,b)=>b.timestamp-a.timestamp);
  const sections=points.slice(1).map((b,i)=>coverage(usable,points[i],b));
  const assessed=sections.filter(s=>s.rate!==null);
  const ending=coverage(usable,Math.max(85,points.at(-2)??85),100);
  const links=transitions.map(t=>coverage(usable,Math.max(0,t.at-4),Math.min(100,t.at+4)));
  const ratedLinks=links.filter(s=>s.rate!==null);
  const weakest=assessed.slice().sort((a,b)=>a.rate-b.rate||a.a-b.a)[0];
  const best=usable.filter(r=>!r.startPos&&r.from===0).reduce((max,r)=>Math.max(max,r.to),0)/100;
  const longest=usable.reduce((max,r)=>Math.max(max,(r.to-r.from)/100),0);
  const continuous=.65*best+.35*longest;
  if(assessed.length<Math.ceil(sections.length/2)||!assessed.length)
    return {score:null,sections,ending,links,assessed:assessed.length,weakest,continuous};
  const mastery=assessed.reduce((sum,s)=>sum+s.rate*(s.b-s.a),0)/assessed.reduce((sum,s)=>sum+s.b-s.a,0);
  const transitionRate=ratedLinks.length?ratedLinks.reduce((sum,s)=>sum+s.rate,0)/ratedLinks.length:null;
  const components=[[mastery,55],[continuous,20],[ending.rate,15],[transitionRate,10]].filter(([rate])=>rate!==null);
  const average=100*components.reduce((sum,[rate,weight])=>sum+rate*weight,0)/components.reduce((sum,[,weight])=>sum+weight,0);
  const confidenceCap=assessed.length<sections.length||ending.rate===null?64:ratedLinks.length<links.length?84:100;
  const weakestRate=Math.min(weakest.rate,ending.rate??1,...ratedLinks.map(s=>s.rate));
  return {score:Math.round(Math.min(average,confidenceCap,45+55*weakestRate)),sections,ending,links,assessed:assessed.length,weakest,continuous};
}

export function extraPracticeGoal(project,hotspots){
  if(project.paused||project.arch||project.tasks.some(t=>t.optional&&t.s==='open'))return null;
  return hotspots.find(g=>
    !project.runs.some(run=>run.a<=g.from&&run.b>=g.to)&&
    !project.tasks.some(t=>t.m==='learn'&&
      ((t.a===g.from&&t.b===g.to)||(t.s==='open'&&t.a>=g.from&&t.b<=g.to&&t.a<=g.hotspotFrom&&t.b>=g.hotspotTo)))
  )??null;
}

export function isFullClear(r){
  return r.end==='complete'&&r.from===0&&r.to===100&&r.practice===false&&r.startPos===false;
}

export function updateRecords(profile,r){
  if(r.practice)return;
  const records=profile.connectRecords??={};
  const record=records['g'+r.levelId]??={};
  const best=record[r.startPos?'startpos':'normal']??={};
  if(!best.longest||r.to-r.from>best.longest.to-best.longest.from)
    best.longest={from:r.from,to:r.to,timestamp:r.timestamp};
  if(!r.startPos&&r.from===0&&(!best.progress||r.to>best.progress.to))
    best.progress={to:r.to,timestamp:r.timestamp};
  if(r.end==='complete'&&r.to===100&&(!best.ending||r.from<best.ending.from))
    best.ending={from:r.from,to:r.to,timestamp:r.timestamp};
  if(isFullClear(r)&&(!record.firstClear||r.timestamp<record.firstClear))record.firstClear=r.timestamp;
}

export function mergeRecords(...sources){
  const out={};
  const time=t=>Number.isSafeInteger(t)&&t>0&&t<=253402300799;
  const pct=p=>Number.isFinite(p)&&p>=0&&p<=100;
  for(const source of sources)for(const [key,r] of Object.entries(source||{}).slice(0,20000)){
    if(!/^g\d{1,15}$/.test(key)||Number(key.slice(1))<=22||!r||typeof r!=='object')continue;
    const level=out[key]??={};
    for(const mode of ['normal','startpos']){
      const current=r[mode];
      if(!current)continue;
      const best=level[mode]??={};
      const {longest,ending,progress}=current;
      if(time(longest?.timestamp)&&pct(longest.from)&&pct(longest.to)&&longest.to>=longest.from&&
        (!best.longest||longest.to-longest.from>best.longest.to-best.longest.from))
        best.longest={from:longest.from,to:longest.to,timestamp:longest.timestamp};
      if(time(ending?.timestamp)&&pct(ending.from)&&ending.to===100&&(!best.ending||ending.from<best.ending.from))
        best.ending={from:ending.from,to:100,timestamp:ending.timestamp};
      if(mode==='normal'&&time(progress?.timestamp)&&pct(progress.to)&&(!best.progress||progress.to>best.progress.to))
        best.progress={to:progress.to,timestamp:progress.timestamp};
    }
    if(time(r.firstClear)&&(!level.firstClear||r.firstClear<level.firstClear))level.firstClear=r.firstClear;
  }
  return out;
}

export function coachGoal(tasks,remaining,hotspots){
  return tasks.map(task=>{
    const left=remaining(task);
    const hotspot=hotspots.find(h=>task.a<=h.hotspotFrom&&task.b>=h.hotspotTo);
    return {task,left,hotspot};
  }).filter(x=>x.left>0).sort((a,b)=>Number(!!b.hotspot)-Number(!!a.hotspot)||
    a.task.st-b.task.st||a.left-b.left||a.task.a-b.task.a)[0];
}
