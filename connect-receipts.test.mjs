import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeLedgers, prepareBookings, readLedger} from './connect-receipts.mjs';

const run={uid:'0123456789abcdef0123456789abcdef',levelId:123,timestamp:1796550000,
  from:20,to:80,practice:true,startPos:true,end:'death',reportedIntegrity:'clear',eligible:true};
const second={...run,uid:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'};
const profile=id=>({id,xpLog:[],train:{projects:{g123:{key:'g123',created:1796549000000,runs:[]}}}});
const db={v:2,profiles:{p1:profile('p1'),p2:profile('p2')}};
const snapshot=(runs,overrides)=>({version:3,historySaved:true,runs,...overrides});

test('stage a whole batch with one receipt per unique valid run',()=>{
  const result=prepareBookings(db,'p1',snapshot([run,run,second]));
  assert.equal(result.state,'prepared');
  assert.deepEqual(result.bookings.map(b=>b.record.connectUid),[run.uid,second.uid]);
  assert.deepEqual(result.bookings[0],{key:'g123',record:{
    t:1796550000000,a:20,b:80,c:1,connectUid:run.uid,practice:true,startPos:true,end:"death",rawFrom:20,rawTo:80
  }});
  assert.equal(readLedger(result.draft)[run.uid],'p1');
  assert.equal(db.connectReceipts,undefined);
  assert.notEqual(result.draft.profiles,db.profiles);
  assert.deepEqual(result.draft.profiles,db.profiles);
});

test('persistent receipts block repeat snapshots, including across profiles and after deletion',()=>{
  const committed=JSON.parse(JSON.stringify(prepareBookings(db,'p1',snapshot([run])).draft));
  assert.equal(prepareBookings(committed,'p1',snapshot([run])).state,'unchanged');
  assert.equal(prepareBookings(committed,'p2',snapshot([run])).state,'unchanged');
  delete committed.profiles.p1;
  assert.equal(prepareBookings(committed,'p2',snapshot([run])).state,'unchanged');
});

test('assisted, unknown, diagnostic or unsaved runs cannot reserve a receipt',()=>{
  for(const disqualified of [{eligible:false},{reportedIntegrity:'assisted'},{reportedIntegrity:'unknown'}]){
    assert.equal(prepareBookings(db,'p1',snapshot([{...run,...disqualified}])).state,'unchanged');
  }
  for(const nonDurable of [{version:2},{historySaved:false}]){
    assert.equal(prepareBookings(db,'p1',snapshot([run],nonDurable)).state,'diagnostic');
  }
  assert.equal(prepareBookings(db,'missing',snapshot([run])).state,'no-profile');
});

test('preserve current owners when restoring an older backup',()=>{
  const past=prepareBookings(db,'p2',snapshot([run,second])).draft;
  const current=prepareBookings(db,'p1',snapshot([run])).draft;
  mergeLedgers(past,current);
  assert.equal(readLedger(past)[run.uid],'p1');
  assert.equal(readLedger(past)[second.uid],'p2');
  assert.equal(prepareBookings(past,'p2',snapshot([run,second])).state,'unchanged');
});

test('invalid ledger fails closed',()=>{
  for(const connectReceipts of [{v:1,owners:{bad:'p1'}},{v:2,owners:{}}]){
    assert.throws(()=>prepareBookings({...db,connectReceipts},'p1',snapshot([run])));
  }
});
