// Laguntzaile matematikoak: zarata, interpolazioa, ausazko sorgailu haziduna, segmentuak.
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const dampAngle = (a, b, k, dt) => a + angDiff(a, b) * (1 - Math.exp(-k * dt));

export function hash2(x, y, s = 0) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
export function noise2(x, y, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm2(x, y, s = 0, oct = 4) { let f = 0, amp = .5, sum = 0; for (let i = 0; i < oct; i++) { f += amp * noise2(x, y, s + i * 31); sum += amp; x *= 2.03; y *= 1.97; amp *= .5; } return f / sum; }

// Ausazko sorgailu deterministikoa (mulberry32)
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Puntu baten distantzia polilerro batera (x,z) eta parametroa (luzera metatua)
export function polyDist(poly, x, z) {
  let best = Infinity, bestS = 0, acc = 0, bx = 0, bz = 0;
  for (let i = 0; i < poly.length - 1; i++) {
    const [ax, az] = poly[i], [cx, cz] = poly[i + 1]; const dx = cx - ax, dz = cz - az; const L2 = dx * dx + dz * dz || 1e-9; const L = Math.sqrt(L2);
    let t = ((x - ax) * dx + (z - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = ax + dx * t, pz = az + dz * t; const d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bestS = acc + t * L; bx = px; bz = pz; }
    acc += L;
  }
  return { d: best, s: bestS, x: bx, z: bz };
}
export function polyLength(poly) { let L = 0; for (let i = 0; i < poly.length - 1; i++) L += Math.hypot(poly[i + 1][0] - poly[i][0], poly[i + 1][1] - poly[i][1]); return L; }
export function polyPoint(poly, s) {
  for (let i = 0; i < poly.length - 1; i++) { const [ax, az] = poly[i], [cx, cz] = poly[i + 1]; const L = Math.hypot(cx - ax, cz - az); if (s <= L || i === poly.length - 2) { const t = clamp(s / (L || 1), 0, 1); return [ax + (cx - ax) * t, az + (cz - az) * t, Math.atan2(cx - ax, cz - az)]; } s -= L; }
  const p = poly[poly.length - 1]; return [p[0], p[1], 0];
}

// Lur-eremua: sareta erregularra, triangeluen interpolazio zehatza (sarearen diagonal berberarekin)
export class Heightfield {
  constructor(x0, z0, x1, z1, step = 1) {
    this.x0 = x0; this.z0 = z0; this.step = step;
    this.nx = Math.round((x1 - x0) / step) + 1; this.nz = Math.round((z1 - z0) / step) + 1;
    this.h = new Float32Array(this.nx * this.nz);
  }
  fill(fn) { for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) this.h[j * this.nx + i] = fn(this.x0 + i * this.step, this.z0 + j * this.step); return this; }
  get(i, j) { i = i < 0 ? 0 : i >= this.nx ? this.nx - 1 : i; j = j < 0 ? 0 : j >= this.nz ? this.nz - 1 : j; return this.h[j * this.nx + i]; }
  at(x, z) {
    const gx = (x - this.x0) / this.step, gz = (z - this.z0) / this.step;
    let i = Math.floor(gx), j = Math.floor(gz); const fx = gx - i, fz = gz - j;
    // diagonala: (i+1,j) — (i,j+1); bat dator world.js-ko indizeekin
    if (fx + fz <= 1) { const h00 = this.get(i, j), h10 = this.get(i + 1, j), h01 = this.get(i, j + 1); return h00 + (h10 - h00) * fx + (h01 - h00) * fz; }
    const h11 = this.get(i + 1, j + 1), h10 = this.get(i + 1, j), h01 = this.get(i, j + 1); return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }
  slopeAt(x, z) { const e = this.step; const dx = this.at(x + e, z) - this.at(x - e, z), dz = this.at(x, z + e) - this.at(x, z - e); return Math.hypot(dx, dz) / (2 * e); }
}

// Aktiboen URLa: fitxategi bakarreko bertsioan data: URIak (window.__HARRI_ASSETS)
export const asset = p => (typeof window !== 'undefined' && window.__HARRI_ASSETS && window.__HARRI_ASSETS[p]) || p;
