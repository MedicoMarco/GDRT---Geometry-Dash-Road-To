import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeLedgers, prepareBookings, readLedger, attemptsFor, deathHeatmap, readAttempts, heatmapHtml, hotspotGoals, trainingHotspots, adjustTrainingGoals} from './connect-receipts.mjs';

const run={uid:'0123456789abcdef0123456789abcdef',levelId:123,timestamp:1796550000,
  from:20,to:80,practice:true,startPos:true,end:'death',reportedIntegrity:'clear',eligible:true};
const second={...run,uid:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'};
const profile=id=>({id,xpLog:[],train:{projects:{g123:{key:'g123',created:1796549000000,runs:[]}}}});
const db={v:2,profiles:{p1:profile('p1'),p2:profile('p2')}};
const snapshot=(runs,overrides)=>({version:3,historySaved:true,runs,...overrides});

test('learning plan uses only supported hotspots for the same profile and level',()=>{
  const entries={};
  function add(count,props){
    for(let i=0;i<count;i++){
      const uid=Object.keys(entries).length.toString(16).padStart(32,'0');
      entries[uid]={profileId:'p1',levelId:123,timestamp:run.timestamp,from:0,to:61,
        end:'death',practice:false,startPos:false,...props};
    }
  }
  add(8,{});
  add(8,{from:55,startPos:true});
  add(8,{from:30,to:36,startPos:true});
  add(8,{to:11,practice:true});
  add(8,{to:16,profileId:'p2'});
  add(8,{to:22,levelId:124});
  add(7,{from:76,to:81,startPos:true});
  const evidence={connectAttempts:{v:1,entries}};
  assert.deepEqual(trainingHotspots(evidence,'p1',123).map(g=>[g.from,g.to,g.mode]),[
    [30,45,'startpos'],[55,70,'normal']
  ]);
  assert.deepEqual(trainingHotspots(evidence,'unrelated',123),[]);
});

test('stage a whole batch with one receipt per unique valid run',()=>{
  const result=prepareBookings(db,'p1',snapshot([run,run,second]));
  assert.equal(result.state,'prepared');
  assert.deepEqual(result.bookings.map(b=>b.record.connectUid),[run.uid,second.uid]);
  assert.deepEqual(result.bookings[0],{key:'g123',record:{
    t:1796550000000,a:20,b:80,c:1,connectUid:run.uid,practice:true,startPos:true
  }});
  assert.equal(readLedger(result.draft)[run.uid],'p1');
  assert.equal(db.connectReceipts,undefined);
  assert.notEqual(result.draft.profiles,db.profiles);
  assert.deepEqual(result.draft.profiles,db.profiles);
});

test('persistent receipts block repeat snapshots, including across profiles and after deletion',()=>{
  const committed=JSON.parse(JSON.stringify(prepareBookings(db,'p1',snapshot([run])).draft));
  assert.equal(prepareBookings(committed,'p1',snapshot([run])).state,'unchanged');
  assert.equal(prepareBookings(committed,'p2',snapshot([run])).state,'unchanged');
  delete committed.profiles.p1;
  assert.equal(prepareBookings(committed,'p2',snapshot([run])).state,'unchanged');
});

test('assisted, unknown, diagnostic or unsaved runs cannot reserve a receipt',()=>{
  for(const disqualified of [{eligible:false},{reportedIntegrity:'assisted'},{reportedIntegrity:'unknown'}]){
    assert.equal(prepareBookings(db,'p1',snapshot([{...run,...disqualified}])).state,'unchanged');
  }
  for(const nonDurable of [{version:2},{historySaved:false}]){
    assert.equal(prepareBookings(db,'p1',snapshot([run],nonDurable)).state,'diagnostic');
  }
  assert.equal(prepareBookings(db,'missing',snapshot([run])).state,'no-profile');
});

test('preserve current owners when restoring an older backup',()=>{
  const past=prepareBookings(db,'p2',snapshot([run,second])).draft;
  const current=prepareBookings(db,'p1',snapshot([run])).draft;
  mergeLedgers(past,current);
  assert.equal(readLedger(past)[run.uid],'p1');
  assert.equal(readLedger(past)[second.uid],'p2');
  assert.equal(prepareBookings(past,'p2',snapshot([run,second])).state,'unchanged');
});

test('invalid ledger fails closed',()=>{
  for(const connectReceipts of [{v:1,owners:{bad:'p1'}},{v:2,owners:{}}]){
    assert.throws(()=>prepareBookings({...db,connectReceipts},'p1',snapshot([run])));
  }
});

test('short and zero-distance verified deaths are evidence only, not XP bookings',()=>{
  const short={...run,from:0,to:0.25,practice:false,startPos:false};
  const zero={...short,uid:second.uid,to:0};
  const result=prepareBookings(db,'p1',snapshot([short,zero]));
  assert.equal(result.state,'prepared');
  assert.equal(result.bookings.length,0);
  assert.equal(result.attemptsAdded,2);
  assert.equal(attemptsFor(result.draft,'p1',123).length,2);
  assert.equal(Object.keys(readLedger(result.draft)).length,0);
  assert.equal(prepareBookings(result.draft,'p1',snapshot([short,zero])).state,'unchanged');
  assert.equal(prepareBookings(result.draft,'p2',snapshot([short,zero])).state,'unchanged');
  assert.deepEqual(result.draft.profiles.p1.train,db.profiles.p1.train);
  assert.deepEqual(result.draft.profiles.p1.xpLog,db.profiles.p1.xpLog);
  assert.equal(result.draft.profiles.p1.connectRecords.g123.normal.progress.to,.25);
});
test('heatmap counts only observed bins and separates startpos',()=>{
  const a={...run,practice:false,startPos:false,from:0,to:5};
  const b={...a,uid:second.uid,from:0,to:12};
  const c={...a,uid:'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',from:10,to:10,startPos:true};
  const result=prepareBookings(db,'p1',snapshot([a,b,c]));
  const attempts=attemptsFor(result.draft,'p1',123);
  const bins=deathHeatmap(attempts,5,{minSamples:2});
  assert.deepEqual(bins.slice(0,4).map(x=>[x.reached,x.deaths,x.rate,x.reliable]),[[2,0,0,true],[2,1,0.5,true],[1,1,1,false],[0,0,null,false]]);
  assert.equal(deathHeatmap(attempts,5,{mode:'startpos'})[2].deaths,1);
});
test('attempt store excludes unverified, old, untracked and paused runs',()=>{
  for(const patch of [{eligible:false},{reportedIntegrity:'unknown'},{levelId:124},{timestamp:1},{end:'quit'}]){
    assert.equal(prepareBookings(db,'p1',snapshot([{...run,...patch}])).state,'unchanged');
  }
  const paused=structuredClone(db);paused.profiles.p1.train.projects.g123.paused=true;
  assert.equal(prepareBookings(paused,'p1',snapshot([run])).state,'unchanged');
});
test('backup merge retains attempt evidence and current ownership',()=>{
  const short={...run,from:0,to:0.25};
  const current=prepareBookings(db,'p1',snapshot([short])).draft;
  const past=structuredClone(db);
  mergeLedgers(past,current);
  assert.equal(readAttempts(past)[short.uid].profileId,'p1');
  assert.equal(prepareBookings(past,'p2',snapshot([short])).state,'unchanged');
});

test('heatmap displays missing data, mode separation and sample confidence',()=>{
  const data=prepareBookings(db,'p1',snapshot([{...run,practice:false,startPos:false,from:0,to:2}])).draft;
  const markup=heatmapHtml(data,'p1',123);
  assert.match(markup,/1 beobachtete Attempts/);
  assert.match(markup,/0–5 %: 1 Tode \/ 1 erreicht · 100 % · kleine Stichprobe/);
  assert.match(markup,/5–10 %: 0 Tode \/ 0 erreicht · keine Daten/);
  assert.match(heatmapHtml(data,'p2',123),/0 beobachtete Attempts/);
});

test('hotspot recommendations reject sparse and weak evidence',()=>{
  const bin=(from,reached,deaths)=>({from,to:from+5,reached,deaths});
  assert.deepEqual(hotspotGoals([bin(30,7,7),bin(70,20,2),bin(40,20,21)]),[]);
});
test('recommendations are bounded and non-overlapping at level edges',()=>{
  const bin=(from,reached,deaths)=>({from,to:from+5,reached,deaths});
  const goals=hotspotGoals([bin(0,10,9),bin(5,12,10),bin(95,20,18)]);
  assert.deepEqual(goals.map(g=>[g.from,g.to]),[[85,100],[0,15]]);
  assert.ok(goals.every(g=>g.to-g.from===15&&g.from>=0&&g.to<=100));
});
test('recommendations use the selected profile, level and mode without changing goals',()=>{
  const runs=Array.from({length:10},(_,i)=>({...run,uid:i.toString(16).padStart(32,'0'),from:0,to:42,practice:false,startPos:false}));
  const data=prepareBookings(db,'p1',snapshot(runs)).draft;
  const before=JSON.stringify(data);
  const markup=heatmapHtml(data,'p1',123);
  assert.match(markup,/35–50 %/);
  assert.match(markup,/Schwachstelle 40–45 %/);
  assert.equal((markup.match(/Empfohlene Lernruns/g)||[]).length,1);
  assert.doesNotMatch(heatmapHtml(data,'p2',123),/Empfohlene Lernruns/);
  assert.doesNotMatch(heatmapHtml(data,'p1',124),/Empfohlene Lernruns/);
  assert.equal(JSON.stringify(data),before);
});

const adaptiveProject=(task={})=>({key:'g123',created:1796549000000,lpDone:0,runs:[],tasks:[{a:0,b:20,m:'learn',s:'open',n:1,autoBase:1,...task}]});
const adaptiveAttempts=patch=>Array.from({length:8},(_,i)=>({...run,uid:i.toString(16).padStart(32,'0'),from:0,to:10,practice:false,startPos:false,...patch}));
test('adaptive learning raises repetition only once with strong failure evidence',()=>{
 const p=adaptiveProject(), attempts=adaptiveAttempts();
 assert.equal(adjustTrainingGoals(p,attempts),1);
 assert.equal(p.tasks[0].n,2);
 assert.equal(p.tasks[0].autoBase,1);
 assert.equal(adjustTrainingGoals(p,attempts),0);
});
test('adaptive adjustments preserve old, paid, manual, completed and partially credited goals',()=>{
 for(const patch of [{custom:true},{paid:1},{s:'done'},{autoBase:undefined}]){
  const p=adaptiveProject(patch),before=JSON.stringify(p);
  assert.equal(adjustTrainingGoals(p,adaptiveAttempts()),0);
  assert.equal(JSON.stringify(p),before);
 }
 const p=adaptiveProject();
 p.runs.push({a:0,b:20,c:1});
 assert.equal(adjustTrainingGoals(p,adaptiveAttempts()),0);
 assert.equal(adjustTrainingGoals(adaptiveProject(),adaptiveAttempts(),{'g123|learn|0-20|1':1}),0);
});
test('adaptive evidence excludes sparse, duplicate, practice and wrong-level samples',()=>{
 for(const attempts of [adaptiveAttempts().slice(0,7),adaptiveAttempts({practice:true}),adaptiveAttempts({levelId:124}),Array(8).fill(adaptiveAttempts()[0])]){
  assert.equal(adjustTrainingGoals(adaptiveProject(),attempts),0);
 }
});
test('consistent recent passes can reduce a six-repetition goal to five without awarding completion',()=>{
 const p=adaptiveProject({m:'cons',b:60,n:6,autoBase:6});p.lpDone=1;
 assert.equal(adjustTrainingGoals(p,adaptiveAttempts({to:80})),1);
 assert.equal(p.tasks[0].n,5);
 assert.equal(p.tasks[0].s,'open');
});
test('a previously raised learning goal can recover once without changing its reward key',()=>{
 const p=adaptiveProject({n:2,autoBase:1,autoReason:'hard'});
 p.runs.push({a:0,b:20,c:1});
 const attempts=Array.from({length:12},(_,i)=>adaptativeRecovery(i));
 assert.equal(adjustTrainingGoals(p,attempts.slice(0,8)),0);
 assert.equal(adjustTrainingGoals(p,attempts),1);
 assert.deepEqual([p.tasks[0].n,p.tasks[0].autoBase,p.tasks[0].autoReason],[1,1,'strong']);
 assert.equal(adjustTrainingGoals(p,adaptiveAttempts()),0);
});
function adaptativeRecovery(i){
 const initial=adaptiveAttempts({to:30})[0];
 return {...initial,uid:(i+100).toString(16).padStart(32,'0'),timestamp:initial.timestamp+i};
}
test('observed levels returned only for new durable evidence',()=>{
 const result=prepareBookings(db,'p1',snapshot([run]));
 assert.deepEqual(result.affectedLevels,[123]);
 assert.equal(prepareBookings(result.draft,'p1',snapshot([run])).state,'unchanged');
});


test('recognized but unverified StartPos attempts book training, never verified records or completion',()=>{
 const observed={...run,uid:'cccccccccccccccccccccccccccccccc',eligible:false,practice:false,startPos:true,startPosEvidence:true,integrityReasons:['Buchung: Geometrie der Kopie nicht verifiziert'],from:28.2,to:34};
 const result=prepareBookings(db,'p1',snapshot([observed]),{acceptCompletion:()=>true});
 assert.equal(result.state,'prepared');
 assert.equal(result.bookings.length,1);assert.equal(result.completions.length,0);
 assert.equal(result.bookings[0].record.startPos,true);
 assert.equal(Object.keys(readLedger(result.draft)).length,1);
 assert.equal(result.draft.profiles.p1.connectRecords,undefined);
 assert.equal(attemptsFor(result.draft,'p1',123).length,0);
 const attempts=attemptsFor(result.draft,'p1',123,{includeApproximate:true});
 assert.equal(attempts.length,1);assert.equal(attempts[0].approximate,true);
 const bins=deathHeatmap(attempts,5,{mode:'startpos'});
 assert.equal(bins[6].deaths,1);assert.equal(bins[5].reached,1);
 assert.match(heatmapHtml(result.draft,'p1',123,'startpos'),/1 ungefähr zugeordnet/);
 assert.equal(prepareBookings(result.draft,'p1',snapshot([observed])).state,'unchanged');
 for(const patch of [{reportedIntegrity:'assisted'},{practice:true},{startPos:false},{startPosEvidence:false},{end:'reset'}])
  assert.equal(prepareBookings(db,'p1',snapshot([{...observed,...patch}])).state,'unchanged');
});
