// The cover and the classic games, as a visitor finds them.
import assert from "node:assert/strict";
import {chromium} from "playwright";
const host=process.env.WEB_TEST_ORIGIN||"http://127.0.0.1:8787";
const home=await fetch(host+"/");
assert.equal(home.status,200);
const html=await home.text();
assert(html.includes("EUSKARAZ GAMES")&&html.includes("ARTZAIN")&&html.includes("Gau Beltza"));
assert(!html.includes('class="symbol"'),"The orange square logo must be gone");
assert(html.includes('src="/eg-erronkak.js"'),"Basque quest script missing");
// Games taken out of the web: their old addresses open the cover.
for(const path of ["/mundu-jolastuak","/mundu-jolastuak/","/mundu-jolastuak/play?joko=skyfarer","/mundu-jolastuak/games/skyfarer/index.html"]){
 const gone=await fetch(host+path,{redirect:"manual"});
 assert.equal(gone.status,302,path+": HTTP "+gone.status);
 assert.equal(new URL(gone.headers.get("location"),host).pathname,"/",path+" must open the cover");
}
const old=await fetch(host+"/klasiko/?joko=pilota");
assert.equal(old.status,200);
const legacy=await old.text();
assert(legacy.includes("klasiko/bridge.js"),"Classic deep-link script missing");
assert(legacy.length>2500000,"Classic version missing embedded game code");
const b=await fetch(host+"/klasiko/bridge.js");assert.equal(b.status,200);
const browser=await chromium.launch({headless:true,args:["--enable-webgl","--use-gl=angle","--use-angle=swiftshader","--ignore-gpu-blocklist"]});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const errors=[];
page.on("pageerror",err=>errors.push(String(err.message||err)));
await page.goto(host+"/",{waitUntil:"domcontentloaded",timeout:20000});
await page.locator("#splash").waitFor({state:"hidden",timeout:12000});
assert.equal(await page.locator(".feature-tile").count(),1,"One game to play on the cover");
await page.locator(".feature-tile.artzain .star").click();
assert.equal(await page.locator(".feature-tile .star.on").count(),1,"Favoriting should work");
for(const [lang,heading] of [["es","PRÓXIMO LANZAMIENTO"],["en","NEXT RELEASE"],["eu","HURRENGO KALERATZEA"]]){
 await page.selectOption("#lang",lang);
 assert.equal(await page.locator('[data-t="coming"]').textContent(),heading,"Interface language: "+lang);
}
await page.locator(".feature-tile.artzain .go").click();
assert.equal(await page.locator("#frame").getAttribute("src"),"/klasiko/?joko=artzain","The card must open its own game");
await page.locator("#eg-extra-toggle").click();
const quests=[["Txakurrari aginduak ematea","02 · EKINTZA"],["Artaldea bide egokitik gidatzea","03 · AMAIERA"],["Artzainaren probak osatzea","OSO ONDO!"]];
for(const [i,[answer,next]] of quests.entries()){
 const choices=page.locator("#eg-extra .eg-extra-choices button");
 assert.equal(new Set(await choices.allTextContents()).size,3,"Three different answers in quest "+(i+1));
 await choices.filter({hasText:answer}).click();
 assert((await page.locator("#eg-extra").textContent()).includes(next),"Quest "+(i+1)+" does not lead on");
 assert.equal(await page.locator("#egStars").textContent(),(i+1)+"/15","Quest progress not tracked");
}
await page.locator("#eg-extra-toggle").click();
const started=()=>page.waitForFunction(()=>{
  const portal=document.querySelector("#frame")?.contentDocument||document;
  return (portal.querySelector("#gameFrame")?.getAttribute("srcdoc")||"").length>10000;
},null,{timeout:15000});
await started();
await page.locator("#close").click();
// The rest are kept out of the cover for now, and still open with their address.
for(const joko of ["zesta","basoa","itsas"]){
 await page.goto(host+"/klasiko/?joko="+joko,{waitUntil:"domcontentloaded",timeout:20000});
 await started();
}
await page.goto(host+"/klasiko/?joko=pilota",{waitUntil:"commit",timeout:20000});
await page.waitForURL(host+"/pilota/",{waitUntil:"commit",timeout:20000});
if(errors.some(x=>/SyntaxError|ReferenceError|TypeError/i.test(x)))throw new Error("Portal browser errors: "+errors.join("; "));
console.log(JSON.stringify({cards:1,classicGames:5,favorites:true,languages:3,launch:true,questProgress:true,oldAddresses:true,errors},null,2));
await browser.close();
