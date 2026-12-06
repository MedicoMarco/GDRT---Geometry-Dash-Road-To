import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function gdrtSectionEvidence('),html.indexOf('function gdrtEvidenceHtml('));
const analyze=new Function(source+';return gdrtSectionEvidence;')();
test('section evidence does not join separate runs',()=>assert.equal(analyze([{a:0,b:12},{a:12,b:25}],[25])[0].passes,0));
test('manual repetitions and verified IDs counted independently',()=>assert.deepEqual(analyze([{a:0,b:50,c:3},{a:0,b:100,connectUid:'a',c:20},{a:0,b:100,connectUid:'a'},{a:0,b:100,ok:false}],[50]).map(x=>x.passes),[4,1]));
test('no data remains unobserved',()=>assert.equal(analyze([],[25])[0].observed,0));
