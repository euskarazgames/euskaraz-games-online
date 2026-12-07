// Hezurdura prozedurala: biraketak modeloaren ardatzetan (X aurrera/atzera, Y biraketa, Z alboetara), atseden-jarrerarekiko.
// local' = q0 · W0⁻¹ · R · W0  → gurasoa atsedenean badago, hezurraren munduko biraketa = R · W0.
import * as THREE from 'three';
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _t = new THREE.Quaternion();

export class Rig {
  constructor(root) {
    this.root = root; this.bones = {}; this.pose = {};
    root.updateMatrixWorld(true);
    const rootInv = new THREE.Quaternion(); root.getWorldQuaternion(rootInv).invert();
    root.traverse(o => { if (o.isBone) this.bones[o.name] = o; });
    for (const b of Object.values(this.bones)) {
      const w = new THREE.Quaternion(); b.getWorldQuaternion(w);
      b.userData.q0 = b.quaternion.clone(); b.userData.W0 = rootInv.clone().multiply(w); b.userData.W0i = b.userData.W0.clone().invert(); b.userData.p0 = b.position.clone();
    }
    this.ok = !!(this.bones.hips || this.bones.root);
  }
  has(n) { return !!this.bones[n]; }
  // pose: { izena: [rx, ry, rz] } — guztiak batera aplikatu
  apply(pose) {
    for (const [n, b] of Object.entries(this.bones)) {
      const r = pose[n];
      if (!r) { b.quaternion.copy(b.userData.q0); continue; }
      _e.set(r[0], r[1], r[2], 'YXZ'); _q.setFromEuler(_e);
      b.quaternion.copy(b.userData.q0).multiply(_t.copy(b.userData.W0i).multiply(_q).multiply(b.userData.W0));
    }
  }
}

// Pose-nahasketa laguntzailea
export function addPose(out, name, x = 0, y = 0, z = 0, w = 1) { const p = out[name] || (out[name] = [0, 0, 0]); p[0] += x * w; p[1] += y * w; p[2] += z * w; return out; }
