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
    mode:'learn',planV:3,marks:[],hard:[],runs:[],tasks:[task('first',0,10),task('second',20,40)]}
}}});
const initial={v:2,profiles:{p1:profile('p1','Erstes Profil'),p2:profile('p2','Zweites Profil')}};
const uid=digit=>digit.repeat(32);
const run=(digit,overrides)=>({uid:uid(digit),levelId,timestamp,from:0,to:12,end:'death',
  integrity:'clear',eligible:true,practice:false,startPos:false,...overrides});
const snapshot=runs=>({version:3,active:true,historySaved:true,levelId,percent:4,
  integrity:'clear',practice:false,startPos:false,runs});
const tokenA='a'.repeat(64),tokenB='b'.repeat(64);

test('book from the Training tab, retry storage failure, and re-pair without replaying XP', {timeout:60_000}, async t=>{
  const files=new Map([['index.html','text/html'],['connect-preview.html','text/html'],
    ['connect-preview.mjs','text/javascript'],['connect-receipts.mjs','text/javascript'],
    ['connect-training.mjs','text/javascript'],['connect-pairing.mjs','text/javascript']]);
  const server=createServer(async (req,res)=>{
    const file=req.url.slice(1)||'index.html';
    const type=files.get(file);
    if(!type){res.writeHead(404).end();return}
    try{res.writeHead(200,{'Content-Type':type+'; charset=utf-8'}).end(await readFile(new URL(file,import.meta.url)))}
    catch{res.destroy()}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const url='http://127.0.0.1:'+server.address().port;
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
  assert.equal(await page.locator("#dash").isVisible(),true);
  assert.match(await page.locator("#dashC").textContent(),/Dein Dashboard/);
  await page.locator('nav [data-t="road"]').click();
  assert.equal(await page.locator("#webRoadType option").count(),5);
  await page.locator('nav [data-t="perf"]').click();
  assert.match(await page.locator("#perfC").textContent(),/Performance Center/);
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

  const waiting=await context.newPage();
  await waiting.goto(url);
  await waiting.locator('#profileWait').waitFor();
  offline=true;
  await frame.getByText('Keine Verbindung · erneuter Versuch',{exact:false}).waitFor();
  offline=false;
  token=tokenB;
  await frame.getByText('Kopplung abgelaufen.',{exact:false}).waitFor();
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
  await remembered.getByText('Keine Verbindung · erneuter Versuch',{exact:false}).waitFor();
  offline=false;
  await remembered.getByText('Verbunden · Live',{exact:true}).waitFor();
  assert.deepEqual((await storage()).profiles.p1.xpLog,db.profiles.p1.xpLog);

  token=tokenA;
  await remembered.getByText('Kopplung abgelaufen.',{exact:false}).waitFor();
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
  await pair(forgotten,tokenA);
  await forgotten.locator("#book").check();
  runs=[...runs,run("7",{to:100,end:"complete"})];
  await waitStored(uid("7"));
  const completed=await storage();
  assert.ok(completed.profiles.p1.done.g10109.connectConfirmedAt);
  assert.equal(completed.profiles.p1.hard,"g10109");
  await page.locator('nav [data-t="dash"]').click();
  assert.match(await page.locator("#dashC").textContent(),/Bestleistung/);
  assert.deepEqual(errors,[]);
});
