import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const code=html.split('/* BEGIN ROAD DISCOVERY POLICY */')[1].split('/* END ROAD DISCOVERY POLICY */')[0];
const {roadStylePolicy,normalizedRoadStyle,cleanWatchlist,discoveryRank,cleanRatings,mergeRatings,personalEnjoyment}=new Function(code+';return {roadStylePolicy,normalizedRoadStyle,cleanWatchlist,discoveryRank,cleanRatings,mergeRatings,personalEnjoyment}')();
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

test('personal ratings validate fields and canonical IDs',()=>{
 assert.deepEqual(cleanRatings({g123:{at:1,gameplay:11,difficulty:2.5,enjoyment:8,design:1},bad:{at:1,enjoyment:10},g0:{at:2,enjoyment:4}}),{g123:{at:1,gameplay:null,difficulty:null,enjoyment:8,design:1}});
 assert.deepEqual(cleanRatings({g123:{at:-1,enjoyment:5}}),{});
 assert.deepEqual(cleanRatings(null),{});
});
test('rating imports preserve newer values and explicit removals',()=>{
 const old={g123:{at:1,enjoyment:9},g456:{at:2,design:4}};
 const current={g123:{at:3,enjoyment:null}};
 const merged=mergeRatings(current,old);
 assert.equal(merged.g123.enjoyment,null);
 assert.equal(merged.g456.design,4);
 assert.equal(mergeRatings(old,{g123:{at:4,enjoyment:2}}).g123.enjoyment,2);
});
test('personal enjoyment overrides catalog only when explicitly rated',()=>{
 assert.equal(personalEnjoyment({e:8},{enjoyment:2}),2);
 assert.equal(personalEnjoyment({e:8},{enjoyment:null}),8);
 assert.equal(personalEnjoyment({e:null},undefined),null);
 assert.equal(personalEnjoyment({e:8},{enjoyment:11}),8);
});
