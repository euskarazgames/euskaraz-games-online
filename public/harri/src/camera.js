// Hirugarren pertsonako kamera: Harriren atzean, talka, astinduak, apuntatze-modua eta zinema-gainidazketak.
import * as THREE from 'three';
import { clamp, damp, dampAngle, angDiff, noise2 } from './util.js';

export class FollowCam {
  constructor(camera, game) {
    this.cam = camera; this.g = game;
    this.yaw = 0; this.pitch = .3; this.dist = 5.3; this.target = new THREE.Vector3(); this.pos = new THREE.Vector3();
    this.lastLook = -10; this.shakeA = 0; this.t = 0; this.override = null; this.aimK = 0; this.ty = 0;
  }
  shake(a) { this.shakeA = Math.max(this.shakeA, a); }
  snapBehind(p, yaw) { this.yaw = yaw - Math.PI; this.pitch = .3; this.target.set(p.x, p.y + 1.35, p.z); this.ty = p.y; this.update(0, { look: { dx: 0, dy: 0 } }, p, yaw, true); }
  update(dt, input, p, playerYaw, snap = false) {
    this.t += dt;
    const portrait = innerHeight > innerWidth;
    const baseDist = (portrait ? 6.6 : 5.3) * (this.g.Q.camFar || 1);
    if (input && (input.look.dx || input.look.dy)) { this.yaw -= input.look.dx; this.pitch = clamp(this.pitch + input.look.dy, -.25, 1.05); this.lastLook = this.t; }
    const moving = Math.hypot(this.g.player.body.vel.x, this.g.player.body.vel.z) > 1;
    if (!snap && this.t - this.lastLook > 1.6 && moving && !this.g.player.aiming) {
      const want = playerYaw - Math.PI; const d = angDiff(this.yaw, want);
      if (Math.abs(d) < 2.6) this.yaw = dampAngle(this.yaw, want, .9, dt);
      this.pitch = damp(this.pitch, .3, .8, dt);
    }
    this.aimK = damp(this.aimK, this.g.player.aiming ? 1 : 0, 10, dt);
    // jomuga: bertikalean leunduago (jauziak irakurgarri)
    this.ty = snap ? p.y : damp(this.ty, p.y, p.y < this.ty ? 9 : 4.5, dt);
    const tx = p.x, tz = p.z;
    this.target.x = snap ? tx : damp(this.target.x, tx, 16, dt); this.target.z = snap ? tz : damp(this.target.z, tz, 16, dt);
    this.target.y = this.ty + 1.35 + this.aimK * .3;
    const dist = baseDist * (1 - this.aimK * .38);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    let ox = Math.sin(this.yaw) * cp * dist, oy = sp * dist + .4, oz = Math.cos(this.yaw) * cp * dist;
    // sorbalda gainetik apuntatzean
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw); ox += rx * .75 * this.aimK; oz += rz * .75 * this.aimK;
    let want = new THREE.Vector3(this.target.x + ox, this.target.y + oy, this.target.z + oz);
    // talka: lurra eta kutxak
    want = this.collide(this.target, want);
    if (snap) this.pos.copy(want); else { this.pos.x = damp(this.pos.x, want.x, 18, dt); this.pos.y = damp(this.pos.y, want.y, 18, dt); this.pos.z = damp(this.pos.z, want.z, 18, dt); }
    if (this.override) { const o = this.override; o.k = Math.min(1, (o.k ?? 0) + dt / (o.blend || .8)); const k = o.k * o.k * (3 - 2 * o.k); this.cam.position.lerpVectors(this.pos, o.pos, k); const lk = new THREE.Vector3().lerpVectors(this.target, o.look, k); this.cam.lookAt(lk); }
    else { this.cam.position.copy(this.pos); this.cam.lookAt(this.target); }
    // astindua
    if (this.shakeA > .001) { const s = this.shakeA; this.cam.position.x += (noise2(this.t * 30, 1) - .5) * s; this.cam.position.y += (noise2(this.t * 30, 7) - .5) * s; this.cam.rotation.z += (noise2(this.t * 25, 13) - .5) * s * .08; this.shakeA = damp(this.shakeA, 0, 7, dt); }
    const fov = (portrait ? 64 : 55) + (this.g.player.dashT > 0 ? 6 : 0) - this.aimK * 6;
    if (Math.abs(this.cam.fov - fov) > .05) { this.cam.fov = damp(this.cam.fov, fov, 8, dt || 1); this.cam.updateProjectionMatrix(); }
  }
  collide(from, to) {
    const ph = this.g.phys; const d = new THREE.Vector3().subVectors(to, from); const L = d.length(); if (L < .01) return to; d.divideScalar(L);
    let tmax = L;
    // kutxak (slab metodoa)
    for (const b of ph.boxes) {
      if (!b.solid || b.tag === 'tree' || b.tag === 'block-carry') continue;
      let t0 = 0, t1 = tmax; let hit = true;
      for (const ax of ['x', 'y', 'z']) {
        const o = from[ax], dd = d[ax], mn = b.min[ax] - .15, mx = b.max[ax] + .15;
        if (Math.abs(dd) < 1e-6) { if (o < mn || o > mx) { hit = false; break; } continue; }
        let ta = (mn - o) / dd, tb = (mx - o) / dd; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) { hit = false; break; }
      }
      if (hit && t0 > .05 && t0 < tmax) tmax = t0;
    }
    // lur-eremua
    const steps = 14; for (let i = 1; i <= steps; i++) { const t = tmax * i / steps; const x = from.x + d.x * t, y = from.y + d.y * t, z = from.z + d.z * t; if (y < ph.groundAt(x, z) + .35) { tmax = Math.max(.8, tmax * (i - 1) / steps); break; } }
    tmax = Math.max(1.1, tmax - .25);
    const out = new THREE.Vector3(from.x + d.x * tmax, from.y + d.y * tmax, from.z + d.z * tmax);
    const gy = ph.groundAt(out.x, out.z) + .4; if (out.y < gy) out.y = gy;
    return out;
  }
  forward() { return { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) }; }
}
