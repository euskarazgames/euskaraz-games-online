import { chromium } from 'playwright';
const errors=[];
const missing=[];
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
try {
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 page.on('response',r=>{if(r.status()>=400)missing.push({status:r.status(),url:r.url()})});
 await page.goto('http://127.0.0.1:4173',{waitUntil:'networkidle',timeout:45000});
 await page.waitForFunction(()=>!!window.THREE, {timeout:30000});
 await page.waitForFunction(()=>window.__uharteSorginLoaded===true, {timeout:30000});
 const clips=await page.evaluate(()=>window.__uharteSorginAnimations||[]);
 for(const expected of ['idle','walk','cast','dodge']){
  if(!clips.some(name=>name.toLowerCase().includes(expected)))throw new Error('Missing Sorgin animation: '+expected+'; loaded clips='+JSON.stringify(clips));
 }
 if(await page.title()!=='UHARTE — Sorgin eta Ekaitzaren Uhartea')throw new Error('Unexpected page title');
 await page.locator('#begin').tap();
 await page.waitForTimeout(1200);
 if(!(await page.locator('#world').count()))throw new Error('Game canvas missing');
 await page.locator('#stick').tap({position:{x:58,y:58}});
 await page.locator('#magic').tap();
 const canvasState=await page.locator('#world').evaluate(c=>({width:c.width,height:c.height}));
 if(!canvasState.width||!canvasState.height)throw new Error('Canvas has no drawing dimensions');
 const critical=missing.filter(x=>!x.url.endsWith('/favicon.ico'));
 if(errors.length||critical.length)throw new Error('Browser errors: '+errors.join(' | ')+'; HTTP errors: '+JSON.stringify(critical));
 console.log('UHARTE mobile browser smoke: PASS (asset URL diagnostics); canvas='+JSON.stringify(canvasState)+'; favicon 404s='+missing.length);
} finally { await browser.close(); }
