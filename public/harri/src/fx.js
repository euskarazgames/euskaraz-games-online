// Partikulak (bi draw call: hautsa/kea eta distira gehigarria), uhinak eta distira-sprite-ak.
import * as THREE from 'three';
import { rng } from './util.js';

function softTex(hard = false) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(hard ? .45 : .25, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t;
}
class Pool {
  constructor(scene, n, additive) {
    this.n = n; this.i = 0; this.alive = 0;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.size = new Float32Array(n); this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.grow = new Float32Array(n); this.grav = new Float32Array(n); this.drag = new Float32Array(n); this.s0 = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: softTex(!additive) }, scale: { value: 600 } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute float size; attribute float alpha; varying vec3 vC; varying float vA; uniform float scale; void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = min(size * scale / -mv.z, 256.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D map; varying vec3 vC; varying float vA; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC, t.a * vA); if (gl_FragColor.a < .01) discard; }',
      vertexColors: true
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = additive ? 6 : 5; scene.add(this.points); this.geo = g; this.mat = m;
  }
  emit(x, y, z, vx, vy, vz, life, size, color, grow = 1, grav = 0, drag = 1) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    const c = typeof color === 'number' ? new THREE.Color(color) : color; this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    this.life[i] = life; this.max[i] = life; this.s0[i] = size; this.size[i] = size; this.grow[i] = grow; this.grav[i] = grav; this.drag[i] = drag; this.alpha[i] = 1;
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt; const k = Math.max(0, this.life[i] / this.max[i]);
      const d = Math.pow(this.drag[i], dt * 60);
      this.vel[i * 3] *= d; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt; this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] = this.s0[i] * (1 + (1 - k) * (this.grow[i] - 1)); this.alpha[i] = Math.min(1, k * 2.2) * (k < 1 ? 1 : 0);
    }
    for (const a of ['position', 'color', 'size', 'alpha']) this.geo.attributes[a].needsUpdate = true;
  }
}

export class FX {
  constructor(scene, Q) {
    this.scene = scene; this.Q = Q; this.r = rng(99);
    this.dustP = new Pool(scene, Q.particles, false); this.glowP = new Pool(scene, Q.particles, true);
    this.rings = []; this.ringGeo = new THREE.RingGeometry(.92, 1, 48); this.ringGeo.rotateX(-Math.PI / 2);
    this.emitters = [];
  }
  setScale(h) { this.dustP.mat.uniforms.scale.value = h * .9; this.glowP.mat.uniforms.scale.value = h * .9; }
  dust(x, y, z, n, color = 0xd9c7a2, spread = 1) { const r = this.r; for (let i = 0; i < n; i++) { const a = r() * 6.28, s = (.6 + r() * 1.6) * spread; this.dustP.emit(x + (r() - .5) * .3, y + r() * .2, z + (r() - .5) * .3, Math.cos(a) * s, .4 + r() * 1.2, Math.sin(a) * s, .6 + r() * .6, .35 + r() * .35, color, 2.6, -.4, .93); } }
  smoke(x, y, z, color = 0x8a8580) { const r = this.r; this.dustP.emit(x + (r() - .5) * .4, y, z + (r() - .5) * .4, (r() - .5) * .3, 1 + r() * .6, (r() - .5) * .3, 2.4 + r(), .5 + r() * .4, color, 4, 0, .99); }
  burst(x, y, z, n, color = 0xffcf5a, speed = 4) { const r = this.r; for (let i = 0; i < n; i++) { const a = r() * 6.28, b = (r() - .3) * 3, s = speed * (.4 + r() * .8); this.glowP.emit(x, y, z, Math.cos(a) * s, b * s * .5 + 1, Math.sin(a) * s, .35 + r() * .45, .12 + r() * .16, color, .4, 6, .92); } }
  sparks(x, y, z, n = 14) { this.burst(x, y, z, n, 0xffd77a, 6); this.glowP.emit(x, y, z, 0, 0, 0, .25, 1.4, 0xfff0b0, 1.6, 0, 1); }
  trail(x, y, z, color = 0xffd36b) { const r = this.r; this.glowP.emit(x + (r() - .5) * .3, y + (r() - .5) * .3, z + (r() - .5) * .3, 0, .2, 0, .35, .22, color, .2, 0, 1); }
  glow(x, y, z, size, color, life = .05) { this.glowP.emit(x, y, z, 0, 0, 0, life, size, color, 1, 0, 1); }
  fire(x, y, z, scale = 1) { const r = this.r; const c = r() < .5 ? 0xff9a2a : 0xffc04a; this.glowP.emit(x + (r() - .5) * .35 * scale, y, z + (r() - .5) * .35 * scale, (r() - .5) * .2, (1.4 + r()) * scale, (r() - .5) * .2, .45 + r() * .3, (.35 + r() * .3) * scale, c, .3, -1, .98); }
  ember(x, y, z) { const r = this.r; this.glowP.emit(x, y, z, (r() - .5) * .6, .8 + r() * 1.4, (r() - .5) * .6, 2 + r() * 2, .08 + r() * .07, 0xff8a30, 1, -.1, .995); }
  confetti(x, y, z, n = 60) { const r = this.r; const cols = [0xffd24a, 0x7ad0ff, 0xffffff, 0xff9ad0, 0xa8ff8a]; for (let i = 0; i < n; i++) { const a = r() * 6.28, s = 2 + r() * 5; this.glowP.emit(x, y, z, Math.cos(a) * s, 4 + r() * 6, Math.sin(a) * s, 1.4 + r(), .14 + r() * .1, cols[i % 5], 1, 7, .97); } }
  ring(x, y, z, color = 0xffc070, maxR = 10, speed = 9, life = 1.2) {
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .9, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(this.ringGeo, m); mesh.position.set(x, y + .08, z); this.scene.add(mesh);
    const ring = { mesh, r: .3, maxR, speed, life, t: 0, x, z, y }; this.rings.push(ring); return ring;
  }
  update(dt, t) {
    this.dustP.update(dt); this.glowP.update(dt);
    for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i]; r.t += dt; r.r = Math.min(r.maxR, r.r + r.speed * dt); r.mesh.scale.set(r.r, 1, r.r); r.mesh.material.opacity = Math.max(0, 1 - r.t / r.life); if (r.t >= r.life) { this.scene.remove(r.mesh); r.mesh.material.dispose(); this.rings.splice(i, 1); } }
    for (const e of this.emitters) e(dt, t);
  }
  clear() { for (const r of this.rings) { this.scene.remove(r.mesh); } this.rings = []; this.emitters = []; for (const p of [this.dustP, this.glowP]) p.life.fill(0); }
}
