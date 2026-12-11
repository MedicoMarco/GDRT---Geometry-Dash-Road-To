import {decodeSections} from './training-sections.mjs';
import {planSnapshot,isAssociatedSection} from './connect-training.mjs';
import {startPosTarget,trainingLiveSnapshot} from './connect-startpos.mjs';
import {readLedger} from './connect-receipts.mjs';
import {decodeModeTrace,validActiveMs} from './training-performance.mjs';
import {forgetPairing,loadPairing,savePairing,validPairingCode} from './connect-pairing.mjs';
// Versions 1 and 2 provide diagnostics. Eligibility starts with version 3.
const reasonLabels=['Eclipse: aktiver Cheat','Eclipse: Versuch als Cheat markiert',
  'GD: m_ignoreDamage','GD: m_isIgnoreDamageEnabled','GD: Replay',
  'GD: Spielgeschwindigkeit abweichend/ungültig','GD: Scheduler fehlt oder Messwert ungültig',
  'Eclipse nicht geladen','Eclipse-Version nicht unterstützt','Eclipse-API nicht verfügbar',
  'GD: Practice-Modus gewechselt','GD: Interner Statuswert ungültig (nicht verifizierbar)',
  'Buchung: StartPos während des Runs gewechselt','Buchung: Geometrie der Kopie nicht verifiziert',
  'Buchung: Platformer','Buchung: Editor oder kein Online-Original',
  'Buchung: Practice auf StartPos-Kopie','Buchung: vor verifiziertem Startpunkt',
  'Buchung: StartPos-Original nicht im aktiven Training','Buchung: Testmodus oder Speichersperre im Spiel'];
export function decodeReasons(mask){
  if(!Number.isInteger(mask)||mask<0||mask>1048575)return null;
  return reasonLabels.filter((_,index)=>Boolean(mask&(1<<index)));
}
export function integrityReport(status,reasons){
  const summary=({clear:'Keine Auffälligkeit gemeldet',assisted:'Cheat erkannt',unknown:'Status unbekannt'})[status]||'Status unbekannt';
  if(reasons?.length)return summary+' · '+reasons.join(' · ');
  if(reasons===null&&status!=='clear')return summary+' · Keine Detaildiagnose (fehlender oder unbekannter Diagnosecode)';
  if(status!=='clear')return summary+' · Kein konkreter Auslöser übermittelt';
  return summary;
}
export const bookingPreferenceKey='gdrt-connect-auto-booking';
export function readBookingPreference(storage){
  try{return storage.getItem(bookingPreferenceKey)!=='off';}catch{return true;}
}
export function writeBookingPreference(storage,enabled){
  try{storage.setItem(bookingPreferenceKey,enabled?'on':'off');return true;}catch{return false;}
}
export function normalizeTrainingIds(ids){
  if(!Array.isArray(ids))return null;
  return [...new Set(ids.filter(id=>Number.isSafeInteger(id)&&id>22&&id<=2147483647))].slice(0,100);
}
export function trainingIdsForProfile(profile){
  if(!profile||typeof profile!=='object')return null;
  const projects=profile.train?.projects||{};
  const ids=Object.entries(projects).filter(([key,p])=>/^g[0-9]+$/.test(key)&&p&&!p.paused&&!p.arch&&!p.cpDone).map(([key])=>Number(key.slice(1)));
  const active=Number(String(profile.train?.cur||'').replace(/^g/,''));
  return normalizeTrainingIds([...(ids.includes(active)?[active]:[]),...ids]);
}
export function trainingSyncMessage(raw,ids){
  if(raw.trainingContext!==true)return 'Trainings-Sync: Connect-Version unterstützt keine Trainingsliste.';
  if(ids===null)return 'Trainings-Sync: Kein GDRT-Profil ausgewählt.';
  if(raw.trainingContextState==='ready'||raw.trainingContextState==='empty'){
    if(Number.isInteger(raw.trainingCount)&&raw.trainingCount!==ids.length)return 'Trainings-Sync: Empfangene Anzahl weicht ab.';
    return 'Trainings-Sync: '+ids.length+' aktive Trainingslevel bestätigt.';
  }
  if(raw.trainingContextState==='expired'||raw.trainingContextState==='never')return 'Trainings-Sync: Noch nicht bestätigt.';
  return 'Trainings-Sync: '+ids.length+' aktive Trainingslevel übertragen (Empfang nicht separat bestätigt).';
}
function versionLabel(value){
  return typeof value==='string'&&value.length<=64&&/^(?:not-loaded|v?\d+\.\d+\.\d+(?:-(?:alpha|beta|prerelease)(?:\.\d+)?)?)$/.test(value)?value:null;
}
export function decodeSnapshot(value) {
  const pct = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;
  const id = n => Number.isSafeInteger(n) && n >= 0;
  if (!value || ![1,2,3].includes(value.version) || !id(value.levelId) ||
      !pct(value.percent) || typeof value.active !== 'boolean' ||
      typeof value.practice !== 'boolean' || typeof value.startPos !== 'boolean' ||
      !Array.isArray(value.runs) || value.runs.length > (value.version===1?100:500)) throw Error('Ungültiges Protokoll');
  const durable = value.version>=2;
  if (durable && typeof value.historySaved!=='boolean') throw Error('Ungültiger Speicherstatus');
  const seen=new Set();
  const reported = v => ['clear','assisted'].includes(v) ? v : 'unknown';
  const runs = value.runs.map(r => {
    if (!r || !id(r.levelId) || !pct(r.from) || !pct(r.to) || r.from > r.to ||
        !['death','reset','complete','quit','mode'].includes(r.end)) throw Error('Ungültiger Run');
    if(durable){
      if(typeof r.uid!=='string'||!/^[a-f0-9]{32}$/.test(r.uid)||
         !id(r.timestamp)||r.timestamp===0||r.timestamp>253402300799||
         typeof r.practice!=='boolean'||typeof r.startPos!=='boolean'||r.levelId===0||seen.has(r.uid))throw Error('Ungültige oder doppelte Run-ID');
      seen.add(r.uid);
    }
    const integrity=reported(r.integrity);
    if(value.version===3&&(typeof r.eligible!=='boolean'||
        (r.eligible&&(integrity!=='clear'||!['death','complete'].includes(r.end))))) throw Error('Ungültiger Wertungsstatus');
    return {uid:durable?r.uid:null,timestamp:durable?r.timestamp:null,
      practice:durable?r.practice:null,startPos:durable?r.startPos:null,
      levelId:r.levelId,from:r.from,to:r.to,end:r.end,reportedIntegrity:integrity,integrityReasons:decodeReasons(r.integrityReasons),integrity:'unknown',
      eligible:value.version===3&&r.eligible&&value.historySaved,
      ...(value.version===3&&value.historySaved&&r.startPosEvidence===true&&r.startPos===true&&r.practice===false&&integrity==='clear'&&['death','complete'].includes(r.end)?{startPosEvidence:true}:{}),
      ...(value.version===3&&r.eligible&&value.historySaved&&validActiveMs(r.activeMs)?{activeMs:r.activeMs}:{}),
      ...(value.version===3&&r.eligible&&value.historySaved&&r.modeTrace?
        {modeTrace:decodeModeTrace(r.modeTrace,r.from,r.to)}:{})};
  });
  return {version:value.version,persistentPairing:value.version===3&&value.persistentPairing===true,historySaved:durable?value.historySaved:null,active:value.active,levelId:value.levelId,percent:value.percent,
    practice:value.practice,startPos:value.startPos,runs,sectionAnalysis:value.version===3?decodeSections(value.sectionAnalysis):null,eclipseVersion:versionLabel(value.eclipseVersion),connectVersion:versionLabel(value.connectVersion),reportedIntegrity:reported(value.integrity),integrityReasons:decodeReasons(value.integrityReasons),integrity:'unknown'};
}
if (typeof document !== 'undefined') {
  const el = id => document.getElementById(id);
  let generation = 0, controller = null, timer = null, latest = null, booking=false,bookingPending=false;
  let wantedBooking=readBookingPreference(localStorage);
  let autoAttempted=false;
  let host=null;
  try {if(window.parent!==window)host=window.parent.gdrtConnect;}catch{}
  let profiles = {}, owners = {}, ledgerError=false;
  const syncState=document.createElement('p');syncState.id='trainingSyncState';syncState.setAttribute('role','status');syncState.textContent='Trainings-Sync: noch nicht verbunden';el('profileState').after(syncState);
  const labels = {'no-profile':'Kein Profil','invalid':'Ungültig','duplicate':'Bereits gebucht','other-profile':'Anderes Profil','official-level':'Eingebautes Level · nur Live-Anzeige','untracked':'Kein passendes Training','ambiguous-startpos':'StartPos-ID ist mehreren Leveln zugeordnet','paused':'Training pausiert/archiviert','completed-training':'Training abgeschlossen','before-training':'Vor Trainingsbeginn','assisted':'Cheat erkannt','unknown':'Cheat-Status unbekannt','unfinished':'Nicht abgeschlossen','short':'Zu kurz','practice-full':'Kein regulärer Full Run','eligible':'Buchbar','awaiting-verification':'Nur Diagnose / Heatmap','ledger-error':'Buchungsnachweis ungültig'};
  function runLabel(run,decision){
    return decision.state==='eligible'&&isAssociatedSection(run)?'Buchbar · StartPos-Training (Geometrie nicht verifiziert)':labels[decision.state]||'Ungeprüft';
  }
  function readProfiles(){
    try {
      const db=JSON.parse(localStorage.getItem('gdprofiles')||'null');
      if(!db||!db.profiles||typeof db.profiles!=='object'||Array.isArray(db.profiles))return {};
      return Object.fromEntries(Object.entries(db.profiles).filter(([id,p])=>id&&p&&typeof p==='object'&&p.id===id));
    }catch{return {};}
  }
  function refreshProfiles(){
    const select=el('profile'),previous=select.value;
    profiles=readProfiles();
    try {owners=readLedger(JSON.parse(localStorage.getItem('gdprofiles')||'null'));ledgerError=false;}
    catch{owners={};ledgerError=true;}
    const empty=new Option('Profil auswählen','');
    select.replaceChildren(empty);
    for(const [id,p] of Object.entries(profiles)) select.add(new Option(String(p.name||'Spieler').slice(0,120),id));
    const selected=host?.profile()||previous;
    select.value=Object.prototype.hasOwnProperty.call(profiles,selected)?selected:'';
    el('profileState').textContent=select.value?'Training für '+select.selectedOptions[0].textContent:'Kein Profil gewählt.';
  }
  el('profile').disabled=Boolean(host);
  el('bookingControls').hidden=!host;
  el('standaloneInfo').hidden=Boolean(host);
  el('returnLink').hidden=Boolean(host);
  refreshProfiles();
  el('profile').onchange=()=>{refreshProfiles();if(latest)display(latest);};
  window.addEventListener('storage',e=>{if(e.key==='gdprofiles'||e.key===null){refreshProfiles();if(latest)display(latest);}});
  function decisions(snapshot){
    const p=profiles[el('profile').value];
    if(ledgerError){
      el('planState').textContent='Buchungsnachweis beschädigt – Zuordnung gesperrt.';
      return snapshot.runs.map(run=>({run,decision:{state:'ledger-error'}}));
    }
    const result=planSnapshot(snapshot,p,p?.train?.projects||{},owners);
    const count=result.filter(x=>x.decision.state==='eligible').length;
    el('planState').textContent=p?count+' buchbare Runs':'Bitte ein Profil wählen.';
    return result;
  }
  const stop = () => { ++generation; clearTimeout(timer); controller?.abort(); controller=null; };
  const report = r => integrityReport(r.reportedIntegrity,r.integrityReasons);
  let connectionStatus='Getrennt',wakePoll=null;
  function updateConnection(message,snapshot=null,last=null){
    connectionStatus=message;
    if(el('state').textContent!==message)el('state').textContent=message;
    if(!message.startsWith('Verbunden'))syncState.textContent='Trainings-Sync: '+message;
    host?.live?.(window,message,trainingLiveSnapshot(snapshot),booking,last);
  }
  const display = s => {
    latest=s;
    const planned=decisions(s);
    const target=startPosTarget(s.levelId);
    el('level').textContent = s.active ? (target!=null?'StartPos #'+s.levelId+' → Training #'+target:'Level #'+s.levelId) : 'Kein aktives Level';
    el('detail').textContent = s.active ? (s.practice?'Practice':'Classic')+(s.startPos||target!=null?' · StartPos':'') : 'GD verbunden';
    el('progress').value = s.active?s.percent:0;
    el('percent').textContent = s.active?s.percent.toFixed(2)+' %':'–';
    el('integrity').textContent = 'Eclipse/GD: '+report(s)+(s.eclipseVersion?' · Eclipse: '+(s.eclipseVersion==='not-loaded'?'nicht geladen':s.eclipseVersion):' · Eclipse-Version nicht übermittelt')+(s.connectVersion?' · Connect: '+s.connectVersion:'');
    el('history').textContent = s.historySaved===true ? 'Lokale Historie: gespeichert · '+s.runs.length+' / 500' : s.historySaved===false?'Lokale Historie: Speicherfehler – GD-Log prüfen':'Ältere Mod-Version · nur RAM';
    el('runs').textContent = planned.slice().reverse().map(({run:r,decision:d})=>(r.timestamp?new Date(r.timestamp*1000).toLocaleString('de-DE')+' · ':'')+'#'+r.levelId+(startPosTarget(r.levelId)!=null?' → #'+startPosTarget(r.levelId):'')+' · '+r.from.toFixed(1)+'–'+r.to.toFixed(1)+' % · '+r.end+' · '+report(r)+' · ' +runLabel(r,d)).join('\n')||'–';
    const last=planned.findLast(({run})=>run.end==='death'||run.end==='complete');
    updateConnection(connectionStatus,s,last&&{
      range:(last.run.startPos||startPosTarget(last.run.levelId)!=null?'StartPos · ':last.run.practice?'Practice · ':'Normal · ')+last.run.from.toLocaleString('de-DE',{maximumFractionDigits:1})+'–'+
        last.run.to.toLocaleString('de-DE',{maximumFractionDigits:1})+' %',
      result:['assisted','unknown'].includes(last.decision.state)?report(last.run):runLabel(last.run,last.decision)
    });
  };
  function stopBooking(){
    booking=false;
    bookingPending=false;
    autoAttempted=false;
    el('book').checked=false;
    el('book').disabled=true;
    if(host)host.setEnabled(window,false).catch(console.error);
  }
  async function changeBooking(requested){
    const current=generation;
    bookingPending=true;
    el('book').disabled=true;
    try {
      const state=await host.setEnabled(window,requested);
      if(current!==generation)return;
      booking=state==='enabled';
      el('book').checked=booking;
      el('bookState').textContent=({
        busy:'Schließe weitere GDRT-Tabs für die automatische Buchung.',
        stale:'Die Profildaten wurden extern geändert. Lade GDRT erneut.',
        unavailable:'Automatische Buchung ist in diesem Browser nicht verfügbar.'
      })[state]||'';
    } catch(error){
      if(current===generation){
        booking=false;el('book').checked=false;
        el('bookState').textContent='Automatische Buchung konnte nicht aktiviert werden.';
      }
    } finally {
      if(current===generation){bookingPending=false;el('book').disabled=false;}
    }
  }
  el('book').onchange=async()=>{
    wantedBooking=el('book').checked;
    const saved=writeBookingPreference(localStorage,wantedBooking);
    autoAttempted=true;
    await changeBooking(wantedBooking);
    if(!saved)el('bookState').textContent+=' Einstellung konnte nicht gespeichert werden.';
  };
  el('disconnect').onclick = () => {stop();stopBooking();latest=null;updateConnection('Getrennt');el('token').value='';};
  el('forget').onclick=async()=>{
    el('disconnect').onclick();
    el('remember').checked=false;
    try{
      await forgetPairing();
      el('forget').hidden=true;
      el('pairingState').textContent='Kopplung entfernt.';
    }catch{el('pairingState').textContent='Gespeicherte Kopplung konnte nicht entfernt werden.';}
  };
  el('connect').onclick = () => {
    const token=el('token').value.trim();
    if (!validPairingCode(token)) {updateConnection('Ungültiger Kopplungscode (64 Hex-Zeichen erwartet)');return;}
    el('token').value='';
    startConnecting(token,el('remember').checked);
  };
  function startConnecting(token,remember=false){
    stop();
    stopBooking();
    const current=generation;
    let checkRemember=remember;
    let delay=500, supportsTrainingContext=false;
    async function poll() {
      if (current!==generation) return;
      const abort=new AbortController();controller=abort;
      const timeout=setTimeout(()=>abort.abort(),3000);
      try {
        // Embedded host is authoritative. Standalone preview may explicitly select a saved profile.
        // The bridge compares copies against original IDs only. Sending copy
        // IDs makes a copy appear to be a training original.
        const ids=supportsTrainingContext?normalizeTrainingIds(typeof host?.trainingContext==='function'
          ?host.trainingContext(window):trainingIdsForProfile(readProfiles()[el('profile').value])):null;
        const query=ids!==null?'?training='+ids.join(','):'';
        const response=await fetch('http://127.0.0.1:28491/v1/snapshot'+query,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:abort.signal,credentials:'omit',redirect:'error',targetAddressSpace:'loopback'});
        if(current!==generation)return;
        if(response.status===401){
          stop();stopBooking();latest=null;
          updateConnection('Kopplung abgelaufen. Füge den aktuellen Code aus Geometry Dash ein.');
          const stopped=generation;
          forgetPairing(token).then(loadPairing).then(saved=>{
            if(stopped!==generation)return;
            el('forget').hidden=!saved;
            if(!saved)el('pairingState').textContent='';
          }).catch(()=>{});
          return;
        }
        if (!response.ok) throw Error('HTTP '+response.status);
        const raw=await response.json();
        const snapshot=decodeSnapshot(raw);
        supportsTrainingContext=raw.trainingContext===true;
        if(current!==generation)return;
        syncState.textContent=ids===null&&supportsTrainingContext&&typeof host?.trainingContext==='function'?'Trainings-Sync: Erster Abgleich läuft.':trainingSyncMessage(raw,ids);
        if(checkRemember){
          checkRemember=false;
          if(!snapshot.persistentPairing)el('pairingState').textContent='Für eine dauerhafte Kopplung brauchst du Connect v0.1.5.';
          else savePairing(token).then(()=>{
            if(current!==generation)return;
            el('forget').hidden=false;
            el('pairingState').textContent='Kopplung auf diesem Browser gespeichert.';
          }).catch(()=>{
            if(current===generation)el('pairingState').textContent='Dieser Browser konnte die Kopplung nicht speichern.';
          });
        }
        if(host&&snapshot.version===3&&!booking&&!bookingPending){
          if(!autoAttempted&&wantedBooking){
            autoAttempted=true;
            await changeBooking(true);
            if(current!==generation)return;
          }
          if(!bookingPending)el('book').disabled=false;
        }
        if(booking){
          const result=host.book(window,snapshot);
          if(result.state==='booked'){
            refreshProfiles();
            el('bookState').textContent=result.count+' Run(s) gebucht · +'+result.xp+' XP'+(result.completed?' · '+result.completed+' Levelabschluss/Levelabschlüsse':'')+(result.attemptsAdded?' · '+result.attemptsAdded+' Attempts erfasst':'')+(result.full?' · Buchungsnachweis voll':'')+(result.attemptsFull?' · Attempt-Historie voll':'');
          }else if(result.attemptsFull)el('bookState').textContent='Attempt-Historie voll; Trainingsbuchung bleibt aktiv.';
          else if(result.state==='ledger-full')el('bookState').textContent='Buchungsnachweis voll.';
          else if(result.state==='storage-error')el('bookState').textContent='Buchung fehlgeschlagen. Beim nächsten Abruf wird sie erneut versucht.';
          else if(result.state==='ledger-error')el('bookState').textContent='Buchungsnachweis ungültig. Buchung gesperrt.';
          else if(result.state==='stale'){
            stopBooking();autoAttempted=true;el('bookState').textContent='Die Profildaten wurden extern geändert. Lade GDRT erneut.';
          }
        }
        connectionStatus='Verbunden · Live';display(snapshot);delay=500;
      } catch(e) {
        if(current!==generation)return;
        latest=null;
        updateConnection('Keine Verbindung · erneuter Versuch (GD, Code und Browserfreigabe prüfen)');
        delay=Math.min(5000,delay*2);
      } finally {
        clearTimeout(timeout);
        if(current===generation){controller=null;timer=setTimeout(poll,delay);}
      }
    }
    wakePoll=()=>{if(current===generation&&controller===null){clearTimeout(timer);poll();}};
    updateConnection('Verbindung wird aufgebaut');poll();
  }
  loadPairing().then(token=>{
    if(!token||generation!==0)return;
    el('remember').checked=true;
    el('forget').hidden=false;
    el('pairingState').textContent='Gespeicherte Kopplung';
    startConnecting(token);
  }).catch(()=>{});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')wakePoll?.();});
  window.addEventListener('pagehide',()=>{stop();stopBooking();});
}
