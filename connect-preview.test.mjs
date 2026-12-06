import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeSnapshot} from './connect-preview.mjs';
const base={version:1,active:true,levelId:123,percent:37.5,practice:true,startPos:true,runs:[{levelId:123,from:20,to:37.5,end:'death',integrity:'clean'}]};
test('accept valid snapshot but never award integrity',()=>{const v=decodeSnapshot(base);assert.equal(v.percent,37.5);assert.equal(v.integrity,'unknown');assert.equal(v.runs[0].integrity,'unknown');});
test('reject invalid version, progress, and runs',()=>{for(const bad of [{version:2},{percent:Infinity},{percent:-1},{levelId:'123'},{runs:[{levelId:123,from:80,to:20,end:'death'}]},{runs:Array(101).fill(base.runs[0])}])assert.throws(()=>decodeSnapshot({...base,...bad}));});

test('reported Eclipse diagnostics are not verification',()=>{for(const integrity of ['clear','assisted','unknown','garbage',undefined]){const v=decodeSnapshot({...base,integrity,runs:[{...base.runs[0],integrity}]});const expected=['clear','assisted'].includes(integrity)?integrity:'unknown';assert.equal(v.reportedIntegrity,expected);assert.equal(v.runs[0].reportedIntegrity,expected);assert.equal(v.integrity,'unknown');assert.equal(v.runs[0].integrity,'unknown');}});
