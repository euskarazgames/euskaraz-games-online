// Mundua: lur-eremua (malda + splat testura-nahasketa), ura, laba, zerua eta panoramika, landaredia instantziatua,
// hondakinak, etxolak, palisada, santutegia eta tenplua. Talka-kutxak physics-en erregistratzen dira.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { asset, Heightfield, rng, fbm2, noise2, polyDist, clamp, smoothstep } from './util.js';
import { BLOCK } from './levels.js';

const V3 = THREE.Vector3;

// ------------------------------------------------------------ geometria laguntzaileak
function jitter(geo, amt, seed = 1, keepBottom = true) {
  const r = rng(seed), p = geo.attributes.position; const map = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let o = map.get(k); if (!o) { o = [(r() - .5) * amt, (r() - .5) * amt, (r() - .5) * amt]; map.set(k, o); }
    if (keepBottom && p.getY(i) < -0.49 + 1e-3 && geo.userData.flatBottom) { p.setXZ(i, p.getX(i) + o[0], p.getZ(i) + o[2]); continue; }
    p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
  }
  geo.computeVertexNormals(); return geo;
}
function colorize(geo, fn) {
  const p = geo.attributes.position, n = geo.attributes.normal; const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const col = fn(p.getX(i), p.getY(i), p.getZ(i), n ? n.getY(i) : 1, i); c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2]; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo;
}
// Bloke zakarra (hondakinak, harrizko lanak): kaxa jitterduna, UV aurpegi bakoitzeko
export function roughBox(w, h, d, seed = 1, amt = .05, seg = 2) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
  const r = rng(seed), p = g.attributes.position; const map = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; let o = map.get(k);
    if (!o) { const edge = (Math.abs(Math.abs(p.getX(i)) - w / 2) < 1e-3) + (Math.abs(Math.abs(p.getY(i)) - h / 2) < 1e-3) + (Math.abs(Math.abs(p.getZ(i)) - d / 2) < 1e-3); const s = edge >= 2 ? amt : amt * .4; o = [(r() - .5) * s, (r() - .5) * s, (r() - .5) * s]; map.set(k, o); }
    p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
  }
  g.computeVertexNormals(); return g;
}
function place(geo, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) { const m = new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz)); return geo.clone().applyMatrix4(m); }
function tintGeo(geo, col) { const c = new THREE.Color(col); return colorize(geo, () => [c.r, c.g, c.b]); }
function ensureAttrs(list) {
  // mergeGeometries-ek atributu berberak behar ditu
  for (const g of list) { if (!g.attributes.color) tintGeo(g, 0xffffff); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (g.index) { } }
  return list.map(g => g.index ? g.toNonIndexed() : g);
}
function merge(list) { return mergeGeometries(ensureAttrs(list), false); }

// Harkaitz organikoa (ikosfera deformatua) — goroldioa goian kolorez
function rockGeo(seed, mossy = true, squash = .7) {
  const g = new THREE.IcosahedronGeometry(1, 2); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const n = .78 + noise2(x * 1.7 + seed, z * 1.7 + y * 1.3, seed) * .42 + noise2(x * 4 + seed, y * 4, seed + 7) * .1; p.setXYZ(i, x * n, Math.max(y * n * squash, -.25), z * n); }
  g.computeVertexNormals();
  const moss = new THREE.Color(0x8fae4a), rock = new THREE.Color(0xd8cdbb);
  colorize(g, (x, y, z, ny) => { const m = mossy ? smoothstep(.35, .75, ny + noise2(x * 3, z * 3, seed) * .25) : 0; return [rock.r + (moss.r - rock.r) * m, rock.g + (moss.g - rock.g) * m, rock.b + (moss.b - rock.b) * m]; });
  return g;
}
// Zuhaitz estilizatua: enborra + hosto-multzoak (kolore-gradientea)
function treeGeos(seed, big = 1) {
  const r = rng(seed); const trunkParts = [], leafParts = [];
  const H = (3.2 + r() * 1.6) * big;
  const tr = new THREE.CylinderGeometry(.22 * big, .42 * big, H, 7, 3); tr.translate(0, H / 2, 0);
  const tp = tr.attributes.position; for (let i = 0; i < tp.count; i++) { const y = tp.getY(i); tp.setX(i, tp.getX(i) + Math.sin(y * 1.3 + seed) * .12 * big); }
  tr.computeVertexNormals(); trunkParts.push(tintGeo(tr, 0xffffff));
  for (let b = 0; b < 3; b++) { const a = r() * Math.PI * 2, L = (1.2 + r()) * big; const br = new THREE.CylinderGeometry(.07 * big, .14 * big, L, 5); br.translate(0, L / 2, 0); trunkParts.push(tintGeo(place(br, 0, H * (.55 + r() * .25), 0, a, 1, 1, 1, .9, 0), 0xffffff)); }
  const nb = 6 + Math.floor(r() * 4);
  for (let i = 0; i < nb; i++) {
    const a = r() * Math.PI * 2, rad = (i === 0 ? 0 : 1 + r() * 1.3) * big, s = (1.15 + r() * .7) * big;
    const g = new THREE.IcosahedronGeometry(1, 1); const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k); const n = .85 + noise2(x * 2 + i * 3.1, z * 2 + y, seed + i) * .3; p.setXYZ(k, x * n, y * n * .78, z * n); }
    g.computeVertexNormals();
    const cy = H + (i === 0 ? .9 : (r() - .3)) * big;
    const gg = place(g, Math.cos(a) * rad, cy, Math.sin(a) * rad, r() * 3, s, s, s);
    colorize(gg, (x, y, z, ny) => { const t = clamp((y - (H - 1.2 * big)) / (2.8 * big), 0, 1); const l = .55 + t * .45 + ny * .12; return [.62 * l, .86 * l, .38 * l]; });
    leafParts.push(gg);
  }
  return { trunk: merge(trunkParts), leaves: merge(leafParts), height: H };
}
// Belar-multzoa: 9 hosto mehe (triangelu-zerrenda), kolorea oinetik puntara
function grassClumpGeo(seed) {
  const r = rng(seed), pos = [], col = [];
  const base = new THREE.Color(0x4f7a26), tip = new THREE.Color(0xd8e48a);
  for (let b = 0; b < 12; b++) {
    const a = r() * Math.PI * 2, rr = r() * .24, h = .26 + r() * .34, w = .022 + r() * .018, lean = (r() - .2) * .25;
    const ox = Math.cos(a) * rr, oz = Math.sin(a) * rr, dx = Math.cos(a + 1.57) * w, dz = Math.sin(a + 1.57) * w, lx = Math.cos(a) * lean, lz = Math.sin(a) * lean;
    const pts = [[ox - dx, 0, oz - dz, 0], [ox + dx, 0, oz + dz, 0], [ox - dx * .5 + lx * .5, h * .55, oz - dz * .5 + lz * .5, .55], [ox + dx * .5 + lx * .5, h * .55, oz + dz * .5 + lz * .5, .55], [ox + lx, h, oz + lz, 1]];
    const tri = [[0, 1, 2], [1, 3, 2], [2, 3, 4]];
    for (const t of tri) for (const k of t) { const q = pts[k]; pos.push(q[0], q[1], q[2]); const c = base.clone().lerp(tip, q[3]); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals(); const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); // argiztapen leuna
  return g;
}
// Margarita: 8 petalo + bihotza + zurtoina
function flowerGeo(petal = 0xffffff, heart = 0xf5c518) {
  const pos = [], col = []; const P = new THREE.Color(petal), Hc = new THREE.Color(heart), S = new THREE.Color(0x4f7a2a);
  const y = .2; const push = (a, b, c, C) => { pos.push(...a, ...b, ...c); col.push(C.r, C.g, C.b, C.r, C.g, C.b, C.r, C.g, C.b); };
  push([-.01, 0, 0], [.01, 0, 0], [0, y, 0], S);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, a1 = a - .2, a2 = a + .2; push([0, y, 0], [Math.cos(a1) * .075, y + .01, Math.sin(a1) * .075], [Math.cos(a2) * .075, y + .01, Math.sin(a2) * .075], P); }
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, b = (i + 1) / 5 * Math.PI * 2; push([0, y + .02, 0], [Math.cos(a) * .025, y + .018, Math.sin(a) * .025], [Math.cos(b) * .025, y + .018, Math.sin(b) * .025], Hc); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); return g;
}

// Haize-shaderra belar eta loreentzat (instantziaren posizioa eta erpinaren altuera)
function windify(mat, uniforms, amp = .12) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
      vec3 ip = vec3(0.0);
      #endif
      float hh = max(position.y, 0.0); float w = sin(uTime * 1.7 + ip.x * .35 + ip.z * .22) + .45 * sin(uTime * 2.9 + ip.x * .9 - ip.z * .6);
      transformed.x += w * ${amp.toFixed(3)} * hh * hh * 3.0; transformed.z += w * ${(amp * .6).toFixed(3)} * hh * hh * 3.0;`);
  };
  return mat;
}

// ------------------------------------------------------------ lur-eremuaren materiala (splat + triplanar)
function terrainMaterial(T, Q, layers, tints) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95, metalness: 0, vertexColors: true });
  const useTex = T.enabled ? 1 : 0;
  const u = {
    t0: { value: useTex ? layers[0] : null }, t1: { value: useTex ? layers[1] : null }, t2: { value: useTex ? layers[2] : null }, t3: { value: useTex ? layers[3] : null },
    c0: { value: new THREE.Color(tints[0]) }, c1: { value: new THREE.Color(tints[1]) }, c2: { value: new THREE.Color(tints[2]) }, c3: { value: new THREE.Color(tints[3]) },
    sc: { value: new THREE.Vector4(.19, .23, .21, .17) },
  };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute vec4 splat;\nvarying vec4 vSplat;\nvarying vec3 vWP;\nvarying vec3 vWN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vWP = (modelMatrix * vec4(position,1.0)).xyz; vWN = normalize(mat3(modelMatrix) * normal);');
    const tex = useTex ? `
      vec3 s0 = texture2D(t0, vWP.xz * sc.x).rgb * c0;
      vec3 s1 = texture2D(t1, vWP.xz * sc.y).rgb * c1;
      vec3 s2 = texture2D(t2, vWP.xz * sc.z).rgb * c2;
      vec3 bw = pow(abs(normalize(vWN)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
      vec3 s3 = (texture2D(t3, vWP.zy * sc.w).rgb * bw.x + texture2D(t3, vWP.xz * sc.w).rgb * bw.y + texture2D(t3, vWP.xy * sc.w).rgb * bw.z) * c3;` :
      `vec3 s0 = c0; vec3 s1 = c1; vec3 s2 = c2; vec3 s3 = c3;`;
    sh.fragmentShader = 'uniform sampler2D t0, t1, t2, t3; uniform vec3 c0, c1, c2, c3; uniform vec4 sc;\nvarying vec4 vSplat;\nvarying vec3 vWP;\nvarying vec3 vWN;\n' + sh.fragmentShader.replace('#include <map_fragment>', `${tex}
      vec4 w = max(vSplat, 0.0);
      // ertz naturalak: altuera-nahasketa luminantziarekin
      float l0 = dot(s0, vec3(.33)), l1 = dot(s1, vec3(.33)), l2 = dot(s2, vec3(.33)), l3 = dot(s3, vec3(.33));
      vec4 hw = w * (vec4(1.0) + vec4(l0, l1 * 1.4, l2 * 1.6, l3 * 1.2) * 1.6);
      float mx = max(max(hw.x, hw.y), max(hw.z, hw.w)); hw = max(hw - (mx - 0.35), 0.0);
      hw /= max(hw.x + hw.y + hw.z + hw.w, 1e-4);
      diffuseColor.rgb *= s0 * hw.x + s1 * hw.y + s2 * hw.z + s3 * hw.w;`);
  };
  m.customProgramCacheKey = () => 'terrain' + useTex;
  return m;
}

// ------------------------------------------------------------ Mundua
export class World {
  constructor(scene, level, T, Q, physics) {
    this.scene = scene; this.L = level; this.T = T; this.Q = Q; this.phys = physics;
    this.group = new THREE.Group(); this.group.name = 'mundua'; scene.add(this.group);
    this.uniforms = { uTime: { value: 0 } };
    this.animated = []; this.chunks = []; this.glows = []; this.mats = {};
    for (const k of ['rock', 'moss', 'grass', 'dirt', 'block', 'thatch', 'wood', 'lava', 'cliff', 'basalt', 'paving']) if (T[k]) T[k].repeat.set(1, 1);
    this.build();
  }
  dispose() {
    this.scene.remove(this.group);
    this.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); });
    if (this.sky) this.scene.remove(this.sky); if (this.sun) { this.scene.remove(this.sun); this.scene.remove(this.sun.target); } if (this.hemi) this.scene.remove(this.hemi);
  }
  mat(name, opts = {}) {
    const key = name + JSON.stringify(opts); if (this.mats[key]) return this.mats[key];
    const T = this.T; const m = new THREE.MeshStandardMaterial({ color: opts.color ?? 0xffffff, roughness: opts.roughness ?? .9, metalness: 0, vertexColors: !!opts.vc, flatShading: !!opts.flat });
    if (T.enabled && T[name] && name !== 'none') m.map = T[name];
    if (opts.emissive) { m.emissive = new THREE.Color(opts.emissive); m.emissiveIntensity = opts.ei ?? 1; if (opts.emap && T.enabled && T[name]) m.emissiveMap = T[name]; }
    if (opts.transparent) { m.transparent = true; m.opacity = opts.opacity ?? 1; m.depthWrite = !!opts.depthWrite; }
    if (opts.side) m.side = opts.side;
    this.mats[key] = m; return m;
  }
  add(o, shadow = true, recv = true) { o.castShadow = shadow; o.receiveShadow = recv; this.group.add(o); return o; }
  box(x0, y0, z0, x1, y1, z1, tag = 'static') { return this.phys.addBox({ x: Math.min(x0, x1), y: Math.min(y0, y1), z: Math.min(z0, z1) }, { x: Math.max(x0, x1), y: Math.max(y0, y1), z: Math.max(z0, z1) }, tag); }
  ground(x, z) { return this.hf.at(x, z); }

  build() {
    const L = this.L, Q = this.Q;
    // lur-eremua
    const b = L.bounds; this.hf = new Heightfield(b.x0, b.z0, b.x1, b.z1, L.step).fill(L.height);
    this.phys.groundAt = (x, z) => this.hf.at(x, z);
    this.lights(); this.skyAndBackdrop(); this.terrain(); this.liquids();
    this.vegetation(); this.rocks();
    if (L.id === 'L1') this.buildL1(); else this.buildL2();
  }

  lights() {
    const e = this.L.env;
    this.hemi = new THREE.HemisphereLight(e.hemiSky, e.hemiGround, e.hemiI); this.scene.add(this.hemi);
    const s = new THREE.DirectionalLight(e.sunColor, e.sunI); this.sunDir = new V3(...e.sun).normalize();
    s.castShadow = this.Q.shadows > 0;
    if (s.castShadow) { s.shadow.mapSize.set(this.Q.shadows, this.Q.shadows); const c = s.shadow.camera; c.left = -26; c.right = 26; c.top = 26; c.bottom = -26; c.near = 1; c.far = 140; s.shadow.bias = -.0006; s.shadow.normalBias = .035; s.shadow.radius = 3; }
    this.sun = s; this.scene.add(s); this.scene.add(s.target);
    this.scene.fog = new THREE.Fog(e.fog, e.fogNear, e.fogFar);
  }
  followSun(p) { // itzal-kamera jokalariaren inguruan, texel-era lotuta (dardararik ez)
    const s = this.sun; const snap = 52 / (this.Q.shadows || 1024);
    const tx = Math.round(p.x / snap) * snap, tz = Math.round(p.z / snap) * snap;
    s.target.position.set(tx, p.y, tz); s.position.set(tx + this.sunDir.x * 60, p.y + this.sunDir.y * 60, tz + this.sunDir.z * 60);
  }

  skyAndBackdrop() {
    const e = this.L.env;
    const geo = new THREE.SphereGeometry(900, 32, 16);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(e.sky[0]) }, mid: { value: new THREE.Color(e.sky[1]) }, bot: { value: new THREE.Color(e.sky[2]) }, sun: { value: this.sunDir.clone() } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
      fragmentShader: `varying vec3 vP; uniform vec3 top, mid, bot, sun;
        void main(){ float h = clamp(vP.y, -0.2, 1.0); vec3 c = h < 0.12 ? mix(bot, mid, smoothstep(-0.2, 0.12, h)) : mix(mid, top, smoothstep(0.12, 0.85, h));
        float s = max(dot(vP, sun), 0.0); c += vec3(1.0, 0.86, 0.62) * (pow(s, 220.0) * 1.6 + pow(s, 9.0) * 0.22); gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        }`
    });
    this.sky = new THREE.Mesh(geo, m); this.sky.frustumCulled = false; this.sky.renderOrder = -10; this.scene.add(this.sky);
    // panoramika zilindrikoa (fal irudia) edo mendi-siluetak (prozedurala)
    const R = 420, H = 150;
    const cyl = new THREE.CylinderGeometry(R, R, H, 64, 1, true);
    const fogC = new THREE.Color(e.fog), skyC = new THREE.Color(e.sky[1]);
    const bm = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, transparent: true, fog: false,
      uniforms: { map: { value: this.proceduralBackdrop() }, fogC: { value: fogC }, skyC: { value: skyC }, hasMap: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform sampler2D map; uniform vec3 fogC, skyC; uniform float hasMap; varying vec2 vUv;
        void main(){ vec4 t = texture2D(map, vec2(vUv.x * 2.0, vUv.y)); vec3 c = t.rgb;
          float a = hasMap > .5 ? 1.0 - smoothstep(.72, .98, vUv.y) : t.a;
          c = mix(c, fogC, (1.0 - smoothstep(.0, .3, vUv.y)) * .75);
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
        }`
    });
    this.backdrop = new THREE.Mesh(cyl, bm); this.backdrop.position.y = H / 2 - 40; this.backdrop.renderOrder = -9; this.backdrop.frustumCulled = false;
    this.group.add(this.backdrop);
    if (this.T.enabled && e.backdrop) {
      const img = new Image(); img.onload = () => { const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; bm.uniforms.map.value = t; bm.uniforms.hasMap.value = 1; }; img.src = asset('./assets/' + e.backdrop);
    }
    // hodeiak (1. maila) / errauts-partikulak (2. maila) fx.js-en
    if (this.L.id === 'L1') {
      const ct = this.cloudTex(); const cm = new THREE.SpriteMaterial({ map: ct, transparent: true, depthWrite: false, fog: false, opacity: .9 });
      const r = rng(77); for (let i = 0; i < 14; i++) { const s = new THREE.Sprite(cm); const a = r() * Math.PI * 2, d = 260 + r() * 120; s.position.set(Math.cos(a) * d, 70 + r() * 60, Math.sin(a) * d - 60); const k = 70 + r() * 70; s.scale.set(k * 2.2, k, 1); s.renderOrder = -8; this.group.add(s); }
    }
  }
  cloudTex() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
    const r = rng(5); for (let i = 0; i < 22; i++) { const x = 40 + r() * 176, y = 60 + (r() - .5) * 30, rad = 18 + r() * 30; const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  proceduralBackdrop() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d');
    const lava = this.L.id === 'L2';
    const layers = lava ? [['#5a3a32', .55, 3], ['#43302a', .42, 5], ['#2e2420', .3, 8]] : [['#9fb7c4', .62, 3], ['#7f9f8e', .5, 5], ['#5f8352', .36, 9]];
    for (const [col, hgt, f] of layers) {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, 256);
      for (let x = 0; x <= 1024; x += 4) { const u = x / 1024; const n = fbm2(Math.cos(u * Math.PI * 2) * f, Math.sin(u * Math.PI * 2) * f, f * 13, 5); g.lineTo(x, 256 - (hgt * 256 * (.55 + n * .9))); }
      g.lineTo(1024, 256); g.fill();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
  }

  terrain() {
    const L = this.L, hf = this.hf, nx = hf.nx, nz = hf.nz, T = this.T;
    const pos = new Float32Array(nx * nz * 3), spl = new Float32Array(nx * nz * 4), col = new Float32Array(nx * nz * 3);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = hf.x0 + i * hf.step, z = hf.z0 + j * hf.step, h = hf.h[k];
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      const s = L.splat(x, z, h, hf.slopeAt(x, z)); spl.set(s, k * 4);
      const v = .86 + fbm2(x * .045, z * .045, 21) * .3; const ao = h < -6 ? .5 : 1; col[k * 3] = v * ao; col[k * 3 + 1] = v * ao; col[k * 3 + 2] = v * ao;
    }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6); let o = 0;
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      // diagonala b–c (bat dator Heightfield.at-ekin)
      idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('splat', new THREE.BufferAttribute(spl, 4)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    const lava = L.id === 'L2';
    const layers = lava ? [T.moss, T.basalt, T.paving, T.basalt] : [T.grass, T.dirt, T.paving, T.cliff];
    const tints = lava ? [0x7d8a4a, 0xb0a49a, 0xb9ab9c, 0x8d7f78] : [0xe6edd2, 0xffffff, 0xf2ece2, 0xe8e2d8];
    const m = terrainMaterial(T, this.Q, layers, T.enabled ? tints : (lava ? [0x5d6a35, 0x4a403a, 0x9a8b7a, 0x3e3632] : [0x8bb04d, 0xb8925f, 0xb5a690, 0x8c8478]));
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'lurra'; this.group.add(mesh); this.terrainMesh = mesh;
  }

  liquids() {
    const L = this.L, T = this.T;
    for (const w of L.water || []) {
      const g = new THREE.PlaneGeometry(w.x1 - w.x0, w.z1 - w.z0, 1, 1); g.rotateX(-Math.PI / 2);
      const m = new THREE.MeshStandardMaterial({ color: 0x3f8fa8, roughness: .12, metalness: .1, transparent: true, opacity: .82, depthWrite: false });
      if (T.enabled && T.water) { m.normalMap = T.water.clone(); m.normalMap.repeat.set((w.x1 - w.x0) / 6, (w.z1 - w.z0) / 6); m.normalMap.wrapS = m.normalMap.wrapT = THREE.RepeatWrapping; m.normalScale.set(.6, .6); }
      const mesh = new THREE.Mesh(g, m); mesh.position.set((w.x0 + w.x1) / 2, w.y, (w.z0 + w.z1) / 2); mesh.receiveShadow = true; mesh.renderOrder = 2; this.group.add(mesh);
      this.animated.push(dt => { if (m.normalMap) { m.normalMap.offset.x += dt * .03; m.normalMap.offset.y += dt * .05; } });
      // ertzeko apar-zerrenda
      const foamM = new THREE.MeshBasicMaterial({ color: 0xeaf6f6, transparent: true, opacity: .35, depthWrite: false });
      for (const zz of [w.z0 + 1.6, w.z1 - 1.6]) { const fg = new THREE.PlaneGeometry(w.x1 - w.x0, .5); fg.rotateX(-Math.PI / 2); const f = new THREE.Mesh(fg, foamM); f.position.set((w.x0 + w.x1) / 2, w.y + .02, zz); f.renderOrder = 3; this.group.add(f); }
    }
    for (const lv of L.lava || []) {
      const g = new THREE.PlaneGeometry(lv.x1 - lv.x0, lv.z1 - lv.z0, 1, 1); g.rotateX(-Math.PI / 2);
      const tex = T.enabled ? T.lava : null;
      const m = new THREE.ShaderMaterial({
        fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: tex }, uTime: { value: 0 }, hasMap: { value: tex ? 1 : 0 } }]),
        vertexShader: `varying vec2 vW; #include <fog_pars_vertex>
          void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vW = wp.xz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition; #include <fog_vertex> }`.replace(/#include <fog_pars_vertex>/, '\n#include <fog_pars_vertex>\n').replace(/#include <fog_vertex>/, '\n#include <fog_vertex>\n'),
        fragmentShader: `uniform sampler2D map; uniform float uTime, hasMap; varying vec2 vW;
          #include <fog_pars_fragment>
          void main(){ vec3 a = hasMap > .5 ? texture2D(map, vW * .08 + vec2(uTime * .012, uTime * .02)).rgb : vec3(1.0,.45,.1);
            vec3 b = hasMap > .5 ? texture2D(map, vW * .045 - vec2(uTime * .008, -uTime * .006)).rgb : vec3(.9,.3,.05);
            vec3 c = mix(a, b, .45) * (1.15 + .18 * sin(uTime * 1.3 + vW.x * .3 + vW.y * .2));
            c = max(c, vec3(.22, .05, .02));
            gl_FragColor = vec4(c * vec3(1.35, 1.0, .85), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            #include <fog_fragment>
          }`
      });
      const mesh = new THREE.Mesh(g, m); mesh.position.set((lv.x0 + lv.x1) / 2, lv.y, (lv.z0 + lv.z1) / 2); this.group.add(mesh);
      this.lavaMat = m; this.animated.push((dt, t) => { m.uniforms.uTime.value = t; });
    }
  }

  // landaredia: belarra (txatalka instantziatua), loreak, zuhaitzak, sastrakak
  vegetation() {
    const L = this.L, Q = this.Q, hf = this.hf; const r = rng(L.num * 101);
    if (L.id === 'L2') return this.vegetationL2();
    const grassM = windify(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), this.uniforms, .1);
    const flowerM = windify(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), this.uniforms, .06);
    const clumps = [grassClumpGeo(1), grassClumpGeo(2), grassClumpGeo(3)];
    const daisy = flowerGeo(0xffffff, 0xf3c623), butter = flowerGeo(0xf7d23a, 0xe0a81a), heath = flowerGeo(0xc48ad8, 0xf3e3a0);
    const CH = 24; const b = L.bounds;
    const dummy = new THREE.Object3D(); const col = new THREE.Color();
    const nGrass = Q.grass, nFlower = Q.flowers;
    const cells = new Map();
    const want = (x, z) => { const h = hf.at(x, z); if (h < -1.2) return null; const sl = hf.slopeAt(x, z); if (sl > .45) return null; const s = L.splat(x, z, h, sl); if (s[0] < .55) return null; const p = polyDist(L.path, x, z); if (p.d > 40) return null; return { h, s, p }; };
    const addTo = (key, kind, m4, c) => { let e = cells.get(key); if (!e) { e = { g: [[], [], []], f: [[], [], []] }; cells.set(key, e); } e[kind[0]][kind[1]].push([m4, c]); };
    let placed = 0, tries = 0;
    while (placed < nGrass && tries < nGrass * 6) {
      tries++; const x = b.x0 + r() * (b.x1 - b.x0), z = b.z0 + r() * (b.z1 - b.z0); const w = want(x, z); if (!w) continue;
      if (w.p.d < 1.6 && r() < .9) continue; // bidea garbi
      if (w.p.d > 14 && r() < .55) continue; // urrunean dentsitate txikiagoa
      const s = .8 + r() * .7; dummy.position.set(x, w.h - .02, z); dummy.rotation.set(0, r() * 6.28, 0); dummy.scale.set(s, s * (.8 + r() * .5), s); dummy.updateMatrix();
      col.setHSL(.22 + (r() - .5) * .05, .45 + r() * .15, .42 + r() * .12);
      addTo(`${Math.floor(x / CH)},${Math.floor(z / CH)}`, ['g', Math.floor(r() * 3)], dummy.matrix.clone(), col.clone()); placed++;
    }
    placed = 0; tries = 0;
    while (placed < nFlower && tries < nFlower * 10) {
      tries++; const cx = b.x0 + r() * (b.x1 - b.x0), cz = b.z0 + r() * (b.z1 - b.z0); const w = want(cx, cz); if (!w || w.p.d < 1.8) continue;
      const kind = r() < .72 ? 0 : r() < .7 ? 1 : 2; const n = 3 + Math.floor(r() * 7);
      for (let i = 0; i < n && placed < nFlower; i++) {
        const x = cx + (r() - .5) * 2.4, z = cz + (r() - .5) * 2.4; const ww = want(x, z); if (!ww || ww.p.d < 1.5) continue;
        const s = .9 + r() * .6; dummy.position.set(x, ww.h, z); dummy.rotation.set((r() - .5) * .3, r() * 6.28, (r() - .5) * .3); dummy.scale.set(s, s, s); dummy.updateMatrix();
        addTo(`${Math.floor(x / CH)},${Math.floor(z / CH)}`, ['f', kind], dummy.matrix.clone(), col.setRGB(1, 1, 1).clone()); placed++;
      }
    }
    for (const [key, e] of cells) {
      const [cx, cz] = key.split(',').map(Number); const center = new V3(cx * CH + CH / 2, 0, cz * CH + CH / 2);
      const meshes = [];
      e.g.forEach((list, i) => { if (!list.length) return; const im = new THREE.InstancedMesh(clumps[i], grassM, list.length); list.forEach(([m4, c], k) => { im.setMatrixAt(k, m4); im.setColorAt(k, c); }); im.receiveShadow = true; im.computeBoundingSphere(); meshes.push(im); });
      e.f.forEach((list, i) => { if (!list.length) return; const im = new THREE.InstancedMesh([daisy, butter, heath][i], flowerM, list.length); list.forEach(([m4], k) => im.setMatrixAt(k, m4)); im.computeBoundingSphere(); meshes.push(im); });
      for (const m of meshes) { m.castShadow = false; this.group.add(m); }
      this.chunks.push({ center, meshes });
    }
    // zuhaitzak (3 aldaera, instantziatuak) eta sastrakak
    const variants = [treeGeos(11), treeGeos(23), treeGeos(37, 1.25)];
    const barkM = this.mat('wood', { vc: true, color: 0xb59a80 }), leafM = this.mat('moss', { vc: true, color: 0xffffff });
    const trees = [[], [], []];
    const tryTree = (x, z, v, s) => { const h = hf.at(x, z); if (h < -1 || hf.slopeAt(x, z) > .6) return false; trees[v].push([x, h - .1, z, r() * 6.28, s]); return true; };
    // hasierako zuhaitz handia (esnatzea)
    tryTree(-5.5, 23, 2, 1.25);
    let nt = 0, tt = 0;
    while (nt < Q.trees && tt < Q.trees * 30) {
      tt++; const x = b.x0 + 4 + r() * (b.x1 - b.x0 - 8), z = b.z0 + 4 + r() * (b.z1 - b.z0 - 8);
      const p = polyDist(L.path, x, z); if (p.d < 7.5 || p.d > 38) continue;
      if (Math.hypot(x - L.props.castro.x, z - L.props.castro.z) < L.props.castro.r + 3) continue;
      if (z < L.props.cliffZ - 1 && Math.hypot(x, z + 165) < 13) continue;
      if (Math.abs(z - L.props.stream.z) < L.props.stream.hw + 2) continue;
      if (tryTree(x, z, Math.floor(r() * 3), .8 + r() * .5)) nt++;
    }
    trees.forEach((list, v) => {
      if (!list.length) return;
      const ti = new THREE.InstancedMesh(variants[v].trunk, barkM, list.length), li = new THREE.InstancedMesh(variants[v].leaves, leafM, list.length);
      list.forEach(([x, y, z, ry, s], k) => { dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(s, s, s); dummy.updateMatrix(); ti.setMatrixAt(k, dummy.matrix); li.setMatrixAt(k, dummy.matrix); this.box(x - .35 * s, y, z - .35 * s, x + .35 * s, y + 3 * s, z + .35 * s, 'tree'); });
      ti.castShadow = li.castShadow = true; ti.receiveShadow = li.receiveShadow = true; ti.computeBoundingSphere(); li.computeBoundingSphere(); this.group.add(ti, li);
    });
    this.treeList = trees.flat();
    // sastrakak: hosto-multzo txikiak bidearen ertzetan
    const bushG = (() => { const parts = []; for (let i = 0; i < 4; i++) { const g = new THREE.IcosahedronGeometry(.55, 1); const gg = place(g, (i % 2 - .5) * .6, .35 + (i > 1 ? .25 : 0), (i < 2 ? -.2 : .25), i, 1, .8, 1); colorize(gg, (x, y, z, ny) => { const l = .6 + y * .5 + ny * .1; return [.5 * l, .78 * l, .32 * l]; }); parts.push(gg); } return merge(parts); })();
    const bushes = []; let nb = 0; tt = 0;
    while (nb < Q.trees * 1.4 && tt < 4000) { tt++; const x = b.x0 + r() * (b.x1 - b.x0), z = b.z0 + r() * (b.z1 - b.z0); const p = polyDist(L.path, x, z); if (p.d < 3.2 || p.d > 22) continue; const h = hf.at(x, z); if (h < -1 || hf.slopeAt(x, z) > .5) continue; if (Math.hypot(x - L.props.castro.x, z - L.props.castro.z) < L.props.castro.r - 1 && Math.hypot(x - L.props.castro.x, z - L.props.castro.z) > 12.5 === false) continue; bushes.push([x, h, z]); nb++; }
    if (bushes.length) { const bi = new THREE.InstancedMesh(bushG, leafM, bushes.length); bushes.forEach(([x, y, z], k) => { const s = .7 + r() * .8; dummy.position.set(x, y - .05, z); dummy.rotation.set(0, r() * 6.28, 0); dummy.scale.set(s, s * (.8 + r() * .4), s); dummy.updateMatrix(); bi.setMatrixAt(k, dummy.matrix); }); bi.castShadow = true; bi.receiveShadow = true; bi.computeBoundingSphere(); this.group.add(bi); }
  }
  vegetationL2() {
    // basalto-zutabe sortak eta ke-zuloak arroilan
    const L = this.L, hf = this.hf, r = rng(202), dummy = new THREE.Object3D();
    const col = new THREE.CylinderGeometry(.55, .6, 1, 6); col.translate(0, .5, 0);
    const m = this.mat('basalt', { color: 0x8d8580, flat: true });
    const list = [];
    for (let i = 0; i < 260; i++) { const x = (r() - .5) * 78, z = L.bounds.z0 + r() * (L.bounds.z1 - L.bounds.z0); const p = polyDist(L.path, x, z); if (p.d < 9 || Math.abs(x) < 10 && z < -108 && z > -162) continue; const h = hf.at(x, z); if (h < -2.5 && r() < .7) continue; const H = 1.5 + r() * (Math.abs(x) > 15 ? 12 : 5); list.push([x, Math.max(h, -2.2) - .3, z, H, .7 + r() * 1.1]); }
    const im = new THREE.InstancedMesh(col, m, list.length); list.forEach(([x, y, z, H, s], k) => { dummy.position.set(x, y, z); dummy.rotation.set(0, r() * 6, 0); dummy.scale.set(s, H, s); dummy.updateMatrix(); im.setMatrixAt(k, dummy.matrix); });
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); this.group.add(im);
    // goroldio eta belar ilun gutxi: kontrastea
    const grassM = windify(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), this.uniforms, .06);
    const g = grassClumpGeo(9); const gl = []; for (let i = 0; i < this.Q.grass * .15; i++) { const x = (r() - .5) * 30, z = L.bounds.z0 + r() * (L.bounds.z1 - L.bounds.z0); const h = hf.at(x, z); if (h < -.9 || hf.slopeAt(x, z) > .3) continue; const s = L.splat(x, z, h, 0); if (s[0] < .3) continue; gl.push([x, h, z]); }
    if (gl.length) { const gi = new THREE.InstancedMesh(g, grassM, gl.length); gl.forEach(([x, y, z], k) => { dummy.position.set(x, y, z); dummy.rotation.set(0, r() * 6, 0); dummy.scale.setScalar(.8 + r() * .5); dummy.updateMatrix(); gi.setMatrixAt(k, dummy.matrix); gi.setColorAt(k, new THREE.Color().setHSL(.2, .35, .32)); }); gi.computeBoundingSphere(); this.group.add(gi); }
  }

  rocks() {
    const L = this.L, hf = this.hf, r = rng(L.num * 7 + 3), dummy = new THREE.Object3D();
    const geos = [rockGeo(1, L.id === 'L1'), rockGeo(2, L.id === 'L1', .6), rockGeo(3, L.id === 'L1', .85)];
    const m = this.mat(L.id === 'L1' ? 'rock' : 'basalt', { vc: true, color: L.id === 'L1' ? 0xffffff : 0x9c8f88 });
    const lists = [[], [], []]; const b = L.bounds;
    for (let i = 0; i < this.Q.rocks; i++) {
      const x = b.x0 + r() * (b.x1 - b.x0), z = b.z0 + r() * (b.z1 - b.z0); const p = polyDist(L.path, x, z);
      if (p.d < 3.4 || p.d > 30) continue; const h = hf.at(x, z); if (h < (L.id === 'L1' ? -2.5 : -1.3)) continue;
      if (L.id === 'L1' && Math.hypot(x - L.props.castro.x, z - L.props.castro.z) < L.props.castro.r + 2) continue;
      if (L.id === 'L2' && Math.abs(x) < 10 && z < -108) continue;
      const s = p.d < 8 ? .4 + r() * .6 : .6 + r() * 1.5; lists[i % 3].push([x, h, z, s]);
    }
    lists.forEach((list, v) => { if (!list.length) return; const im = new THREE.InstancedMesh(geos[v], m, list.length); list.forEach(([x, y, z, s], k) => { dummy.position.set(x, y - .1 * s, z); dummy.rotation.set(0, r() * 6.28, 0); dummy.scale.set(s * (1 + r() * .4), s, s * (1 + r() * .3)); dummy.updateMatrix(); im.setMatrixAt(k, dummy.matrix); if (s > .7) this.box(x - .75 * s, y - .2, z - .75 * s, x + .75 * s, y + .62 * s, z + .75 * s, 'rock'); }); im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); this.group.add(im); });
  }

  // ---------------------------------------------------------- 1. mailako propak
  stoneMat() { return this.mat('block', { vc: true, color: 0xffffff }); }
  buildL1() {
    const L = this.L, P = L.props, hf = this.hf, r = rng(919); const ruins = [], woods = [], thatch = [], cliffs = [];
    const blockGeo = (w, h, d, x, y, z, ry = 0, seed = 1, tint = 1) => { const g = place(roughBox(w, h, d, seed, Math.min(w, h, d) * .12), x, y, z, ry); const c = .82 + rng(seed)() * .22; colorize(g, (px, py, pz, ny) => { const m = smoothstep(.6, .95, ny) * (noise2(px * 1.3, pz * 1.3, seed) > .45 ? 1 : 0); const k = c * tint; return [k * (1 - m * .35), k * (1 - m * .1), k * (1 - m * .5)]; }); return g; };
    // --- esnatzeko tokia: sustraiak zuhaitz handiaren azpian
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + .3; const g = new THREE.CylinderGeometry(.08, .2, 2.4, 5); g.translate(0, 1.2, 0); woods.push(tintGeo(place(g, -5.5 + Math.cos(a) * .8, hf.at(-5.5, 23) + .1, 23 + Math.sin(a) * .8, -a, 1, 1, 1, 1.2, 0), 0x9a8068)); }
    // --- errekaren ertzetako harkaitz-hormak eta ur-jauzia (ekialdean)
    const sz = P.stream.z, hw = P.stream.hw;
    for (let x = -40; x <= 40; x += 2.2) { if (Math.abs(x) < 2.2) continue; for (const side of [-1, 1]) { const z = sz + side * (hw + .3); const g = blockGeo(2.4, 2.4, 1.2, x + (r() - .5) * .4, -2.2 + r() * .3, z, (r() - .5) * .2, 100 + x * 7 + side, .9); cliffs.push(g); } }
    // ur-jauzia (dekorazioa)
    this.waterfall(26, sz - hw - 1.5, 9);
    // --- zubi altxagarria: egurrezko taulak (mekanismoa: stones.js-k biratzen du)
    const db = L.drawbridge; const dbg = new THREE.Group(); const planks = [];
    const len = db.z1 - db.z0; for (let i = 0; i < Math.round(len / .42); i++) { const g = place(roughBox(db.w, .16, .38, 300 + i, .03), 0, 0, (i * .42 + .21)); colorize(g, () => { const k = .8 + rng(i + 5)() * .3; return [k, k * .92, k * .85]; }); planks.push(g); }
    for (const sx of [-1, 1]) { const g = place(roughBox(.22, .3, len, 330 + sx, .03), sx * (db.w / 2 - .1), .1, len / 2); planks.push(tintGeo(g, 0x9a8a78)); }
    const dbMesh = new THREE.Mesh(merge(planks), this.mat('wood', { vc: true })); dbMesh.castShadow = dbMesh.receiveShadow = true; dbg.add(dbMesh);
    dbg.position.set(db.x, db.y, db.z0); // biraketa-ardatza ipar-ertzean (z0); altxatuta: bertikala
    this.group.add(dbg); this.drawbridge = { group: dbg, def: db };
    // zubiaren zutoinak
    for (const sx of [-1.7, 1.7]) for (const zz of [db.z0 - .3, db.z1 + .3]) { const g = new THREE.CylinderGeometry(.16, .2, 2.2, 6); woods.push(tintGeo(place(g, sx, hf.at(sx, zz) + .9, zz), 0x8a7058)); this.box(sx - .2, hf.at(sx, zz) - .5, zz - .2, sx + .2, hf.at(sx, zz) + 2, zz + .2, 'post'); }
    // --- amildegia: harkaitz-ertzak eta zubi zaharraren hondarrak
    const rv = P.ravine;
    for (let x = -34; x <= 34; x += 1.9) { for (const [z, s] of [[rv.z1, 1], [rv.z0, -1]]) { const g = blockGeo(2.1, 9 + r() * 4, 1.4, x + (r() - .5) * .3, -5 - r(), z + s * .65, (r() - .5) * .1, 700 + Math.round(x * 10) + s, .78); cliffs.push(g); } }
    for (const [x, z] of [[-1.6, rv.z1 + .9], [2.6, rv.z1 + .9], [-1.6, rv.z0 - .9], [2.6, rv.z0 - .9]]) { const h = hf.at(x, z); ruins.push(blockGeo(.9, 1.3, .9, x, h + .55, z, .1, 800 + x * 3 + z, .95)); ruins.push(blockGeo(.8, .5, .8, x + .1, h + 1.4, z, .5, 810 + x * 3 + z, .9)); this.box(x - .45, h - .2, z - .45, x + .45, h + 1.65, z + .45, 'ruin'); }
    // lainoa hutsunean
    const mist = new THREE.Mesh(new THREE.PlaneGeometry(90, 3.2), new THREE.MeshBasicMaterial({ color: 0xe6eef0, transparent: true, opacity: .55, depthWrite: false })); mist.rotation.x = -Math.PI / 2; mist.position.set(0, -14, (rv.z0 + rv.z1) / 2); this.group.add(mist);
    // --- kastroa: palisada, ateak, etxolak, sua
    const C = P.castro; const logG = (() => { const a = new THREE.CylinderGeometry(.17, .19, 3.1, 6); a.translate(0, 1.55, 0); const c = new THREE.ConeGeometry(.18, .45, 6); c.translate(0, 3.32, 0); return merge([tintGeo(a, 0xffffff), tintGeo(c, 0xd8c8b0)]); })();
    const logs = []; const gates = [Math.PI / 2, -Math.PI / 2];
    for (let a = 0; a < Math.PI * 2; a += .36 / C.r) {
      const x = C.x + Math.cos(a) * C.r, z = C.z + Math.sin(a) * C.r;
      if (gates.some(g => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) < 2.6 / C.r)) continue;
      logs.push([x, hf.at(x, z) - .25, z, .85 + r() * .3]);
    }
    const dummy = new THREE.Object3D(); const li = new THREE.InstancedMesh(logG, this.mat('wood', { vc: true, color: 0xc0a080 }), logs.length);
    logs.forEach(([x, y, z, s], k) => { dummy.position.set(x, y, z); dummy.rotation.set((r() - .5) * .06, r() * 6, (r() - .5) * .06); dummy.scale.set(1, s, 1); dummy.updateMatrix(); li.setMatrixAt(k, dummy.matrix); });
    li.castShadow = li.receiveShadow = true; li.computeBoundingSphere(); this.group.add(li);
    // palisadaren talka: 36 segmentu
    for (let i = 0; i < 48; i++) { const a0 = i / 48 * Math.PI * 2, a1 = (i + 1) / 48 * Math.PI * 2, am = (a0 + a1) / 2; if (gates.some(g => Math.abs(Math.atan2(Math.sin(am - g), Math.cos(am - g))) < 2.4 / C.r)) continue; const x0 = C.x + Math.cos(a0) * C.r, z0 = C.z + Math.sin(a0) * C.r, x1 = C.x + Math.cos(a1) * C.r, z1 = C.z + Math.sin(a1) * C.r; this.box(Math.min(x0, x1) - .2, 0, Math.min(z0, z1) - .2, Math.max(x0, x1) + .2, 7, Math.max(z0, z1) + .2, 'palisade'); }
    // hegoaldeko atea: egurrezko ate-zutoinak + zubi-goikoa
    const gz = C.z + C.r; for (const sx of [-2.6, 2.6]) { const g = new THREE.CylinderGeometry(.3, .34, 4.6, 7); woods.push(tintGeo(place(g, sx, hf.at(sx, gz) + 2.1, gz), 0xa58a70)); this.box(sx - .35, 0, gz - .35, sx + .35, 8, gz + .35, 'gate'); }
    woods.push(tintGeo(place(roughBox(6.2, .4, .5, 41, .05), 0, hf.at(0, gz) + 4.1, gz), 0x9a8068));
    // iparraldeko atea: hondakin-arkua (bideoko atea bezala)
    const nz = C.z - C.r; const ah = hf.at(0, nz);
    for (const sx of [-1, 1]) { let y = ah; for (let k = 0; k < 6; k++) { const w = 1.5 - k * .05, h = .62; ruins.push(blockGeo(w, h, 1.5, sx * (2.35 + w / 2) + (r() - .5) * .08, y + h / 2, nz + (r() - .5) * .1, (r() - .5) * .08, 900 + k + sx * 20)); y += h; } this.box(sx * 2.35, ah - .5, nz - .8, sx * 4.0, ah + 3.8, nz + .8, 'ruin'); for (let k = 0; k < 4; k++) ruins.push(blockGeo(1.1, .55, 1.4, sx * (4.1 + k * .9), ah + .27 + Math.max(0, 2.8 - k * .9), nz, 0, 950 + k + sx * 30, .92)); }
    ruins.push(blockGeo(6.4, .7, 1.6, 0, ah + 4.05, nz, 0, 990));
    // etxolak
    const huts = [[-13, -100], [13.5, -101], [-15, -113], [15, -114], [-8, -125.5], [9, -125]];
    for (const [hx, hz] of huts) this.hut(hx, hf.at(hx, hz), hz, ruins, thatch, woods, r);
    // horma hautsia (2. talla): talka eta ertza
    { const wx = -10, wz = -124, h0 = hf.at(wx, wz); for (let k = 0; k < 3; k++) for (let i = 0; i < 4; i++) ruins.push(blockGeo(1, .62, 1.1, wx - 1.5 + i, h0 + .31 + k * .63, wz + 1.6, (r() - .5) * .05, 1000 + k * 10 + i)); this.box(wx - 2, h0 - .3, wz + 1.05, wx + 2, h0 + 1.9, wz + 2.15, 'ruin'); ruins.push(blockGeo(1.6, .3, 1.4, wx, h0 + 1.75, wz + 1.6, 0, 1050)); }
    // erdiko sua
    this.firePit(C.x, hf.at(C.x, C.z), C.z, ruins, woods);
    // arenako zutabeak (Hagin Zaharra hauen aurka talka egiten du)
    for (const [px, pz] of [[-6.5, -104], [6.5, -104], [-6.5, -116.5], [6.5, -116.5]]) { const h0 = hf.at(px, pz); let y = h0; const hh = 2.4 + r() * 1.2; let k = 0; while (y < h0 + hh) { ruins.push(blockGeo(1.25, .6, 1.25, px, y + .3, pz, (r() - .5) * .2, 1100 + k + px * 13)); y += .6; k++; } this.box(px - .65, h0 - .3, pz - .65, px + .65, y, pz + .65, 'pillar'); }
    // --- santutegia: harkaitz-horma, eskailera hautsia, kromleka eta trikuharri-atea
    const cz = P.cliffZ, top = P.top;
    for (let x = -24; x <= 24; x += 1.6) { const g = blockGeo(1.8, top - 3.6 + r() * .6, 1.3, x + (r() - .5) * .3, 3.7 + (top - 3.6) / 2, cz - .45, (r() - .5) * .1, 1200 + Math.round(x * 10), .85); cliffs.push(g); }
    this.box(-26, 3.5, cz - 1.0, 26, top, cz + .05, 'cliff');
    for (const [x, z, s] of [[2.3, -149.4, .9], [-1.6, -148.8, .7], [2.8, -147.6, .6], [-2.6, -150.5, .8]]) { const h0 = hf.at(x, z); ruins.push(blockGeo(1 * s, .5 * s, 1 * s, x, h0 + .25 * s, z, r() * 2, 1300 + x * 10, .9)); }
    const CR = { x: 0, z: -165, r: 8.5 };
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2 + .2; if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < .3) continue; const x = CR.x + Math.cos(a) * CR.r, z = CR.z + Math.sin(a) * CR.r, h0 = hf.at(x, z); const hh = 1.5 + r() * .7; ruins.push(blockGeo(.9, hh, .55, x, h0 + hh / 2 - .1, z, -a + Math.PI / 2, 1400 + i, .95)); this.box(x - .45, h0 - .3, z - .45, x + .45, h0 + hh, z + .45, 'menhir'); }
    { const dz = -176, h0 = hf.at(0, dz); for (const sx of [-1.6, 1.6]) { ruins.push(blockGeo(1.1, 2.7, 1.3, sx, h0 + 1.3, dz, 0, 1500 + sx)); this.box(sx - .55, h0 - .3, dz - .65, sx + .55, h0 + 2.7, dz + .65, 'dolmen'); } ruins.push(blockGeo(4.6, .7, 2.2, 0, h0 + 2.95, dz, .03, 1510)); this.portal = { x: 0, y: h0, z: dz }; }
    // harkaitz ahularen atzeko gordelekua (3. talla)
    { const fx = 13, fz = -148.6, h0 = hf.at(fx, fz); for (const [x0, z0, w, d] of [[fx - 1.9, fz, .8, 3], [fx + 1.9, fz, .8, 3], [fx, fz - 1.4, 4.6, .8]]) { cliffs.push(blockGeo(w, 3, d, x0, h0 + 1.4, z0, 0, 1600 + x0, .8)); this.box(x0 - w / 2, h0 - .5, z0 - d / 2, x0 + w / 2, h0 + 3, z0 + d / 2, 'rock'); } cliffs.push(blockGeo(4.6, .9, 3.6, fx, h0 + 3.3, fz - .2, 0, 1650, .75)); }
    // hasierako hondakinak eta bide-ertzeko menhirrak (giroa)
    for (const [x, z, k] of [[-8, -6, 3], [9, 2, 2], [-7, -50, 4], [8.5, -55, 3], [-12, -88, 3], [12, -132, 2], [-9, 6, 2]]) { const h0 = hf.at(x, z); for (let i = 0; i < k; i++) ruins.push(blockGeo(1 + r() * .3, .55, .9, x + (i % 2) * 1.05, h0 + .27 + Math.floor(i / 2) * .56, z + (r() - .5) * .2, (r() - .5) * .3, 1700 + x * 11 + i)); this.box(x - .55, h0 - .3, z - .5, x + .55 + (k > 1 ? 1.05 : 0), h0 + Math.ceil(k / 2) * .56, z + .5, 'ruin'); }
    // bateratu
    const sm = this.stoneMat();
    if (ruins.length) this.add(new THREE.Mesh(merge(ruins), sm));
    if (cliffs.length) this.add(new THREE.Mesh(merge(cliffs), this.mat('cliff', { vc: true, color: 0xd8d0c4 })), true, true);
    if (woods.length) this.add(new THREE.Mesh(merge(woods), this.mat('wood', { vc: true })));
    if (thatch.length) this.add(new THREE.Mesh(merge(thatch), this.mat('thatch', { vc: true })));
  }
  hut(x, y, z, ruins, thatch, woods, r) {
    const R = 2.7, H = 1.75;
    const wall = new THREE.CylinderGeometry(R, R * 1.04, H, 22, 3, true); const p = wall.attributes.position, uv = wall.attributes.uv;
    for (let i = 0; i < p.count; i++) { const n = noise2(p.getX(i) * 2, p.getY(i) * 3 + p.getZ(i) * 2, 3) * .08; p.setX(i, p.getX(i) * (1 + n)); p.setZ(i, p.getZ(i) * (1 + n)); uv.setXY(i, uv.getX(i) * 7, uv.getY(i) * 1.6); }
    wall.computeVertexNormals(); ruins.push(tintGeo(place(wall, x, y + H / 2 - .05, z), 0xf0e8dc));
    const roof = new THREE.ConeGeometry(R * 1.3, 2.7, 22, 4, false); const rp = roof.attributes.position, ru = roof.attributes.uv;
    for (let i = 0; i < rp.count; i++) { const n = noise2(rp.getX(i) * 1.5, rp.getZ(i) * 1.5 + rp.getY(i), 9) * .14; rp.setX(i, rp.getX(i) * (1 + n)); rp.setZ(i, rp.getZ(i) * (1 + n)); ru.setXY(i, ru.getX(i) * 6, ru.getY(i) * 2.2); }
    roof.computeVertexNormals(); thatch.push(colorize(place(roof, x, y + H + 1.25, z, r() * 6), (px, py) => { const k = .82 + (py - y - H) * .06; return [k, k * .96, k * .9]; }));
    // atea (ilun) bidearen alderantz
    const a = Math.atan2(-x, -(z + 110)); const dx = Math.sin(a), dz = Math.cos(a);
    woods.push(tintGeo(place(new THREE.BoxGeometry(1.1, 1.45, .2), x + dx * (R - .02), y + .72, z + dz * (R - .02), a), 0x3a2a1e));
    // talka: gurutzea (zirkulua hurbiltzeko)
    this.box(x - R, y - .3, z - R * .62, x + R, y + H + 1.5, z + R * .62, 'hut'); this.box(x - R * .62, y - .3, z - R, x + R * .62, y + H + 1.5, z + R, 'hut');
  }
  firePit(x, y, z, ruins, woods) {
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; ruins.push(place(roughBox(.38, .26, .3, 2000 + i, .06), x + Math.cos(a) * .85, y + .1, z + Math.sin(a) * .85, -a)); }
    for (let i = 0; i < 4; i++) { const g = new THREE.CylinderGeometry(.07, .09, 1.1, 5); woods.push(tintGeo(place(g, x, y + .2, z, i * .8, 1, 1, 1, 1.35, 0), 0x5a4030)); }
    this.fire = { x, y: y + .3, z };
  }
  waterfall(x, z, h) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d'); const rr = rng(4);
    g.fillStyle = '#8fd0e0'; g.fillRect(0, 0, 64, 256); for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,255,255,${.25 + rr() * .5})`; g.fillRect(rr() * 64, rr() * 256, 2 + rr() * 5, 20 + rr() * 60); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: .85, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.5, h, 1, 4), m); mesh.position.set(x, -1.6 + h / 2, z); this.group.add(mesh);
    this.animated.push(dt => { t.offset.y += dt * 1.4; });
    this.waterfallPos = new V3(x, -1.6, z + .5);
  }

  // ---------------------------------------------------------- 2. mailako propak
  buildL2() {
    const L = this.L, hf = this.hf, r = rng(2024); const bas = [], glow = [];
    const blockGeo = (w, h, d, x, y, z, ry = 0, seed = 1, tint = .5) => { const g = place(roughBox(w, h, d, seed, Math.min(w, h, d) * .1), x, y, z, ry); colorize(g, (px, py, pz, ny) => { const k = tint * (.85 + noise2(px, py + pz, seed) * .3); return [k * 1.05, k * .95, k * .9]; }); return g; };
    // uharteen ertzak: basalto-blokeak
    for (const [x0, x1, z0, z1, y] of L.props.islands) {
      const per = 2 * (x1 - x0 + z1 - z0); const n = Math.floor(per / 1.4);
      for (let i = 0; i < n; i++) { const t = i / n * per; let x, z; if (t < x1 - x0) { x = x0 + t; z = z1; } else if (t < x1 - x0 + z1 - z0) { x = x1; z = z1 - (t - (x1 - x0)); } else if (t < 2 * (x1 - x0) + z1 - z0) { x = x1 - (t - (x1 - x0) - (z1 - z0)); z = z0; } else { x = x0; z = z0 + (t - 2 * (x1 - x0) - (z1 - z0)); }
        if (Math.abs(x) < 1.3 && (Math.abs(z - z0) < .1 || Math.abs(z - z1) < .1)) continue; bas.push(blockGeo(1.5, 1.9, 1.5, x + (r() - .5) * .3, y - 1.05, z + (r() - .5) * .3, r() * 2, 3000 + i + x0 * 7, .55)); }
    }
    // laba-jauziak arroilaren hormetan
    for (const [x, z] of [[-17, -20], [18, -48], [-18, -90], [17, -118], [-16, -140]]) this.lavafall(x, z, 14);
    // arenako zutabeak eta suontziak
    const A = L.props.arena;
    for (const [px, pz] of [[-8.5, -119], [8.5, -119], [-8.5, -135], [8.5, -135]]) { const h0 = hf.at(px, pz); let y = h0; let k = 0; while (y < h0 + 3) { bas.push(blockGeo(1.3, .62, 1.3, px, y + .31, pz, r() * .3, 3500 + k + px * 9, .5)); y += .62; k++; } this.box(px - .65, h0 - .3, pz - .65, px + .65, y, pz + .65, 'pillar'); glow.push([px, y + .2, pz]); }
    // tenplua: aurrealdea, atea, eskailerak
    const tz = -158, h0 = hf.at(0, -152);
    for (let k = 0; k < 9; k++) for (let i = -6; i <= 6; i++) { if (Math.abs(i) <= 1 && k < 6) continue; bas.push(blockGeo(1.02, .72, 1.6, i * 1.02, h0 + .36 + k * .72, tz + (r() - .5) * .08, 0, 3600 + k * 20 + i, .42 + (k % 2) * .05)); }
    for (const sx of [-1, 1]) { this.box(sx * 1.5, h0 - .5, tz - .8, sx * 7, h0 + 6.5, tz + .8, 'temple'); }
    this.box(-1.5, h0 + 4.3, tz - .8, 1.5, h0 + 6.5, tz + .8, 'temple');
    for (let i = 0; i < 3; i++) bas.push(blockGeo(5 - i * .6, .25, .8, 0, -.05 + .25 * i + .12, -146.2 - i * .7, 0, 3700 + i, .5));
    // tenpluko atea (irekitzen da)
    const door = new THREE.Mesh(roughBox(3, 4.3, .4, 3800, .04), this.mat('wood', { color: 0x6a4a34 })); door.position.set(0, h0 + 2.15, tz + .1); door.castShadow = true; this.group.add(door);
    this.templeDoor = { mesh: door, box: this.box(-1.5, h0 - .3, tz - .3, 1.5, h0 + 4.3, tz + .5, 'door'), y0: h0 + 2.15 };
    for (const sx of [-2.6, 2.6]) glow.push([sx, h0 + 2.4, tz + 1]);
    this.portal = { x: 0, y: h0, z: tz + 1.2 };
    if (bas.length) this.add(new THREE.Mesh(merge(bas), this.mat('basalt', { vc: true, color: 0xffffff })));
    // suontziak: su-distira
    this.braziers = glow;
  }
  lavafall(x, z, h) {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, map: this.T.enabled ? this.T.lava : null, fog: true });
    if (!this.T.enabled) m.color.set(0xff7a22);
    const g = new THREE.PlaneGeometry(3, h, 1, 6); const mesh = new THREE.Mesh(g, m); mesh.position.set(x, -1.6 + h / 2, z); mesh.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2; mesh.position.x += x > 0 ? -.4 : .4; this.group.add(mesh);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * .5, uv.getY(i) * 3);
    this.animated.push(dt => { if (m.map) { /* testura partekatua: lekuan desplazatu */ } mesh.material.color.setScalar(1 + Math.sin(performance.now() * .002 + x) * .08); });
  }

  update(dt, t, camPos) {
    this.uniforms.uTime.value = t;
    for (const f of this.animated) f(dt, t);
    // txatal urrunak ezkutatu (belarra/loreak)
    const R2 = this.Q.grassDist * this.Q.grassDist;
    for (const c of this.chunks) { const dx = c.center.x - camPos.x, dz = c.center.z - camPos.z; const vis = dx * dx + dz * dz < R2; for (const m of c.meshes) m.visible = vis; }
  }
}
