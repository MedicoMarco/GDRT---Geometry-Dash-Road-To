// Pure transaction preparation for future verified telemetry imports.
// This module does not write browser storage, award XP or authorize imports.
import {planRun} from './connect-training.mjs';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
const uidOK=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
export const ledgerLimit=100000;
export function readLedger(db){
  const raw=db?.connectReceipts;
  const owners=Object.create(null);
  if(raw===undefined)return owners;
  if(!raw||raw.v!==1||!raw.owners||typeof raw.owners!=='object'||Array.isArray(raw.owners))throw Error('Ungültiger Buchungsnachweis');
  const entries=Object.entries(raw.owners);
  if(entries.length>ledgerLimit)throw Error('Buchungsnachweis zu groß');
  for(const [id,p] of entries){
    if(!uidOK(id)||typeof p!=='string'||!p||p.length>200)throw Error('Ungültiger Buchungsnachweis');
    owners[id]=p;
  }
  return owners;
}
export function prepareReceipt(db,profileId,run){
  const owners=readLedger(db);
  const p=own(db?.profiles,profileId)?db.profiles[profileId]:null;
  if(p?.id!==profileId)return {state:'no-profile'};
  const decision=planRun(run,p,p?.train?.projects||{},owners);
  if(decision.state!=='awaiting-verification')return decision;
  if(Object.keys(owners).length>=ledgerLimit)return {state:'ledger-full'};
  // Prepare a clone only. A trusted future integration must apply actual
  // training changes to this same clone and commit both in one write.
  // Never publish the clone by itself.
  const draft=structuredClone(db);
  owners[run.uid]=profileId;
  draft.connectReceipts={v:1,owners:{...owners}};
  return {state:'staged-only',decision,draft};
}
