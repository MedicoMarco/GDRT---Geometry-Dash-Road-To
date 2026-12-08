import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const code=html.split('/* BEGIN ROAD DISCOVERY POLICY */')[1].split('/* END ROAD DISCOVERY POLICY */')[0];
const {roadStylePolicy,normalizedRoadStyle,cleanWatchlist,discoveryRank}=new Function(code+';return {roadStylePolicy,normalizedRoadStyle,cleanWatchlist,discoveryRank}')();
test('road styles have distinct step and scoring policies',()=>{
 assert.ok(roadStylePolicy('fast').m>roadStylePolicy('balanced').m);
 assert.ok(roadStylePolicy('consistency').m<1);
 assert.ok(roadStylePolicy('skill').skill>1);
 assert.ok(roadStylePolicy('enjoyment').enjoy>0);
 assert.equal(normalizedRoadStyle('invalid'),'balanced');
 assert.deepEqual(roadStylePolicy('__proto__'),roadStylePolicy('balanced'));
});
test('watchlist only stores distinct stable level IDs',()=>{
 assert.deepEqual(cleanWatchlist(['g123','g123','bad','g0','__proto__','g456']),['g123','g456']);
 assert.equal(cleanWatchlist(Array.from({length:250},(_,i)=>'g'+(i+1))).length,200);
});
test('recommendations favor appropriate difficulty and known target skills',()=>{
 const rows=[{id:1,d:3,skills:[],e:10},{id:2,d:4.3,skills:['Wave'],e:8},{id:3,d:10,skills:['Wave'],e:10},{id:4,d:4,skills:[],e:null}];
 const ranked=discoveryRank(rows,{base:3,target:5,focus:['Wave']});
 assert.equal(ranked[0].id,2);
 assert.ok(!ranked.some(x=>x.id===3));
 assert.deepEqual(ranked[0].matched,['Wave']);
 assert.equal(discoveryRank(rows,{base:20}).length,0);
});
