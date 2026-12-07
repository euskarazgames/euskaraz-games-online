// HARRI · Harrizko bihotza — jokoaren nukleoa: kargatzea, egoerak, mailen gidoia, HUDa, gordetzea.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Input } from './input.js';
import { Physics } from './physics.js';
import { GameAudio } from './audio.js';
import { makeTextures } from './textures.js';
import { World } from './world.js';
import { LEVELS } from './levels.js';
import { Player, fallbackHarri } from './player.js';
import { FollowCam } from './camera.js';
import { FX } from './fx.js';
import { Stones, Props, Boar, Galdar, Girl } from './entities.js';
import { clamp, asset } from './util.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';

const qs = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const mobile = matchMedia('(pointer: coarse)').matches || /iPhone|iPad|Android/i.test(navigator.userAgent);
const gfx = qs.get('gfx') ?? (mobile ? '1' : '2');
const Q = gfx === '0' ? { tex: false, shadows: 0, grass: 0, flowers: 120, trees: 40, rocks: 60, dpr: 1, particles: 300, grassDist: 40 }
  : gfx === '1' ? { tex: true, shadows: 1024, grass: 3200, flowers: 700, trees: 70, rocks: 110, dpr: 1.5, particles: 500, grassDist: 55 }
    : { tex: true, shadows: 2048, grass: 9000, flowers: 1600, trees: 105, rocks: 160, dpr: 2, particles: 800, grassDist: 80 };
if (qs.get('test')) document.body.classList.add('test');

// ------------------------------------------------------------------ gordetzea
const SAVE_KEY = 'harri-save-v1';
const save = (() => { let d = { got: [], unlocked: 1, dash: false, stars: {} }; try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && Array.isArray(s.got)) d = { ...d, ...s }; } catch { } const set = new Set(d.got);
  return { d, has: id => set.has(id), add: id => { set.add(id); d.got = [...set]; persist(); }, persist, reset() { set.clear(); d.got = []; persist(); } };
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(d)); } catch { } } })();

// ------------------------------------------------------------------ errendatzailea
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: gfx !== '0' && !mobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, Q.dpr)); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = Q.shadows > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, .1, 1200);
const T = makeTextures(Q.tex ? (qs.get('tex') || '1') : '0');
const input = new Input(canvas);
const audio = new GameAudio();

// ------------------------------------------------------------------ jokoaren testuingurua
const listeners = {};
const G = {
  scene, camera, renderer, T, Q, input, audio, save, state: 'title', time: 0, flags: {}, levelIdx: 0, checkpoint: null, models: {},
  emit(n, d) { (listeners[n] || []).forEach(f => f(d)); }, on(n, f) { (listeners[n] ||= []).push(f); },
  ground(x, z) { return G.world ? G.world.ground(x, z) : 0; },
  floorAt(x, z, y) { const f = G.phys.floorUnder(x, z, y); return f.y === -Infinity ? null : f.y; },
  toast(msg, ms = 2600) { const el = $('toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(G._tt); G._tt = setTimeout(() => el.classList.remove('on'), ms); },
  hitTargets() { const out = []; if (G.props) { for (const t of G.props.targets) if (!t.on) out.push(t); for (const f of G.props.fragile) if (!f.broken) out.push(f); } for (const e of G.enemies || []) { const h = e.hitTarget(); if (h) out.push(h); } return out; },
};
window.addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); G.fx?.setScale(innerHeight); });

// ------------------------------------------------------------------ kargatzea
const loader = new GLTFLoader();
const loadGLB = url => new Promise(res => loader.load(url, g => res(g.scene), undefined, () => res(null)));
async function loadModels() {
  const names = { harri: './assets/harri_ia.glb', basurdea: './assets/models/basurdea.glb', neska: './assets/models/neska.glb', galdar: './assets/models/galdar.glb' };
  let n = 0; const total = Object.keys(names).length;
  await Promise.all(Object.entries(names).map(async ([k, u]) => { G.models[k] = await loadGLB(asset(u)); n++; $('loading').textContent = `KARGATZEN… ${n}/${total}`; }));
  $('loading').textContent = '';
}

// ------------------------------------------------------------------ testuak (euskaraz; giza berrikuspena behar da)
const TXT = {
  L1: {
    obj0: 'Jarraitu neskari kastrorako bidean', obj1: 'Hartu harriak eta jo itua', obj2: 'Jaitsi zubi altxagarria: jo itua errekaren beste aldean',
    obj3: 'Jarraitu bidetik kastrorantz', obj4: 'Eraiki zubia amildegiaren gainean (eraman blokeak eta LOTU)', obj5: 'Uxatu basurdeak eta sartu kastroan',
    obj6: 'Garaitu Hagin Zaharra: zutabeen aurka talka eginarazi eta jaurti harriak', obj7: 'Igo santutegira: ERAIKI eskailera harkaitzaren oinean', obj8: 'Esnatu zigilua: jo hiru harri zutak', obj9: 'Sartu santutegiko argian',
  },
  L2: { obj0: 'Zeharkatu laba-arroila', obj1: 'AIRE-BULTZADA: jauzi egin eta sakatu bultzada airean', obj2: 'LOTU HARRIAK: blokeekin zubia egin laba-kanalaren gainean', obj3: 'Harri ahulak! Ez gelditu', obj4: 'Garaitu Galdar: egin jauzi uhinaren gainetik eta jaurti harriak bihotzera', obj5: 'Sartu tenpluan' },
};
let capT = 0;
function say(who, what, ms = 3800) { $('caption').querySelector('.who').textContent = who; $('caption').querySelector('.what').textContent = what; $('caption').classList.add('on'); capT = ms / 1000; }
function objective(t) { $('objective').textContent = t; $('objective').classList.remove('pulse'); void $('objective').offsetWidth; $('objective').classList.add('pulse'); }
const once = new Set(); const first = (k, f) => { if (!once.has(k)) { once.add(k); f(); } };

// ------------------------------------------------------------------ maila kargatu
function clearLevel() {
  for (const e of G.enemies || []) e.dispose(); G.enemies = [];
  G.girl?.dispose(); G.girl = null; G.stones?.dispose(); G.props?.dispose(); G.fx?.clear();
  if (G.player) scene.remove(G.player.root); G.world?.dispose(); G.world = null;
  for (const k in listeners) delete listeners[k]; once.clear(); G.flags = {};
}
function startLevel(idx) {
  clearLevel(); G.levelIdx = idx; const L = LEVELS[idx]; G.level = L;
  G.phys = new Physics(() => 0);
  G.world = new World(scene, L, T, Q, G.phys);
  renderer.toneMappingExposure = L.env.exposure;
  if (!G.fx) { G.fx = new FX(scene, Q); G.fx.setScale(innerHeight); }
  const model = G.models.harri ? G.models.harri : fallbackHarri();
  if (G.models.harri) model.scale.setScalar(1.3 / 1.5);
  if (!G.player) { G.player = new Player(G, model); G.cam = new FollowCam(camera, G); }
  const P = G.player; scene.add(P.root); P.hp = 100; P.energy = 100; P.canDash = idx > 0 || save.d.dash; P.cheer = false; P.sleep = 0; P.locked = false;
  const sy = G.ground(L.start.x, L.start.z); P.setPos(L.start.x, sy, L.start.z, L.start.yaw);
  G.checkpoint = { x: L.start.x, y: sy, z: L.start.z };
  G.stones = new Stones(G); G.props = new Props(G); G.enemies = [];
  for (const e of L.enemies) G.enemies.push(new Boar(G, e, G.models.basurdea));
  if (L.boss) G.boss = L.boss.type === 'galdar' ? new Galdar(G, L.boss, G.models.galdar ? skClone(G.models.galdar) : null) : new Boar(G, L.boss, G.models.basurdea, true);
  if (G.boss) G.enemies.push(G.boss);
  if (L.npc) G.girl = new Girl(G, L.npc, G.models.neska);
  G.cam.snapBehind(P.pos, P.yaw);
  G.startTime = G.time; G.crystalsGot = 0;
  buildMinimap(); script(L); updateHudStatic();
  $('levelName').textContent = `${L.num}. maila · ${L.name}`;
  // efektu jarraiak
  const w = G.world;
  if (w.fire) G.fx.emitters.push((dt) => { if (Math.random() < dt * 40) G.fx.fire(w.fire.x, w.fire.y, w.fire.z); if (Math.random() < dt * 4) G.fx.smoke(w.fire.x, w.fire.y + 1.5, w.fire.z); });
  if (w.braziers) G.fx.emitters.push((dt) => { for (const [x, y, z] of w.braziers) if (Math.random() < dt * 18) G.fx.fire(x, y, z, .8); });
  if (L.lavaLevel) G.fx.emitters.push((dt) => { const p = G.player.pos; for (let i = 0; i < 2; i++) if (Math.random() < dt * 20) G.fx.ember(p.x + (Math.random() - .5) * 40, -1.5, p.z + (Math.random() - .5) * 40); });
  if (w.waterfallPos) G.fx.emitters.push((dt) => { if (Math.random() < dt * 10) G.fx.smoke(w.waterfallPos.x + (Math.random() - .5) * 4, w.waterfallPos.y + .2, w.waterfallPos.z, 0xeef6f8); });
}

// ------------------------------------------------------------------ gidoia
function script(L) {
  const P = G.player, F = G.flags;
  G.on('hurt', () => updateHudStatic());
  G.on('crystal', () => { G.crystalsGot++; updateHudStatic(); });
  G.on('talla', k => { const n = G.props.tallak.filter(t => t.got).length; G.toast(`Talla aurkitu duzu! (${n}/3)`); updateHudStatic(); });
  G.on('checkpoint', () => G.toast('Menhirra esnatu da: hemen itzuliko zara'));
  G.on('noDash', () => first('nodash', () => G.toast('Aire-bultzada lehen maila amaitzean desblokeatzen da')));
  G.on('lowEnergy', () => G.toast('Energia gutxi: itxaron lurrean edo bildu kristalak'));
  G.on('hanging', () => first('hang', () => G.toast('Blokea zintzilik dago! Sakatu LOTU (R) erori baino lehen', 3500)));
  G.on('blockFell', () => G.toast('Blokea erori da… bere tokira itzuli da'));
  G.on('bossHit', b => updateBoss());
  if (L.id === 'L1') {
    objective(TXT.L1.obj0);
    G.on('stonePicked', () => first('pick', () => { G.toast('Eutsi JAURTI (F / klik) apuntatzeko eta askatu jaurtitzeko', 4200); objective(TXT.L1.obj1); }));
    G.on('target', t => {
      if (t.id === 't0') { say('NESKA', 'Hori da! Begira: errekaren beste aldean, zubia altxatuta dago. Jo itua!'); objective(TXT.L1.obj2); }
      if (t.id === 't1') { G.props.lowerBridge(); }
      if (t.kind === 'zigilua') { const n = G.props.targets.filter(x => x.kind === 'zigilua' && x.on).length; if (n === 3) { G.props.portalOpen = true; G.audio.play('chime'); say('NESKA', 'Zigilua esnatu da! Santutegia irekita dago.'); objective(TXT.L1.obj9); G.cam.shake(.3); } else G.toast(`Zigilua: ${n}/3`); }
    });
    G.on('bridgeDown', () => { F['zubi-altxagarria-behera'] = true; say('NESKA', 'Bikain, Harri! Goazen kastrora.'); objective(TXT.L1.obj3); });
    G.on('boarDown', () => { if (G.enemies.filter(e => !e.boss && e.state !== 'flee' && e.alive).length === 0) { F.basurdeak = true; say('NESKA', 'Ihes egin dute! Sartu kastroan, Harri.'); objective(TXT.L1.obj6); } else G.toast('Basurde batek ihes egin du!'); });
    G.on('boarStunned', e => first('stun', () => { if (!e.boss) G.toast('Zorabiatuta dago: jaurti harria orain!', 3000); }));
    G.on('bossDown', () => { F['hagin-garaitua'] = true; $('bossbar').classList.remove('on'); say('NESKA', 'Lasaitu da… basora itzuli da. Eskerrik asko, Harri!'); objective(TXT.L1.obj7); G.audio.play('chime'); G.fx.confetti(G.boss.pos.x, G.boss.pos.y + 2, G.boss.pos.z, 40); });
    G.on('built', s => { F.eskailera = true; say('NESKA', 'Zer eskailera ederra! Igo, Harri!'); objective(TXT.L1.obj8); G.player.cheer = true; setTimeout(() => G.player.cheer = false, 1200); });
    G.on('joined', () => first('join', () => G.audio.play('chime')));
  } else {
    objective(TXT.L2.obj0);
    G.on('bossDown', () => { $('bossbar').classList.remove('on'); say('HARRI', '…', 1500); });
    G.on('bossCalm', () => { F.galdar = true; const d = G.world.templeDoor; if (d) { G.phys.removeBox(d.box); d.open = 0; } G.props.portalOpen = true; G.audio.play('chime'); G.toast('Galdar hoztu da. Tenpluko atea ireki da!'); objective(TXT.L2.obj5); });
  }
}
function levelTriggers(dt) {
  const L = G.level, p = G.player.pos, F = G.flags;
  if (L.id === 'L1') {
    if (p.z < -57 && p.z > -66) first('rav', () => { say('NESKA', 'Zubi zaharra erori zen… Blokeekin berri bat egin dezakezu! Jarri ertzean eta LOTU.', 4800); objective(TXT.L1.obj4); });
    if (!F.zubia && p.z < -69.6 && p.y > -1) { F.zubia = true; first('zub', () => { say('NESKA', 'Tok, tok… KRAK! Primeran!'); objective(TXT.L1.obj5); }); }
    if (p.z < -75 && !F.basurdeak) first('boars', () => { say('NESKA', 'Kontuz! Basurdeak! Lerro zuzenean egiten dute eraso: jarri bloke bat haien bidean.', 4800); });
    if (!F.bossOn && Math.hypot(p.x - L.boss.arena.x, p.z - L.boss.arena.z) < L.boss.arena.r - 1 && p.y > 2) { F.bossOn = true; bossIntro(); }
    if (F['hagin-garaitua'] && p.z < -146 && p.z > -151 && !F.eskailera) first('cliff', () => say('NESKA', 'Eskailera hautsita dago. Bildu blokeak inguruan eta ERAIKI!', 4200));
  } else {
    if (p.z < -24) first('dash', () => { objective(TXT.L2.obj1); G.toast('AIRE-BULTZADA: jauzi + Shift (BULTZ.)', 4000); });
    if (p.z < -56) first('chan', () => objective(TXT.L2.obj2));
    if (p.z < -84) first('crum', () => objective(TXT.L2.obj3));
    if (!F.bossOn && p.z < -113) { F.bossOn = true; bossIntro(); }
  }
  // helburua
  if (G.props.portalOpen && Math.hypot(p.x - G.props.portalPos.x, p.z - G.props.portalPos.z) < L.goal.r + .6) levelComplete();
  const d = G.world.templeDoor; if (d && d.open !== undefined && d.open < 1) { d.open = Math.min(1, d.open + dt / 2); d.mesh.position.y = d.y0 - d.open * 4.4; }
}
function bossIntro() {
  const b = G.boss, L = G.level; G.state = 'cine'; G.player.locked = true; $('bars').classList.add('on');
  const look = new THREE.Vector3(b.pos.x, b.pos.y + 1.6, b.pos.z); const dir = new THREE.Vector3(G.player.pos.x - b.pos.x, 0, G.player.pos.z - b.pos.z).normalize();
  G.cam.override = { pos: new THREE.Vector3(b.pos.x + dir.x * 7, b.pos.y + 2.6, b.pos.z + dir.z * 7), look, blend: .9, k: 0 };
  say(L.id === 'L1' ? 'NESKA' : 'HARRI', L.id === 'L1' ? 'Hagin Zaharra! Herria beldurtuta dago…' : 'Galdar, laba-golema…', 2600);
  G.audio.play(L.id === 'L1' ? 'grunt' : 'dum');
  setTimeout(() => { G.cam.override = null; $('bars').classList.remove('on'); G.player.locked = false; G.state = 'play'; b.state = b instanceof Galdar ? 'idle' : 'alert'; b.t = 1; $('bossbar').classList.add('on'); $('bossName').textContent = L.boss.name; updateBoss(); objective(L.id === 'L1' ? TXT.L1.obj6 : TXT.L2.obj4); }, 2800);
}
function updateBoss() { const b = G.boss; if (!b) return; $('bossFill').style.width = (100 * Math.max(0, b.hp) / b.maxHp) + '%'; }
function levelComplete() {
  if (G.state !== 'play') return; G.state = 'complete'; const L = G.level, P = G.player; P.locked = true; P.cheer = true;
  const tall = G.props.tallak.filter(t => t.got).length, cr = L.crystals.filter((c, i) => save.has(`${L.id}-k${i}`)).length;
  const stars = 1 + (tall === 3 ? 1 : 0) + (cr >= L.crystals.length * .8 ? 1 : 0);
  save.d.stars[L.id] = Math.max(save.d.stars[L.id] || 0, stars); if (L.unlock === 'bultzada') save.d.dash = true; save.d.unlocked = Math.max(save.d.unlocked, L.num + 1); save.persist();
  audio.play('chime'); G.fx.confetti(P.pos.x, P.pos.y + 2, P.pos.z, 90);
  $('banner').querySelector('.stars').innerHTML = [0, 1, 2].map(i => `<span class="${i < stars ? 'on' : ''}">★</span>`).join('') + '<span class="gem">◆</span>';
  $('banner').classList.add('on');
  setTimeout(() => {
    $('banner').classList.remove('on');
    const last = G.levelIdx === LEVELS.length - 1;
    $('endTitle').textContent = last ? 'ABENTURA OSATUTA' : 'MAILA OSATUTA!';
    $('endStars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    $('endInfo').innerHTML = `Kristalak: ${cr}/${L.crystals.length} · Tallak: ${tall}/3 · Denbora: ${fmtTime(G.time - G.startTime)}` + (L.unlock === 'bultzada' ? '<br><b>Gaitasun berria: AIRE-BULTZADA!</b>' : '') + (last ? '<br>Harrik eta Galdarrek bakea egin dute. Bidea luzea da oraindik…' : '');
    $('btnNext').hidden = last; $('end').classList.add('on');
  }, 3600);
}
const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ------------------------------------------------------------------ HUD
let mini = null;
function buildMinimap() {
  const L = G.level, hf = G.world.hf; const c = document.createElement('canvas'); c.width = hf.nx; c.height = hf.nz; const g = c.getContext('2d'); const img = g.createImageData(hf.nx, hf.nz);
  for (let j = 0; j < hf.nz; j++) for (let i = 0; i < hf.nx; i++) { const x = hf.x0 + i * hf.step, z = hf.z0 + j * hf.step, h = hf.h[j * hf.nx + i]; const s = L.splat(x, z, h, hf.slopeAt(x, z)); let col;
    if (L.lavaY !== undefined && h < L.lavaY) col = [235, 110, 30]; else if (L.waterY !== undefined && h < L.waterY && h > -6) col = [70, 140, 185]; else if (h < -6) col = [28, 34, 38];
    else { const k = .8 + clamp(h * .03, -.2, .25); col = s[1] > .5 ? [214, 186, 140] : s[2] > .5 ? [200, 192, 178] : s[3] > .5 ? [130, 124, 116] : L.id === 'L2' ? [90, 78, 70] : [118, 160, 72]; col = col.map(v => v * k); }
    const o = (j * hf.nx + i) * 4; img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255; }
  g.putImageData(img, 0, 0); mini = { c, hf };
}
let miniT = 0;
function drawMinimap() {
  if (!mini) return; const cv = $('minimap'), g = cv.getContext('2d'), W = cv.width, hf = mini.hf, p = G.player.pos; const sc = 2.2;
  g.save(); g.clearRect(0, 0, W, W); g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 2, 0, 7); g.clip();
  g.fillStyle = '#2a2a24'; g.fillRect(0, 0, W, W);
  g.imageSmoothingEnabled = true; g.drawImage(mini.c, W / 2 - (p.x - hf.x0) * sc, W / 2 - (p.z - hf.z0) * sc, hf.nx * sc, hf.nz * sc);
  const dot = (x, z, col, r = 4) => { const X = W / 2 + (x - p.x) * sc, Y = W / 2 + (z - p.z) * sc; g.fillStyle = col; g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill(); };
  for (const e of G.enemies) if (e.alive && e.state !== 'flee' && e.state !== 'calm') dot(e.pos.x, e.pos.z, '#e0483c', e.boss ? 6 : 4);
  if (G.girl) dot(G.girl.pos.x, G.girl.pos.z, '#ff9ad0', 4);
  const gp = G.props.portalPos; dot(gp.x, gp.z, G.props.portalOpen ? '#ffd24a' : '#a08850', 5);
  for (const c of G.props.cps) if (!c.on) dot(c.x, c.z, '#f0b24a', 2.5);
  g.translate(W / 2, W / 2); g.rotate(-G.player.yaw + Math.PI); g.fillStyle = '#fff3a0'; g.strokeStyle = '#2a1d14'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -9); g.lineTo(6.5, 7); g.lineTo(0, 3.5); g.lineTo(-6.5, 7); g.closePath(); g.fill(); g.stroke();
  g.restore(); g.strokeStyle = '#e8d6a8'; g.lineWidth = 3; g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 2, 0, 7); g.stroke();
}
let lastHud = '';
function updateHudStatic() {
  const P = G.player; if (!P) return;
  $('hpFill').style.width = P.hp + '%';
  const tall = G.props ? G.props.tallak.filter(t => t.got).length : 0;
  $('cntCrystal').textContent = G.crystalsGot; $('cntTalla').textContent = `${tall}/3`;
}
function updateHud() {
  const P = G.player, S = G.stones;
  const key = [Math.round(P.hp), Math.round(P.energy), S.inv.length, !!S.carried].join(',');
  if (key !== lastHud) { lastHud = key; $('hpFill').style.width = P.hp + '%'; $('enFill').style.width = P.energy + '%'; $('ring').style.setProperty('--p', P.energy / 100);
    [...$('stones').children].forEach((el, i) => el.classList.toggle('full', i < S.inv.length)); $('ring').classList.toggle('carry', !!S.carried); $('ringIco').textContent = S.carried ? '▣' : S.inv.length ? '●'.repeat(S.inv.length) : '✋'; }
  const pr = S.prompt(); const el = $('prompt');
  if (pr) { const k = input.touch ? '' : `<kbd>${pr[1]}</kbd>`; const html = `${pr[0]} ${k}`; if (el.innerHTML !== html) el.innerHTML = html; el.classList.add('on'); } else el.classList.remove('on');
  $('dbg').textContent = `${P.pos.x.toFixed(1)} ${P.pos.y.toFixed(1)} ${P.pos.z.toFixed(1)} ${G.state}`;
}

// ------------------------------------------------------------------ bizitza: hil, erori, berpiztu
function respawn(dmg) {
  const P = G.player; if (dmg) { P.hp = Math.max(0, P.hp - dmg); audio.play('plof'); }
  if (P.hp <= 0) { P.hp = 100; G.toast('Harri lurrera erori da… berriz menhirretik'); }
  const c = G.checkpoint; P.setPos(c.x, c.y + .3, c.z); P.invuln = 1.5; G.cam.snapBehind(P.pos, P.yaw); G.fx.burst(c.x, c.y + 1, c.z, 20, 0xffe0a0, 3);
  if (G.stones.carried) { const b = G.stones.carried; G.stones.carried = null; G.stones.respawn(b); }
  updateHudStatic();
}

// ------------------------------------------------------------------ begizta
const STEP = 1 / 60; let acc = 0, last = performance.now(), fpsT = 0, frames = 0; G.fps = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(.1, (now - last) / 1000); last = now; fpsT += dt; frames++; if (fpsT > 1) { G.fps = frames / fpsT; fpsT = 0; frames = 0; }
  input.poll();
  if (input.pressed('pause') && (G.state === 'play' || G.state === 'pause')) togglePause();
  if (input.pressed('mute')) $('mute').classList.toggle('off', audio.toggleMute());
  if (G.world && G.state !== 'title' && G.state !== 'pause') {
    acc += dt; let n = 0;
    while (acc >= STEP && n < 5) { simulate(STEP); acc -= STEP; n++; input.edges.clear(); }
    if (n === 5) acc = 0; G._stepped = n > 0;
    G.time += dt;
    G.player.animate(dt);
    G.cam.update(dt, G.state === 'play' ? input : null, G.player.pos, G.player.yaw);
    G.world.update(dt, G.time, camera.position); G.world.followSun(G.player.pos);
    G.fx.update(dt, G.time); updateHud(); miniT -= dt; if (miniT <= 0) { miniT = .1; drawMinimap(); }
    if (capT > 0) { capT -= dt; if (capT <= 0) $('caption').classList.remove('on'); }
  }
  if (G.world) renderer.render(scene, camera);
  if (G._stepped !== false) input.endFrame(); else { input.look.dx = 0; input.look.dy = 0; }
  G._stepped = true;
}
function simulate(dt) {
  const P = G.player, L = G.level;
  G.simTime = (G.simTime || 0) + dt;
  if (G.state === 'play' || G.state === 'cine' || G.state === 'complete') {
    P.step(dt, input, G.cam.yaw);
    if (G.state === 'play') G.stones.step(dt, input); else G.stones.step(dt, { down: () => false, pressed: () => false });
    G.props.step(dt); for (const e of G.enemies) e.step(dt); G.girl?.step(dt);
    if (G.state === 'play') levelTriggers(dt);
    // amildegia / ura / laba
    const p = P.pos;
    if (p.y < L.voidY) respawn(20);
    else if (L.lavaY !== undefined && p.y < L.lavaY + .15 && G.ground(p.x, p.z) < L.lavaY) { G.fx.burst(p.x, p.y, p.z, 24, 0xff7a2a, 4); respawn(25); }
    else if (L.waterY !== undefined && p.y < L.waterY - .2) { G.fx.dust(p.x, L.waterY, p.z, 20, 0xeaf6f6, 2); respawn(10); }
    if (P.hp <= 0) respawn(0);
  }
}

// ------------------------------------------------------------------ menuak
function togglePause() { if (G.state === 'play') { G.state = 'pause'; $('pauseInfo').textContent = `${G.level.num}. maila · ${G.level.name}`; $('pause').classList.add('on'); input.held.clear(); } else if (G.state === 'pause') { G.state = 'play'; $('pause').classList.remove('on'); } }
document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play') togglePause(); });
window.addEventListener('blur', () => { if (G.state === 'play' && !qs.get('test')) togglePause(); });
async function begin(idx) {
  audio.unlock(); $('title').classList.add('off'); $('end').classList.remove('on'); $('pause').classList.remove('on');
  $('fade').classList.remove('off'); await new Promise(r => setTimeout(r, 300));
  startLevel(idx); $('hud').classList.add('on'); G.state = 'cine';
  const P = G.player, L = G.level;
  if (L.id === 'L1') {
    P.sleep = 1; P.locked = true; $('cartela').textContent = 'Duela negu asko…'; $('cartela').classList.add('on'); $('bars').classList.add('on');
    await wait(2000); $('cartela').classList.remove('on'); $('fade').classList.add('off'); audio.play('dum');
    await wait(1200); say('NESKA', 'Harri… esnatu, mesedez.', 2400); await wait(1700);
    for (let i = 0; i <= 30; i++) { P.sleep = 1 - i / 30; await wait(40); } G.fx.dust(P.pos.x, P.pos.y + .3, P.pos.z, 14);
    say('NESKA', 'Kaixo, Harri! Etorri: kastroa muino gainean dago.', 3600);
  } else {
    P.locked = true; $('cartela').textContent = '2. maila · Laba-arroila'; $('cartela').classList.add('on'); $('bars').classList.add('on'); await wait(1700); $('cartela').classList.remove('on'); $('fade').classList.add('off'); await wait(900);
    say('HARRI', '…!', 1600);
  }
  $('bars').classList.remove('on'); P.locked = false; G.state = 'play';
  if (!input.touch) $('hints').innerHTML = '<div><kbd>WASD</kbd> mugitu · <kbd>Sagua</kbd> kamera</div><div><kbd>Zuriunea</kbd> jauzi · <kbd>Shift</kbd> bultzada</div><div><kbd>E</kbd> hartu/jarri · <kbd>F</kbd>/klik jaurti</div><div><kbd>R</kbd> lotu · <kbd>Q</kbd> eraiki · <kbd>Esc</kbd> gelditu</div>';
}
const wait = ms => new Promise(r => setTimeout(r, ms));
$('btnStart').onclick = () => begin(0);
$('btnContinue').onclick = () => begin(Math.min(save.d.unlocked, LEVELS.length) - 1);
$('btnResume').onclick = () => togglePause();
$('btnRestart').onclick = () => { $('pause').classList.remove('on'); begin(G.levelIdx); };
$('btnAgain').onclick = () => begin(G.levelIdx);
$('btnNext').onclick = () => begin(G.levelIdx + 1);
$('btnBack').onclick = () => { location.href = '../'; };
$('mute').onclick = () => $('mute').classList.toggle('off', audio.toggleMute());
input.onAnyInput = () => audio.unlock();

// irakurtzeko soilik: proba-botentzat (ez du egoera aldatzen)
window.__HARRI = { snap: () => ({ state: G.state, level: G.level?.id, pos: G.player ? { ...G.player.pos } : null, yaw: G.player?.yaw, camYaw: G.cam?.yaw, hp: G.player?.hp, energy: G.player?.energy, inv: G.stones?.inv.length, carried: !!G.stones?.carried, flags: { ...G.flags }, fps: G.fps, boss: G.boss ? { hp: G.boss.hp, state: G.boss.state } : null, targets: G.props?.targets.map(t => ({ id: t.id, on: t.on, x: t.x, z: t.z })), enemies: (G.enemies || []).map(e => ({ id: e.id, state: e.state, x: e.pos.x, z: e.pos.z, alive: e.alive })), blocks: G.stones?.blocks.map(b => ({ id: b.id, state: b.state, cx: b.cx, cz: b.cz, y: b.y, sup: b.supported })), portal: G.props?.portalOpen, renderer: renderer.info.render }) };

(async () => {
  await loadModels();
  if (save.d.unlocked > 1) { $('btnContinue').hidden = false; $('btnContinue').textContent = `Jarraitu (${Math.min(save.d.unlocked, LEVELS.length)}. maila)`; }
  $('loading').textContent = ''; $('btnStart').disabled = false;
  requestAnimationFrame(frame);
  if (qs.get('auto')) begin(+(qs.get('maila') || 1) - 1);
})();
