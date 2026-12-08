import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeSnapshot} from './connect-preview.mjs';
import {attachSessionGoals,attemptsFor,mergeLedgers,prepareBookings,readLedger} from './connect-receipts.mjs';
import {coachGoal,decodeModeTrace,extraPracticeGoal,modeLabel,observedTransitions,sessionBaseline,sessionStats,skillPerformance,trainingReadiness,updateRecords} from './training-performance.mjs';

const start=1796500000;
const sample=(overrides={})=>({
  uid:'1'.repeat(32),levelId:10109,timestamp:start,from:0,to:50,end:'death',
  practice:false,startPos:false,modeTrace:[[0,0],[20.15,4]],...overrides
});

test('optional mode telemetry validates ordered measured mode, mini and dual states',()=>{
  assert.equal(modeLabel(16+4+(9<<5)),'Dual: Wave + Mini Ship');
  for(const trace of [[[0,0],[20,4],[19,4]],[[0,0],[51,4]],[[0,32]],[[0,512]],[[0,-1]]])
    assert.equal(decodeModeTrace(trace,0,50),null);
  const raw={version:3,active:true,historySaved:true,levelId:10109,percent:50,practice:false,startPos:false,
    runs:[sample({integrity:'clear',eligible:true})]};
  assert.deepEqual(decodeSnapshot(raw).runs[0].modeTrace,[[0,0],[20.15,4]]);
  assert.deepEqual(observedTransitions([sample(),sample({practice:true,modeTrace:[[0,0],[29,7]]})]),[{at:20,label:'Wave'}]);
});

test('skill ratings require several observations on more than one level',()=>{
  const one=Array.from({length:5},()=>sample());
  assert.equal(skillPerformance(one).find(s=>s.label==='Cube').rate,null);
  const two=Array.from({length:5},()=>sample({levelId:13519,to:100,end:'complete'}));
  const stats=skillPerformance([...one,...two,...Array.from({length:60},()=>sample({startPos:true}))]);
  assert.equal(stats.find(s=>s.label==='Cube').rate,1);
  assert.equal(stats.find(s=>s.label==='Wave').rate,.5);
});

test('sessions split on idle time and day; records separate startpos, normal and practice',()=>{
  const p={};
  const rows=[sample(),sample({to:60,timestamp:start+30}),sample({to:73,timestamp:start+1900}),sample({to:100,end:'complete',timestamp:start+2000})];
  assert.deepEqual(sessionStats(rows,t=>t<start+1950?'a':'b').map(s=>[s.day,s.count,s.best]),[['a',2,60],['a',1,73],['b',1,100]]);
  for(const r of rows)updateRecords(p,r);
  updateRecords(p,sample({from:45,to:100,end:'complete',startPos:true}));
  updateRecords(p,sample({levelId:42,practice:true,to:100,end:'complete'}));
  const record=p.connectRecords.g10109;
  assert.equal(record.normal.progress.to,100);
  assert.equal(record.startpos.ending.from,45);
  assert.equal(record.firstClear,start+2000);
  assert.equal(p.connectRecords.g42,undefined);
  const backup={profiles:{p1:{}}};
  mergeLedgers(backup,{profiles:{p1:p}});
  assert.deepEqual(backup.profiles.p1.connectRecords,p.connectRecords);
});

test('only canonical exact normal clears can reserve an independent completion receipt',()=>{
  const db={profiles:{p1:{id:'p1',created:(start-100)*1000,train:{projects:{}}},p2:{id:'p2'}}};
  const valid=sample({to:100,end:'complete',eligible:true,reportedIntegrity:'clear'});
  const variants=[{to:99.999},{end:'death'},{practice:true},{startPos:true},{from:.01},
    {reportedIntegrity:'unknown'},{eligible:false},{levelId:1},{timestamp:start-101}];
  const runs=variants.map((v,i)=>({...valid,uid:(i+2).toString(16).repeat(32),...v}));
  const snap=r=>({version:3,historySaved:true,runs:r});
  const options={acceptCompletion:id=>id===10109};
  assert.equal(prepareBookings(db,'p1',snap([valid])).state,'unchanged');
  const result=prepareBookings(db,'p1',snap([...runs,valid,valid]),options);
  assert.deepEqual(result.completions,[{levelId:10109,timestamp:start}]);
  assert.equal(result.bookings.length,0);
  assert.deepEqual(Object.keys(readLedger(result.draft)),[valid.uid]);
  assert.deepEqual(attemptsFor(result.draft,'p1',10109)[0].modeTrace,valid.modeTrace);
  assert.equal(result.draft.profiles.p1.connectRecords.g10109.firstClear,start);
  assert.equal(prepareBookings(result.draft,'p1',snap([valid]),options).state,'unchanged');
  assert.equal(prepareBookings(result.draft,'p2',snap([valid]),options).state,'unchanged');
});

test('coach prioritizes open goals that span a supported weakness',()=>{
  const goals=[{a:0,b:20,st:1},{a:50,b:70,st:2}];
  assert.equal(coachGoal(goals,()=>1,[{hotspotFrom:55,hotspotTo:60}]).task,goals[1]);
  assert.equal(coachGoal(goals,t=>t===goals[0]?1:0,[{hotspotFrom:55,hotspotTo:60}]).task,goals[0]);
});

test('session report keeps play time coverage, best runs and exactly attributed goals',()=>{
  const db={profiles:{p1:{id:'p1',train:{projects:{g10109:{key:'g10109',created:(start-100)*1000}}}}}};
  const goal={a:5,b:20,mode:'learn'};
  const runs=[sample({activeMs:14000}),sample({uid:'2'.repeat(32),activeMs:3500,to:10,timestamp:start+4}),
    sample({uid:'3'.repeat(32),activeMs:-1,to:80,timestamp:start+40})]
    .map(r=>({...r,reportedIntegrity:'clear',eligible:true}));
  const ready=prepareBookings(db,'p1',{version:3,historySaved:true,runs});
  attachSessionGoals(ready.draft,runs[0].uid,[goal]);
  const observed=attemptsFor(ready.draft,'p1',10109);
  assert.deepEqual(observed.map(r=>r.activeMs),[14000,3500,undefined]);
  const [s]=sessionStats(observed,()=>'today');
  assert.equal(s.count,3);
  assert.equal(s.activeMs,17500);
  assert.equal(s.measured,2);
  assert.equal(s.newBest,80);
  assert.equal(s.newLongest,80);
  assert.equal(s.bestRun.to,50);
  assert.deepEqual(s.goals,[goal]);
});

test('readiness requires independent comparable attempts and caps unobserved endings and weak sections',()=>{
  const cuts=[0,25,50,75,100];
  const many=(r,n=8)=>Array.from({length:n},(_,i)=>sample({uid:(i+1).toString(16).padStart(32,'0'),...r}));
  assert.equal(trainingReadiness(many({to:100,end:'complete'},4),cuts).score,null);
  assert.equal(trainingReadiness(many({to:100,end:'complete',practice:true}),cuts).score,null);
  const none=trainingReadiness(many({to:64}),cuts);
  assert.equal(none.ending.rate,null);
  assert.ok(none.score<=64);
  assert.deepEqual(none.sections.map(s=>s.rate),[1,1,0,null]);
  const boundary=trainingReadiness(many({to:100,end:'death'}),cuts,[{at:50}]);
  assert.equal(boundary.ending.rate,0);
  assert.ok(boundary.score<=45);
  const ready=trainingReadiness(many({to:100,end:'complete'}),cuts,[{at:50}]);
  assert.equal(ready.score,100);
});

test('additional practice is optional and stops when the area already has a goal or run',()=>{
  const focus={from:20,to:35,hotspotFrom:25,hotspotTo:30};
  const pr={tasks:[],runs:[]};
  assert.equal(extraPracticeGoal(pr,[focus]),focus);
  assert.equal(extraPracticeGoal({...pr,runs:[{a:19,b:35}]},[focus]),null);
  assert.equal(extraPracticeGoal({...pr,tasks:[{m:'learn',a:23,b:31,s:'open'}]},[focus]),null);
  assert.equal(extraPracticeGoal({...pr,tasks:[{m:'learn',a:62,b:77,s:'open',optional:true}]},[focus]),null);
});

test('rolling session baseline compares pooled comparable attempts and excludes sparse or practice data',()=>{
  const rows=[];
  const add=(offset,n,to,extra={})=>{
    for(let i=0;i<n;i++)rows.push(sample({timestamp:start+offset+i,to,...extra}));
  };
  add(0,5,20);add(2000,15,60);add(4000,5,70);
  const sessions=sessionStats(rows,()=>'today');
  assert.deepEqual(sessionBaseline(sessions,'normal'),{
    current:70,average:50,delta:20,currentAttempts:5,priorAttempts:20,priorSessions:2
  });
  assert.equal(sessionBaseline(sessions.slice(1),'normal'),null);
  assert.equal(sessionBaseline(sessions,'practice'),null);
  assert.equal(sessionBaseline([...sessions.slice(0,-1),{...sessions.at(-1),progressCount:4,progressTotal:280}],'normal'),null);
  const startpos=sessionStats(rows.map(r=>({...r,from:10,startPos:true})),()=>'today');
  assert.equal(sessionBaseline(startpos,'normal'),null);
  assert.equal(sessionBaseline(startpos,'startpos').delta,20);
});

test('Startpos baseline excludes unmatched positions and reweights historical mix',()=>{
 const rows=[];
 const start=1700000000;
 const add=(offset,n,from,to)=>{
   for(let i=0;i<n;i++)rows.push(sample({timestamp:start+offset+i,from,to,startPos:true}));
 };
 add(0,10,20,50);add(2000,10,20,50);add(4000,5,20,60);add(4000,10,80,100);
 const baseline=sessionBaseline(sessionStats(rows,()=>'today'),'startpos');
 assert.deepEqual(baseline,{current:40,average:30,delta:10,currentAttempts:5,priorAttempts:20,priorSessions:2});
 assert.equal(sessionBaseline(sessionStats(rows.filter(r=>r.from===80||r.timestamp<start+4000),()=>'today'),'startpos'),null);
});
test('Startpos historical averages are standardized to current position distribution',()=>{
 const rows=[],start=1700000000;
 const add=(offset,n,from,to)=>{for(let i=0;i<n;i++)rows.push(sample({timestamp:start+offset+i,from,to,startPos:true}));};
 add(0,15,10,50);add(0,3,80,90);
 add(2000,15,10,50);add(2000,3,80,90);
 add(4000,2,10,50);add(4000,8,80,90);
 const result=sessionBaseline(sessionStats(rows,()=>'today'),'startpos');
 assert.equal(result.current,16);
 assert.equal(result.average,16);
 assert.equal(result.delta,0);
});
