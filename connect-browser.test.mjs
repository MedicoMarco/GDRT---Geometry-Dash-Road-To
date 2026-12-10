import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium} from 'playwright-core';

const levelId=10109;
const timestamp=Math.floor(Date.now()/1000)-30;
const task=(id,a,b)=>({id,m:'learn',a,b,n:1,s:'open',st:1,desc:id,custom:true,paid:0});
const profile=(id,name)=>({id,name,train:{cur:'g10109',paid:{},projects:{
  g10109:{v:2,key:'g10109',n:'demon park',d:10,created:(timestamp-100)*1000,
    mode:'learn',planV:4,marks:[],hard:[],runs:[],tasks:[task('first',0,10),task('second',20,40)]}
}}});
const initial={v:2,profiles:{p1:profile('p1','Erstes Profil'),p2:profile('p2','Zweites Profil')}};
const uid=digit=>digit.repeat(32);
const run=(digit,overrides)=>({uid:uid(digit),levelId,timestamp,from:0,to:12,end:'death',
  integrity:'clear',eligible:true,practice:false,startPos:false,...overrides});
const snapshot=runs=>({version:3,active:true,historySaved:true,levelId,percent:4,
  integrity:'clear',practice:false,startPos:false,runs});
const tokenA='a'.repeat(64),tokenB='b'.repeat(64);

async function serveWebsite(t){
  const files=new Map([['index.html','text/html'],['connect-preview.html','text/html'],
    ['connect-preview.mjs','text/javascript'],['connect-receipts.mjs','text/javascript'],
    ['connect-training.mjs','text/javascript'],['connect-pairing.mjs','text/javascript'],
    ['connect-startpos.mjs','text/javascript'],
    ['training-performance.mjs','text/javascript'],['training-sections.mjs','text/javascript']]);
  const server=createServer(async (req,res)=>{
    const file=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
    const type=files.get(file);
    if(!type){res.writeHead(404).end();return}
    try{res.writeHead(200,{'Content-Type':type+'; charset=utf-8'}).end(await readFile(new URL(file,import.meta.url)))}
    catch{res.destroy()}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  return 'http://127.0.0.1:'+server.address().port;
}

test('book from the Training tab, retry storage failure, and re-pair without replaying XP', {timeout:60_000}, async t=>{
  const url=await serveWebsite(t);
  const browser=await chromium.launch({executablePath:process.env.GDRT_BROWSER_PATH});
  t.after(()=>browser.close());
  const context=await browser.newContext();
  await context.addInitScript(db=>{
    if(window===window.top&&!localStorage.getItem('gdprofiles')){
      localStorage.setItem('gdprofiles',JSON.stringify(db));
    }
  },initial);
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const consoleErrors=[];
  page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text())});
  let token=tokenA,offline=false,denied=0,persistentPairing=false,percent=4;
  let runs=[run('1'),run('2',{integrity:'assisted',eligible:false}),run('3',{integrity:'unknown',eligible:false}),
    run('4',{practice:true,to:100,end:'complete'})];
  await page.route('http://127.0.0.1:28491/v1/snapshot',async route=>{
    if(offline){await route.abort('connectionrefused');return}
    const ok=route.request().headers().authorization==='Bearer '+token;
    if(!ok)denied++;
    await route.fulfill({status:ok?200:401,json:{...snapshot(runs),persistentPairing,percent}});
  });
  const ready=p=>p.waitForFunction(()=>window.__ready===true);
  const storage=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('gdprofiles')));
  const project=db=>db.profiles.p1.train.projects.g10109;
  const waitStored=id=>page.waitForFunction(uid=>JSON.parse(localStorage.getItem('gdprofiles')).connectReceipts?.owners[uid]==='p1',id,{timeout:7000})
    .catch(async error=>{
      const state=await page.frameLocator('#connectFrame').locator('#bookState').textContent({timeout:2000});
      throw new Error(JSON.stringify({state,errors,consoleErrors}),{cause:error});
    });
  const open=async()=>{
    await page.locator('nav [data-t="train"]').click();
    await page.locator('#connectOpen').click();
    await page.waitForFunction(()=>!document.querySelector('#connectPanel').hidden,{},{timeout:5000}).catch(async error=>{
      const state=await page.evaluate(()=>({toast:document.querySelector('#tst')?.textContent,
        src:document.querySelector('#connectFrame').src}));
      throw new Error(JSON.stringify({state,errors,consoleErrors}),{cause:error});
    });
    return page.frameLocator('#connectFrame');
  };
  const pair=async(frame,key)=>{
    await frame.locator('#token').fill(key);
    await frame.locator('#connect').click();
    await frame.getByText('Verbunden · Live',{exact:true}).waitFor();
    assert.equal(await frame.locator('#token').inputValue(),'');
  };

  await page.goto(url);
  await ready(page);
  const other=await context.newPage();
  await other.goto(url);
  await ready(other);
  const frame=await open();
  await pair(frame,tokenA);
  await frame.getByText('Schließe weitere GDRT-Tabs für die automatische Buchung.',{exact:true}).waitFor();
  assert.equal(project(await storage()).runs.length,0);
  await other.close();
  await frame.locator('#book').check();
  await waitStored(uid('1'));
  let db=await storage();
  assert.deepEqual(Object.keys(db.connectReceipts.owners),[uid('1')]);
  assert.equal(project(db).runs.length,1);
  assert.equal(db.connectAttempts.entries[uid('1')].to,12);
  await page.locator('#deathHeatmap').getByText('Startpos',{exact:true}).waitFor();
  assert.equal(await page.locator('#deathHeatmap').getByText('Normal Mode',{exact:true}).count(),0);
  assert.match(await page.locator('#deathHeatmap').textContent(),/0 beobachtete Attempts/);
  await page.locator('[data-mode=zero]').click();
  assert.ok(await page.locator('[data-mode=learn]').evaluate(el=>el.classList.contains('on')));
  assert.deepEqual(project(db).tasks.map(x=>x.s),['done','open']);
  assert.equal(db.profiles.p1.xpLog.reduce((sum,x)=>sum+x.xp,0),68);

  await page.getByRole('button',{name:'Live-Details einklappen'}).click();
  await frame.locator('#token').waitFor({state:'hidden'});
  percent=34.4;
  runs=[...runs,run('6',{integrity:'assisted',eligible:false,to:34.4})];
  await page.locator('#connectPercent').getByText('34,4 %',{exact:true}).waitFor();
  await page.locator('#connectLastRun').getByText('Cheat erkannt',{exact:false}).waitFor();
  assert.equal(await page.locator('#connectProgress').evaluate(el=>el.value),34.4);
  assert.match(await page.locator('#connectBooking').textContent(),/Buchung aktiv/);
  assert.deepEqual(await storage(),db);
  await page.getByRole('button',{name:'Live-Ansicht öffnen'}).click();

  await page.evaluate(id=>{
    const write=Storage.prototype.setItem;
    window.rejectBooking=true;
    Storage.prototype.setItem=function(key,value){
      if(window.rejectBooking&&key==='gdprofiles'&&JSON.parse(value).connectReceipts?.owners[id]){
        throw new DOMException('Test quota error','QuotaExceededError');
      }
      return write.call(this,key,value);
    };
  },uid('5'));
  runs=[...runs,run('5',{from:20,to:40,practice:true,startPos:true})];
  await frame.getByText('Buchung fehlgeschlagen.',{exact:false}).waitFor();
  assert.deepEqual(await storage(),db);
  await page.evaluate(()=>{window.rejectBooking=false});
  await waitStored(uid('5'));
  db=await storage();
  assert.equal(project(db).runs.length,2);
  assert.equal(project(db).lpDone,1);
  assert.equal(db.profiles.p1.xpLog.reduce((sum,x)=>sum+x.xp,0),509);
  await page.locator('[data-mode=zero]').click();
  await page.locator('#deathHeatmap').getByText('Normal Mode',{exact:true}).waitFor();
  assert.equal(await page.locator('#deathHeatmap').getByText('Startpos',{exact:true}).count(),0);
  assert.match(await page.locator('#trainingGoals').textContent(),/Schließe zuerst den Consistency Builder/);
  assert.match(await page.locator('#deathHeatmap [title]').nth(2).getAttribute('title'),/1 Tode \/ 1 erreicht/);
  await page.locator('[data-mode=learn]').click();
  db=await storage();

  const waiting=await context.newPage();
  await waiting.goto(url);
  await waiting.locator('#profileWait').waitFor();
  offline=true;
  await frame.locator('#state').filter({hasText:'Keine Verbindung · erneuter Versuch'}).waitFor();
  offline=false;
  token=tokenB;
  await frame.locator('#state').filter({hasText:'Kopplung abgelaufen.'}).waitFor();
  await ready(waiting);
  assert.equal(denied,1);
  await waiting.close();
  await pair(frame,tokenB);
  await frame.locator('#book').check();
  await frame.getByText('0 buchbare Runs',{exact:true}).waitFor();
  assert.deepEqual(await storage(),db);

  await page.reload();
  await ready(page);
  const reloaded=await open();
  await pair(reloaded,tokenB);
  await reloaded.locator('#book').check();
  await reloaded.getByText('0 buchbare Runs',{exact:true}).waitFor();
  assert.deepEqual(project(await storage()).runs,project(db).runs);
  assert.deepEqual((await storage()).profiles.p1.xpLog,db.profiles.p1.xpLog);

  await reloaded.locator('#disconnect').click();
  await reloaded.locator('#remember').check();
  await pair(reloaded,tokenB);
  await reloaded.getByText('Für eine dauerhafte Kopplung brauchst du Connect v0.1.5.',{exact:true}).waitFor();
  assert.equal(await reloaded.locator('#forget').isVisible(),false);
  persistentPairing=true;
  await pair(reloaded,tokenB);
  await reloaded.getByText('Kopplung auf diesem Browser gespeichert.',{exact:true}).waitFor();
  assert.ok(!(await page.evaluate(()=>localStorage.getItem('gdprofiles'))).includes(tokenB));

  await page.reload();
  await ready(page);
  await page.locator('nav [data-t="train"]').click();
  await page.locator('#connectStatus').getByText('Verbunden · Live',{exact:true}).waitFor();
  assert.equal(await page.locator('#connectPanel').isVisible(),false);
  const remembered=await open();
  await remembered.getByText('Verbunden · Live',{exact:true}).waitFor();
  assert.equal(await remembered.locator('#token').inputValue(),'');
  await page.waitForFunction(()=>document.querySelector('#connectBooking').textContent.includes('Buchung aktiv'));
  assert.equal(await remembered.locator('#book').isChecked(),true);
  await remembered.locator('#book').uncheck();
  await page.waitForFunction(()=>localStorage.getItem('gdrt-connect-auto-booking')==='off');
  await page.reload();
  await ready(page);
  await page.locator('nav [data-t="train"]').click();
  await page.locator('#connectStatus').getByText('Verbunden · Live',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Live-Ansicht öffnen'}).click();
  await remembered.getByText('Verbunden · Live',{exact:true}).waitFor();
  assert.equal(await remembered.locator('#book').isChecked(),false);
  assert.match(await page.locator('#connectBooking').textContent(),/Buchung aus/);
  offline=true;
  await remembered.locator('#state').filter({hasText:'Keine Verbindung · erneuter Versuch'}).waitFor();
  offline=false;
  await remembered.getByText('Verbunden · Live',{exact:true}).waitFor();
  assert.deepEqual((await storage()).profiles.p1.xpLog,db.profiles.p1.xpLog);

  token=tokenA;
  await remembered.locator('#state').filter({hasText:'Kopplung abgelaufen.'}).waitFor();
  await remembered.locator('#forget').waitFor({state:'hidden'});
  await page.reload();
  await ready(page);
  const unpaired=await open();
  await unpaired.getByText('Getrennt',{exact:true}).waitFor();
  await unpaired.locator('#remember').check();
  await pair(unpaired,tokenA);
  await unpaired.getByText('Kopplung auf diesem Browser gespeichert.',{exact:true}).waitFor();
  await unpaired.locator('#forget').click();
  await unpaired.getByText('Kopplung entfernt.',{exact:true}).waitFor();
  await page.reload();
  await ready(page);
  const forgotten=await open();
  await forgotten.getByText('Getrennt',{exact:true}).waitFor();
  assert.equal(await forgotten.locator('#forget').isVisible(),false);
  assert.deepEqual(errors,[]);
});

test('preview and adopt level-specific learning goals on mobile, then reload them',{timeout:30_000},async t=>{
  const url=await serveWebsite(t);
  const browser=await chromium.launch({executablePath:process.env.GDRT_BROWSER_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const db=structuredClone(initial);
  const project=db.profiles.p1.train.projects.g10109;
  const untouched={...task('old-flat',40,60),custom:false,autoBase:1};
  project.tasks.push(untouched);
  db.connectAttempts={v:1,entries:Object.fromEntries(Array.from({length:8},(_,i)=>[
    (i+1).toString(16).padStart(32,'0'),
    {profileId:'p1',levelId,timestamp,from:0,to:61,practice:false,startPos:false,end:'death'}
  ]))};
  await page.addInitScript(saved=>{
    if(!localStorage.getItem('gdprofiles'))localStorage.setItem('gdprofiles',JSON.stringify(saved));
  },db);
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('gdprofiles')).profiles.p1);
  const openTraining=async()=>{
    await page.waitForFunction(()=>window.__ready===true);
    await page.locator('nav [data-t="train"]').click();
  };
  await page.goto(url);
  await openTraining();
  await page.locator('#sectionAnalysisDetails summary').first().click();
  await page.locator('#sectionAnalysis').getByText(/Connect-Fehlversuche/).waitFor();
  await page.locator('#trainingReadiness').getByText(/\d+ \/ 100/).waitFor();
  await page.locator('#trainingMarkers summary').click();
  await page.locator('#mAt').fill('23');
  await page.locator('#mLb').fill('Drop');
  await page.getByRole('button',{name:'Marker hinzufügen'}).click();
  assert.ok((await saved()).train.projects.g10109.tasks.some(g=>g.id===untouched.id));

  const preview=page.locator('#learningPlanPreview');
  await preview.locator('summary').click();
  await preview.getByText(/Abschnitt 1 lernen/).waitFor();
  await preview.getByRole('button',{name:'Lernplan übernehmen'}).click();
  const after=await saved(),goals=after.train.projects.g10109.tasks;
  assert.ok(goals.filter(g=>!g.custom).every(g=>g.b-g.a>=6&&g.b-g.a<=18&&g.n===1));
  assert.equal(goals.filter(g=>!g.custom).reduce((n,g)=>n+g.b-g.a,0),100);
  assert.ok(!goals.some(g=>g.id===untouched.id));
  assert.deepEqual(goals.filter(g=>g.custom).map(g=>g.id),['first','second']);
  assert.equal(after.train.projects.g10109.lpDone||0,0);
  assert.deepEqual(after.xpLog,[]);
  await preview.getByRole('button',{name:'Lernplan übernehmen'}).click();
  assert.deepEqual(await saved(),after);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);

  await page.reload();
  await openTraining();
  await page.locator('#sectionAnalysisDetails summary').first().click();
  await page.locator('#sectionAnalysis').getByText(/Manuelle Marker.*Connect-Fehlversuche/).waitFor();
  assert.deepEqual((await saved()).train.projects.g10109.tasks,goals);

  await page.locator('#trAdd input').fill('The Nightmare');
  await page.locator('#trAdd li').filter({hasText:'The Nightmare'}).first().click();
  await page.locator('#sectionAnalysisDetails summary').first().click();
  await page.locator('#sectionAnalysis').getByText(/Prozentbasierte Aufteilung/).waitFor();
  const fresh=(await saved()).train.projects.g13519;
  assert.ok(fresh.tasks.every(g=>g.b-g.a>=6&&g.b-g.a<=18));
  assert.ok(fresh.tasks.every(g=>/^Abschnitt \d+ lernen$/.test(g.desc)));
  assert.deepEqual(errors,[]);
});

test('commit verified level clears, show measured stats and protect a locked Hardest',{timeout:40_000},async t=>{
  const url=await serveWebsite(t);
  const browser=await chromium.launch({executablePath:process.env.GDRT_BROWSER_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const db=structuredClone(initial);
  db.connectAttempts={v:1,entries:{[uid('e')]:{
    profileId:'p1',levelId,timestamp:timestamp-86400,from:0,to:10,practice:false,startPos:false,end:'death',modeTrace:[[0,0],[6,1]]
  }}};
  await page.addInitScript(saved=>{
    if(!localStorage.getItem('gdprofiles'))localStorage.setItem('gdprofiles',JSON.stringify(saved));
  },db);
  let runs=[run('a',{to:100,end:'complete',activeMs:42000,modeTrace:[[0,0],[23,4]]}),
    run('b',{levelId:13519,to:100,end:'complete',modeTrace:[[0,0]]}),
    run('c',{levelId:74449,to:100,end:'death'})];
  await page.route('http://127.0.0.1:28491/v1/snapshot',route=>route.fulfill({
    status:route.request().headers().authorization==='Bearer '+tokenA?200:401,json:snapshot(runs)
  }));
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('gdprofiles')).profiles.p1);
  await page.goto(url);
  await page.waitForFunction(()=>window.__ready===true);
  await page.locator('nav [data-t=train]').click();
  await page.locator('#connectOpen').click();
  const frame=page.frameLocator('#connectFrame');
  await frame.locator('#token').fill(tokenA);
  await frame.locator('#connect').click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gdprofiles')).profiles.p1.done.g13519);
  assert.deepEqual(Object.keys((await saved()).done).sort(),['g10109','g13519']);
  assert.equal((await saved()).hard,'g10109');
  assert.equal((await saved()).train.projects.g10109.cpDone,1);
  assert.ok((await saved()).train.projects.g10109.tasks.every(t=>t.s!=='open'));
  for(let i=0;i<2;i++){
    const celebration=page.locator('dialog.gdrt-clear[open]');
    await celebration.waitFor();
    assert.equal(await celebration.locator('.clear-confetti i').count(),72);
    await celebration.getByRole('button',{name:'Weiter'}).click();
  }
  await page.locator('#sectionAnalysis').getByText(/Connect-Gamemodes/).waitFor();
  await page.locator('#sectionAnalysis').getByText(/Beobachtete Gamemode-Wechsel/).click();
  await page.locator('#sectionAnalysis details[open]').getByText('Wave',{exact:true}).waitFor();

  await page.locator('nav [data-t=home]').click();
  await page.locator('#dashboardConnect').getByText('GD verbunden',{exact:true}).waitFor();
  await page.locator('nav [data-t=perf]').click();
  await page.locator('#perfLevel').selectOption('10109');
  await page.getByText(/90 %-Punkte/).waitFor();
  await page.getByText(/Erster bestätigter Abschluss/).waitFor();
  await page.getByText(/Automatische Session-Auswertung/).waitFor();
  await page.locator('#performanceCenter details summary').first().click();
  await page.getByText(/42 s \(1\/1 Attempts gemessen\)/).waitFor();
  await page.getByText(/Erfasste Ziele · 2/).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.locator('#lockCurrentHardest').check();
  runs=[...runs,run('d',{levelId:74449,to:100,end:'complete'})];
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gdprofiles')).profiles.p1.done.g74449);
  const locked=await saved();
  assert.equal(locked.hard,'g10109');
  await page.locator('dialog.gdrt-clear[open]').getByRole('button',{name:'Weiter'}).click();

  await page.locator('#autoLevelClear').uncheck();
  runs=[...runs,run('f',{levelId:113790,to:100,end:'complete'})];
  await page.locator('nav [data-t=train]').click();
  await frame.locator('#runs').getByText(/#113790/).waitFor();
  assert.equal((await saved()).done.g113790,undefined);
  assert.deepEqual(errors,[]);
});

test('adapt only the remaining Road and retain the target, completed milestone and pinned level',{timeout:20_000},async t=>{
  const url=await serveWebsite(t);
  const browser=await chromium.launch({executablePath:process.env.GDRT_BROWSER_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const {meta}=JSON.parse(await readFile(new URL('catalog.json',import.meta.url)));
  const db=structuredClone(initial);
  Object.assign(db.profiles.p1,{hard:'g10109',done:{g10109:{n:'demon park',gid:10109,d:2.8}}});
  const road={a:5,b:12,wish:[25],ex:[14],route:{at:1,path:[13,3,25],rej:[]},catalogVersion:meta.version};
  await page.addInitScript(({db,road})=>{
    if(!localStorage.getItem('gdprofiles'))localStorage.setItem('gdprofiles',JSON.stringify(db));
    if(!localStorage.getItem('gdroad_p1'))localStorage.setItem('gdroad_p1',JSON.stringify(road));
  },{db,road});
  await page.goto(url);
  await page.waitForFunction(()=>window.__ready===true,{},{timeout:8000})
    .catch(error=>{throw new Error(JSON.stringify(errors),{cause:error})});
  await page.locator('nav [data-t=road]').click();
  await page.getByRole('button',{name:'Verbleibende Road anpassen'}).click({timeout:8000})
    .catch(async error=>{throw new Error(JSON.stringify({errors,road:await page.evaluate(()=>JSON.parse(localStorage.getItem('gdroad_p1')))}),{cause:error})});
  const updated=await page.evaluate(()=>JSON.parse(localStorage.getItem('gdroad_p1')));
  assert.equal(updated.b,road.b);
  assert.deepEqual(updated.wish,road.wish);
  assert.deepEqual(updated.ex,road.ex);
  assert.ok(updated.route.path.includes(3)&&updated.route.path.includes(25));
  assert.ok(!updated.route.path.includes(13)&&!updated.route.path.includes(14));
});

test('an optional hotspot run stays open when the required learning phase ends',{timeout:20_000},async t=>{
  const url=await serveWebsite(t);
  const browser=await chromium.launch({executablePath:process.env.GDRT_BROWSER_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const db=structuredClone(initial);
  db.profiles.p1.train.projects.g10109.tasks=[task('first',0,10)];
  db.connectAttempts={v:1,entries:Object.fromEntries(Array.from({length:8},(_,i)=>[
    (i+1).toString(16).padStart(32,'0'),
    {profileId:'p1',levelId,timestamp,from:0,to:61,practice:false,startPos:false,end:'death'}
  ]))};
  await page.addInitScript(saved=>{
    if(!localStorage.getItem('gdprofiles'))localStorage.setItem('gdprofiles',JSON.stringify(saved));
  },db);
  await page.goto(url);
  await page.waitForFunction(()=>window.__ready===true);
  await page.locator('nav [data-t=train]').click();
  await page.locator('#sectionAnalysisDetails summary').first().click();
  await page.getByRole('button',{name:'Zusatzrun als Ziel übernehmen'}).click();
  await page.locator('#rA').fill('0');
  await page.locator('#rB').fill('10');
  await page.locator('#rGo').click();
  const project=await page.evaluate(()=>JSON.parse(localStorage.getItem('gdprofiles')).profiles.p1.train.projects.g10109);
  assert.equal(project.lpDone,1);
  assert.equal(project.tasks.find(t=>t.optional)?.s,'open');
  assert.equal(project.tasks.filter(t=>t.optional).length,1);
});

test('dashboard opens first, shows profile progress, and works with the mobile navigation',{timeout:30_000},async t=>{
  const url=await serveWebsite(t);
  const browser=await chromium.launch({executablePath:process.env.GDRT_BROWSER_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},colorScheme:'dark'});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const {meta}=JSON.parse(await readFile(new URL('catalog.json',import.meta.url)));
  const db=structuredClone(initial);
  Object.assign(db.profiles.p1,{xpLog:[{xp:150}],skillAwards:{g10109:{Wave:3}},done:{g13519:{n:'The Nightmare',gid:13519,d:1}}});
  db.connectAttempts={v:1,entries:Object.fromEntries([34,68,99].map((to,i)=>[
    uid(String(i+1)),{profileId:'p1',levelId,timestamp:timestamp-(3-i)*86400,from:0,to,
      practice:i===2,startPos:false,end:'death'}
  ]))};
  const route={a:5,b:12,wish:[],ex:[],route:{path:[3],rej:[]},catalogVersion:meta.version};
  await page.addInitScript(({db,route})=>{
    if(!localStorage.getItem('gdprofiles'))localStorage.setItem('gdprofiles',JSON.stringify(db));
    if(!localStorage.getItem('gdroad_p1'))localStorage.setItem('gdroad_p1',JSON.stringify(route));
  },{db,route});
  await page.goto(url);
  await page.getByRole('heading',{name:'Dein Dashboard'}).waitFor();
  assert.equal(await page.locator('nav [aria-current=page]').getAttribute('data-t'),'home');
  await page.locator('#dashboardMetrics').getByText('Demons geschafft').waitFor();
  assert.equal(await page.locator('#dashboardMetrics strong').nth(1).textContent(),'1');
  await page.locator('.home-training').getByText('demon park').waitFor();
  await page.locator('.home-road').getByText('demon park').waitFor();
  await page.locator('.home-dot').nth(1).waitFor();
  assert.equal(await page.locator('.home-dot').count(),2);
  await page.locator('.home-dot').first().focus();
  await page.keyboard.press('Enter');
  assert.match(await page.locator('#dashboardPoint').textContent(),/34 %/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);

  const menu=page.getByRole('button',{name:'Mehr',exact:true});
  await menu.click();
  await page.keyboard.press('Escape');
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
  await menu.click();
  await page.getByRole('button',{name:'Profil',exact:true}).click();
  assert.equal(await page.locator('nav [aria-current=page]').getAttribute('data-t'),'prof');
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
  await page.getByRole('link',{name:'GDRT Startseite'}).click();
  await page.getByRole('button',{name:'Training öffnen'}).click();
  await page.locator('#trainingGoals').getByRole('button',{name:'Ziel bearbeiten'}).first().waitFor();
  assert.equal(await page.evaluate(()=>document.querySelector('#trainingGoals').offsetTop<document.querySelector('#sectionAnalysisDetails').offsetTop),true);
  assert.deepEqual(errors,[]);

  const desktop=await browser.newPage({viewport:{width:1366,height:900},colorScheme:'light'});
  await desktop.goto(url);
  await desktop.locator('.home-chart-blank').getByText(/Bestwerte/).waitFor();
  await desktop.locator('nav [data-t=perf]').click();
  await desktop.getByText('Gespeichertes Training',{exact:true}).waitFor();
  await desktop.getByRole('button',{name:'Zum Training',exact:true}).click();
  await desktop.locator('#trAdd input').fill('demon park');
  await desktop.locator('#trAdd li').filter({hasText:'demon park'}).first().click();
  await desktop.locator('#rA').fill('0');
  await desktop.locator('#rB').fill('20');
  await desktop.locator('#rGo').click();
  await desktop.locator('nav [data-t=perf]').click();
  await desktop.getByText(/1 gespeicherte Runs.*Bester Lauf ab Start 20 %/).waitFor();
  assert.equal(await desktop.getByRole('button',{name:'Mehr',exact:true}).isVisible(),false);
  assert.equal(await desktop.getByRole('button',{name:'Einstellungen',exact:true}).isVisible(),true);
});
