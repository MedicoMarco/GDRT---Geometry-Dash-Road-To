import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function gdrtSectionEvidence('),html.indexOf('function gdrtEvidenceHtml('));
const analyze=new Function(source+';return gdrtSectionEvidence;')();
test('section evidence does not join separate runs',()=>assert.equal(analyze([{a:0,b:12},{a:12,b:25}],[25])[0].passes,0));
test('manual repetitions and verified IDs counted independently',()=>assert.deepEqual(analyze([{a:0,b:50,c:3},{a:0,b:100,connectUid:'a',c:20},{a:0,b:100,connectUid:'a'},{a:0,b:100,ok:false}],[50]).map(x=>x.passes),[4,1]));
test('no data remains unobserved',()=>assert.equal(analyze([],[25])[0].observed,0));

const planner=html.slice(html.indexOf('function gdrtLearningPlan('),html.indexOf('function gdrtLearningPlanFor('));
const clamp=html.match(/^const clp=.*$/m)[0];
const count=html.match(/^const cnt=.*$/m)[0];
const {gdrtLearningPlan:plan,gdrtConsistencyPlan:cons}=new Function(clamp+'\n'+planner+'\nreturn {gdrtLearningPlan,gdrtConsistencyPlan}')();
function validate(p,links){
 assert.equal(p.points[0],0);assert.equal(p.points.at(-1),100);
 assert.equal(p.goals.length,p.points.length-1);
 for(let i=0;i<p.goals.length;i++){let g=p.goals[i];assert.equal(g.a,p.points[i]);assert.equal(g.b,p.points[i+1]);assert.ok(g.b-g.a>=6&&g.b-g.a<=18);assert.equal(g.st,1)}
 for(let i=0;i<100;i++)assert.ok(links.some(g=>g.a<=i&&i<g.b));
 for(const b of p.points.slice(1,-1))assert.ok(links.some(g=>g.a<=b-3&&g.b>=b+3));
 for(const g of links){assert.ok(g.b-g.a>=12&&g.b-g.a<=50);assert.equal(g.n,g.st===2?3:2);assert.ok(g.b-g.a<100)}
}
test('adaptive fallback covers all sections and connections without 25% or full-clear requirements',()=>{
 for(const seconds of [undefined,80,200])for(const d of [0,8,18]){const p=plan([],[],[],seconds,[],null,d);validate(p,cons(p,d))}
});
test('heavy areas use shorter sections and easy areas connect several sections',()=>{
 const p=plan([{at:35,label:'Drop'}],[{a:35,b:60}],[],120,[],null,18);const c=cons(p,18);validate(p,c);
 const easy=p.goals.filter(g=>g.b<=35||g.a>=60),hard=p.goals.filter(g=>g.a>=35&&g.b<=60);
 const mean=arr=>arr.reduce((s,g)=>s+g.b-g.a,0)/arr.length;
 assert.ok(hard.length&&easy.length&&mean(hard)<mean(easy));
 assert.ok(c.some(g=>g.whole>=2));
});
test('randomized route and transition coverage',()=>{
 for(let k=0;k<120;k++){
  const load=Array.from({length:100},(_,i)=>1+((i*37+k*13)%31)/9);
  const p=plan([{at:17,label:'Drop'},{at:73,label:'Wave'}],[{a:20+k%20,b:40+k%20}],[],100+k,[],{parts:[],load},k%20);
  validate(p,cons(p,k%20));
 }
});
const source2=[clamp,count,planner,html.match(/^function addT.*$/m)[0],html.slice(html.indexOf('function genCons('),html.indexOf('function gdrtMigrateTraining(')),html.slice(html.indexOf('function evalTasks('),html.indexOf('function bonus(')),html.slice(html.indexOf('function phase('),html.indexOf('// Erfolgreichen Run eintragen')),html.slice(html.indexOf('function applyTrainingRun('),html.indexOf('const findProj='))].join('\n');
const api=new Function('const payTask=()=>0,bonus=()=>{},red=()=>false;const gdrtLearningPlanFor=pr=>gdrtLearningPlan([],[],[],120,[],null,pr.d);\n'+source2+'\nreturn {genCons,normalizeFullClear,finishTrainingProject,applyTrainingRun}')();
test('consistency completes before beating the demon',()=>{
 const p={d:18,tasks:[],runs:[],lpDone:1,cpDone:0};api.genCons(p);
 assert.ok(p.tasks.length>0&&p.tasks.every(t=>t.b-t.a<100));
 for(const t of [...p.tasks])api.applyTrainingRun(p,{a:t.a,b:t.b,c:t.n,t:123,practice:false,startPos:true});
 assert.equal(p.cpDone,1);assert.ok(!p.tasks.some(t=>t.a===0&&t.b===100));
 api.finishTrainingProject(p);assert.ok(p.tasks.some(t=>t.a===0&&t.b===100&&t.s==='done'));
 assert.equal(api.finishTrainingProject(p),false);
});
test('old open full clear is removed without touching history',()=>{
 const p={tasks:[{id:'a',m:'cons',a:0,b:100,n:5,s:'open'},{id:'c',m:'cons',a:20,b:80,n:5,s:'open',custom:true}],runs:[{a:20,b:80,c:3}],lpDone:1,cpDone:0};
 const prior=structuredClone(p.runs);assert.equal(api.normalizeFullClear(p),true);assert.deepEqual(p.tasks.map(t=>t.id),['c']);assert.deepEqual(p.runs,prior);
});

test('adaptive repetitions rise for targeted attempts but not unrelated or practice attempts',()=>{
 const required=new Function(planner+';return gdrtRequiredReps')();
 const task={a:30,b:40,m:'learn'};
 const attempts=Array.from({length:300},(_,i)=>({uid:String(i),timestamp:100,from:29,to:33,practice:false,end:'death'}));
 assert.equal(required(task,attempts),5);assert.equal(required({...task,m:'cons'},attempts),6);
 assert.equal(required(task,attempts.map(r=>({...r,from:0}))),1);
 assert.equal(required(task,attempts.map(r=>({...r,practice:true}))),1);
 assert.equal(required(task,attempts.slice(0,20)),2);
});
test('StartPos anchors complement sparse geometry rather than replace complete coverage',()=>{
 const p=plan([],[],[],120,[],{parts:[],startPositions:[17,48,79]},8);
 validate(p,cons(p,8));assert.ok(p.sources.some(s=>s.includes('StartPos')));
});

test('irregular StartPos anchors remain optional and preserve full coverage',()=>{
 for(const starts of [[3,21,24,49,89],[1,2,3,4,5,6,7,8,9,10,90,91,92,93,94,95,96,97,98],[31,65],[]]){
  const p=plan([],[],[],120,[{at:33},{at:62}],{parts:[],startPositions:starts},8,[14.1,70.2]);
  validate(p,cons(p,8));assert.ok(p.anchors.includes(15)&&p.anchors.includes(71));
  assert.ok(p.goals.length>=8&&p.goals.length<=12);
 }
 const p=plan([],[],[],120,[],{parts:[],startPositions:[1,2,3]},0);
 assert.ok(!p.points.includes(1)&&!p.points.includes(2)&&!p.points.includes(3));
});

test('StartPos input changes boundaries and can create independent reachable runs',()=>{
 const base=plan([],[],[],120,[],null,8);
 const anchored=plan([],[],[],120,[],null,8,[3,21,24,49,89]);
 assert.notDeepEqual(anchored.points,base.points);
 assert.ok(anchored.extras.length>0&&anchored.extras.length<=4);
 for(const g of anchored.extras){assert.ok(anchored.anchors.includes(g.a));assert.ok(g.b-g.a>=5&&g.b-g.a<=18);assert.ok(!anchored.goals.some(t=>t.a===g.a&&t.b===g.b))}
 validate(anchored,cons(anchored,8));
 assert.deepEqual(plan([],[],[],120,[],null,8,[]).extras,[]);
});
const replan=new Function([clamp,count,planner,html.match(/^function addT.*$/m)[0],
 html.slice(html.indexOf('function gdrtApplyLearningPlan('),html.indexOf('function gdrtMigrateTraining(')),
 'return {gdrtApplyLearningPlan,genCons}'].join('\n'))();
test('replanning preserves earned and partial progress, retires old goals, removes unstarted ones',()=>{
 const project={key:'g123',d:8,created:1,lpDone:0,cpDone:0,tasks:[],runs:[]};
 const first=plan([],[],[],120,[],null,8,[3,21,24,49,89]);
 replan.gdrtApplyLearningPlan(project,first,{});
 const completed=project.tasks.find(t=>t.a===0);
 completed.s='done';completed.paid=1;
 const history=[{a:completed.a,b:completed.b,c:1}];
 project.runs=structuredClone(history);
 const obsolete=project.tasks.find(t=>t.anchorGoal&&t.a===24);
 assert.ok(obsolete);
 const second=plan([],[],[],120,[],null,8,[15,35,55,75,95]);
 assert.ok(replan.gdrtApplyLearningPlan(project,second,{}));
 assert.ok(project.tasks.includes(completed)&&completed.s==='done'&&completed.paid===1&&completed.retired&&completed.optional);
 assert.ok(!project.tasks.includes(obsolete));
 assert.deepEqual(project.runs,history);
 assert.ok(project.tasks.some(t=>t.anchorGoal&&t.a===95));
 assert.equal(replan.gdrtApplyLearningPlan(project,second,{}),false);
 assert.deepEqual(project.tasks.filter(t=>!t.optional).map(t=>[t.a,t.b]).sort((a,b)=>a[0]-b[0]),second.goals.map(t=>[t.a,t.b]));
});
test('short portal bursts do not become tiny mandatory goals, sustained mode and dense workload influence plan',()=>{
 const geometry={parts:[{from:0,to:18,mode:0,cue:0},{from:18,to:19,mode:1,cue:1},{from:19,to:20,mode:2,cue:1},{from:20,to:52,mode:4,cue:1,dual:1,mini:1,speed:3},{from:52,to:100,mode:0,cue:1}],load:Array.from({length:100},(_,i)=>i>=20&&i<52?4:1)};
 geometry.parts=geometry.parts.map(p=>({dual:0,mini:0,speed:0,...p}));
 const p=plan([],[],[],120,[],geometry,8);
 validate(p,cons(p,8));assert.ok(p.goals.some(g=>g.desc.includes('Wave')));
 const hard=p.goals.filter(g=>g.a>=20&&g.b<=52),easy=p.goals.filter(g=>g.a>=52);
 assert.ok(hard.length&&easy.length);
 const mean=arr=>arr.reduce((s,g)=>s+g.b-g.a,0)/arr.length;
 assert.ok(mean(hard)<mean(easy));
});

test('expanded builder has distinct easy, medium and hard goals without a required full clear',()=>{
 for(const d of [0,8,18]){
  const p=plan([],[],[],120,[],null,d),links=cons(p,d);
  assert.ok(links.length>=10&&links.length<=22);
  for(const stage of [1,2,3])assert.ok(links.some(g=>g.st===stage));
  assert.equal(new Set(links.map(g=>g.a+'-'+g.b)).size,links.length);
  const avg=stage=>links.filter(g=>g.st===stage).reduce((s,g)=>s+g.b-g.a,0)/links.filter(g=>g.st===stage).length;
  assert.ok(avg(1)<avg(3));validate(p,links);
 }
});
const warm=new Function(clamp+'\n'+planner+'\nreturn {gdrtWarmupState,gdrtWarmupProgress,gdrtWarmupPlan}')();
test('warmup after five hours, stable across renders, optional and session-specific',()=>{
 const planData=plan([],[],[],120,[],null,8);
 const last=100000000,now=last+5*3600000;
 const pr={lpDone:1,cpDone:0,created:last,tasks:planData.goals.map(g=>({...g,m:'learn',s:'done',at:last})),runs:[{a:0,b:50,c:1,t:last}]};
 assert.equal(warm.gdrtWarmupState(pr,planData,now-1).session,null);
 const before=structuredClone(pr.tasks);
 const initial=warm.gdrtWarmupState(pr,planData,now);
 assert.equal(initial.changed,true);assert.equal(initial.session.goals.length,3);
 assert.deepEqual(initial.session.goals.map(g=>g.stage),[1,2,3]);
 assert.ok(initial.session.goals.every(g=>g.b-g.a>=5&&g.b-g.a<=25));
 assert.deepEqual(pr.tasks,before);
 assert.ok(warm.gdrtWarmupProgress(pr,initial.session).every(g=>!g.done));
 const g=initial.session.goals[0];pr.runs.push({a:g.a,b:g.b,c:1,t:now+10});
 assert.equal(warm.gdrtWarmupState(pr,planData,now+20).changed,false);
 assert.equal(warm.gdrtWarmupProgress(pr,initial.session)[0].done,true);
 pr.warmup.dismissed=true;assert.equal(warm.gdrtWarmupState(pr,planData,now+20).session,null);
 assert.equal(warm.gdrtWarmupState(pr,planData,now+10+5*3600000).changed,true);
 assert.equal(warm.gdrtWarmupState({...pr,lpDone:0},planData,now).session,null);
 assert.equal(warm.gdrtWarmupState({...pr,paused:true},planData,now).session,null);
});
