// Mailen datuak: lur-eremuaren funtzioak, ibilbideak, objektuak, etsaiak eta gertaerak.
// Ardatzak: Y gora; ibilbidea iparrerantz (−Z). Unitatea: metroa. Bloke-sareta: 1 m (zeldak [k, k+1]).
import { fbm2, smoothstep, polyDist, clamp } from './util.js';

// ---------------------------------------------------------------- 1. MAILA · KASTROKO BIDEA
const P1 = [[0, 20], [1, 9], [3, -3], [1.5, -15], [0, -27], [0, -31], [0, -41], [2, -50], [1, -59], [0.5, -65], [0.5, -70], [0, -77], [0, -89], [0, -110], [0, -131], [0.5, -146], [0.5, -151], [0, -160], [0, -171]];
const STREAM_Z = -36, STREAM_HW = 4.6;          // erreka: z ∈ [-40.6, -31.4]
const RAV_Z0 = -69, RAV_Z1 = -66;               // amildegia: 3 zelda
const CASTRO = { x: 0, z: -110, r: 21 };
const CLIFF_Z = -150.2;                          // santutegiko harkaitz-horma
const L1_TOP = 6.8;

function l1Height(x, z) {
  // korridorea: ibilbidearen inguruan zabal, kanpoan muinoak
  const p = polyDist(P1, x, z);
  let base = 0;
  // kastroko ordokia eta santutegirako igoera
  base += 3 * smoothstep(-76, -88, z);
  base += 1.2 * smoothstep(-133, -147, z);
  if (z < CLIFF_Z) base = L1_TOP + (z < -177 ? (-177 - z) * .8 : 0);
  // muino leunak ibilbidetik urrun
  const far = smoothstep(4, 14, p.d);
  base += (fbm2(x * .07, z * .07, 3) - .45) * 1.6 * far;
  // korridorearen ertzak: muino altuak
  const hw = z > -60 ? 26 : z > -90 ? 30 : z > -132 ? 34 : 22;
  const edge = smoothstep(hw - 6, hw + 10, Math.abs(x - p.x * .6));
  base += edge * (7 + fbm2(x * .05, z * .05, 9) * 9);
  // erreka (ura −1.6): ertz malkartsuak
  const dz = Math.abs(z - STREAM_Z);
  if (dz < STREAM_HW + 1.2) { const k = smoothstep(STREAM_HW + 1.2, STREAM_HW - .4, dz); base = base * (1 - k) + (-3.6) * k; }
  // amildegia (hutsunea): zelda osoak
  if (z > RAV_Z0 - .001 && z < RAV_Z1 + .001) {
    const inner = z > RAV_Z0 + .001 && z < RAV_Z1 - .001;
    if (inner) base = -42 + fbm2(x * .2, z * .2, 4) * 4;
  }
  return base;
}
function l1Splat(x, z, h, slope) {
  // [belarra, bidea, harlauzak, harkaitza]
  const p = polyDist(P1, x, z);
  let dirt = 1 - smoothstep(1.1, 2.2 + fbm2(x * .3, z * .3, 2) * 1.2, p.d);
  let pav = 0;
  const dc = Math.hypot(x - CASTRO.x, z - CASTRO.z);
  if (dc < 10.5) pav = 1 - smoothstep(9, 10.5 + fbm2(x * .4, z * .4) * 1.5, dc);
  if (z < CLIFF_Z && Math.hypot(x, z + 165) < 9.5) pav = Math.max(pav, 1 - smoothstep(8, 9.5, Math.hypot(x, z + 165)));
  if (z < -146 && z > -152 && Math.abs(x) < 4) pav = Math.max(pav, .8);
  let rock = smoothstep(.55, 1.1, slope);
  if (h < -2.2) rock = Math.max(rock, .8);
  const s = Math.max(0, 1 - dirt - pav - rock);
  return [s, dirt * (1 - rock), pav * (1 - rock), rock];
}

export const LEVEL1 = {
  id: 'L1', num: 1, name: 'Kastroko bidea', subtitle: 'Burdin Aroko kastroa',
  bounds: { x0: -62, x1: 62, z0: -184, z1: 34 }, step: 1,
  height: l1Height, splat: l1Splat, path: P1,
  env: { sky: [0x5f9fd8, 0xa9d3ee, 0xf3e3c3], fog: 0xcfdde3, fogNear: 45, fogFar: 230, sun: [-.42, .8, .42], sunColor: 0xfff0d6, sunI: 3.1, hemiSky: 0xd6ecff, hemiGround: 0x6f7d3c, hemiI: 1.15, backdrop: 'backdrop_kastroa.jpg', music: 'harri_kastroa', amb: 'amb_baso', exposure: 1.0 },
  start: { x: 0, z: 16, yaw: Math.PI },
  voidY: -9, waterY: -1.6, water: [{ x0: -62, x1: 62, z0: STREAM_Z - STREAM_HW - 1.5, z1: STREAM_Z + STREAM_HW + 1.5, y: -1.6 }],
  ravines: [{ x0: -62, x1: 62, z0: RAV_Z0, z1: RAV_Z1 }],
  checkpoints: [{ id: 'cp0', x: 2.2, z: 13 }, { id: 'cp1', x: 3.2, z: -46 }, { id: 'cp2', x: 3, z: -74 }, { id: 'cp3', x: 3.2, z: -93 }, { id: 'cp4', x: 3, z: -136 }, { id: 'cp5', x: 3, z: -154 }],
  stones: [
    { id: 's1', x: 2.2, z: -6 }, { id: 's2', x: 3.1, z: -6.8 }, { id: 's3', x: 1.6, z: -7.4 },
    { id: 's4', x: -2.2, z: -25 }, { id: 's5', x: -1.4, z: -26 },
    { id: 's6', x: -6, z: -79 }, { id: 's7', x: -5.2, z: -80 }, { id: 's8', x: -6.6, z: -80.6 },
    { id: 's9', x: -3, z: -101 }, { id: 's10', x: 3.4, z: -101.5 }, { id: 's11', x: -7, z: -114 }, { id: 's12', x: 7, z: -114 },
    { id: 's13', x: -2, z: -157 }, { id: 's14', x: 2, z: -157.5 }, { id: 's15', x: 0, z: -158.5 }],
  blocks: [
    { id: 'b1', cx: -4, cz: -60 }, { id: 'b2', cx: -2, cz: -62 }, { id: 'b3', cx: 3, cz: -59 },
    { id: 'b4', cx: 5, cz: -81 }, { id: 'b5', cx: -4, cz: -84 },
    { id: 'b6', cx: -4, cz: -106 }, { id: 'b7', cx: 4, cz: -118 },
    { id: 'b8', cx: -5, cz: -141 }, { id: 'b9', cx: -3, cz: -143 }, { id: 'b10', cx: 4, cz: -140 }, { id: 'b11', cx: 6, cz: -143 }, { id: 'b12', cx: -6, cz: -145 }, { id: 'b13', cx: 3, cz: -145 }],
  ghostHints: [{ cells: [[0, -67], [0, -68], [0, -69]], y: -0.5, until: 'zubia' }],
  targets: [
    { id: 't0', x: 5.6, z: -15, h: 1.5, kind: 'itua', on: 'praktika' },
    { id: 't1', x: 4.6, z: -44.5, h: 1.6, kind: 'itua', on: 'zubi-altxagarria' },
    { id: 't2', x: -4.6, z: -170, h: 1.4, kind: 'zigilua', on: 'zigilua' },
    { id: 't3', x: 0, z: -172, h: 1.4, kind: 'zigilua', on: 'zigilua' },
    { id: 't4', x: 4.6, z: -170, h: 1.4, kind: 'zigilua', on: 'zigilua' }],
  drawbridge: { id: 'zubi-altxagarria', x: 0, z0: STREAM_Z - STREAM_HW - .4, z1: STREAM_Z + STREAM_HW + .4, w: 2.8, y: 0.08 },
  fragile: [{ id: 'harkaitz-ahula', x: 13, z: -147, w: 2.4, h: 2.4, d: .7 }],
  buildSpots: [{ id: 'eskailera', x: .5, z: -146.6, label: 'Eskailera', cells: [[0, -148, 0], [0, -149, 0], [0, -149, 1], [0, -150, 0], [0, -150, 1], [0, -150, 2]], baseY: 4.2 }],
  enemies: [
    { id: 'e1', type: 'basurdea', patrol: [[-7, -79], [7, -79]] },
    { id: 'e2', type: 'basurdea', patrol: [[6, -84.5], [-6, -84.5]] }],
  boss: { id: 'hagin', type: 'hagin', name: 'Hagin Zaharra', x: 0, z: -114, arena: { x: 0, z: -110, r: 11.5 }, hp: 6 },
  npc: { id: 'neska', start: { x: -1.6, z: 14 } },
  crystals: [[1, 4], [2.5, -1], [3.5, -9], [0, -20], [-2, -29], [0, -34], [0, -38], [2, -48], [1.5, -55], [0.6, -67.5], [-8, -86], [8, -86], [-12, -104], [12, -104], [-12, -116], [12, -116], [0, -126], [-14, -138], [14, -138], [0, -163], [-3, -166], [3, -166], [-26, -3], [22, -20]],
  tallak: [{ id: 'L1-t1', x: -21, z: -10, h: 0 }, { id: 'L1-t2', x: -10, z: -124, h: 1.9 }, { id: 'L1-t3', x: 13, z: -148.6, h: 0 }],
  props: { castro: CASTRO, cliffZ: CLIFF_Z, top: L1_TOP, stream: { z: STREAM_Z, hw: STREAM_HW }, ravine: { z0: RAV_Z0, z1: RAV_Z1 } },
  goal: { x: 0, z: -175, r: 2.4 },
  unlock: 'bultzada',
};

// ---------------------------------------------------------------- 2. MAILA · LABA-ARROILA
const P2 = [[0, 18], [0, 4], [0, -10], [0, -18], [1, -26], [1, -30], [1, -36.5], [0, -45], [0, -50], [0, -56.5], [0, -64], [0.5, -68], [0.5, -73], [0, -80], [0, -84], [0, -106], [0, -112], [0, -127], [0, -146], [0, -154]];
// uharteak: [x0, x1, z0, z1, altuera] — beste guztia laba (−1.6)
const ISL = [
  [-9, 9, 0, 24, 0], [-2.2, 2.2, -10.8, 0.4, 0],                 // hasiera eta igarobidea
  [-1.2, .8, -13.8, -12.2, -.1], [.2, 2.2, -16.4, -14.8, -.1],   // urrats-harriak
  [-3, 4, -30, -17.6, 0],                                          // 1. ertza (bultzada aurretik)
  [-3.5, 4.5, -50, -35.5, -.4],                                    // 1. bultzadaren ondoren
  [-3, 3, -68, -55.5, -.8],                                        // 2. bultzadaren ondoren, laba-kanala arte
  [-3.5, 3.5, -84, -71, -.8],                                      // kanalaren ondoren
  [-9, 9, -146, -109.5, 0],                                          // arena + tenplu-aurrea
  [-6, 6, -160, -146, .5]];                                       // tenplua
const ARENA2 = { x: 0, z: -127, r: 13 };
function l2Height(x, z) {
  let h = -3.2 + fbm2(x * .15, z * .15, 7) * .8;
  for (const [x0, x1, z0, z1, y] of ISL) {
    const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1); const d = Math.hypot(dx, dz);
    if (d < 1.2) { const k = smoothstep(1.2, .02, d); h = Math.max(h, y * k + (-3.2) * (1 - k) + (k > .99 ? 0 : 0)); }
  }
  // arena biribila
  const da = Math.hypot(x - ARENA2.x, z - ARENA2.z); if (da < ARENA2.r + 1.2) h = Math.max(h, smoothstep(ARENA2.r + 1.2, ARENA2.r, da) * 3.2 - 3.2);
  // arroilaren hormak
  const wall = smoothstep(16, 26, Math.abs(x)) * (14 + fbm2(x * .06, z * .06, 5) * 12);
  h = Math.max(h, -3.2 + wall);
  return h;
}
function l2Splat(x, z, h, slope) {
  const p = polyDist(P2, x, z);
  let pav = (1 - smoothstep(1.2, 2.4 + fbm2(x * .3, z * .3, 3), p.d)) * smoothstep(-1.4, -.6, h);
  const da = Math.hypot(x - ARENA2.x, z - ARENA2.z); if (da < 12) pav = Math.max(pav, 1 - smoothstep(10.5, 12, da));
  if (z < -146 && Math.abs(x) < 6) pav = 1;
  const rock = Math.max(smoothstep(.5, 1.0, slope), h < -1.3 ? 1 : 0);
  const moss = (1 - rock) * (1 - pav) * smoothstep(.55, .75, fbm2(x * .12, z * .12, 11)) * .6;
  const bas = Math.max(0, 1 - pav - rock - moss);
  return [moss, bas, pav * (1 - rock), rock];
}
export const LEVEL2 = {
  id: 'L2', num: 2, name: 'Laba-arroila', subtitle: 'Galdarren tenplua',
  bounds: { x0: -40, x1: 40, z0: -168, z1: 30 }, step: 1,
  height: l2Height, splat: l2Splat, path: P2, lavaLevel: true,
  env: { sky: [0x7a5a4a, 0xd28b5a, 0xf1c08a], fog: 0x8a5a44, fogNear: 30, fogFar: 170, sun: [.35, .7, .5], sunColor: 0xffd2a0, sunI: 2.4, hemiSky: 0xffb07a, hemiGround: 0x3a2018, hemiI: 1.0, backdrop: 'backdrop_laba.jpg', music: 'harri_laba', amb: 'amb_laba', exposure: 1.05 },
  start: { x: 0, z: 15, yaw: Math.PI },
  voidY: -2.6, lavaY: -1.6, lava: [{ x0: -40, x1: 40, z0: -168, z1: 30, y: -1.6 }],
  ravines: [{ x0: -3.5, x1: 4.5, z0: -71, z1: -68, lava: true }],
  checkpoints: [{ id: 'cp0', x: 3, z: 12 }, { id: 'cp1', x: 3, z: -20 }, { id: 'cp2', x: 3.2, z: -40 }, { id: 'cp3', x: 2.2, z: -60 }, { id: 'cp4', x: 2.6, z: -76 }, { id: 'cp5', x: 5, z: -114 }],
  stones: [{ id: 's1', x: 3, z: 6 }, { id: 's2', x: 3.6, z: 5.2 }, { id: 's3', x: -2, z: -20 }, { id: 's4', x: -2.5, z: -76 }, { id: 's5', x: 2.5, z: -78 }, { id: 's6', x: -6, z: -118 }, { id: 's7', x: 6, z: -118 }, { id: 's8', x: -7, z: -136 }, { id: 's9', x: 7, z: -136 }],
  blocks: [{ id: 'b1', cx: -2, cz: -60 }, { id: 'b2', cx: 1, cz: -62 }, { id: 'b3', cx: -1, cz: -64 }, { id: 'b4', cx: -6, cz: -122 }, { id: 'b5', cx: 5, cz: -132 }],
  ghostHints: [{ cells: [[0, -69], [0, -70], [0, -71]], y: -1.3, until: 'laba-zubia' }],
  crumbling: [{ id: 'c1', x: 0, z: -88, w: 2.6, d: 2.6, y: -.8 }, { id: 'c2', x: 1.5, z: -92.5, w: 2.4, d: 2.4, y: -.8 }, { id: 'c3', x: -.5, z: -97, w: 2.4, d: 2.4, y: -.8 }, { id: 'c4', x: 1, z: -101.5, w: 2.4, d: 2.4, y: -.6 }, { id: 'c5', x: 0, z: -106.5, w: 2.8, d: 2.8, y: -.4 }],
  targets: [],
  enemies: [],
  boss: { id: 'galdar', type: 'galdar', name: 'Galdar', x: 0, z: -132, arena: ARENA2, hp: 5 },
  crystals: [[0, 8], [0, -4], [-.2, -13], [1.2, -15.6], [1, -22], [1, -33], [0, -42], [-2, -47], [0, -53], [0, -66], [.5, -71.5], [0, -79], [0, -88], [1.5, -92.5], [-.5, -97], [1, -101.5], [-8, -120], [8, -120], [-8, -134], [8, -134], [0, -150]],
  tallak: [{ id: 'L2-t1', x: -7.5, z: 20, h: 0 }, { id: 'L2-t2', x: 3.6, z: -48.5, h: 0 }, { id: 'L2-t3', x: 8, z: -142, h: 0 }],
  props: { arena: ARENA2, islands: ISL },
  goal: { x: 0, z: -156, r: 2.6 },
};

export const LEVELS = [LEVEL1, LEVEL2];
export const BLOCK = { w: 1, h: .5, d: 1 };
export { clamp };
