import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeSections,structuralPlan,partLabel} from './training-sections.mjs';
const p=(from,to,mode,cue)=>({from,to,mode,cue,speed:0,mini:0,dual:0,gravity:0});
const raw={objects:100,complex:false,parts:[p(0,17,0,0),p(17,19,1,1),p(19,42,2,1),p(42,65,3,1),p(65,84,1,1),p(84,100,0,1)]};
test('decode coherent continuous geometry and reject corrupt snapshots',()=>{assert.equal(decodeSections(raw).parts.length,6);assert.equal(decodeSections({...raw,complex:true}),null);assert.equal(decodeSections({...raw,parts:[p(0,10,0,0),p(20,100,1,1)]}),null);assert.match(partLabel(raw.parts[1]),/Ship/);});
test('training is a bounded partition, distinct from micro-parts',()=>{const base={points:[0,20,40,60,80,100],goals:[],sources:[]};const plan=structuralPlan(decodeSections(raw),base,110);assert.equal(plan.points[0],0);assert.equal(plan.points.at(-1),100);assert.ok(plan.points.includes(42));for(let i=1;i<plan.points.length;i++){assert.ok(plan.points[i]-plan.points[i-1]>=10);assert.ok(plan.points[i]-plan.points[i-1]<=25)}assert.equal(structuralPlan(null,base,110),base);});

test('valid startpos anchors survive decoding; malformed anchors are ignored',()=>{assert.deepEqual(decodeSections({...raw,startPositions:[14,41,83]}).startPositions,[14,41,83]);assert.equal(decodeSections({...raw,startPositions:[41,14]}).startPositions,undefined)});
