import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function gdrtSectionEvidence('),html.indexOf('function gdrtEvidenceHtml('));
const analyze=new Function(source+';return gdrtSectionEvidence;')();
test('section evidence does not join separate runs',()=>assert.equal(analyze([{a:0,b:12},{a:12,b:25}],[25])[0].passes,0));
test('manual repetitions and verified IDs counted independently',()=>assert.deepEqual(analyze([{a:0,b:50,c:3},{a:0,b:100,connectUid:'a',c:20},{a:0,b:100,connectUid:'a'},{a:0,b:100,ok:false}],[50]).map(x=>x.passes),[4,1]));
test('no data remains unobserved',()=>assert.equal(analyze([],[25])[0].observed,0));

const planner=html.slice(html.indexOf('function gdrtLearningPlan('),html.indexOf('function genCons('));
const clamp=html.match(/^const clp=.*$/m)[0];
const count=html.match(/^const cnt=.*$/m)[0];
const {gdrtLearningPlan:plan,gdrtApplyLearningPlan:apply}=new Function(
  clamp+'\n'+count+'\n'+planner+'\nreturn {gdrtLearningPlan,gdrtApplyLearningPlan};'
)();
const ranges=goals=>goals.map(({a,b})=>[a,b]);

test('fallback covers the whole level and uses shorter spans for a longer known duration',()=>{
  const fallback=plan([],[],[]);
  assert.deepEqual(fallback.points,[0,20,40,60,80,100]);
  assert.deepEqual(fallback.sources,[]);
  assert.equal(fallback.goals.length,5);
  assert.deepEqual(plan([],[],[],80).points,[0,25,50,75,100]);
  assert.deepEqual(plan([],[],[],200).points,[0,10,20,30,40,50,60,70,80,90,100]);
});

test('practice windows cross transitions, approach marked drops and cover difficult passages',()=>{
  const hotspot={from:55,to:70,hotspotFrom:60,hotspotTo:65,deaths:7,reached:9,mode:'normal'};
  const result=plan(
    [{at:2,label:'Intro'},{at:23,label:'Drop'},{at:27,label:'Wave'},{at:97,label:'Outro'}],
    [{a:37,b:40,note:'Timing'},{a:82,b:100,note:'Finale'}],[hotspot]
  );
  assert.ok(result.points.includes(23));
  assert.ok(!result.points.includes(27));
  assert.ok(result.points.includes(55));
  assert.ok(result.points.includes(70));
  assert.deepEqual(result.sources,['Manuelle Marker und schwere Stellen','Connect-Fehlversuche']);
  assert.ok(result.goals.some(g=>g.a===12&&g.b===27&&g.desc.includes('Anlauf zum Drop (manueller Marker)')));
  assert.ok(result.goals.some(g=>g.a<27&&27<g.b&&g.desc.includes('Wave')));
  assert.ok(result.goals.some(g=>g.a<=37&&g.b>=40&&g.desc.includes('Timing')));
  assert.ok(result.goals.some(g=>g.a===55&&g.b===70&&g.desc.includes('7/9 Tode')));
  assert.ok(result.goals.some(g=>g.a===0&&g.b===15));
  assert.ok(result.goals.some(g=>g.a===85&&g.b===100));
  assert.ok(result.goals.every(g=>g.a>=0&&g.b<=100&&g.b-g.a>=10&&g.b-g.a<=25));
  assert.equal(new Set(ranges(result.goals).map(range=>range.join('-'))).size,result.goals.length);
  assert.ok(result.points.slice(1).every((b,i)=>b-result.points[i]>=10&&b-result.points[i]<=25));
});

test('adoption keeps existing protected goals and credits covered ranges without paying twice',()=>{
  const goal=(id,a,b,extra)=>({id,a,b,m:'learn',s:'open',n:1,autoBase:1,...extra});
  const protectedGoals=[
    goal('custom',1,12,{custom:true}),
    goal('done',18,38,{s:'done'}),
    goal('skip',19,39,{s:'skip'}),
    goal('credited',0,10,{n:2}),
    goal('adjusted',35,50,{n:2,autoReason:'hard'}),
    goal('legacy',27,46,{autoBase:undefined}),
    goal('reward',29,41),
    goal('cons',0,60,{m:'cons'})
  ];
  const untouched=goal('replace',60,80);
  const pr={key:'g123',tasks:[...structuredClone(protectedGoals),untouched],runs:[{a:0,b:15,c:1}]};
  const paid={'g123|learn|29-41|2':1,'g123|learn|60-79|2':1,'g124|learn|41-60|1':1};
  const proposed={goals:[{a:0,b:15,desc:'Intro',st:1},{a:60,b:79,desc:'Ende',st:1},{a:41,b:60,desc:'Mitte',st:1}]};
  assert.equal(apply(pr,proposed,paid),true);
  assert.deepEqual(pr.tasks.slice(0,protectedGoals.length),protectedGoals);
  assert.ok(!pr.tasks.some(t=>t.id===untouched.id));
  assert.deepEqual(pr.tasks.slice(-3).map(t=>[t.s,t.paid]),[['done',1],['open',1],['open',0]]);
  const after=structuredClone(pr);
  assert.equal(apply(pr,proposed,paid),false);
  assert.deepEqual(pr,after);
  for(const key of ['lpDone','paused','arch']){
    const closed={...structuredClone(after),[key]:1};
    assert.equal(apply(closed,{goals:[]},paid),false);
    assert.deepEqual(closed,{...after,[key]:1});
  }
});


const completionSource=[
 html.match(/^const clp=.*$/m)[0],
 html.match(/^const cnt=.*$/m)[0],
 html.match(/^const red=.*$/m)[0],
 html.match(/^function addT.*$/m)[0],
 html.slice(html.indexOf('function genCons('),html.indexOf('function gdrtMigrateTraining(')),
 html.slice(html.indexOf('function evalTasks('),html.indexOf('function bonus(')),
 html.slice(html.indexOf('function phase('),html.indexOf('// Erfolgreichen Run eintragen')),
 html.slice(html.indexOf('function applyTrainingRun('),html.indexOf('const findProj='))
].join('\n');
const completionAPI=new Function('const payTask=()=>0,bonus=()=>{};\n'+completionSource+'\nreturn {genCons,normalizeFullClear,finishTrainingProject,applyTrainingRun}')();
test('consistency requires one full clear; valid clear retires pending targets',()=>{
 const p={tasks:[],runs:[],lpDone:1,cpDone:0};
 completionAPI.genCons(p);
 assert.equal(p.tasks.length,6);
 assert.deepEqual(p.tasks.filter(t=>t.a===0&&t.b===100).map(t=>t.n),[1]);
 assert.ok(p.tasks.filter(t=>t.a!==0||t.b!==100).every(t=>t.n===2));
 completionAPI.applyTrainingRun(p,{a:0,b:100,c:1,t:123,practice:false,startPos:false});
 assert.equal(p.cpDone,1);assert.ok(p.tasks.every(t=>t.s!=='open'));
 assert.equal(completionAPI.finishTrainingProject(p),false);
});
test('migration removes duplicated full-clear goals without changing history or custom partial goals',()=>{
 const p={tasks:[{id:'a',m:'cons',a:0,b:100,n:5,s:'open'},{id:'b',m:'cons',a:0,b:100,n:9,s:'open',custom:true},{id:'c',m:'cons',a:20,b:80,n:5,s:'open',custom:true}],runs:[{a:20,b:80,c:3}],lpDone:1,cpDone:0};
 const prior=structuredClone(p.runs);
 assert.equal(completionAPI.normalizeFullClear(p),true);
 assert.deepEqual(p.tasks.filter(t=>t.a===0&&t.b===100).map(t=>t.n),[1]);
 assert.equal(p.tasks.find(t=>t.id==='c').n,5);assert.deepEqual(p.runs,prior);
});
