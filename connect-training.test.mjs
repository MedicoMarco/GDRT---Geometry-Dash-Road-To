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
