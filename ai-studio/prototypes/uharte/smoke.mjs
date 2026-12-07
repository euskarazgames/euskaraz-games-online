import { chromium } from 'playwright';
const errors=[];
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
try {
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await page.goto('http://127.0.0.1:4173',{waitUntil:'networkidle',timeout:45000});
 await page.waitForFunction(()=>!!window.THREE, {timeout:30000});
 if(await page.title()!=='UHARTE — Sorgin eta Ekaitzaren Uhartea')throw new Error('Unexpected page title');
 await page.locator('#begin').tap();
 await page.waitForTimeout(1200);
 const canvas=await page.locator('#world').count();
 if(!canvas)throw new Error('Game canvas missing');
 await page.locator('#stick').tap({position:{x:58,y:58}});
 await page.locator('#magic').tap();
 if(errors.length)throw new Error('Browser errors: '+errors.join(' | '));
 console.log('UHARTE mobile browser smoke: PASS');
} finally { await browser.close(); }
