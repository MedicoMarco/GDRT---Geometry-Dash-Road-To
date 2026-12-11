import test from 'node:test';
import assert from 'node:assert/strict';
import {planRun,planSnapshot} from './connect-training.mjs';
const run={uid:'0123456789abcdef0123456789abcdef',levelId:123,timestamp:1796550000,from:20.1,to:79.9,practice:true,startPos:true,end:'death',reportedIntegrity:'clear'};
const profile={id:'p1'}, projects={g123:{key:'g123',created:1796549000000}}, plan=(r=run,p=profile,pr=projects,owners={})=>planRun(r,p,pr,owners);
test('match exact level and conservatively round without awarding',()=>assert.deepEqual(plan(),{state:'awaiting-verification',key:'g123',from:21,to:79,uid:run.uid}));
test('reject duplicate across profiles',()=>{assert.equal(plan(run,profile,projects,{[run.uid]:'p1'}).state,'duplicate');assert.equal(plan(run,profile,projects,{[run.uid]:'p2'}).state,'other-profile');assert.equal(planSnapshot({runs:[run,run]},profile,projects)[1].decision.state,'duplicate');});
test('reject unknown or assisted, unsafe full run and incomplete attempt',()=>{for(const [r,state] of [[{reportedIntegrity:'unknown'},'unknown'],[{reportedIntegrity:'assisted'},'assisted'],[{end:'reset'},'unfinished'],[{from:0,to:100,end:'complete'},'practice-full'],[{from:20,to:22},'short']])assert.equal(plan({...run,...r}).state,state);});
test('never target paused or archived or not-yet-created project',()=>{for(const p of [{paused:true},{arch:1}])assert.equal(plan(run,profile,{g123:{...projects.g123,...p}}).state,'paused');assert.equal(plan(run,profile,{g123:{...projects.g123,created:1796550001000}}).state,'before-training');assert.equal(plan(run,profile,{}).state,'untracked');assert.equal(plan(run,null).state,'no-profile');});
test('even a clean 0-100 classic clear is not verified',()=>assert.equal(plan({...run,from:0,to:100,end:'complete',practice:false,startPos:false,integrity:'verified'}).state,'awaiting-verification'));
test('built-in GD IDs cannot credit a different project with the same catalog alias',()=>{
 for(const levelId of [1,2,3,14,18,20,22]){
   const key='g'+levelId;
   assert.equal(plan({...run,levelId,eligible:true},profile,{[key]:{key,created:1796549000000}}).state,'official-level');
 }
});
test('eligible classic full clear and partial Practice runs can book, with exact project matching',()=>{
 assert.equal(plan({...run,eligible:true}).state,'eligible');
 assert.equal(plan({...run,eligible:true,from:0,to:100,end:'complete',practice:false,startPos:false}).state,'eligible');
 assert.equal(plan({...run,eligible:true,from:0,to:100,end:'complete'}).state,'practice-full');
});

test('closed training does not book more runs',()=>assert.equal(plan({...run,eligible:true},profile,{g123:{...projects.g123,cpDone:1,tasks:[{a:0,b:100,s:'done'}]}}).state,'completed-training'));


import {readFileSync} from 'node:fs';
import {startPosPairs,startPosTarget,expandTrainingIds,resolveStartPosRun,trainingLiveSnapshot} from './connect-startpos.mjs';
import {prepareBookings,attemptsFor} from './connect-receipts.mjs';
const original=74449,copy=90003244;
const copyRun={...run,levelId:copy,eligible:true,practice:false,startPos:false};
const copyProject={key:'g'+original,created:1796549000000,runs:[]};
const copyProjects={[copyProject.key]:copyProject};
const copyDb={profiles:{p1:{...profile,train:{projects:copyProjects}}}};
test('all catalog StartPos IDs are covered and ambiguous copies never guessed',()=>{
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const catalog=JSON.parse(html.split('\n').find(x=>x.startsWith('const CATALOG=')).slice(14,-1));
 const expected=catalog.filter(l=>Number.isSafeInteger(l.startpos)&&l.startpos>22&&l.gid>22).map(l=>[l.startpos,l.gid]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 assert.deepEqual(startPosPairs,expected);
 assert.equal(startPosTarget(copy),original);
 assert.equal(startPosTarget(115678790),null);
 assert.equal(startPosTarget(123),undefined);
 assert.ok(!expected.some(([id])=>catalog.some(l=>l.gid===id)),'a copy ID must not collide with an original');
});
test('copy and original route to original training, even without StartPos flag',()=>{
 assert.deepEqual(planRun(copyRun,profile,copyProjects,{}),{state:'eligible',key:copyProject.key,from:21,to:79,uid:run.uid});
 assert.equal(planRun({...copyRun,levelId:original},profile,copyProjects,{}).state,'eligible');
 assert.equal(planRun(copyRun,profile,{},{}).state,'untracked');
 assert.equal(planRun({...copyRun,levelId:115678790},profile,copyProjects,{}).state,'ambiguous-startpos');
 for(const [patch,state] of [[{reportedIntegrity:'assisted'},'assisted'],[{reportedIntegrity:'unknown'},'unknown'],[{eligible:false},'awaiting-verification'],[{from:0,to:100,end:'complete'},'practice-full']])
   assert.equal(planRun({...copyRun,...patch},profile,copyProjects,{}).state,state);
});
test('copy receives original booking and evidence, never completion, no double credit',()=>{
 const snapshot={version:3,historySaved:true,runs:[copyRun]};
 const result=prepareBookings(copyDb,'p1',snapshot,{acceptCompletion:()=>true});
 assert.equal(result.state,'prepared');
 assert.equal(result.bookings.length,1);
 assert.equal(result.bookings[0].key,copyProject.key);
 assert.equal(result.bookings[0].record.startPos,true);
 assert.equal(result.bookings[0].record.connectUid,copyRun.uid);
 assert.equal(result.completions.length,0);
 assert.equal(attemptsFor(result.draft,'p1',original)[0].startPos,true);
 assert.equal(attemptsFor(result.draft,'p1',copy).length,0);
 assert.equal(prepareBookings(result.draft,'p1',snapshot).state,'unchanged');
 const full=prepareBookings(copyDb,'p1',{...snapshot,runs:[{...copyRun,from:0,to:100,end:'complete'}]},{acceptCompletion:()=>true});
 assert.equal(full.bookings.length,0);
 assert.equal(full.completions.length,0);
 for(const patch of [{reportedIntegrity:'assisted'},{eligible:false},{levelId:115678790}])
   assert.equal(prepareBookings(copyDb,'p1',{...snapshot,runs:[{...copyRun,...patch}]}).state,'unchanged');
});
test('sync actual copy IDs with original, cap protocol and never guess ambiguous copies',()=>{
 assert.deepEqual(expandTrainingIds([original,123,original]),[original,copy,123]);
 assert.deepEqual(expandTrainingIds([98564977,99220012]),[98564977,99220012]);
 assert.equal(expandTrainingIds(Array.from({length:200},(_,i)=>1000+i)).length,100);
 assert.equal(expandTrainingIds(null),null);
 assert.equal(resolveStartPosRun(copyRun).levelId,original);
 const live=trainingLiveSnapshot({levelId:copy,startPos:false,sectionAnalysis:{parts:[]}});
 assert.equal(live.levelId,original);
 assert.equal(live.startPos,true);
 assert.equal(live.sectionAnalysis,null);
});

test('clean associated StartPos copies count for personal sections, not full clears',()=>{
 const evidence={...run,levelId:3979721,eligible:false,practice:false,startPos:true,startPosEvidence:true,integrityReasons:['Buchung: Geometrie der Kopie nicht verifiziert'],from:0,to:10.4};
 const active={g3979721:{key:'g3979721',created:1796549000000}};
 const check=(patch={})=>planRun({...evidence,...patch},profile,active,{}).state;
 assert.equal(check(),'eligible');
 assert.equal(check({from:0,to:100,end:'complete'}),'practice-full');
 assert.equal(check({reportedIntegrity:'assisted'}),'assisted');
 assert.equal(check({reportedIntegrity:'unknown'}),'unknown');
 assert.equal(check({startPosEvidence:false}),'awaiting-verification');
 assert.equal(check({practice:true}),'awaiting-verification');
 assert.equal(check({startPos:false}),'awaiting-verification');
 assert.equal(check({integrityReasons:null}),'awaiting-verification');
 assert.equal(check({integrityReasons:[...evidence.integrityReasons,'Buchung: StartPos während des Runs gewechselt']}),'awaiting-verification');
 assert.equal(check({integrityReasons:[...evidence.integrityReasons,'Buchung: Editor oder kein Online-Original']}),'awaiting-verification');
});
