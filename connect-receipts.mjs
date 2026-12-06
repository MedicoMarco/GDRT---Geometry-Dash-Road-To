// Prepare a draft that the profile editor can apply and commit in one write.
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
export function mergeLedgers(backup,current){
  if(backup.connectReceipts===undefined&&current.connectReceipts===undefined)return;
  const owners={...readLedger(backup),...readLedger(current)};
  if(Object.keys(owners).length>ledgerLimit)throw Error('Buchungsnachweis zu groß');
  backup.connectReceipts={v:1,owners};
}
export function prepareBookings(db,profileId,snapshot){
  if(snapshot?.version!==3||snapshot.historySaved!==true)return {state:'diagnostic'};
  const owners=readLedger(db);
  const p=own(db?.profiles,profileId)?db.profiles[profileId]:null;
  if(!p||p.id!==profileId)return {state:'no-profile'};
  const capacity=ledgerLimit-Object.keys(owners).length;
  const bookings=[];
  let full=false;
  for(const run of snapshot.runs){
    const decision=planRun(run,p,p.train?.projects||{},owners);
    if(decision.state!=='eligible')continue;
    if(bookings.length>=capacity){full=true;break;}
    owners[run.uid]=profileId;
    bookings.push({key:decision.key,record:{
      t:run.timestamp*1000,a:decision.from,b:decision.to,c:1,
      connectUid:run.uid,practice:run.practice,startPos:run.startPos,end:run.end,rawFrom:run.from,rawTo:run.to
    }});
  }
  if(!bookings.length)return {state:full?'ledger-full':'unchanged'};
  const draft=structuredClone(db);
  draft.connectReceipts={v:1,owners:{...owners}};
  return {state:'prepared',draft,bookings,full};
}
