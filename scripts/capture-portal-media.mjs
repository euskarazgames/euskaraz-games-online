import { chromium } from 'playwright';
import { mkdirSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const origin=process.env.EG_ORIGIN||'http://127.0.0.1:8787';
mkdirSync('public/media',{recursive:true});mkdirSync('reports/media',{recursive:true});
const browser=await chromium.launch({headless:true,args:['--enable-webgl','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required']});
const errors=[];
async function clip(key){
 const context=await browser.newContext({viewport:{width:960,height:600},recordVideo:{dir:'reports/media',size:{width:960,height:600}},locale:'eu-ES',serviceWorkers:'block'});
 const page=await context.newPage();const video=page.video();let played=false;
 page.on('pageerror',e=>console.warn(key,e.message));
 try{
  if(key==='pilota'){
   await page.goto(origin+'/pilota/?personajes3d=1',{waitUntil:'domcontentloaded',timeout:45000});
   await page.waitForFunction(()=>!!(window.HPA&&window.PILOTA_CAREER&&window.PILOTA_MODELS?.ready?.jon&&window.PILOTA_MODELS?.ready?.harri),{timeout:60000});
   await page.locator('#pilota-opening').waitFor({state:'hidden',timeout:15000});
   await page.evaluate(()=>window.PILOTA_CAREER.restartMatch());
   await page.waitForFunction(()=>document.body.classList.contains('match'),{timeout:15000});played=true;
  }else{
   await page.goto(origin+'/klasiko/',{waitUntil:'domcontentloaded',timeout:45000});
   await page.evaluate(k=>{
    document.getElementById('splash').classList.add('hide');
    if(k==='zesta'||k==='artzain'){
     // Expose an existing game-engine entry point only in this isolated recording iframe.
     // Nothing in the shipped games is changed.
     const original=egGameHtml(k,'','eu');
     const needle='function beginPlay(){';
     if(!original.includes(needle))throw Error('Missing original gameplay entry point');
     document.getElementById('gameFrame').srcdoc=original.replace(needle,"window.__egCapture=function(k){startMatch({sp:k,lvl:3,kind:'practice',foe:'ENTRENATU'});beginPlay()};"+needle);
     document.getElementById('player').classList.add('show');
    }else launch(k,'','eu');
    document.getElementById('exitGame').style.display='none';
   },key);
   const inner=page.frameLocator('#gameFrame');
   await inner.locator('#title').waitFor({state:'visible',timeout:45000});
   const frame=page.frames().find(f=>f.parentFrame()===page.mainFrame());
   if(!frame)throw Error('Missing game frame');
   if(key==='zesta'||key==='artzain'){
    await frame.waitForFunction(()=>typeof window.__egCapture==='function',null,{timeout:60000});
    await frame.evaluate(k=>window.__egCapture(k),key);
    await inner.locator('#topbar').waitFor({state:'visible',timeout:15000});played=true;
    await page.waitForTimeout(1000);
    await page.screenshot({path:'reports/media/'+key+'.png',timeout:45000});
    execFileSync('ffmpeg',['-y','-loglevel','error','-i','reports/media/'+key+'.png','-vf','scale=768:-1','-quality','85','public/media/'+key+'.webp']);
   }else{
    await frame.waitForFunction(()=>typeof titleTap==='function'&&typeof clockT!=='undefined'&&clockT>0.8,null,{timeout:45000});
    await inner.locator('#title').click({position:{x:400,y:260},force:true});await page.waitForTimeout(600);
    await inner.locator('#title').click({position:{x:400,y:260},force:true}).catch(()=>{});
    await page.waitForTimeout(3500);
    for(let i=0;i<14;i++){await page.keyboard.press('x');await page.waitForTimeout(180)}
    await frame.waitForFunction(()=>typeof state!=='undefined'&&state!=='title',null,{timeout:12000});
    played=true;
   }
  }
  if(!played)throw Error('Original game did not start');
  for(const keycode of ['ArrowRight','ArrowUp','ArrowLeft','ArrowUp']){await page.keyboard.down(keycode);await page.waitForTimeout(2100);await page.keyboard.up(keycode);await page.keyboard.press('x');}
  await page.waitForTimeout(700);
 }finally{await context.close()}
 if(!played)throw Error('No footage');
 const source=await video.path(),out='public/media/'+key+'.webm';
 execFileSync('ffmpeg',['-y','-loglevel','error','-sseof','-7','-i',source,'-an','-vf','scale=768:-2,fps=24','-c:v','libvpx-vp9','-crf','34','-b:v','0','-deadline','good','-cpu-used','4',out]);
 if(statSync(out).size<8000)throw Error('Capture is too small: '+key);
 console.log('Captured real in-engine footage:',key,statSync(out).size);
}
try{
 for(const key of ['pilota','zesta','artzain','basoa','itsas']){
  try{
   const webm='public/media/'+key+'.webm', mp4='public/media/'+key+'.mp4';
   if(!existsSync(webm)||(key==='zesta'||key==='artzain')&&!existsSync('public/media/'+key+'.webp'))await clip(key);
   if(existsSync(webm)&&!existsSync(mp4))execFileSync('ffmpeg',['-y','-loglevel','error','-i',webm,'-an','-c:v','libx264','-preset','fast','-crf','25','-pix_fmt','yuv420p','-movflags','+faststart',mp4]);
  }catch(e){errors.push(key+': '+e.message);console.error(key,e.message)}
 }
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 const pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message));
 await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await page.locator('#splash').waitFor({state:'hidden',timeout:10000}).catch(e=>{throw Error('Intro stuck: '+pageErrors.join('; ')+' '+e.message)});
 if(await page.locator('.feature-tile').count()!==5)throw Error('Five original cards expected');
 if(!(await page.locator('#heroTitle').textContent()).includes('Gau Beltza'))throw Error('Upcoming release missing');
 for(const [lang,heading] of [['es','PRÓXIMO LANZAMIENTO'],['en','NEXT RELEASE'],['eu','HURRENGO KALERATZEA']]){
  await page.selectOption('#lang',lang);if(await page.locator('[data-t="coming"]').textContent()!==heading)throw Error('Locale '+lang);
 }
 await page.locator('.feature-tile.pilota .go').click();if(await page.locator('#frame').getAttribute('src')!=='/pilota/')throw Error('Original launch route changed');await page.locator('#close').click();
 for(const key of ['pilota','zesta','artzain','basoa','itsas']){
  const card=page.locator('.feature-tile.'+key);
  for(const ext of ['mp4','webm'])if(!existsSync('public/media/'+key+'.'+ext))throw Error('Missing media '+key+'.'+ext);
  await card.locator('.card-media img').scrollIntoViewIfNeeded();
  await page.waitForFunction(k=>{const i=document.querySelector('.feature-tile.'+k+' img');return i?.complete&&i.naturalWidth>0},key,{timeout:15000});
  await card.hover();await card.locator('.card-media.is-playing').waitFor({timeout:15000});
  await page.waitForFunction(k=>document.querySelector('.feature-tile.'+k+' video')?.currentTime>0.15,key,{timeout:10000});
  await page.locator('header').hover();await card.locator('.card-media.is-playing').waitFor({state:'detached',timeout:10000});
  console.log('Verified cover and hover preview: '+key);
 }

 const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:"eu-ES"});
 const mobilePage=await mobile.newPage();mobilePage.on("pageerror",e=>pageErrors.push(e.message));
 await mobilePage.goto(origin+'/',{waitUntil:"domcontentloaded"});
 await mobilePage.locator('#splash').waitFor({state:"hidden",timeout:10000});
 const mobileCard=mobilePage.locator('.feature-tile.pilota');
 await mobileCard.locator('.preview-toggle').tap();
 await mobileCard.locator('.card-media.is-playing').waitFor({timeout:10000});
 await mobileCard.locator('.preview-toggle').tap();
 await mobileCard.locator('.card-media.is-playing').waitFor({state:'detached',timeout:10000});
 await mobilePage.screenshot({path:'reports/media/portal-mobile.png',fullPage:true});
 await mobile.close();
 if(pageErrors.length)throw Error(pageErrors.join('; '));
 console.log('Portal smoke test passed; media errors:',errors);
 if(errors.length)process.exitCode=1;
}finally{await browser.close()}
