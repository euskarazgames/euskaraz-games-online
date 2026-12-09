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
 // Load the Blender-produced beach asset through the same Three.js GLTFLoader
 // used by the game. It is inspected but deliberately not inserted into gameplay.
 const beach=await page.evaluate(()=>new Promise((resolve,reject)=>{
  const loader=new THREE.GLTFLoader();
  loader.load('./assets/exports/environment/beach/rock-cluster.glb',gltf=>{
   try{
    const root=gltf.scene;root.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(root),size=box.getSize(new THREE.Vector3());
    let meshes=0,triangles=0,materials=new Set();
    root.traverse(o=>{
     if(!o.isMesh)return;
     meshes++;
     const indexCount=o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count;
     triangles+=Math.floor(indexCount/3);
     const list=Array.isArray(o.material)?o.material:[o.material];
     list.filter(Boolean).forEach(m=>materials.add(m.name));
    });
    resolve({meshes,triangles,materials:materials.size,size:{x:size.x,y:size.y,z:size.z}});
   }catch(e){reject(e.message||String(e))}
  },undefined,e=>reject(e.message||'GLB load failed'));
 }));
 if(beach.meshes<12)throw new Error('Beach GLB mesh count too low: '+JSON.stringify(beach));
 if(beach.triangles<500||beach.triangles>5000)throw new Error('Beach GLB triangle budget failed: '+JSON.stringify(beach));
 if(beach.materials<3)throw new Error('Beach GLB materials missing: '+JSON.stringify(beach));
 if(beach.size.x<5.5||beach.size.x>9||beach.size.y<1.2||beach.size.y>3||beach.size.z<2.5||beach.size.z>5)throw new Error('Beach GLB scale bounds failed: '+JSON.stringify(beach));
 await page.locator('#begin').tap();
 await page.waitForTimeout(1200);
 if(!(await page.locator('#world').count()))throw new Error('Game canvas missing');
 await page.locator('#stick').tap({position:{x:58,y:58}});
 await page.locator('#magic').tap();
 const canvasState=await page.locator('#world').evaluate(c=>({width:c.width,height:c.height}));
 if(!canvasState.width||!canvasState.height)throw new Error('Canvas has no drawing dimensions');
 const critical=missing.filter(x=>!x.url.endsWith('/favicon.ico'));
 if(errors.length||critical.length)throw new Error('Browser errors: '+errors.join(' | ')+'; HTTP errors: '+JSON.stringify(critical));
 console.log('UHARTE mobile browser smoke: PASS; Sorgin clips='+JSON.stringify(clips)+'; beach GLB='+JSON.stringify(beach)+'; canvas='+JSON.stringify(canvasState)+'; favicon 404s='+missing.length);
} finally { await browser.close(); }
