import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeSnapshot,decodeReasons,integrityReport,readBookingPreference,writeBookingPreference,bookingPreferenceKey,normalizeTrainingIds,trainingIdsForProfile,trainingSyncMessage} from './connect-preview.mjs';
const base={version:1,active:true,levelId:123,percent:37.5,practice:true,startPos:true,runs:[{levelId:123,from:20,to:37.5,end:'death',integrity:'clean'}]};
test('accept valid snapshot but never award integrity',()=>{const v=decodeSnapshot(base);assert.equal(v.percent,37.5);assert.equal(v.integrity,'unknown');assert.equal(v.runs[0].integrity,'unknown');});
test('reject invalid version, progress, and runs',()=>{for(const bad of [{version:99},{percent:Infinity},{percent:-1},{levelId:'123'},{runs:[{levelId:123,from:80,to:20,end:'death'}]},{runs:Array(101).fill(base.runs[0])}])assert.throws(()=>decodeSnapshot({...base,...bad}));});

test('reported Eclipse diagnostics are not verification',()=>{for(const integrity of ['clear','assisted','unknown','garbage',undefined]){const v=decodeSnapshot({...base,integrity,runs:[{...base.runs[0],integrity}]});const expected=['clear','assisted'].includes(integrity)?integrity:'unknown';assert.equal(v.reportedIntegrity,expected);assert.equal(v.runs[0].reportedIntegrity,expected);assert.equal(v.integrity,'unknown');assert.equal(v.runs[0].integrity,'unknown');}});

const durableRun={...base.runs[0],uid:'0123456789abcdef0123456789abcdef',timestamp:1796550000,practice:true,startPos:true};
const durable={...base,version:2,historySaved:true,runs:[durableRun]};
test('persistent history retains id, timestamp, mode but not verified credit',()=>{const v=decodeSnapshot(durable);assert.equal(v.historySaved,true);assert.equal(v.runs[0].uid,durableRun.uid);assert.equal(v.runs[0].timestamp,durableRun.timestamp);assert.equal(v.runs[0].startPos,true);assert.equal(v.runs[0].integrity,'unknown');});
test('reject duplicate or malformed persistent IDs and missing metadata',()=>{for(const r of [[durableRun,durableRun],[{...durableRun,uid:'bad'}],[{...durableRun,timestamp:0}],[{...durableRun,practice:undefined}]])assert.throws(()=>decodeSnapshot({...durable,runs:r}));assert.throws(()=>decodeSnapshot({...durable,historySaved:undefined}));});
test('storage failure and older snapshots are distinguishable',()=>{assert.equal(decodeSnapshot({...durable,historySaved:false}).historySaved,false);assert.equal(decodeSnapshot(base).historySaved,null);});

test('only saved v3 candidates with consistent Eclipse status are eligible',()=>{
  const candidate={...durableRun,integrity:'clear',eligible:true};
  const v3={...durable,version:3,runs:[candidate]};
  assert.equal(decodeSnapshot(v3).runs[0].eligible,true);
  assert.equal(decodeSnapshot({...v3,version:2}).runs[0].eligible,false);
  assert.equal(decodeSnapshot({...v3,historySaved:false}).runs[0].eligible,false);
  for(const fields of [{integrity:'assisted'},{integrity:'unknown'},{eligible:'true'},{end:'quit'}]){
    assert.throws(()=>decodeSnapshot({...v3,runs:[{...candidate,...fields}]}));
  }
});

test('only v3 can explicitly offer a persistent pairing code',()=>{
  assert.equal(decodeSnapshot(durable).persistentPairing,false);
  assert.equal(decodeSnapshot({...durable,persistentPairing:true}).persistentPairing,false);
  const v3={...durable,version:3,runs:[]};
  assert.equal(decodeSnapshot({...v3,persistentPairing:'true'}).persistentPairing,false);
  assert.equal(decodeSnapshot({...v3,persistentPairing:true}).persistentPairing,true);
});

test('v0.1.6 diagnoses all reported causes without changing booking eligibility',()=>{
 const candidate={...durableRun,integrity:'assisted',eligible:false,integrityReasons:5};
 const snapshot=decodeSnapshot({...durable,version:3,integrity:'assisted',integrityReasons:37,runs:[candidate]});
 assert.deepEqual(snapshot.runs[0].integrityReasons,['Eclipse: aktiver Cheat','GD: m_ignoreDamage']);
 assert.equal(snapshot.integrityReasons.length,3);
 assert.match(integrityReport(snapshot.reportedIntegrity,snapshot.integrityReasons),/Spielgeschwindigkeit/);
 assert.equal(snapshot.runs[0].eligible,false);
 assert.equal(snapshot.integrity,'unknown');
 assert.equal(decodeSnapshot(durable).integrityReasons,null);
 for(const invalid of [-1,-2,1048576,'4',null,undefined,1.2])assert.equal(decodeReasons(invalid),null);
 assert.deepEqual(decodeReasons(0),[]);
 assert.equal(decodeReasons(2047).length,11);
 assert.equal(decodeReasons(4095).length,12);
 assert.equal(decodeReasons(1048575).length,20);
 assert.deepEqual(decodeReasons(8192),['Buchung: Geometrie der Kopie nicht verifiziert']);
 assert.match(integrityReport('clear',decodeReasons(524288)),/Testmodus oder Speichersperre/);
 assert.doesNotMatch(integrityReport('clear',decodeReasons(524288)),/Cheat erkannt/);
 assert.deepEqual(decodeReasons(2048),['GD: Interner Statuswert ungültig (nicht verifizierbar)']);
 assert.match(integrityReport('unknown',decodeReasons(2048)),/nicht verifizierbar/);
 assert.doesNotMatch(integrityReport('unknown',decodeReasons(2048)),/Cheat erkannt/);
 assert.match(integrityReport('assisted',null),/Keine Detaildiagnose/);
 assert.match(integrityReport('unknown',null),/unbekannter Diagnosecode/);
 assert.match(integrityReport('unknown',decodeReasons(128)),/Eclipse nicht geladen/);
});

test('booking defaults to on and explicit off survives reload',()=>{
 const values=new Map();
 const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
 assert.equal(readBookingPreference(storage),true);
 assert.equal(writeBookingPreference(storage,false),true);
 assert.equal(values.get(bookingPreferenceKey),'off');
 assert.equal(readBookingPreference(storage),false);
 assert.equal(writeBookingPreference(storage,true),true);
 assert.equal(readBookingPreference(storage),true);
 assert.equal(writeBookingPreference({setItem(){throw Error('quota')}},false),false);
});

test('current Eclipse and Connect versions are diagnostic only and never override integrity',()=>{
 const s=decodeSnapshot({...durable,version:3,runs:[],eclipseVersion:'v1.10.2-beta.1',connectVersion:'0.1.8',integrity:'unknown',integrityReasons:256});
 assert.equal(s.eclipseVersion,'v1.10.2-beta.1');assert.equal(s.connectVersion,'0.1.8');assert.equal(s.reportedIntegrity,'unknown');assert.equal(s.integrity,'unknown');
 assert.equal(decodeSnapshot(base).eclipseVersion,null);assert.equal(decodeSnapshot({...base,eclipseVersion:'<script>'}).eclipseVersion,null);
 assert.equal(decodeSnapshot({...base,eclipseVersion:'not-loaded'}).eclipseVersion,'not-loaded');
});

test('training context uses only active projects and deduplicates valid IDs',()=>{
  const profile={train:{cur:'g303',projects:{g101:{},g202:{paused:true},g303:{},g404:{arch:1},g505:{cpDone:1},bad:{},g22:{}}}};
  assert.deepEqual(trainingIdsForProfile(profile),[303,101]);
  assert.deepEqual(normalizeTrainingIds([101,101,22,'202',303]),[101,303]);
  assert.equal(trainingIdsForProfile(null),null);
  assert.deepEqual(trainingIdsForProfile({train:{projects:{}}}),[]);
  assert.match(trainingSyncMessage({trainingContext:true,trainingContextState:'ready',trainingCount:2},[303,101]),/2 aktive Trainingslevel bestätigt/);
  assert.match(trainingSyncMessage({trainingContext:true,trainingContextState:'empty',trainingCount:0},[101]),/weicht ab/);
  assert.match(trainingSyncMessage({trainingContext:true,trainingContextState:'never'},[101]),/Noch nicht bestätigt/);
});
