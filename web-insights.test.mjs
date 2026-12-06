import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('./index.html',import.meta.url),'utf8').split('/* WEB_INSIGHTS_BEGIN */')[1].split('/* WEB_INSIGHTS_END */')[0];
const w=new Function(src+';return webInsights')();
const r=(a,b,end='death',t=1700000000000)=>({connectUid:'a'.repeat(32),practice:false,startPos:false,end,t,rawFrom:a,rawTo:b});
test('conditional death rates and unknown data',()=>{
 const rows=[...Array.from({length:20},()=>r(0,4)),...Array.from({length:80},()=>r(0,100,'complete')),...Array.from({length:20},()=>r(60,64))];
 const h=w.heat(rows);assert.equal(h[0].rate,.2);assert.equal(h[12].rate,.2);assert.equal(w.heat([])[0].rate,null);assert.equal(w.heat([{a:0,b:100,c:1}])[0].reached,0);
});
test('markers and mastery are evidence-based',()=>{
 const cuts=w.sections({marks:[{at:17},{at:62}]});assert.ok(cuts.includes(17)&&cuts.includes(62));assert.ok(cuts.slice(1).every((x,i)=>x-cuts[i]<=25));
 const p={marks:[],runs:Array.from({length:12},()=>r(0,25))};const a=w.analyze(p);assert.equal(a.parts[0].rate,1);assert.equal(a.score,null);assert.equal(a.parts[1].rate,0);
});
test('sessions and trend exclude practice and legacy records',()=>{
 const runs=[r(0,20),r(0,40,'death',1700000001000),r(0,60,'death',1700003600000),{...r(0,100),practice:true}];
 assert.equal(w.sessions(runs).length,2);assert.equal(w.trend(runs).at(-1).best,60);
});

const roadSrc=readFileSync(new URL('./index.html',import.meta.url),'utf8').split('/* WEB_ROAD_BEGIN */')[1].split('/* WEB_ROAD_END */')[0];
const road=new Function(roadSrc+';return webRoad')();
test('five strategies respect every jump including final target',()=>{
 const levels=Array.from({length:39},(_,i)=>({id:i,d:(i+1)/2}));
 const f=road.solve(levels,0,20,2,'Fast',()=>0),b=road.solve(levels,0,20,2,'Balanced',()=>0);
 assert.ok(f.path.length<b.path.length);
 for(const type of road.types){const r=road.solve(levels,0,20,2,type,()=>0);assert.ok(r.path);let prev=0;for(const l of [...r.path,{d:20}]){assert.ok(l.d>prev&&l.d-prev<=r.cap+1e-8);prev=l.d}}
 assert.ok(road.solve([],0,20,2,'Balanced',()=>0).err);
 assert.equal(road.solve([],0,1,2,'Fast',()=>0).path.length,0);
});
