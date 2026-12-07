// Harri-sistema (harriak, blokeak, egiturak, eraikuntza), mundu interaktiboa (ituak, zubia, bildumagarriak, menhirrak)
// eta aktoreak (basurdeak, Hagin Zaharra, Galdar, neska).
import * as THREE from 'three';
import { roughBox } from './world.js';
import { Rig, addPose } from './rig.js';
import { clamp, damp, dampAngle, lerp, rng, polyDist, polyPoint, polyLength, noise2 } from './util.js';
import { G as GRAV } from './physics.js';

const BH = .5; // blokearen altuera

function stoneGeo(seed) { const g = new THREE.IcosahedronGeometry(.22, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const n = .8 + noise2(p.getX(i) * 9 + seed, p.getY(i) * 9 + p.getZ(i) * 5, seed) * .4; p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * .85, p.getZ(i) * n); } g.computeVertexNormals(); return g; }

// ------------------------------------------------------------------ HARRIAK ETA BLOKEAK
export class Stones {
  constructor(g) {
    this.g = g; this.stones = []; this.blocks = []; this.inv = []; this.carried = null; this.dynN = 0;
    const T = g.T;
    this.stoneMat = new THREE.MeshStandardMaterial({ color: g.level.id === 'L2' ? 0x8a7f78 : 0xc9bba6, roughness: .9, map: T.enabled ? T.rock : null });
    this.blockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .88, map: T.enabled ? T.block : null, vertexColors: true });
    this.blockGeo = (() => { const b = roughBox(1, BH, 1, 5, .05); b.translate(0, BH / 2, 0); const c = new Float32Array(b.attributes.position.count * 3).fill(1); b.setAttribute('color', new THREE.BufferAttribute(c, 3)); return b; })();
    this.geos = [stoneGeo(1), stoneGeo(2), stoneGeo(3)];
    const L = g.level;
    for (const s of L.stones) this.addStone(s.id, s.x, g.ground(s.x, s.z) + .2, s.z, true);
    for (const b of L.blocks) this.addBlock(b.id, b.cx, b.cz);
    // jomuga-arkua eta mamua
    this.arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 48 }, () => new THREE.Vector3())), new THREE.LineDashedMaterial({ color: 0xffd36b, dashSize: .25, gapSize: .15, transparent: true, opacity: .9, depthTest: false }));
    this.arc.visible = false; this.arc.frustumCulled = false; this.arc.renderOrder = 9; g.scene.add(this.arc);
    this.reticle = new THREE.Mesh(new THREE.RingGeometry(.35, .5, 32), new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: .9, depthTest: false, side: THREE.DoubleSide })); this.reticle.visible = false; this.reticle.renderOrder = 10; g.scene.add(this.reticle);
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(1, BH, 1).translate(0, BH / 2, 0), new THREE.MeshBasicMaterial({ color: 0x8fff8f, transparent: true, opacity: .35, depthWrite: false })); this.ghost.visible = false; g.scene.add(this.ghost);
    this.ghostEdges = new THREE.LineSegments(new THREE.EdgesGeometry(this.ghost.geometry), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .8 })); this.ghost.add(this.ghostEdges);
    // eraikuntza-mamuak eta laguntza-mamuak
    this.hints = [];
    for (const h of L.ghostHints || []) { for (const [cx, cz] of h.cells) { const m = new THREE.Mesh(this.ghost.geometry, new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: .16, depthWrite: false })); m.position.set(cx + .5, h.y, cz + .5); m.add(new THREE.LineSegments(this.ghostEdges.geometry, new THREE.LineDashedMaterial({ color: 0xfff2c0, dashSize: .1, gapSize: .08, transparent: true, opacity: .7 }))); m.children[0].computeLineDistances(); g.scene.add(m); this.hints.push({ m, until: h.until }); } }
    this.spots = (L.buildSpots || []).map(s => ({ ...s, built: false, preview: false, ghosts: s.cells.map(([cx, cz, lv]) => { const m = new THREE.Mesh(this.ghost.geometry, new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: .0, depthWrite: false })); m.position.set(cx + .5, s.baseY + lv * BH, cz + .5); g.scene.add(m); return m; }) }));
    this.aimT = 0; this.aimTarget = null; this.prevThrowDown = false;
  }
  dispose() { const sc = this.g.scene; for (const s of this.stones) sc.remove(s.mesh); for (const b of this.blocks) sc.remove(b.mesh); sc.remove(this.arc, this.reticle, this.ghost); for (const h of this.hints) sc.remove(h.m); for (const s of this.spots) for (const m of s.ghosts) sc.remove(m); }
  addStone(id, x, y, z, home = false) {
    const mesh = new THREE.Mesh(this.geos[this.stones.length % 3], this.stoneMat); mesh.castShadow = true; mesh.position.set(x, y, z); this.g.scene.add(mesh);
    const s = { id, mesh, body: { pos: { x, y, z }, vel: { x: 0, y: 0, z: 0 }, r: .22, asleep: true, bounce: .3, friction: .8 }, state: 'ground', home: home ? { x, y, z } : null, hot: 0, hitDone: false };
    this.stones.push(s); return s;
  }
  addDynamicStone(x, y, z, hot) { const live = this.stones.filter(s => s.id.startsWith('laba-') && s.state === 'ground'); if (live.length > 6) { const o = live[0]; o.state = 'gone'; o.mesh.visible = false; } const s = this.addStone('laba-' + (++this.dynN), x, y, z); s.hot = hot; return s; }
  cellGround(cx, cz) { let m = -Infinity; for (const [ox, oz] of [[.1, .1], [.9, .1], [.1, .9], [.9, .9], [.5, .5]]) m = Math.max(m, this.g.ground(cx + ox, cz + oz)); return m; }
  blockAt(cx, cz, y) { return this.blocks.find(b => b.state === 'rest' && b.cx === cx && b.cz === cz && Math.abs(b.y - y) < .08); }
  colTop(cx, cz, maxY) { let t = this.cellGround(cx, cz); for (const b of this.blocks) if (b.state === 'rest' && b.cx === cx && b.cz === cz && b.y + BH <= maxY + .01) t = Math.max(t, b.y + BH); return t; }
  addBlock(id, cx, cz) {
    const mesh = new THREE.Mesh(this.blockGeo, this.blockMat.clone()); mesh.castShadow = mesh.receiveShadow = true; this.g.scene.add(mesh);
    const b = { id, mesh, home: { cx, cz }, cx, cz, y: 0, state: 'rest', box: null, links: new Set(), anchor: false, hangT: 0, supported: true, vy: 0, t: 0 };
    this.blocks.push(b); this.rest(b, cx, cz, this.colTop(cx, cz, 99)); return b;
  }
  rest(b, cx, cz, y) {
    b.cx = cx; b.cz = cz; b.y = y; b.state = 'rest'; b.mesh.position.set(cx + .5, y, cz + .5); b.mesh.rotation.set(0, 0, 0); b.mesh.visible = true;
    if (b.box) this.g.phys.removeBox(b.box);
    b.box = this.g.phys.addBox({ x: cx + .01, y, z: cz + .01 }, { x: cx + .99, y: y + BH, z: cz + .99 }, 'block'); b.box.ref = b;
  }
  unrest(b) { if (b.box) { this.g.phys.removeBox(b.box); b.box = null; } for (const o of b.links) o.links.delete(b); b.links.clear(); b.anchor = false; }
  // euskarria: lurra / azpiko blokea / lotura-katea aingura batera
  computeSupport() {
    const rest = this.blocks.filter(b => b.state === 'rest');
    const base = new Set();
    for (const b of rest) { b.supported = false; if (this.cellGround(b.cx, b.cz) >= b.y - .09) base.add(b); else if (this.blockAt(b.cx, b.cz, b.y - BH)) base.add(b); else if (b.anchor) base.add(b); }
    const q = [...base]; for (const b of q) b.supported = true;
    while (q.length) { const b = q.shift(); for (const o of b.links) if (!o.supported) { o.supported = true; q.push(o); } }
    // goiko blokeak: azpikoaren euskarria
    let changed = true; while (changed) { changed = false; for (const b of rest) if (!b.supported) { const under = this.blockAt(b.cx, b.cz, b.y - BH); if (under && under.supported) { b.supported = true; changed = true; for (const o of b.links) if (!o.supported) { o.supported = true; } } } }
  }
  dropBlock(b, msg = true) {
    this.unrest(b); b.state = 'falling'; b.vy = 0; b.t = 0; this.computeSupport();
    if (msg) this.g.emit('blockFell', b);
  }
  respawn(b) {
    let { cx, cz } = b.home; const y = this.colTop(cx, cz, 999);
    this.rest(b, cx, cz, y); this.g.fx.burst(cx + .5, y + .4, cz + .5, 18, 0xfff0c0, 3); this.g.audio.play('pick');
    this.computeSupport();
  }
  // HARTU: harria inbentariora edo blokea eraman / jarri
  grab() {
    const g = this.g, p = g.player, pos = p.pos;
    if (this.carried) return this.place();
    let best = null, bd = 1.8;
    for (const s of this.stones) { if (s.state !== 'ground' || s.hot > 0) continue; const d = Math.hypot(s.body.pos.x - pos.x, s.body.pos.z - pos.z); if (d < bd && Math.abs(s.body.pos.y - pos.y) < 1.4) { if (this.inv.length >= 3) continue; best = { s }; bd = d; } }
    for (const b of this.blocks) { if (b.state !== 'rest') continue; const d = Math.hypot(b.cx + .5 - pos.x, b.cz + .5 - pos.z); if (d < Math.min(bd, 1.75) && b.y + BH <= pos.y + 1.3 && b.y >= pos.y - 1.2) { best = { b }; bd = d; } }
    if (!best) { const full = this.inv.length >= 3 && this.stones.some(s => s.state === 'ground' && Math.hypot(s.body.pos.x - pos.x, s.body.pos.z - pos.z) < 1.8); g.toast(full ? 'Gehienez 3 harri eraman ditzakezu' : 'Ez dago ezer hartzeko ondoan'); g.audio.play('fail'); return; }
    if (best.s) { const s = best.s; s.state = 'inv'; s.mesh.visible = false; if (!this.inv.includes(s.id)) this.inv.push(s.id); g.audio.play('pick'); g.fx.burst(s.body.pos.x, s.body.pos.y, s.body.pos.z, 8, 0xffe6a0, 2); g.emit('stonePicked', s); return; }
    const b = best.b;
    if (p.body.ground === b.box) { g.toast('Ezin duzu hartu gainean zauden blokea'); g.audio.play('fail'); return; }
    if (this.blocks.some(o => o.state === 'rest' && o.cx === b.cx && o.cz === b.cz && Math.abs(o.y - (b.y + BH)) < .08)) { g.toast('Hartu lehenago goiko blokea'); g.audio.play('fail'); return; }
    this.unrest(b); b.state = 'carried'; this.carried = b; this.computeSupport(); g.audio.play('grunt', { vol: .5 }); g.emit('blockTaken', b);
    for (const s of this.spots) if (s.built && s.members?.includes(b)) { s.built = false; }
  }
  placement() {
    const p = this.g.player, f = p.facing(), pos = p.pos;
    let cx = Math.floor(pos.x + f.x * 1.3), cz = Math.floor(pos.z + f.z * 1.3);
    if (cx === Math.floor(pos.x) && cz === Math.floor(pos.z)) { cx = Math.floor(pos.x + f.x * 1.8); cz = Math.floor(pos.z + f.z * 1.8); }
    const feet = pos.y; const top = this.colTop(cx, cz, feet + 1.3);
    let y, hang = false, ok = true;
    if (top >= feet - 1.0) { y = top; if (y + BH > feet + 1.65) ok = false; }
    else {
      y = Math.round((feet - BH) * 20) / 20; hang = true;
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => this.blockAt(cx + dx, cz + dz, y) || Math.abs(this.cellGround(cx + dx, cz + dz) - (y + BH)) < .4);
      if (!nb) ok = false;
    }
    if (ok) { const mn = { x: cx + .06, y: y + .04, z: cz + .06 }, mx = { x: cx + .94, y: y + BH - .04, z: cz + .94 }; if (this.g.phys.boxesIn(mn, mx).length) ok = false; if (pos.x + p.body.r > cx && pos.x - p.body.r < cx + 1 && pos.z + p.body.r > cz && pos.z - p.body.r < cz + 1 && pos.y < y + BH && pos.y + p.body.h > y) ok = false; }
    return { cx, cz, y, ok, hang };
  }
  place() {
    const g = this.g, b = this.carried; const pl = this.placement();
    this.carried = null;
    if (!pl.ok) { // oinetan utzi, edo etxera
      const p = g.player.pos; const cx = Math.floor(p.x - Math.sin(g.player.yaw) * .9), cz = Math.floor(p.z - Math.cos(g.player.yaw) * .9); const y = this.colTop(cx, cz, p.y + .6);
      if (y >= p.y - 1 && !g.phys.boxesIn({ x: cx + .06, y: y + .04, z: cz + .06 }, { x: cx + .94, y: y + .46, z: cz + .94 }).length) { this.rest(b, cx, cz, y); } else this.respawn(b);
      g.audio.play('fail'); g.toast('Hor ezin da jarri'); this.computeSupport(); return;
    }
    this.rest(b, pl.cx, pl.cz, pl.y); g.audio.play('thud'); g.fx.dust(pl.cx + .5, pl.y + .05, pl.cz + .5, 8, 0xd0c0a0); g.cam.shake(.08);
    this.computeSupport();
    if (!b.supported) { b.hangT = 0; g.emit('hanging', b); }
    g.emit('blockPlaced', b);
  }
  // LOTU: ondoko blokeak lotu eta ertzetara ainguratu
  join() {
    const g = this.g, p = g.player.pos; let n = 0;
    const near = this.blocks.filter(b => b.state === 'rest' && Math.hypot(b.cx + .5 - p.x, b.cz + .5 - p.z) < 3.4 && Math.abs(b.y - p.y) < 2);
    for (const b of near) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const o = this.blockAt(b.cx + dx, b.cz + dz, b.y); if (o && !b.links.has(o)) { b.links.add(o); o.links.add(b); n++; g.fx.sparks((b.cx + o.cx) / 2 + .5, b.y + BH, (b.cz + o.cz) / 2 + .5, 10); }
        if (!b.anchor && this.cellGround(b.cx + dx, b.cz + dz) >= b.y + BH - .35 && this.cellGround(b.cx, b.cz) < b.y - .09) { b.anchor = true; n++; g.fx.sparks(b.cx + .5 + dx * .5, b.y + BH, b.cz + .5 + dz * .5, 10); }
      }
    }
    if (!n) { g.toast('Ez dago lotzeko blokerik ondoan'); g.audio.play('fail'); return; }
    g.audio.play('krak'); g.cam.shake(.12); this.computeSupport(); for (const b of near) b.hangT = 0; g.emit('joined', n);
  }
  // ERAIKI: eraikuntza-lekuan mamua → baieztatu
  build() {
    const g = this.g, p = g.player.pos;
    const s = this.spots.find(s => !s.built && Math.hypot(s.x - p.x, s.z - p.z) < 4.5);
    if (!s) { g.toast('ERAIKI eraikuntza-leku distiratsuetan bakarrik'); g.audio.play('fail'); return; }
    const avail = this.blocks.filter(b => (b.state === 'rest' && Math.hypot(b.cx + .5 - s.x, b.cz + .5 - s.z) < 22 && g.player.body.ground !== b.box && !this.blocks.some(o => o.state === 'rest' && o !== b && o.cx === b.cx && o.cz === b.cz && o.y > b.y)) || b === this.carried);
    const need = s.cells.length;
    if (!s.preview) { s.preview = true; g.audio.play('ding', { vol: .5 }); g.toast(`ERAIKI: ${Math.min(avail.length, need)}/${need} bloke — sakatu berriro baieztatzeko`); return; }
    if (avail.length < need) { g.toast(`Bloke gehiago behar dira: ${avail.length}/${need}`); g.audio.play('fail'); return; }
    if (g.player.energy < 20) { g.toast('Energia gutxiegi'); g.audio.play('fail'); return; }
    g.player.energy -= 20; s.preview = false; s.built = true; s.members = [];
    avail.sort((a, b) => Math.hypot(a.cx - s.x, a.cz - s.z) - Math.hypot(b.cx - s.x, b.cz - s.z));
    s.cells.forEach(([cx, cz, lv], i) => {
      const b = avail[i]; if (b === this.carried) this.carried = null; else this.unrest(b);
      const from = b.state === 'carried' || !b.mesh.visible ? new THREE.Vector3(p.x, p.y + 2, p.z) : b.mesh.position.clone();
      b.state = 'flying'; b.t = -i * .14; b.from = from; b.to = new THREE.Vector3(cx + .5, s.baseY + lv * BH, cz + .5); b.target = [cx, cz, s.baseY + lv * BH]; s.members.push(b);
    });
    g.player.buildT = 0; g.audio.play('seal'); g.cam.shake(.15); g.emit('buildStart', s);
  }
  finishBuild(b) {
    this.rest(b, b.target[0], b.target[1], b.target[2]); b.anchor = true; this.g.fx.sparks(b.to.x, b.to.y + .3, b.to.z, 12); this.g.audio.play('tok');
    const s = this.spots.find(s => s.members?.includes(b)); if (s) { for (const o of s.members) if (o !== b && o.state === 'rest' && Math.abs(o.cx - b.cx) + Math.abs(o.cz - b.cz) + Math.abs(o.y - b.y) / BH <= 1.01) { o.links.add(b); b.links.add(o); } if (s.members.every(m => m.state === 'rest')) this.g.emit('built', s); }
    this.computeSupport();
  }
  // jaurtiketa
  candidates() { return this.g.hitTargets(); }
  solve(from, tgt) {
    const dx = tgt.x - from.x, dy = tgt.y - from.y, dz = tgt.z - from.z, h = Math.hypot(dx, dz); const t = clamp(h / 16, .3, 1.5);
    return { x: dx / t, y: (dy + .5 * GRAV * t * t) / t, z: dz / t };
  }
  launchInfo() {
    const g = this.g, p = g.player; const f = p.aiming ? g.cam.forward() : p.facing();
    const from = { x: p.pos.x + f.x * .45, y: p.pos.y + 1.55, z: p.pos.z + f.z * .45 };
    let best = null, ba = p.aiming ? .3 : .6;
    for (const c of this.candidates()) { const dx = c.x - from.x, dz = c.z - from.z, d = Math.hypot(dx, dz); if (d > 30 || d < .8) continue; const a = Math.abs(Math.atan2(f.x * dz - f.z * dx, f.x * dx + f.z * dz)); if (a < ba) { ba = a; best = c; } }
    let v; if (best) v = this.solve(from, best); else { const pitch = p.aiming ? clamp(.25 - (g.cam.pitch - .3) * .9, -.3, .8) : .22; v = { x: f.x * 15 * Math.cos(pitch), y: 15 * Math.sin(pitch) + 2, z: f.z * 15 * Math.cos(pitch) }; }
    return { from, v, target: best };
  }
  throw() {
    const g = this.g;
    if (this.carried) { g.toast('Blokea eramaten ari zara: jarri lehenago (HARTU)'); return; }
    if (!this.inv.length) { g.toast('Ez daukazu harririk — hartu bat (HARTU)'); g.audio.play('fail'); return; }
    const id = this.inv.shift(); const s = this.stones.find(s => s.id === id); const { from, v, target } = this.launchInfo();
    Object.assign(s.body.pos, from); Object.assign(s.body.vel, v); s.body.asleep = false; s.state = 'fly'; s.hitDone = false; s.flyT = 0; s.mesh.visible = true; s.target = target;
    g.player.throwT = 0; g.audio.play('whoosh'); g.emit('thrown', s);
  }
  step(dt, input) {
    const g = this.g, p = g.player;
    // jaurtiketa: eutsi apuntatzeko, askatu jaurtitzeko
    const down = input.down('throw') && !p.locked;
    if (down) { this.aimT += dt; p.aiming = this.aimT > .2 && this.inv.length > 0 && !this.carried; }
    if (!down && this.prevThrowDown && !p.locked) { this.throw(); }
    if (!down) { this.aimT = 0; p.aiming = false; }
    this.prevThrowDown = down;
    if (input.pressed('grab') && !p.locked) this.grab();
    if (input.pressed('join') && !p.locked) this.join();
    if (input.pressed('build') && !p.locked) this.build();
    if (input.pressed('cancel')) { for (const s of this.spots) s.preview = false; }
    // hegan dauden harriak
    for (const s of this.stones) {
      if (s.state === 'fly') {
        s.flyT += dt;
        g.phys.moveSphere(s.body, dt, { onBounce: (w, sp) => { g.audio.play('tok', { vol: Math.min(1, sp / 10) }); g.fx.dust(s.body.pos.x, s.body.pos.y, s.body.pos.z, 3, 0xd0c0a0); } });
        if (!s.hitDone) for (const c of this.candidates()) { const d = Math.hypot(c.x - s.body.pos.x, c.y - s.body.pos.y, c.z - s.body.pos.z); if (d < c.r + .25) { s.hitDone = true; s.body.vel.x *= -.25; s.body.vel.z *= -.25; s.body.vel.y = 2; g.fx.sparks(s.body.pos.x, s.body.pos.y, s.body.pos.z, 16); g.cam.shake(.1); c.hit(s); break; } }
        if (s.flyT > .05 && s.flyT % .05 < dt) g.fx.trail(s.body.pos.x, s.body.pos.y, s.body.pos.z, 0xffe0a0);
        if (s.body.asleep || s.flyT > 6) s.state = 'ground';
        if (s.body.pos.y < (g.level.lavaY ?? g.level.voidY) - .2 || s.body.pos.y < g.level.voidY) { if (s.home) { Object.assign(s.body.pos, s.home); s.body.asleep = true; s.state = 'ground'; g.fx.burst(s.home.x, s.home.y, s.home.z, 10, 0xfff0c0, 2); } else { s.state = 'gone'; s.mesh.visible = false; } }
        s.mesh.position.set(s.body.pos.x, s.body.pos.y, s.body.pos.z); s.mesh.rotation.x += dt * 8; s.mesh.rotation.z += dt * 5;
      } else if (s.state === 'ground') {
        if (s.hot > 0) { s.hot -= dt; s.mesh.material = this.hotMat || (this.hotMat = new THREE.MeshStandardMaterial({ color: 0x3a2a24, emissive: 0xff6a1a, emissiveIntensity: 1.4, roughness: .8 })); if (s.hot <= 0) s.mesh.material = this.stoneMat; }
        if (!s.body.asleep) { g.phys.moveSphere(s.body, dt); s.mesh.position.set(s.body.pos.x, s.body.pos.y, s.body.pos.z); }
        if (s.hot <= 0) s.mesh.position.y = s.body.pos.y + Math.sin(g.time * 3 + s.body.pos.x) * .0;
      }
    }
    // blokeak: zintzilik, erortzen, hegan
    for (const b of this.blocks) {
      if (b.state === 'rest' && !b.supported) {
        b.hangT += dt; const k = b.hangT; b.mesh.position.x = b.cx + .5 + Math.sin(k * 40) * .03 * k; b.mesh.material.color.setRGB(1, 1 - .3 * Math.abs(Math.sin(k * 6)), 1 - .5 * Math.abs(Math.sin(k * 6)));
        if (k > 3.2) { b.mesh.material.color.setRGB(1, 1, 1); this.dropBlock(b); }
      } else if (b.state === 'rest') { b.mesh.material.color.setRGB(1, 1, 1); b.mesh.position.x = b.cx + .5; }
      if (b.state === 'falling') { b.t += dt; b.vy -= GRAV * dt; b.mesh.position.y += b.vy * dt; b.mesh.rotation.x += dt * 2; b.mesh.rotation.z += dt * 1.3; if (b.t > 1.3) this.respawn(b); }
      if (b.state === 'carried') { const h = p.pos; b.mesh.visible = true; b.mesh.position.set(h.x, h.y + 1.95 + Math.sin(g.time * 6) * .02, h.z); b.mesh.rotation.set(0, p.yaw, 0); }
      if (b.state === 'flying') { b.t += dt; const k = clamp(b.t / .9, 0, 1); if (k > 0) { const e = k * k * (3 - 2 * k); b.mesh.position.lerpVectors(b.from, b.to, e); b.mesh.position.y += Math.sin(e * Math.PI) * 3; b.mesh.rotation.y = (1 - e) * 6; g.fx.trail(b.mesh.position.x, b.mesh.position.y + .25, b.mesh.position.z); } if (k >= 1) this.finishBuild(b); }
    }
    // mamua
    if (this.carried) { const pl = this.placement(); this.ghost.visible = true; this.ghost.position.set(pl.cx + .5, pl.y, pl.cz + .5); this.ghost.material.color.set(!pl.ok ? 0xff6b5a : pl.hang ? 0xffd36b : 0x8fff8f); }
    else this.ghost.visible = false;
    for (const s of this.spots) { const near = !s.built && Math.hypot(s.x - p.pos.x, s.z - p.pos.z) < 9; for (const m of s.ghosts) { m.material.opacity = s.preview ? .42 + Math.sin(g.time * 6) * .1 : near ? .14 + Math.sin(g.time * 3) * .05 : 0; m.visible = !s.built; } if (s.preview && Math.hypot(s.x - p.pos.x, s.z - p.pos.z) > 7) s.preview = false; }
    for (const h of this.hints) h.m.visible = !g.flags[h.until];
    // arkua
    if (p.aiming) {
      const { from, v, target } = this.launchInfo(); const pts = []; let x = from.x, y = from.y, z = from.z, vy = v.y; const st = 1 / 30;
      for (let i = 0; i < 48; i++) { pts.push(new THREE.Vector3(x, y, z)); x += v.x * st; z += v.z * st; vy -= GRAV * st; y += vy * st; if (y < g.ground(x, z)) { pts.push(new THREE.Vector3(x, g.ground(x, z) + .05, z)); break; } }
      while (pts.length < 48) pts.push(pts[pts.length - 1].clone());
      this.arc.geometry.setFromPoints(pts); this.arc.computeLineDistances(); this.arc.visible = true;
      if (target) { this.reticle.visible = true; this.reticle.position.set(target.x, target.y, target.z); this.reticle.lookAt(g.camera.position); this.reticle.scale.setScalar(1 + Math.sin(g.time * 8) * .1); } else this.reticle.visible = false;
    } else { this.arc.visible = false; this.reticle.visible = false; }
  }
  prompt() {
    const p = this.g.player.pos;
    if (this.carried) { const pl = this.placement(); return pl.ok ? (pl.hang ? ['JARRI (gero LOTU)', 'E'] : ['JARRI BLOKEA', 'E']) : ['UTZI BLOKEA', 'E']; }
    if (this.blocks.some(b => b.state === 'rest' && !b.supported)) return ['LOTU HARRIAK', 'R'];
    const sp = this.spots.find(s => !s.built && Math.hypot(s.x - p.x, s.z - p.z) < 4.5); if (sp) return [sp.preview ? 'BAIEZTATU ERAIKITZEA' : 'ERAIKI ' + sp.label.toUpperCase(), 'Q'];
    if (this.inv.length < 3 && this.stones.some(s => s.state === 'ground' && s.hot <= 0 && Math.hypot(s.body.pos.x - p.x, s.body.pos.z - p.z) < 1.8)) return ['HARTU HARRIA', 'E'];
    if (this.blocks.some(b => b.state === 'rest' && Math.hypot(b.cx + .5 - p.x, b.cz + .5 - p.z) < 1.75 && b.y + BH <= p.y + 1.3 && b.y >= p.y - 1.2)) return ['HARTU BLOKEA', 'E'];
    return null;
  }
}

// ------------------------------------------------------------------ MUNDU INTERAKTIBOA
function discTex(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  if (kind === 'itua') { const cols = ['#f3e6cf', '#b8402e', '#f3e6cf', '#b8402e', '#f0b24a']; for (let i = 0; i < 5; i++) { g.fillStyle = cols[i]; g.beginPath(); g.arc(64, 64, 62 - i * 12.5, 0, 7); g.fill(); } }
  else { g.fillStyle = '#7d7468'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#ffcf5a'; g.lineWidth = 7; g.beginPath(); for (let a = 0; a < 18; a += .1) { const r = 4 + a * 3.1; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export class Props {
  constructor(g) {
    this.g = g; const L = g.level, sc = g.scene; this.objs = []; this.targets = []; this.crystals = []; this.tallak = []; this.cps = []; this.crumbles = []; this.fragile = [];
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a4c, roughness: .9, map: g.T.enabled ? g.T.wood : null });
    const stone = new THREE.MeshStandardMaterial({ color: L.id === 'L2' ? 0x5a504a : 0xb0a492, roughness: .9, map: g.T.enabled ? g.T.rock : null });
    // ituak eta zigiluak
    for (const t of L.targets) {
      const y0 = g.ground(t.x, t.z); const grp = new THREE.Group(); grp.position.set(t.x, y0, t.z); sc.add(grp); this.objs.push(grp);
      const mat = new THREE.MeshStandardMaterial({ map: discTex(t.kind), roughness: .8, emissive: 0x000000 });
      if (t.kind === 'itua') { const post = new THREE.Mesh(new THREE.CylinderGeometry(.09, .11, t.h + .2, 6), wood); post.position.y = (t.h + .2) / 2 - .1; grp.add(post); }
      else { const st = new THREE.Mesh(roughBox(.9, t.h + .7, .5, 77 + t.x, .06), stone); st.position.y = (t.h + .7) / 2 - .1; st.castShadow = true; grp.add(st); g.phys.addBox({ x: t.x - .45, y: y0 - .3, z: t.z - .25 }, { x: t.x + .45, y: y0 + t.h + .5, z: t.z + .25 }); }
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, .12, 24), [wood, mat, wood]); disc.rotation.x = Math.PI / 2; disc.position.y = t.h; disc.position.z = t.kind === 'itua' ? 0 : .27; disc.castShadow = true;
      // aurpegia bidearen alderantz (+Z / hegoalde)
      grp.add(disc); grp.rotation.y = Math.atan2(g.player.pos.x - t.x, 40);
      const T = { ...t, grp, disc, mat, on: false, x: t.x, y: y0 + t.h, z: t.z, r: .6 };
      T.hit = () => { if (T.on) return; T.on = true; mat.emissive.set(0xffb040); mat.emissiveIntensity = .9; g.audio.play('ding'); g.fx.sparks(T.x, T.y, T.z, 24); g.emit('target', T); };
      this.targets.push(T);
    }
    // zubi altxagarria
    if (g.world.drawbridge) { const d = g.world.drawbridge; d.group.rotation.x = -Math.PI / 2; this.bridge = { ...d, k: 0, down: false }; }
    // harkaitz ahulak
    for (const f of L.fragile || []) { const y0 = g.ground(f.x, f.z); const m = new THREE.Mesh(roughBox(f.w, f.h, f.d, 61, .12), new THREE.MeshStandardMaterial({ color: 0x9a8e80, roughness: .95, map: g.T.enabled ? g.T.cliff : null })); m.position.set(f.x, y0 + f.h / 2, f.z); m.castShadow = true; sc.add(m); this.objs.push(m);
      const box = g.phys.addBox({ x: f.x - f.w / 2, y: y0 - .3, z: f.z - f.d / 2 }, { x: f.x + f.w / 2, y: y0 + f.h, z: f.z + f.d / 2 }, 'fragile');
      const F = { ...f, m, box, broken: false, x: f.x, y: y0 + 1.2, z: f.z + .3, r: 1.3 }; F.hit = () => { if (F.broken) return; F.broken = true; sc.remove(m); g.phys.removeBox(box); g.audio.play('krak'); g.cam.shake(.3); for (let i = 0; i < 4; i++) g.fx.dust(f.x, y0 + i * .5, f.z, 8, 0x9a8e80, 1.6); g.toast('Harkaitza apurtu da!'); }; this.fragile.push(F); }
    // harri ahulak (2. maila)
    for (const c of L.crumbling || []) { const m = new THREE.Mesh(roughBox(c.w, .7, c.d, 91 + c.z, .08), new THREE.MeshStandardMaterial({ color: 0x8a7a70, roughness: .95, map: g.T.enabled ? g.T.basalt : null })); m.position.set(c.x, c.y - .35, c.z); m.castShadow = m.receiveShadow = true; sc.add(m); this.objs.push(m);
      const C = { ...c, m, box: null, t: -1, down: 0 }; const mk = () => { C.box = g.phys.addBox({ x: c.x - c.w / 2, y: c.y - .7, z: c.z - c.d / 2 }, { x: c.x + c.w / 2, y: c.y, z: c.z + c.d / 2 }, 'crumble'); }; mk(); C.mk = mk; this.crumbles.push(C); }
    // kristalak
    const cg = new THREE.OctahedronGeometry(.22, 0); cg.scale(1, 1.6, 1); const cm = new THREE.MeshStandardMaterial({ color: 0x7fd8ff, emissive: 0x2a9fd8, emissiveIntensity: .8, roughness: .2, metalness: .1, flatShading: true });
    L.crystals.forEach(([x, z], i) => { const id = `${L.id}-k${i}`; if (g.save.has(id)) return; const y = Math.max(g.floorAt(x, z, 99) ?? g.ground(x, z), L.lavaY ?? -99) + .9; const m = new THREE.Mesh(cg, cm); m.position.set(x, y, z); sc.add(m); this.crystals.push({ id, m, x, y, z, got: false }); });
    // tallak
    const tg = new THREE.CylinderGeometry(.42, .46, .14, 20); const tm = new THREE.MeshStandardMaterial({ map: discTex('talla'), roughness: .8, emissive: 0x3a2a00, emissiveIntensity: .5 });
    for (const t of L.tallak) { if (g.save.has(t.id)) { this.tallak.push({ ...t, got: true }); continue; } const y = g.ground(t.x, t.z) + (t.h || 0) + 1; const m = new THREE.Mesh(tg, [stone, tm, stone]); m.rotation.x = Math.PI / 2; m.position.set(t.x, y, t.z); m.castShadow = true; sc.add(m); this.tallak.push({ ...t, m, y, got: false }); }
    // menhirrak (kontrol-puntuak)
    const mg = roughBox(.7, 2.3, .5, 33, .1); mg.translate(0, 1.05, 0);
    for (const c of L.checkpoints) { if (c.id === 'cp0') { this.cps.push({ ...c, y: g.ground(c.x, c.z), m: null, mm: { emissiveIntensity: 0 }, on: true, hidden: true }); continue; } const y = g.ground(c.x, c.z); const mm = new THREE.MeshStandardMaterial({ color: L.id === 'L2' ? 0x6a5e56 : 0x9a9082, roughness: .9, map: g.T.enabled ? g.T.cliff : null, emissive: 0xffa030, emissiveIntensity: 0 }); const m = new THREE.Mesh(mg, mm); m.position.set(c.x, y, c.z); m.rotation.y = c.x; m.castShadow = true; sc.add(m); this.objs.push(m); g.phys.addBox({ x: c.x - .35, y: y - .2, z: c.z - .25 }, { x: c.x + .35, y: y + 2.2, z: c.z + .25 }, 'menhir'); this.cps.push({ ...c, y, m, mm, on: c.id === 'cp0' }); }
    // atea / ataria (helburua)
    this.goalLight = new THREE.PointLight(0xffd07a, 0, 12); const gp = g.world.portal || { x: L.goal.x, y: g.ground(L.goal.x, L.goal.z), z: L.goal.z }; this.goalLight.position.set(gp.x, gp.y + 1.6, gp.z); sc.add(this.goalLight); this.objs.push(this.goalLight);
    this.portalPos = gp; this.portalOpen = false;
  }
  dispose() { for (const o of this.objs) this.g.scene.remove(o); for (const c of this.crystals) this.g.scene.remove(c.m); for (const t of this.tallak) if (t.m) this.g.scene.remove(t.m); for (const t of this.targets) this.g.scene.remove(t.grp); }
  lowerBridge() { if (!this.bridge || this.bridge.down) return; this.bridge.down = true; this.bridge.anim = 0; this.g.audio.play('thud'); }
  step(dt) {
    const g = this.g, p = g.player.pos, t = g.time;
    if (this.bridge?.down && this.bridge.k < 1) { this.bridge.k = Math.min(1, this.bridge.k + dt / 1.4); const k = this.bridge.k; const e = 1 - Math.pow(1 - k, 3) + Math.sin(k * Math.PI) * .04; this.bridge.group.rotation.x = -Math.PI / 2 * (1 - Math.min(1, e)); if (k >= 1) { const d = this.bridge.def; g.phys.addBox({ x: d.x - d.w / 2, y: d.y - .3, z: d.z0 }, { x: d.x + d.w / 2, y: d.y + .08, z: d.z1 }, 'bridge'); g.audio.play('thud'); g.cam.shake(.25); g.fx.dust(d.x, d.y, (d.z0 + d.z1) / 2, 20, 0xd9c7a2, 2); g.emit('bridgeDown'); } }
    for (const T of this.targets) { if (!T.on) T.disc.rotation.z = Math.sin(t * 2 + T.x) * .03; else { T.disc.rotation.y += dt * 3; g.fx.glow(T.x, T.y, T.z, 1.4, 0xffb040); } }
    for (const C of this.crumbles) {
      if (C.box && g.player.body.ground === C.box && C.t < 0) { C.t = 0; g.audio.play('krak', { vol: .5 }); }
      if (C.t >= 0 && C.box) { C.t += dt; C.m.position.x = C.x + Math.sin(C.t * 50) * .05; if (C.t > .6) { g.phys.removeBox(C.box); C.box = null; C.down = 0; g.fx.dust(C.x, C.y, C.z, 12, 0x6a5a50, 1.5); } }
      if (!C.box) { C.down += dt; C.m.position.y = C.y - .35 - C.down * C.down * 4; if (C.down > 3.5 && Math.hypot(p.x - C.x, p.z - C.z) > 2.5) { C.m.position.set(C.x, C.y - .35, C.z); C.mk(); C.t = -1; g.fx.burst(C.x, C.y, C.z, 10, 0xffa060, 2); } }
    }
    for (const c of this.crystals) { if (c.got) continue; c.m.rotation.y += dt * 2; c.m.position.y = c.y + Math.sin(t * 2.5 + c.x) * .12; if (Math.hypot(p.x - c.x, p.z - c.z) < 1.1 && Math.abs(p.y + .8 - c.y) < 1.6) { c.got = true; g.scene.remove(c.m); g.save.add(c.id); g.player.energy = Math.min(100, g.player.energy + 8); g.audio.play('pick'); g.fx.burst(c.x, c.y, c.z, 14, 0x9fe6ff, 3); g.emit('crystal'); } }
    for (const k of this.tallak) { if (k.got) continue; k.m.rotation.z += dt * 1.4; k.m.position.y = k.y + Math.sin(t * 2) * .1; g.fx.glow(k.x, k.y, k.z, 1.6, 0xffc860); if (Math.hypot(p.x - k.x, p.z - k.z) < 1.3 && Math.abs(p.y + .8 - k.y) < 1.8) { k.got = true; g.scene.remove(k.m); g.save.add(k.id); g.audio.play('chime'); g.fx.confetti(k.x, k.y, k.z, 30); g.emit('talla', k); } }
    for (const c of this.cps) { if (!c.on && Math.hypot(p.x - c.x, p.z - c.z) < 3 && Math.abs(p.y - c.y) < 2) { c.on = true; g.checkpoint = c; g.audio.play('seal'); g.fx.burst(c.x, c.y + 2.3, c.z, 18, 0xffc060, 3); g.emit('checkpoint', c); } c.mm.emissiveIntensity = c.on ? .25 + Math.sin(t * 2) * .08 : 0; if (c.on && !c.hidden && Math.random() < dt * 6) g.fx.glow(c.x, c.y + 2.35, c.z, .7, 0xffb040, .4); }
    if (this.portalOpen) { this.goalLight.intensity = 8 + Math.sin(t * 3) * 2; if (Math.random() < dt * 30) g.fx.trail(this.portalPos.x + (Math.random() - .5) * 2.4, this.portalPos.y + Math.random() * 2.4, this.portalPos.z, 0xffe0a0); }
  }
}

// ------------------------------------------------------------------ AKTOREAK
function cloneModel(src, scale, tint) { const m = src.clone(true); m.scale.setScalar(scale); m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.material = o.material.clone(); o.material.roughness = .9; o.material.metalness = 0; if (tint) o.material.color.multiplyScalar(tint); } }); return m; }
function fallbackBoar() { const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: 1, flatShading: true }); const b = new THREE.Mesh(new THREE.IcosahedronGeometry(.5, 1), m); b.scale.set(.8, .75, 1.3); b.position.y = .6; g.add(b); const h = new THREE.Mesh(new THREE.IcosahedronGeometry(.32, 1), m); h.position.set(0, .55, .7); g.add(h); const tm = new THREE.MeshStandardMaterial({ color: 0xf3ead8 }); for (const s of [-1, 1]) { const t = new THREE.Mesh(new THREE.ConeGeometry(.05, .25, 5), tm); t.position.set(s * .18, .5, .95); t.rotation.x = -1; g.add(t); for (const z of [-.35, .35]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.07, .06, .35, 5), m); l.position.set(s * .22, .17, z); g.add(l); } } return g; }

export class Boar {
  constructor(g, def, model, boss = false) {
    this.g = g; this.def = def; this.boss = boss; this.id = def.id;
    this.root = new THREE.Group(); this.mesh = model ? cloneModel(model, boss ? 1.75 : 1, boss ? .72 : 1) : fallbackBoar(); if (!model && boss) this.mesh.scale.setScalar(1.75); this.root.add(this.mesh); g.scene.add(this.root);
    const s = boss ? { x: def.x, z: def.z } : { x: def.patrol[0][0], z: def.patrol[0][1] };
    this.pos = new THREE.Vector3(s.x, g.ground(s.x, s.z), s.z); this.yaw = 0; this.state = boss ? 'sleep' : 'patrol'; this.t = 0; this.pi = 1; this.hp = boss ? def.hp : 2; this.maxHp = this.hp; this.dir = { x: 0, z: 1 }; this.R = boss ? 1.1 : .65; this.speed = boss ? 12.5 : 9.5; this.alive = true; this.flash = 0; this.stars = null;
    this.r = boss ? 1.4 : .8;
  }
  dispose() { this.g.scene.remove(this.root); }
  get x() { return this.pos.x; } get z() { return this.pos.z; } get y() { return this.pos.y + (this.boss ? 1.3 : .7); }
  hitTarget() { return this.alive && this.state !== 'flee' && this.state !== 'sleep' ? { x: this.pos.x, y: this.y, z: this.pos.z, r: this.r, hit: s => this.onStone(s) } : null; }
  onStone() {
    const g = this.g;
    if (this.boss && this.state !== 'stunned') { g.audio.play('tok'); g.fx.burst(this.pos.x, this.y, this.pos.z, 6, 0xffffff, 2); if (!this.hinted) { this.hinted = true; g.toast('Haginak gogorrak ditu! Egin talka eginarazi zutabe edo bloke baten aurka, gero jaurti'); } return; }
    this.hp -= this.state === 'stunned' && !this.boss ? 2 : 1; this.flash = .25; g.audio.play('grunt'); g.cam.shake(.15);
    if (this.boss) g.emit('bossHit', this);
    if (this.hp <= 0) { this.state = this.boss ? 'calm' : 'flee'; this.t = 0; g.audio.play(this.boss ? 'chime' : 'stun'); g.emit(this.boss ? 'bossDown' : 'boarDown', this); }
    else if (!this.boss && this.state !== 'stunned') { this.state = 'stunned'; this.t = 1.2; }
  }
  blocked(nx, nz) { const r = this.R * .8; const y = this.pos.y; return this.g.phys.boxesIn({ x: nx - r, y: y + .3, z: nz - r }, { x: nx + r, y: y + 1.2, z: nz + r }).length > 0; }
  step(dt) {
    if (!this.alive) return; const g = this.g, P = g.player.pos; this.t -= dt; this.flash = Math.max(0, this.flash - dt);
    const dx = P.x - this.pos.x, dz = P.z - this.pos.z, dist = Math.hypot(dx, dz);
    let mv = 0;
    const arena = this.boss ? this.def.arena : null;
    switch (this.state) {
      case 'sleep': break;
      case 'patrol': { const tp = this.def.patrol[this.pi]; const ex = tp[0] - this.pos.x, ez = tp[1] - this.pos.z, d = Math.hypot(ex, ez); if (d < .5) this.pi = (this.pi + 1) % this.def.patrol.length; else { this.yaw = dampAngle(this.yaw, Math.atan2(ex, ez), 5, dt); mv = 1.6; }
        if (dist < 11 && Math.abs(P.y - this.pos.y) < 2.5 && g.state === 'play') { this.state = 'alert'; this.t = .85; g.audio.play('grunt'); } break; }
      case 'alert': this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 9, dt); if (Math.random() < dt * 14) g.fx.dust(this.pos.x - Math.sin(this.yaw) * .6, this.pos.y + .1, this.pos.z - Math.cos(this.yaw) * .6, 1, 0xc9b38a); if (this.t <= 0) { this.state = 'charge'; this.t = this.boss ? 2.6 : 2.1; this.dir = { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; g.audio.play('dash'); } break;
      case 'charge': {
        mv = this.speed; const nx = this.pos.x + this.dir.x * mv * dt, nz = this.pos.z + this.dir.z * mv * dt;
        if (Math.random() < dt * 30) g.fx.dust(this.pos.x, this.pos.y + .1, this.pos.z, 1, 0xc9b38a, 1.2);
        if (this.blocked(nx, nz)) { this.state = 'stunned'; this.t = this.boss ? 3.4 : 2.6; g.audio.play('thud'); g.audio.play('stun'); g.cam.shake(this.boss ? .4 : .2); g.fx.dust(nx, this.pos.y + .6, nz, 16, 0xd0c0a0, 1.8); mv = 0; g.emit('boarStunned', this); break; }
        const gy = g.floorAt(nx, nz, this.pos.y + .6); const outA = arena && Math.hypot(nx - arena.x, nz - arena.z) > arena.r;
        if (gy === null || gy < this.pos.y - 1.1 || outA || this.t <= 0) { this.state = 'recover'; this.t = .9; mv = 0; break; }
        if (dist < this.R + .5 && Math.abs(P.y - this.pos.y) < 1.5) { g.player.hurt(25, this.pos); this.state = 'recover'; this.t = 1; }
        break; }
      case 'stunned': if (Math.random() < dt * 8) g.fx.glow(this.pos.x + Math.cos(g.time * 6) * .5, this.y + (this.boss ? 1.2 : .6), this.pos.z + Math.sin(g.time * 6) * .5, .3, 0xfff07a, .3); if (this.t <= 0) { this.state = 'recover'; this.t = .6; if (this.boss && this.hp <= 3) { g.fx.ring(this.pos.x, this.pos.y, this.pos.z, 0xffc070, 9, 10, 1); this.ringT = { r: 0 }; g.audio.play('thud'); g.cam.shake(.3); } } break;
      case 'recover': if (this.t <= 0) this.state = this.boss ? 'alert' : (dist < 11 ? 'alert' : 'patrol'), this.t = this.boss ? (this.hp <= 3 ? .55 : .8) : .85; break;
      case 'flee': { this.yaw = dampAngle(this.yaw, Math.atan2(-dx, -dz), 6, dt); mv = 6; this.root.traverse(o => { if (o.material) { o.material.transparent = true; o.material.opacity = Math.max(0, 1 + this.t / 2.5); } }); if (this.t < -2.5) { this.alive = false; this.root.visible = false; } break; }
      case 'calm': { const ex = 0 - this.pos.x, ez = -131 - this.pos.z; this.yaw = dampAngle(this.yaw, Math.atan2(ex, ez), 3, dt); mv = this.t < -1.5 ? 2.2 : 0; if (this.t < -9) { this.alive = false; this.root.visible = false; } break; }
    }
    // uhina (2. fasea): lurrean badago, min
    if (this.ringT) { this.ringT.r += dt * 10; if (Math.abs(Math.hypot(dx, dz) - this.ringT.r) < .7 && g.player.body.onGround) g.player.hurt(20, this.pos); if (this.ringT.r > 9) this.ringT = null; }
    if (mv) { const nx = this.pos.x + Math.sin(this.yaw) * mv * dt * (this.state === 'charge' ? 0 : 1) + (this.state === 'charge' ? this.dir.x * mv * dt : 0), nz = this.pos.z + Math.cos(this.yaw) * mv * dt * (this.state === 'charge' ? 0 : 1) + (this.state === 'charge' ? this.dir.z * mv * dt : 0); if (!this.blocked(nx, nz) || this.state === 'flee' || this.state === 'calm') { this.pos.x = nx; this.pos.z = nz; } }
    const fy = g.floorAt(this.pos.x, this.pos.z, this.pos.y + .6); if (fy !== null) this.pos.y = damp(this.pos.y, fy, 14, dt);
    // animazioa: kulunka
    const run = mv > 3 ? 1 : mv > 0 ? .5 : 0; const ph = g.time * (run ? 16 : 6);
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
    this.mesh.position.y = Math.abs(Math.sin(ph)) * .08 * run * (this.boss ? 1.6 : 1); this.mesh.rotation.x = Math.sin(ph) * .06 * run + (this.state === 'alert' ? -.1 : 0) + (this.state === 'stunned' ? .15 : 0); this.mesh.rotation.z = this.state === 'stunned' ? Math.sin(g.time * 5) * .12 : 0;
    if (this.flash > 0) this.root.traverse(o => { if (o.material?.emissive) { o.material.emissive.setRGB(this.flash * 3, this.flash * 2, this.flash); } }); else if (this._f) this.root.traverse(o => { if (o.material?.emissive) o.material.emissive.setRGB(0, 0, 0); });
    this._f = this.flash > 0;
  }
}

export class Galdar {
  constructor(g, def, model) {
    this.g = g; this.def = def; this.boss = true; this.id = def.id; this.hp = def.hp; this.maxHp = def.hp; this.alive = true; this.state = 'sleep'; this.t = 0; this.flash = 0;
    this.root = new THREE.Group(); g.scene.add(this.root);
    this.pos = new THREE.Vector3(def.x, g.ground(def.x, def.z), def.z); this.root.position.copy(this.pos);
    if (model) { this.model = model; model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; if (o.material) { o.material.roughness = .85; this.mat = o.material; if (!o.material.emissiveMap) { o.material.emissive = new THREE.Color(0xff5a10); o.material.emissiveIntensity = .25; } } } }); this.root.add(model); this.rig = new Rig(model); }
    else { const m = new THREE.MeshStandardMaterial({ color: 0x2a2220, emissive: 0xff5a10, emissiveIntensity: .5, flatShading: true }); this.mat = m; for (const [r, x, y] of [[.9, 0, 2.4], [.7, 0, 1.5], [.55, 1.1, 2.1], [.55, -1.1, 2.1], [.5, .5, .5], [.5, -.5, .5]]) { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m); s.position.set(x, y, 0); this.root.add(s); } }
    this.core = new THREE.PointLight(0xff7a2a, 0, 8); this.core.position.set(0, 2.2, .8); this.root.add(this.core);
    this.box = g.phys.addBox({ x: def.x - 1.2, y: this.pos.y - .3, z: def.z - .8 }, { x: def.x + 1.2, y: this.pos.y + 3.3, z: def.z + .8 }, 'galdar');
    this.rocks = []; this.exposed = 0; this.yaw = 0;
    const rg = new THREE.IcosahedronGeometry(.38, 1); this.rockMat = new THREE.MeshStandardMaterial({ color: 0x3a2a24, emissive: 0xff6a1a, emissiveIntensity: 1.6 }); this.rockGeo = rg;
    this.markMat = new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: .6, depthWrite: false, side: THREE.DoubleSide }); this.markGeo = new THREE.RingGeometry(.9, 1.3, 24).rotateX(-Math.PI / 2);
  }
  dispose() { this.g.scene.remove(this.root); for (const r of this.rocks) { this.g.scene.remove(r.m, r.mark); } }
  get x() { return this.pos.x; } get z() { return this.pos.z; } get y() { return this.pos.y + 2.3; }
  hitTarget() { return this.alive && this.state !== 'sleep' && this.state !== 'calm' ? { x: this.pos.x + Math.sin(this.yaw) * .7, y: this.pos.y + 2.2, z: this.pos.z + Math.cos(this.yaw) * .7, r: 1.2, hit: s => this.onStone(s) } : null; }
  onStone() { const g = this.g; if (this.exposed <= 0) { g.audio.play('tok'); g.fx.burst(this.pos.x, this.y, this.pos.z, 6, 0xffa060, 2); if (!this.hinted) { this.hinted = true; g.toast('Galdarren bihotza itxita dago: itxaron lurra jo arte, gero jaurti!'); } return; }
    this.hp--; this.exposed = 0; this.flash = .35; g.audio.play('krak'); g.cam.shake(.35); g.fx.sparks(this.pos.x, this.y, this.pos.z + .8, 30); g.emit('bossHit', this);
    if (this.hp <= 0) { this.state = 'calm'; this.t = 0; g.emit('bossDown', this); } else { this.state = 'idle'; this.t = 1.2; } }
  step(dt) {
    const g = this.g, P = g.player.pos; if (!this.alive) return; this.t -= dt; this.flash = Math.max(0, this.flash - dt);
    const dx = P.x - this.pos.x, dz = P.z - this.pos.z, dist = Math.hypot(dx, dz); const ph2 = this.hp <= 2;
    if (this.state !== 'sleep' && this.state !== 'calm') this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 2.2, dt);
    const pose = {}; let raise = 0;
    switch (this.state) {
      case 'idle': if (this.t <= 0) { if (dist < 10 || Math.random() < .35) { this.state = 'raise'; this.t = ph2 ? .75 : 1.05; g.audio.play('grunt'); } else { this.state = 'barrage'; this.t = 0; this.n = ph2 ? 5 : 3; } } break;
      case 'raise': raise = 1 - Math.max(0, this.t) / 1.05; if (Math.random() < dt * 20) g.fx.fire(this.pos.x + (Math.random() - .5) * 2, this.pos.y + 3.4, this.pos.z, .6); if (this.t <= 0) { this.state = 'slam'; this.t = .35; g.audio.play('thud'); g.audio.play('dum'); g.cam.shake(.5); g.fx.ring(this.pos.x, this.pos.y, this.pos.z, 0xff7a2a, 15, 9, 1.7); this.wave = 0; g.fx.dust(this.pos.x, this.pos.y + .2, this.pos.z + 1, 20, 0x5a4a40, 2.5); } break;
      case 'slam': raise = -1; if (this.t <= 0) { this.state = 'exposed'; this.exposed = ph2 ? 2.6 : 3.4; this.t = this.exposed; } break;
      case 'exposed': this.exposed -= dt; this.core.intensity = 6 + Math.sin(g.time * 12) * 2; g.fx.glow(this.pos.x + Math.sin(this.yaw) * .8, this.pos.y + 2.2, this.pos.z + Math.cos(this.yaw) * .8, 1.6, 0xffa040); if (this.exposed <= 0) { this.state = 'idle'; this.t = ph2 ? .6 : 1.1; this.core.intensity = 0; } break;
      case 'barrage': this.t -= 0; if (this.t <= 0) { if (this.n-- > 0) { this.throwRock(); this.t = ph2 ? .45 : .65; } else { this.state = 'idle'; this.t = 1.2; } } raise = .5; break;
      case 'calm': { const k = Math.min(1, -this.t / 2); if (this.mat) { this.mat.emissiveIntensity = (1 - k) * .3; } this.core.intensity = 0; this.root.position.y = this.pos.y - k * .3; if (k >= 1 && !this.calmDone) { this.calmDone = true; g.emit('bossCalm', this); } break; }
    }
    if (this.wave !== undefined) { this.wave += dt * 9; if (Math.abs(dist - this.wave) < .8 && g.player.body.onGround && P.y < this.pos.y + .6) { g.player.hurt(20, this.pos); } if (this.wave > 15) this.wave = undefined; }
    // laba-harriak
    for (let i = this.rocks.length - 1; i >= 0; i--) { const r = this.rocks[i]; r.t += dt; const k = Math.min(1, r.t / r.T); r.m.position.lerpVectors(r.a, r.b, k); r.m.position.y += Math.sin(k * Math.PI) * 6; r.mark.material.opacity = .3 + k * .5; g.fx.trail(r.m.position.x, r.m.position.y, r.m.position.z, 0xff7a2a);
      if (k >= 1) { g.scene.remove(r.m, r.mark); this.rocks.splice(i, 1); g.audio.play('thud', { vol: .7 }); g.fx.dust(r.b.x, r.b.y, r.b.z, 10, 0x5a4a40); g.fx.burst(r.b.x, r.b.y + .2, r.b.z, 12, 0xff7a2a, 3); if (Math.hypot(P.x - r.b.x, P.z - r.b.z) < 1.4 && P.y < r.b.y + 1.5) g.player.hurt(20, r.b); g.stones.addDynamicStone(r.b.x, r.b.y + .22, r.b.z, 2.2); } }
    // pose
    if (this.rig) {
      const t = g.time, br = Math.sin(t * 1.6); addPose(pose, 'torso', .04 * br); addPose(pose, 'head', -.05 * br);
      addPose(pose, 'upperarm_L', -2.6 * Math.max(0, raise), 0, .2 + .4 * Math.max(0, raise)); addPose(pose, 'upperarm_R', -2.6 * Math.max(0, raise), 0, -.2 - .4 * Math.max(0, raise));
      if (raise < 0) { addPose(pose, 'upperarm_L', -1.2, 0, .1); addPose(pose, 'upperarm_R', -1.2, 0, -.1); addPose(pose, 'torso', .45); addPose(pose, 'head', .2); addPose(pose, 'thigh_L', -.4); addPose(pose, 'thigh_R', -.4); addPose(pose, 'shin_L', .7); addPose(pose, 'shin_R', .7); }
      if (this.state === 'exposed') { addPose(pose, 'torso', -.25); addPose(pose, 'head', -.3); addPose(pose, 'upperarm_L', .3, 0, .8); addPose(pose, 'upperarm_R', .3, 0, -.8); }
      if (this.state === 'calm') { const k = Math.min(1, -this.t / 2); addPose(pose, 'torso', .5 * k); addPose(pose, 'head', .4 * k); addPose(pose, 'thigh_L', -1.1 * k); addPose(pose, 'shin_L', 1.8 * k); addPose(pose, 'thigh_R', -.3 * k); addPose(pose, 'shin_R', .6 * k); }
      this.rig.apply(pose);
    }
    this.root.rotation.y = this.yaw;
    if (this.mat && this.state !== 'calm') this.mat.emissiveIntensity = (this.mat.emissiveMap ? .9 : .3) + Math.sin(g.time * 3) * .15 + this.flash * 3;
    if (Math.random() < dt * 4 && this.state !== 'calm') g.fx.ember(this.pos.x + (Math.random() - .5) * 2, this.pos.y + 2 + Math.random(), this.pos.z);
  }
  throwRock() {
    const g = this.g, P = g.player.pos; const a = new THREE.Vector3(this.pos.x, this.pos.y + 3.4, this.pos.z);
    const bx = P.x + (Math.random() - .5) * 4 + g.player.body.vel.x * .6, bz = P.z + (Math.random() - .5) * 4 + g.player.body.vel.z * .6;
    const by = g.floorAt(bx, bz, P.y + 2) ?? g.ground(bx, bz); if (by < (g.level.lavaY ?? -99)) return;
    const b = new THREE.Vector3(bx, by + .3, bz); const m = new THREE.Mesh(this.rockGeo, this.rockMat); m.position.copy(a); g.scene.add(m);
    const mark = new THREE.Mesh(this.markGeo, this.markMat.clone()); mark.position.set(bx, by + .06, bz); g.scene.add(mark);
    this.rocks.push({ m, mark, a, b, t: 0, T: 1.15 }); g.audio.play('whoosh');
  }
}

export class Girl {
  constructor(g, def, model) {
    this.g = g; this.root = new THREE.Group(); g.scene.add(this.root);
    this.mesh = model ? cloneModel(model, 1) : (() => { const gg = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: 0xc8a070 }); const b = new THREE.Mesh(new THREE.CapsuleGeometry(.18, .55, 4, 8), m); b.position.y = .55; gg.add(b); const h = new THREE.Mesh(new THREE.SphereGeometry(.2, 12, 8), new THREE.MeshStandardMaterial({ color: 0x5a3a24 })); h.position.y = 1.1; gg.add(h); return gg; })();
    this.root.add(this.mesh); this.path = g.level.path; this.len = polyLength(this.path);
    const ps = polyDist(this.path, def.start.x, def.start.z); this.s = ps.s; this.pos = new THREE.Vector3(def.start.x, g.ground(def.start.x, def.start.z), def.start.z); this.yaw = Math.PI; this.moving = 0; this.wave = 0;
  }
  dispose() { this.g.scene.remove(this.root); }
  limit() { // atea itxita badago, hor itxaron
    const f = this.g.flags; const L = [];
    if (!f['zubi-altxagarria-behera']) L.push(polyDist(this.path, 0, -29).s);
    if (!f.zubia) L.push(polyDist(this.path, .5, -64.5).s);
    if (!f['hagin-garaitua']) L.push(polyDist(this.path, 0, -90).s);
    if (!f.eskailera) L.push(polyDist(this.path, .5, -146).s);
    return L.length ? Math.min(...L) : this.len;
  }
  step(dt) {
    const g = this.g, P = g.player.pos; const ps = polyDist(this.path, P.x, P.z);
    let goal = Math.min(ps.s + 4.5, this.limit()); goal = Math.max(goal, 0);
    const dist = Math.hypot(P.x - this.pos.x, P.z - this.pos.z);
    // urrunegi eta bidea irekita: Harriren atzean agertu (kameratik kanpo)
    if (this.s < goal - 30 && dist > 30) { this.s = goal - 4; const [x, z] = polyPoint(this.path, this.s); this.pos.set(x, g.floorAt(x, z, 99) ?? g.ground(x, z), z); }
    const ds = goal - this.s; this.moving = Math.abs(ds) > .6 ? 1 : 0;
    if (this.moving) this.s += Math.sign(ds) * Math.min(Math.abs(ds), dt * (Math.abs(ds) > 6 ? 5.5 : 3.2));
    const [x, z, dir] = polyPoint(this.path, this.s);
    const fy = g.floorAt(x, z, this.pos.y + .7); this.pos.x = x; this.pos.z = z; if (fy !== null) this.pos.y = damp(this.pos.y, fy, 12, dt);
    this.yaw = dampAngle(this.yaw, this.moving ? dir + (ds < 0 ? Math.PI : 0) : Math.atan2(P.x - x, P.z - z), 6, dt);
    const t = g.time; this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
    this.mesh.position.y = this.moving ? Math.abs(Math.sin(t * 10)) * .07 : Math.sin(t * 2) * .01 + (this.wave > 0 ? Math.abs(Math.sin(t * 8)) * .15 : 0);
    this.mesh.rotation.z = this.moving ? Math.sin(t * 10) * .05 : 0; this.wave = Math.max(0, this.wave - dt);
  }
}
