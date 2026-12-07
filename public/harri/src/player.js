// Harri: kontrolatzailea (jauzi aldakorra, coyote time, input buffer, aire-bultzada) eta animazio prozedurala hezurretan.
import * as THREE from 'three';
import { Rig, addPose } from './rig.js';
import { clamp, damp, dampAngle, lerp } from './util.js';
import { G as GRAV } from './physics.js';

const RUN = 5.4, ACC_G = 34, ACC_A = 11, JUMP_V = 8.9, COYOTE = .12, BUFFER = .14;

export class Player {
  constructor(game, model) {
    this.g = game;
    this.root = new THREE.Group(); this.root.name = 'harri';
    this.vis = new THREE.Group(); this.root.add(this.vis);
    this.model = model; this.vis.add(model);
    model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.material) { o.material.roughness = .88; o.material.metalness = 0; } o.frustumCulled = false; } });
    this.rig = new Rig(model);
    this.body = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, r: .42, h: 1.25, onGround: true, ground: null, stepH: .55 };
    this.yaw = 0; this.hp = 100; this.maxHp = 100; this.energy = 100; this.maxEnergy = 100;
    this.coyote = 0; this.jumpBuf = 0; this.jumping = false; this.dashAvail = true; this.dashT = 0; this.canDash = false;
    this.invuln = 0; this.hurtT = 0; this.throwT = -1; this.buildT = -1; this.landSq = 0; this.cheer = false; this.sleep = 0; this.aiming = false;
    this.walkPh = 0; this.speed01 = 0; this.air = 0; this.t = 0; this.stepT = 0; this.locked = false; this.lookYaw = 0; this.carry = 0; this.knock = null;
    this.lastSafe = null; this.wasGround = true; this.fallStart = 0;
  }
  get pos() { return this.body.pos; }
  setPos(x, y, z, yaw) { const p = this.body.pos; p.x = x; p.y = y; p.z = z; this.body.vel.x = this.body.vel.y = this.body.vel.z = 0; if (yaw !== undefined) this.yaw = yaw; this.sync(); }
  facing() { return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; }
  hurt(dmg, from) {
    if (this.invuln > 0 || this.g.state !== 'play') return false;
    this.hp = Math.max(0, this.hp - dmg); this.invuln = 1.3; this.hurtT = .45;
    if (from) { const dx = this.pos.x - from.x, dz = this.pos.z - from.z, l = Math.hypot(dx, dz) || 1; this.body.vel.x = dx / l * 7; this.body.vel.z = dz / l * 7; this.body.vel.y = 5; this.knock = .35; }
    this.g.audio.play('hurt'); this.g.cam.shake(.35); this.g.fx.dust(this.pos.x, this.pos.y + .6, this.pos.z, 8, 0xd8c8a8);
    this.g.emit('hurt', { hp: this.hp });
    return true;
  }
  // Simulazio-urratsa (1/60 s)
  step(dt, input, camYaw) {
    const b = this.body, v = b.vel, g = this.g;
    this.t += dt; this.invuln = Math.max(0, this.invuln - dt); this.hurtT = Math.max(0, this.hurtT - dt);
    if (this.knock) { this.knock -= dt; if (this.knock <= 0) this.knock = null; }
    // sarrera → norabidea kamerarekiko
    let mx = 0, my = 0; if (!this.locked) { mx = input.move.x; my = input.move.y; }
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let dx = rx * mx + fx * my, dz = rz * mx + fz * my; const mag = Math.min(1, Math.hypot(dx, dz));
    if (mag > .01) { dx /= Math.hypot(dx, dz); dz /= Math.hypot(dx, dz) || 1; }
    const carryK = this.carry ? .8 : 1; const speed = RUN * mag * carryK;
    const acc = b.onGround ? ACC_G : ACC_A;
    if (!this.knock && this.dashT <= 0) {
      const tx = dx * speed, tz = dz * speed;
      v.x = damp(v.x, tx, acc / 4.2, dt); v.z = damp(v.z, tz, acc / 4.2, dt);
    }
    if (mag > .1 && !this.aiming) this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), this.dashT > 0 ? 4 : 13, dt);
    else if (this.aiming) this.yaw = dampAngle(this.yaw, camYaw + Math.PI, 14, dt);
    // jauzia
    if (b.onGround) { this.coyote = COYOTE; this.dashAvail = true; } else this.coyote -= dt;
    if (input.pressed('jump') && !this.locked) this.jumpBuf = BUFFER; else this.jumpBuf -= dt;
    if (this.jumpBuf > 0 && this.coyote > 0) {
      v.y = JUMP_V * (this.carry ? .86 : 1); this.jumping = true; this.coyote = 0; this.jumpBuf = 0; b.onGround = false;
      g.audio.play('jump'); g.fx.dust(b.pos.x, b.pos.y + .05, b.pos.z, 5, 0xd9c7a2); this.landSq = -.6;
    }
    if (this.jumping && !input.down('jump') && v.y > 3.2) v.y = 3.2;
    if (v.y <= 0) this.jumping = false;
    // aire-bultzada
    if (input.pressed('dash') && !this.locked) {
      if (!this.canDash) g.emit('noDash');
      else if (this.dashAvail && this.energy >= 25 && !this.carry) {
        const f = mag > .1 ? { x: dx, z: dz } : this.facing(); this.yaw = Math.atan2(f.x, f.z);
        v.x = f.x * 13.5; v.z = f.z * 13.5; v.y = Math.max(v.y, b.onGround ? 4.5 : 3.2); this.dashT = .2; this.dashAvail = false; this.energy -= 25;
        g.audio.play('dash'); g.fx.burst(b.pos.x, b.pos.y + .7, b.pos.z, 16, 0xffd36b); g.cam.shake(.12); g.emit('dash');
      } else if (this.energy < 25) g.emit('lowEnergy');
    }
    if (this.dashT > 0) { this.dashT -= dt; g.fx.trail(b.pos.x, b.pos.y + .7, b.pos.z, 0xffd36b); }
    // grabitatea
    const gk = this.dashT > 0 ? .35 : (v.y < 0 ? 1.25 : 1);
    v.y = Math.max(v.y - GRAV * gk * dt, -32);
    const wasG = b.onGround, vy0 = v.y;
    g.phys.moveCapsule(b, dt);
    // lurreratzea
    if (b.onGround && !wasG) {
      const impact = -vy0; if (impact > 6) { this.landSq = Math.min(1, impact / 16); g.audio.play('land', { vol: Math.min(1, impact / 14) }); g.fx.dust(b.pos.x, b.pos.y + .05, b.pos.z, Math.floor(4 + impact * .6), 0xd9c7a2); if (impact > 14) g.cam.shake(.25); }
      this.dashT = 0;
    }
    if (b.onGround && (b.ground === 'lur' || (b.ground && b.ground.tag !== 'crumble'))) this.lastSafe = { x: b.pos.x, y: b.pos.y, z: b.pos.z };
    // urratsak
    const hs = Math.hypot(v.x, v.z);
    if (b.onGround && hs > .8) { this.stepT -= dt * hs; if (this.stepT <= 0) { this.stepT = 1.05; g.audio.play('step', { vol: .7 }); if (hs > 3) g.fx.dust(b.pos.x - v.x * .05, b.pos.y + .04, b.pos.z - v.z * .05, 1, 0xd9c7a2); } }
    // energia: lurrean birsortu
    if (b.onGround && this.dashT <= 0) this.energy = Math.min(this.maxEnergy, this.energy + dt * 9);
    this.speed01 = clamp(hs / RUN, 0, 1.4);
  }
  // Animazioa (fotograma bakoitzean)
  animate(dt) {
    const b = this.body, t = this.t, P = {};
    this.air = damp(this.air, b.onGround ? 0 : 1, 14, dt);
    this.carry = damp(this.carry, this.g.stones?.carried ? 1 : 0, 10, dt);
    const s = clamp(this.speed01, 0, 1.2) * (1 - this.air);
    this.walkPh += dt * (Math.hypot(b.vel.x, b.vel.z) / 2.3) * Math.PI * 2 * (1 - this.air);
    const ph = this.walkPh, sw = Math.sin(ph), cw = Math.cos(ph);
    // oinarria: besoak gorputzera hurbildu
    addPose(P, 'upperarm_L', 0, 0, -.16); addPose(P, 'upperarm_R', 0, 0, .16); addPose(P, 'forearm_L', -.18); addPose(P, 'forearm_R', -.18);
    // arnasa eta begirada
    const br = Math.sin(t * 2.1);
    addPose(P, 'torso', .025 * br * (1 - s)); addPose(P, 'head', -.03 * br * (1 - s), this.lookYaw * (1 - s));
    addPose(P, 'upperarm_L', .04 * br * (1 - s), 0, .03 * br); addPose(P, 'upperarm_R', .04 * br * (1 - s), 0, -.03 * br);
    // ibilera / korrika
    const run = clamp((this.speed01 - .55) / .5, 0, 1); const A = lerp(.42, .7, run) * Math.min(s, 1);
    addPose(P, 'thigh_L', -A * sw); addPose(P, 'thigh_R', A * sw);
    addPose(P, 'shin_L', A * 1.25 * Math.max(0, cw)); addPose(P, 'shin_R', A * 1.25 * Math.max(0, -cw));
    addPose(P, 'foot_L', A * .35 * sw); addPose(P, 'foot_R', -A * .35 * sw);
    const Aa = A * .9 * (1 - this.carry);
    addPose(P, 'upperarm_L', Aa * sw, 0, -.05 * s); addPose(P, 'upperarm_R', -Aa * sw, 0, .05 * s);
    addPose(P, 'forearm_L', -.35 * run * s); addPose(P, 'forearm_R', -.35 * run * s);
    addPose(P, 'torso', .14 * run * s, .12 * s * sw); addPose(P, 'head', -.08 * run * s, -.08 * s * sw);
    // airean
    const up = b.vel.y > 0 ? 1 : 0, a = this.air;
    addPose(P, 'upperarm_L', -.55, 0, .75, a); addPose(P, 'upperarm_R', -.55, 0, -.75, a);
    addPose(P, 'forearm_L', -.4, 0, 0, a); addPose(P, 'forearm_R', -.4, 0, 0, a);
    addPose(P, 'thigh_L', up ? -.75 : -.35, 0, .05, a); addPose(P, 'thigh_R', up ? .25 : .1, 0, -.05, a);
    addPose(P, 'shin_L', up ? 1.0 : .4, 0, 0, a); addPose(P, 'shin_R', up ? .55 : .3, 0, 0, a);
    addPose(P, 'head', up ? -.12 : .1, 0, 0, a);
    // blokea eramaten (besoak buru gainean)
    const c = this.carry;
    if (c > .01) { addPose(P, 'upperarm_L', -2.75, 0, .3, c); addPose(P, 'upperarm_R', -2.75, 0, -.3, c); addPose(P, 'forearm_L', -.35, 0, 0, c); addPose(P, 'forearm_R', -.35, 0, 0, c); addPose(P, 'torso', -.06, 0, 0, c); }
    // apuntatzea eta jaurtiketa (eskuineko besoa)
    if (this.aiming) { addPose(P, 'upperarm_R', -2.3, 0, -.45); addPose(P, 'forearm_R', -1.0); addPose(P, 'torso', 0, .3); addPose(P, 'upperarm_L', -.8, 0, .4); }
    if (this.throwT >= 0) {
      this.throwT += dt; const tt = this.throwT;
      if (tt < .12) { const k = tt / .12; addPose(P, 'upperarm_R', -2.5 * k, 0, -.35 * k); addPose(P, 'forearm_R', -1.1 * k); addPose(P, 'torso', 0, .35 * k); }
      else if (tt < .32) { const k = (tt - .12) / .2; addPose(P, 'upperarm_R', lerp(-2.5, -1.1, k), 0, -.25); addPose(P, 'forearm_R', lerp(-1.1, -.1, k)); addPose(P, 'torso', .2 * k, lerp(.35, -.3, k)); addPose(P, 'upperarm_L', .4 * k, 0, .3 * k); }
      else if (tt < .6) { const k = 1 - (tt - .32) / .28; addPose(P, 'upperarm_R', -1.1 * k, 0, -.25 * k); addPose(P, 'torso', .2 * k, -.3 * k); }
      else this.throwT = -1;
    }
    // eraiki (besoak V eran)
    if (this.buildT >= 0) {
      this.buildT += dt; const k = Math.min(1, this.buildT / .25) * (this.buildT > 1.4 ? Math.max(0, 1 - (this.buildT - 1.4) / .3) : 1);
      addPose(P, 'upperarm_L', -2.55, 0, .85, k); addPose(P, 'upperarm_R', -2.55, 0, -.85, k); addPose(P, 'forearm_L', .1, 0, 0, k); addPose(P, 'forearm_R', .1, 0, 0, k); addPose(P, 'head', -.25, 0, 0, k); addPose(P, 'torso', -.1, 0, 0, k);
      if (this.buildT > 1.7) this.buildT = -1;
    }
    // mina
    if (this.hurtT > 0) { const k = this.hurtT / .45; addPose(P, 'torso', -.35, 0, 0, k); addPose(P, 'head', -.25, 0, 0, k); addPose(P, 'upperarm_L', .2, 0, .9, k); addPose(P, 'upperarm_R', .2, 0, -.9, k); }
    // poza
    if (this.cheer) { const w = Math.sin(t * 9); addPose(P, 'upperarm_L', -2.6 + .35 * w, 0, .55); addPose(P, 'upperarm_R', -2.6 - .35 * w, 0, -.55); addPose(P, 'head', -.2, .2 * Math.sin(t * 3)); }
    // lo (esnatzea)
    const sl = this.sleep;
    if (sl > .001) { addPose(P, 'thigh_L', -1.35, 0, .25, sl); addPose(P, 'thigh_R', -1.35, 0, -.25, sl); addPose(P, 'shin_L', 2.1, 0, 0, sl); addPose(P, 'shin_R', 2.1, 0, 0, sl); addPose(P, 'torso', .55, 0, 0, sl); addPose(P, 'head', .35, 0, 0, sl); addPose(P, 'upperarm_L', -.7, 0, -.15, sl); addPose(P, 'upperarm_R', -.7, 0, .15, sl); addPose(P, 'forearm_L', -1.2, 0, 0, sl); addPose(P, 'forearm_R', -1.2, 0, 0, sl); }
    this.rig.apply(P);
    // gorputzaren kulunka, squash eta altuera
    this.landSq = damp(this.landSq, 0, 9, dt);
    const sq = this.landSq; const bob = -Math.abs(Math.sin(ph)) * .06 * Math.min(s, 1) + (this.cheer ? Math.abs(Math.sin(t * 4.5)) * .25 : 0) - sl * .42;
    this.vis.position.y = bob; this.vis.rotation.z = .045 * Math.min(s, 1) * sw; this.vis.rotation.x = this.dashT > 0 ? .35 : this.air * (b.vel.y < 0 ? .08 : -.05);
    this.vis.scale.set(1 + Math.max(0, sq) * .14 - Math.min(0, sq) * -.05, 1 - Math.max(0, sq) * .2 + Math.max(0, -sq) * .1, 1 + Math.max(0, sq) * .14);
    // keinua mina hartzean
    this.vis.visible = !(this.invuln > 0 && Math.floor(this.invuln * 14) % 2 === 0 && this.invuln < 1.25);
    this.sync();
  }
  sync() { this.root.position.set(this.body.pos.x, this.body.pos.y, this.body.pos.z); this.root.rotation.y = this.yaw; }
  handWorld(out = new THREE.Vector3()) { const h = this.rig.bones.hand_R; if (h) return h.getWorldPosition(out); return out.set(this.pos.x, this.pos.y + 1.2, this.pos.z); }
}

// Ordezko Harri prozedurala (GLB-k huts eginez gero): harri biribilduak
export function fallbackHarri() {
  const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: 0x9c8b76, roughness: .9, flatShading: true }); const moss = new THREE.MeshStandardMaterial({ color: 0x7a9d3f, roughness: 1 });
  const ball = (r, x, y, z, mat = m) => { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat); s.position.set(x, y, z); g.add(s); return s; };
  ball(.36, 0, .78, 0); ball(.42, 0, 1.25, 0); ball(.2, 0, 1.6, 0, moss); ball(.17, .45, .9, 0); ball(.17, -.45, .9, 0); ball(.17, .2, .25, 0); ball(.17, -.2, .25, 0);
  const eye = new THREE.MeshBasicMaterial({ color: 0xf0b24a }); for (const sx of [-.13, .13]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.06, 8, 6), eye); e.position.set(sx, 1.3, .38); g.add(e); }
  return g;
}
