import {planSnapshot} from './connect-training.mjs';
import {readLedger} from './connect-receipts.mjs';
// Protocol v1/v2; the preview intentionally never mutates GDRT progress.
export function decodeSnapshot(value) {
  const pct = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;
  const id = n => Number.isSafeInteger(n) && n >= 0;
  if (!value || ![1,2].includes(value.version) || !id(value.levelId) ||
      !pct(value.percent) || typeof value.active !== 'boolean' ||
      typeof value.practice !== 'boolean' || typeof value.startPos !== 'boolean' ||
      !Array.isArray(value.runs) || value.runs.length > (value.version===2?500:100)) throw Error('Ungültiges Protokoll');
  const durable = value.version===2;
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
    return {uid:durable?r.uid:null,timestamp:durable?r.timestamp:null,
      practice:durable?r.practice:null,startPos:durable?r.startPos:null,
      levelId:r.levelId,from:r.from,to:r.to,end:r.end,reportedIntegrity:reported(r.integrity),integrity:'unknown'};
  });
  return {historySaved:durable?value.historySaved:null,active:value.active,levelId:value.levelId,percent:value.percent,
    practice:value.practice,startPos:value.startPos,runs,reportedIntegrity:reported(value.integrity),integrity:'unknown'};
}
if (typeof document !== 'undefined') {
  const el = id => document.getElementById(id);
  let generation = 0, controller = null, timer = null, latest = null;
  let profiles = {}, owners = {}, ledgerError=false;
  const labels = {'no-profile':'Kein Profil','invalid':'Ungültig','duplicate':'Bereits erfasst','other-profile':'Anderes Profil','untracked':'Kein passendes Training','paused':'Training pausiert/archiviert','before-training':'Vor Trainingsbeginn','assisted':'Cheat erkannt','unknown':'Cheat-Status unbekannt','unfinished':'Nicht abgeschlossen','short':'Zu kurz','practice-full':'Kein regulärer Full Run','awaiting-verification':'Passendes Training · Freigabe ausstehend','ledger-error':'Buchungsnachweis ungültig'};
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
    select.value=Object.prototype.hasOwnProperty.call(profiles,previous)?previous:'';
    el('profileState').textContent=select.value?'Vorschau für '+select.selectedOptions[0].textContent:'Kein Profil gewählt.';
  }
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
    const count=result.filter(x=>x.decision.state==='awaiting-verification').length;
    el('planState').textContent=p?count+' passende Runs · keine automatische Wertung':'Bitte ein Profil wählen.';
    return result;
  }
  const stop = () => { ++generation; clearTimeout(timer); controller?.abort(); controller=null; };
  const report = v => ({clear:'Keine Auffälligkeit gemeldet',assisted:'Cheat erkannt',unknown:'Status unbekannt'}[v] || 'Status unbekannt');
  const display = s => {
    latest=s;
    const planned=decisions(s);
    el('level').textContent = s.active ? 'Level #'+s.levelId : 'Kein aktives Level';
    el('detail').textContent = s.active ? (s.practice?'Practice':'Classic')+(s.startPos?' · StartPos':'') : 'GD verbunden';
    el('progress').value = s.active?s.percent:0;
    el('percent').textContent = s.active?s.percent.toFixed(2)+' %':'–';
    el('integrity').textContent = 'Eclipse/GD: '+report(s.reportedIntegrity)+' · Wertung nicht freigegeben';
    el('history').textContent = s.historySaved===true ? 'Lokale Historie: gespeichert · '+s.runs.length+' / 500' : s.historySaved===false?'Lokale Historie: Speicherfehler – GD-Log prüfen':'Ältere Mod-Version · nur RAM';
    el('runs').textContent = planned.slice().reverse().map(({run:r,decision:d})=>(r.timestamp?new Date(r.timestamp*1000).toLocaleString('de-DE')+' · ':'')+'#'+r.levelId+' · '+r.from.toFixed(1)+'–'+r.to.toFixed(1)+' % · '+r.end+' · '+report(r.reportedIntegrity)+' · '+(labels[d.state]||'Ungeprüft')).join('\n')||'–';
  };
  el('disconnect').onclick = () => {stop();latest=null;el('state').textContent='Getrennt';el('token').value='';};
  el('connect').onclick = () => {
    stop();
    const token=el('token').value.trim();
    if (!/^[a-f0-9]{64}$/.test(token)) {el('state').textContent='Ungültiger Kopplungscode (64 Hex-Zeichen erwartet)';return;}
    el('token').value='';
    const current=generation;
    let delay=500;
    async function poll() {
      if (current!==generation) return;
      const abort=new AbortController();controller=abort;
      const timeout=setTimeout(()=>abort.abort(),3000);
      try {
        const response=await fetch('http://127.0.0.1:28491/v1/snapshot',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:abort.signal,credentials:'omit',redirect:'error',targetAddressSpace:'loopback'});
        if (!response.ok) throw Error('HTTP '+response.status);
        const snapshot=decodeSnapshot(await response.json());
        if(current!==generation)return;
        display(snapshot);el('state').textContent='Verbunden · Live';delay=500;
      } catch(e) {
        if(current!==generation)return;
        el('state').textContent='Keine Verbindung · erneuter Versuch (GD, Code und Browserfreigabe prüfen)';
        delay=Math.min(5000,delay*2);
      } finally {
        clearTimeout(timeout);
        if(current===generation){controller=null;timer=setTimeout(poll,delay);}
      }
    }
    el('state').textContent='Verbindung wird aufgebaut';poll();
  };
  window.addEventListener('pagehide',stop);
}
