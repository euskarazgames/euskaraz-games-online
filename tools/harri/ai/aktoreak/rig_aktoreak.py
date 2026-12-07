#!/usr/bin/env python3
"""HARRI · aktoreak: Tripo GLB → jokorako GLB riggeatua (Blender bpy, headless, Cycles CPU).

  <venv-bpy>/bin/python -I tools/harri/ai/aktoreak/rig_aktoreak.py <izena> [--look] [--yaw G] [--flip]
  <venv-bpy>/bin/python -I tools/harri/ai/aktoreak/rig_aktoreak.py --check public/harri/assets/models/*.glb

izenak: basurdea (lauoina), neska eta galdar (gizakiak). Sarrera: tools/harri/ai/aktoreak/<izena>/tripo.glb
(sortu_aktoreak.py). Irteera: public/harri/assets/models/<izena>.glb. rig_harri.py-ren bertsio orokortua:
  · sare guztiak bat, transformazioak aplikatuta, erpin bikoitzak kenduta, shade smooth, >12k triangelu → decimate;
  · aurpegia -Y (Blender) = +Z (glTF/three.js); oinak/apatxak Z=0-n; X/Y-n zentratuta; neurriak CFG-n;
  · testura(k) ≤1024 px JPEG; galdar: igorpen-testura (laba distiratsua) oinarri-kolorretik → emissiveTexture;
  · hezurdura: gizakiak Harriren 15 hezurrak (hips, torso, head, upperarm/forearm/hand_L/R, thigh/shin/foot_L/R);
    basurdea: root, head, legFL, legFR, legBL, legBR, tail (L = +X). Giltzadurak siluetetatik (triangeluak
    rasterizatuta) eta erpinetatik kalkulatzen dira; pisuak ARMATURE_AUTO (bone heat), erpinen >%2 pisurik gabe
    geratuz gero ENVELOPE (erradioak tamainaren araberakoak) + hurbileneko hezurra;
  · errenderrak (Cycles CPU): <izena>/render_front.png, render_34.png, render_pose.png (+ render_bones*.png,
    render_side.png, render_pose_side.png), deformazio-neurria (ertzen luzapena) eta GLB egiaztapena (check.json).
--look: orientazioa egiaztatzeko errenderrak bakarrik (look_front.png, look_side.png).
--yaw: Z ardatzeko biraketa (gradu) CFG-koaren ordez; --flip: 180° gehiago (lauoina buruz -Y-ra ez badago).
"""
import argparse, json, math, pathlib, struct, sys

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[3]
OUTDIR = ROOT / 'public/harri/assets/models'

HUMAN = ['hips', 'torso', 'head', 'upperarm_L', 'forearm_L', 'hand_L', 'upperarm_R', 'forearm_R', 'hand_R',
         'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R']
QUAD = ['root', 'head', 'legFL', 'legFR', 'legBL', 'legBR', 'tail']
CFG = {
    # length: Y luzera osoa (muturra → buztana); sorbalda-altuera ~0.9 txostenean egiaztatzen da
    # Tripo-k burua +Y-n eman du (look_front.png-n ipurdia ikusten zen) → flip (180°)
    'basurdea': dict(kind='quad', length=1.7, yaw=0.0, flip=True, bones=QUAD),
    'neska': dict(kind='biped', height=1.25, yaw=-90.0, t_elbow=0.47, t_wrist=0.80, ankle=0.065, bones=HUMAN),
    'galdar': dict(kind='biped', height=3.4, yaw=-90.0, t_elbow=0.45, t_wrist=0.70, ankle=0.08, emissive=True,
                   bones=HUMAN),
}


# ======================================================================== GLB egiaztapena (bpy gabe)
def _quat_mat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def check_glb(path, kind=None):
    """GLB-a irakurri: luzapenak, hezurrak, mugak (glTF, Y gora), triangeluak, irudiak, orientazioa."""
    import io
    from PIL import Image
    path = pathlib.Path(path)
    b = path.read_bytes()
    off, chunks = 12, []
    while off < len(b):
        cl, ct = struct.unpack('<II', b[off:off + 8])
        chunks.append(b[off + 8:off + 8 + cl])
        off += 8 + cl
    j, binc = json.loads(chunks[0]), chunks[1]
    nodes = j['nodes']

    def acc(i):
        a = j['accessors'][i]
        bv = j['bufferViews'][a['bufferView']]
        ncomp = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[a['componentType']]
        start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = bv.get('byteStride')
        isz = np.dtype(dt).itemsize * ncomp
        if stride and stride != isz:
            raw = np.frombuffer(binc, np.uint8, a['count'] * stride, start).reshape(a['count'], stride)[:, :isz]
            return np.frombuffer(raw.tobytes(), dt).reshape(a['count'], ncomp)
        return np.frombuffer(binc, dt, a['count'] * ncomp, start).reshape(a['count'], ncomp)

    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get('children', []):
            parent[c] = i

    def local(i):
        n = nodes[i]
        M = np.eye(4)
        if 'matrix' in n:
            return np.array(n['matrix']).reshape(4, 4).T
        S = np.diag(n.get('scale', [1, 1, 1]))
        M[:3, :3] = _quat_mat(n.get('rotation', [0, 0, 0, 1])) @ S
        M[:3, 3] = n.get('translation', [0, 0, 0])
        return M

    def world(i):
        M = local(i)
        while i in parent:
            i = parent[i]
            M = local(i) @ M
        return M

    mesh_node = next(i for i, n in enumerate(nodes) if 'mesh' in n)
    prim = j['meshes'][nodes[mesh_node]['mesh']]['primitives'][0]
    P = acc(prim['attributes']['POSITION']).astype(float)
    P = (world(mesh_node) @ np.c_[P, np.ones(len(P))].T).T[:, :3]
    pa = j['accessors'][prim['attributes']['POSITION']]
    tris = sum(j['accessors'][p['indices']]['count'] // 3 for m in j['meshes'] for p in m['primitives'])
    skin = j['skins'][0]
    joints = [nodes[i]['name'] for i in skin['joints']]
    jpos = {nodes[i]['name']: world(i)[:3, 3] for i in skin['joints']}
    jax = {nodes[i]['name']: world(i)[:3, :3] for i in skin['joints']}
    imgs = []
    for im in j.get('images', []):
        bv = j['bufferViews'][im['bufferView']]
        data = binc[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
        pil = Image.open(io.BytesIO(data))
        imgs.append({'name': im.get('name'), 'mime': im.get('mimeType'), 'size': pil.size, 'kb': len(data) // 1024})
    mats = [{'name': m.get('name'), 'baseColorTexture': 'baseColorTexture' in m.get('pbrMetallicRoughness', {}),
             'emissiveTexture': 'emissiveTexture' in m, 'emissiveFactor': m.get('emissiveFactor')}
            for m in j.get('materials', [])]
    ext = sorted(set(j.get('extensionsUsed', []) + j.get('extensionsRequired', [])))
    W = acc(prim['attributes']['WEIGHTS_0']).astype(float)
    if W.dtype != float or W.max() > 1.5:
        W = W / 255.0
    wsum = W.sum(1)
    lo, hi = P.min(0), P.max(0)
    r = dict(file=str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path),
             kb=round(path.stat().st_size / 1024, 1), triangles=int(tris), vertices=int(len(P)),
             extensions=ext, draco=any('draco' in e.lower() or 'meshopt' in e.lower() for e in ext),
             bounds_min=[round(v, 4) for v in lo], bounds_max=[round(v, 4) for v in hi],
             accessor_min=[round(v, 4) for v in pa['min']], accessor_max=[round(v, 4) for v in pa['max']],
             size_xyz=[round(v, 4) for v in hi - lo], joints=joints, images=imgs, materials=mats,
             unweighted_vertices=int((wsum < 1e-3).sum()),
             joint_pos={k: [round(float(c), 4) for c in v] for k, v in jpos.items()},
             joint_local_x_world={k: [round(float(c), 3) for c in v[:, 0]] for k, v in jax.items()},
             joint_local_y_world={k: [round(float(c), 3) for c in v[:, 1]] for k, v in jax.items()})
    # orientazioa (glTF: +Y gora, aurrea +Z)
    if 'root' in jpos:   # lauoina: burua root-aren aurrean (+Z) eta muturra +Z muturrean
        r['facing_+Z'] = bool(jpos['head'][2] > jpos['root'][2] and abs(hi[2]) > 0.3 * (hi[2] - lo[2]))
        r['head_minus_root_z'] = round(float(jpos['head'][2] - jpos['root'][2]), 4)
    elif 'foot_L' in jpos:  # gizakia: behatzak orkatilaren aurrean (+Z)
        H = hi[1] - lo[1]
        ok = []
        for s in ('L', 'R'):
            a = jpos['foot_' + s]
            F = P[(P[:, 1] < lo[1] + 0.05 * H) & (np.abs(P[:, 0] - a[0]) < 0.12 * H)]
            ok.append(float(F[:, 2].max() - a[2]) > float(a[2] - F[:, 2].min()))
        r['facing_+Z'] = bool(all(ok))
        r['left_is_+X'] = bool(jpos['hand_L'][0] > 0 > jpos['hand_R'][0])
    r['feet_at_0'] = bool(abs(lo[1]) < 1e-3)
    return r


# ======================================================================== siluetak
class Sil:
    """Triangeluen 2D proiekzioa (u horizontala, w bertikala) → maskara boolearra."""

    def __init__(self, U, Wv, tris, res=480):
        from PIL import Image, ImageDraw
        self.u0, self.w1 = float(U.min()), float(Wv.max())
        self.s = res / float(Wv.max() - Wv.min())
        wd = int((U.max() - U.min()) * self.s) + 5
        img = Image.new('L', (wd, res + 5), 0)
        dr = ImageDraw.Draw(img)
        cu, cw = (U - self.u0) * self.s + 2, (self.w1 - Wv) * self.s + 2
        for a, b, c in tris:
            dr.polygon([(cu[a], cw[a]), (cu[b], cw[b]), (cu[c], cw[c])], fill=1)
        self.M = np.asarray(img).astype(bool)

    def col(self, u):
        return int(round((u - self.u0) * self.s + 2))

    def row(self, w):
        return int(round((self.w1 - w) * self.s + 2))

    def u(self, c):
        return self.u0 + (c - 2) / self.s

    def w(self, r):
        return self.w1 - (r - 2) / self.s

    def runs(self, r):
        d = np.diff(np.concatenate([[0], self.M[r].astype(np.int8), [0]]))
        return list(zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0] - 1))


def slab_y(V, x, z, rx, rz, default):
    """(x, z) inguruko erpinen sakonera (Y) erdia: gorputz-adarraren erdigunea."""
    m = (np.abs(V[:, 0] - x) < rx) & (np.abs(V[:, 2] - z) < rz)
    return float((V[m, 1].min() + V[m, 1].max()) / 2) if m.sum() >= 3 else default


# ======================================================================== giltzadurak: gizakia
def biped_joints(V, T, H, cfg):
    x, y, z = V[:, 0], V[:, 1], V[:, 2]
    S = Sil(x, z, T)
    c0 = S.col(0.0)
    nrow = S.M.shape[0]
    rb = S.row(0.0)

    def track(r0, run, side):
        """Besoaren zerrenda behera jarraitu, gorputzarekin bat egin edo amaitu arte."""
        pts, (a, b) = [(r0, run)], run
        for r in range(r0 + 1, rb + 1):
            cand = [(p, q) for p, q in S.runs(r) if q >= a - 1 and p <= b + 1 and not (p <= c0 <= q)
                    and (p > c0 if side > 0 else q < c0)]
            if not cand:
                break
            p, q = min(c[0] for c in cand), max(c[1] for c in cand)
            if len(pts) > 6 and (q - p) > 2.0 * max(b - a, 3):   # hankarekin bat egin du
                break
            a, b = p, q
            pts.append((r, (a, b)))
        return pts

    arms = {}
    for side, sg in (('L', 1), ('R', -1)):
        best = None
        for r in range(S.row(0.9 * H), S.row(0.3 * H)):
            rs = S.runs(r)
            ci = next((i for i, (p, q) in enumerate(rs) if p <= c0 <= q), None)
            if ci is None:
                continue
            nb = ci + sg
            if not (0 <= nb < len(rs)):
                continue
            # galtzarbea = bifurkazioa: goiko errenkadan besoa eta gorputza lotuta zeuden (adarrek/ileak goian hutsunea)
            up = next(((p, q) for p, q in S.runs(r - 1) if p <= c0 <= q), None)
            if up is None or not (up[1] >= rs[nb][0] if sg > 0 else up[0] <= rs[nb][1]):
                continue
            pts = track(r, rs[nb], sg)
            if S.w(pts[0][0]) - S.w(pts[-1][0]) > 0.18 * H:   # benetako besoa (ez ilea/adarra)
                best = pts
                break
        if best is None:
            raise SystemExit(f'beso {side}: ez da aurkitu')
        C = np.array([(S.u((a + b) / 2), S.w(r)) for r, (a, b) in best])
        wA = (best[0][1][1] - best[0][1][0]) / S.s
        arms[side] = dict(C=C, wA=wA, zA=C[0, 1], rows=best)
        print(f'besoa {side}: galtzarbea z={C[0,1]/H:.3f} eskua z={C[-1,1]/H:.3f} x={C[-1,0]/H:.3f} '
              f'zabalera={wA/H:.3f}', flush=True)

    # hankartea: erdiko zutabea behetik gora (hankak bereizita → berriz beteta)
    colfill = S.M[:, c0 - 1:c0 + 2].any(1)
    r = rb
    while r > S.row(0.6 * H) and colfill[r]:
        r -= 1
    while r > S.row(0.75 * H) and not colfill[r]:
        r -= 1
    zC = S.w(r)
    print(f'hankartea z={zC/H:.3f}', flush=True)

    def leg_center(zq, sg):
        rs = [(p, q) for p, q in S.runs(S.row(zq)) if (S.u(p) + S.u(q)) / 2 * sg > 0]
        arm_cols = [ab for rr, ab in arms['L' if sg > 0 else 'R']['rows'] if rr == S.row(zq)]
        rs = [(p, q) for p, q in rs if not any(p == a and q == b for a, b in arm_cols)]
        if not rs:
            return None
        p, q = min(rs, key=lambda pq: abs((S.u(pq[0]) + S.u(pq[1])) / 2))   # erdigunetik hurbilena
        return (S.u(p) + S.u(q)) / 2

    J = {}
    zh = cfg.get('hip', zC / H + 0.035) * H
    az = cfg['ankle'] * H
    for side, sg in (('L', 1), ('R', -1)):
        A = arms[side]
        C = A['C']
        # sorbalda: galtzarbetik gora besoaren lodiera-erdia, pixka bat barrurantz
        sh = np.array([C[0, 0] - sg * 0.25 * A['wA'], C[0, 1] + 0.45 * A['wA']])
        seg = np.vstack([sh, C])
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(seg, axis=0), axis=1))]

        def at(t):
            return np.array([np.interp(t * L[-1], L, seg[:, 0]), np.interp(t * L[-1], L, seg[:, 1])])
        el, wr, tip = at(cfg['t_elbow']), at(cfg['t_wrist']), seg[-1]
        rr = max(0.5 * A['wA'], 0.03 * H)
        J['sh' + side] = (sh[0], slab_y(V, sh[0], sh[1], rr, rr, 0.0), sh[1])
        J['el' + side] = (el[0], slab_y(V, el[0], el[1], rr, rr, 0.0) + 0.01 * H, el[1])
        J['wr' + side] = (wr[0], slab_y(V, wr[0], wr[1], rr, rr, 0.0), wr[1])
        J['ti' + side] = (tip[0], slab_y(V, tip[0], tip[1] + 0.02 * H, rr, rr * 1.5, 0.0), tip[1] + 0.01 * H)
        # hanka: aldaka, belauna, orkatila, behatzak
        F = V[(z < 0.04 * H) & (x * sg > 0)]
        fx = leg_center(az, sg) or float(F[:, 0].mean())
        hx = leg_center(zC - 0.03 * H, sg) or fx
        kz = (zh + az) / 2
        kx = leg_center(kz, sg) or (hx + fx) / 2
        toe, heel = float(F[:, 1].min()), float(F[:, 1].max())
        rl = 0.06 * H
        J['hp' + side] = (hx, slab_y(V, hx, zh, rl, 0.03 * H, 0.0), zh)
        J['kn' + side] = (kx, slab_y(V, kx, kz, rl, 0.03 * H, 0.0) - 0.01 * H, kz)
        J['an' + side] = (fx, toe + 0.68 * (heel - toe), az)
        J['to' + side] = (fx, toe + 0.04 * (heel - toe), 0.02 * H)
    # bizkarrezurra eta burua
    zs = (J['shL'][2] + J['shR'][2]) / 2
    hw = 0.5 * (abs(J['shL'][0]) + abs(J['shR'][0]))
    zneck = zs + cfg.get('neck', 0.03) * H
    yp = slab_y(V, 0.0, zh, hw * 0.8, 0.04 * H, 0.0)
    yn = slab_y(V, 0.0, zneck, hw * 0.6, 0.04 * H, yp)
    yh = slab_y(V, 0.0, (zneck + H) / 2, hw * 0.6, 0.1 * H, yn)
    J['hipsA'] = (0.0, yp, zh - 0.03 * H)
    J['hipsB'] = (0.0, yp, zh + 0.06 * H)
    J['neck'] = (0.0, yn, zneck)
    J['top'] = (0.0, yh, 0.97 * H)
    bones = [('hips', 'hipsA', 'hipsB', None, False), ('torso', 'hipsB', 'neck', 'hips', True),
             ('head', 'neck', 'top', 'torso', True)]
    for s in ('L', 'R'):
        bones += [('upperarm_' + s, 'sh' + s, 'el' + s, 'torso', False),
                  ('forearm_' + s, 'el' + s, 'wr' + s, 'upperarm_' + s, True),
                  ('hand_' + s, 'wr' + s, 'ti' + s, 'forearm_' + s, True),
                  ('thigh_' + s, 'hp' + s, 'kn' + s, 'hips', False),
                  ('shin_' + s, 'kn' + s, 'an' + s, 'thigh_' + s, True),
                  ('foot_' + s, 'an' + s, 'to' + s, 'shin_' + s, True)]
    return J, bones


# ======================================================================== giltzadurak: lauoina
def quad_joints(V, T, cfg):
    x, y, z = V[:, 0], V[:, 1], V[:, 2]
    Hz, L = float(z.max()), float(np.ptp(y))
    F = V[z < 0.05 * Hz]
    hooves = {}
    for side, sg in (('L', 1), ('R', -1)):
        P = F[F[:, 0] * sg > 0]
        c1, c2 = P[:, 1].min(), P[:, 1].max()
        for _ in range(30):                                 # 2-means Y ardatzean (aurrea / atzea)
            m = np.abs(P[:, 1] - c1) < np.abs(P[:, 1] - c2)
            c1, c2 = P[m, 1].mean(), P[~m, 1].mean()
        hooves['F' + side] = P[m].mean(0)                   # c1 < c2 → aurrea (-Y)
        hooves['B' + side] = P[~m].mean(0)
    for k, v in hooves.items():
        print(f'apatxa {k}: {np.round(v, 3)}', flush=True)
    S = Sil(y, z, T)                                      # alboko silueta (u = y, w = z)
    ymid = float(np.mean([hooves[k][1] for k in hooves]))
    colm = S.M[:, S.col(ymid)]
    filled = np.nonzero(colm)[0]
    zT, zB = S.w(filled.min()), S.w(filled.max())       # bizkarra eta sabela (erdiko zutabea)
    gaps = np.nonzero(~colm[filled.min():filled.max() + 1])[0]
    if len(gaps):   # sabelaren azpian hutsunea badago (hankak alboetan), lehen hutsunea = sabela
        zB = S.w(filled.min() + gaps[0])
    print(f'bizkarra z={zT:.3f} sabela z={zB:.3f} luzera={L:.3f}', flush=True)
    J = {}
    ztop = zB + 0.35 * (zT - zB)
    for k, h in hooves.items():
        # hankaren erdigunea sabelaren azpian (XY), apatxarekin lerroan
        m = (z > 0.45 * zB) & (z < 0.9 * zB) & (np.hypot(x - h[0], y - h[1]) < 0.16 * L)
        c = V[m].mean(0) if m.sum() > 5 else h
        d = (c - h) / max(c[2] - h[2], 1e-6)                # luzatu ztop-raino
        top = h + d * (ztop - h[2])
        J['top' + k] = tuple(top)
        J['hoof' + k] = (h[0], h[1], 0.015 * Hz)
    yf = (hooves['FL'][1] + hooves['FR'][1]) / 2
    yb = (hooves['BL'][1] + hooves['BR'][1]) / 2
    sn = V[y < y.min() + 0.03 * L].mean(0)                # muturra
    tl = V[y > y.max() - 0.03 * L].mean(0)                # buztan-muturra

    def colmid(yq):
        f = np.nonzero(S.M[:, S.col(yq)])[0]
        return (S.w(f.min()) + S.w(f.max())) / 2 if len(f) else zB
    ynk = yf + cfg.get('neck', 0.0) * L
    J['neck'] = (0.0, ynk, colmid(ynk))
    J['snout'] = (0.0, float(sn[1]) + 0.03 * L, float(sn[2]))
    J['tailtip'] = (0.0, float(tl[1]), float(tl[2]))
    tb = np.array([0.0, tl[1] - 0.14 * L, tl[2] - 0.02 * Hz])
    J['tailbase'] = tuple(tb)
    J['rootA'] = (0.0, (yf + yb) / 2, (zB + zT) / 2)
    J['rootB'] = (0.0, (yf + yb) / 2, (zB + zT) / 2 + 0.25 * (zT - zB))
    bones = [('root', 'rootA', 'rootB', None, False), ('head', 'neck', 'snout', 'root', False),
             ('tail', 'tailbase', 'tailtip', 'root', False)]
    for k in ('FL', 'FR', 'BL', 'BR'):
        bones.append(('leg' + k, 'top' + k, 'hoof' + k, 'root', False))
    return J, bones


# ======================================================================== Blender
def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    if argv and argv[0] == '--check':
        for p in argv[1:]:
            print(json.dumps(check_glb(p), indent=1))
        return
    ap = argparse.ArgumentParser()
    ap.add_argument('name', choices=list(CFG))
    ap.add_argument('--yaw', type=float)
    ap.add_argument('--flip', action='store_true')
    ap.add_argument('--tex', type=int, default=1024)
    ap.add_argument('--look', action='store_true')
    ap.add_argument('--samples', type=int, default=24)
    a = ap.parse_args(argv)
    name, cfg = a.name, CFG[a.name]
    D = HERE / name
    import bpy
    from mathutils import Vector, Matrix

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(D / 'tripo.glb'))
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.context.scene.objects):
        if o is not ob:
            bpy.data.objects.remove(o, do_unlink=True)
    ob.name = name
    me = ob.data
    me.name = name

    # --- orientazioa: yaw (Tripo-k aurrea +X-n ematen du gizakientzat) + lauoinentzat PCA
    V = get_co(me)
    yaw = cfg['yaw'] if a.yaw is None else a.yaw
    if cfg['kind'] == 'quad' and a.yaw is None:   # gorputzaren ardatz luzea Y-rekin lerrokatu
        XY = V[:, :2] - V[:, :2].mean(0)
        w, E = np.linalg.eigh(np.cov(XY.T))
        ax = E[:, np.argmax(w)]
        yaw = math.degrees(math.atan2(ax[0], ax[1]))   # ardatza → +Y
        yaw = (yaw + 90) % 180 - 90
        print(f'PCA yaw {yaw:.1f}', flush=True)
    if a.flip != bool(cfg.get('flip')):   # --flip CFG-koa aldatzen du
        yaw += 180
    if yaw:
        c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
        V[:, [0, 1]] = np.stack([c * V[:, 0] - s * V[:, 1], s * V[:, 0] + c * V[:, 1]], 1)
    V[:, 2] -= V[:, 2].min()
    if cfg['kind'] == 'quad':
        V *= cfg['length'] / np.ptp(V[:, 1])
        V[:, 0] -= (V[:, 0].min() + V[:, 0].max()) / 2
        V[:, 1] -= (V[:, 1].min() + V[:, 1].max()) / 2
    else:
        V *= cfg['height'] / V[:, 2].max()
        H = cfg['height']
        feet = V[V[:, 2] < 0.05 * H]
        V[:, 0] -= (V[:, 0].min() + V[:, 0].max()) / 2
        V[:, 1] -= (feet[:, 1].min() + feet[:, 1].max()) / 2   # oinen erdigunea Y-n
    me.vertices.foreach_set('co', V.ravel())
    me.update()
    size = float(np.ptp(V, 0).max())

    # --- garbiketa
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=2e-4 * size)
    bpy.ops.object.mode_set(mode='OBJECT')
    try:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    except Exception as e:  # noqa: BLE001
        print('custom normals:', e)
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    if tris > 12000:
        mod = ob.modifiers.new('dec', 'DECIMATE')
        mod.ratio = 11500 / tris
        bpy.ops.object.modifier_apply(modifier='dec')
    bpy.ops.object.shade_smooth()
    V = get_co(me)
    T = tri_idx(me)
    dims = np.ptp(V, 0)
    print(f'{name}: dims X={dims[0]:.3f} Y={dims[1]:.3f} Z={dims[2]:.3f}  erpinak={len(V)}  triangeluak={len(T)}',
          flush=True)

    # --- testurak ≤1024 px JPEG (+ galdar: igorpena)
    base = None
    for im in bpy.data.images:
        if max(im.size) > a.tex:
            im.scale(a.tex, a.tex)
        im.file_format = 'JPEG'
        base = base or im
    mat = me.materials[0]
    if cfg.get('emissive'):
        add_emissive(bpy, mat, base, name)

    setup_render(bpy, a.samples, V)
    if a.look:
        render(bpy, V, 'front', D / 'look_front.png')
        render(bpy, V, 'side', D / 'look_side.png')
        return

    # --- giltzadurak eta hezurdura
    J, bones = (quad_joints(V, T, cfg) if cfg['kind'] == 'quad' else biped_joints(V, T, cfg['height'], cfg))
    bpy.ops.object.armature_add(location=(0, 0, 0))
    arm = bpy.context.object
    arm.name = name + '_rig'
    arm.data.name = name + '_rig'
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    for b in list(eb):
        eb.remove(b)
    for bn, h, t, par, con in bones:
        b = eb.new(bn)
        b.head, b.tail = Vector(J[h]), Vector(J[t])
        b.roll = 0
        if par:
            b.parent = eb[par]
            b.use_connect = con
    bpy.ops.object.mode_set(mode='OBJECT')
    assert sorted(b.name for b in arm.data.bones) == sorted(cfg['bones'])
    (D / 'joints.json').write_text(json.dumps(
        {bn: {'head_blender': [round(c, 4) for c in J[h]], 'tail_blender': [round(c, 4) for c in J[t]],
              'parent': par} for bn, h, t, par, con in bones}, indent=1))

    # --- pisuak: bone heat; huts eginez gero inguratzaileak
    method = skin(bpy, ob, arm, size)

    # --- errenderrak
    render(bpy, V, 'front', D / 'render_front.png')
    render(bpy, V, '34', D / 'render_34.png')
    if cfg['kind'] == 'quad':
        render(bpy, V, 'side', D / 'render_side.png')
    render_bones(bpy, ob, arm, V, D)
    rest = evaluated_co(bpy, ob)
    pose(bpy, arm, cfg['kind'])
    posed = evaluated_co(bpy, ob)
    stretch = edge_stretch(me, rest, posed)
    print('deformazioa: ertzen luzapena p99={:.2f} p99.9={:.2f} max={:.2f}'.format(*stretch), flush=True)
    render(bpy, V, 'pose34' if cfg['kind'] == 'quad' else 'front', D / 'render_pose.png')
    render(bpy, V, 'side', D / 'render_pose_side.png')
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = (1, 0, 0, 0)
    bpy.ops.object.mode_set(mode='OBJECT')

    # --- esportazioa (Draco/meshopt gabe, JPEG)
    OUTDIR.mkdir(parents=True, exist_ok=True)
    out = OUTDIR / f'{name}.glb'
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    arm.select_set(True)
    q = 85
    while True:
        bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True,
                                  export_image_format='JPEG', export_jpeg_quality=q, export_skins=True,
                                  export_animations=False, export_draco_mesh_compression_enable=False,
                                  export_yup=True, export_apply=False)
        if out.stat().st_size <= 1.45 * 1024 * 1024 or q <= 60:
            break
        q -= 8
    rep = check_glb(out)
    rep.update(weights=method, jpeg_quality=q, edge_stretch_pose=dict(zip(('p99', 'p999', 'max'), stretch)),
               blender_dims=[round(float(v), 4) for v in dims])
    if cfg['kind'] == 'quad':
        rep['shoulder_height'] = round(float(max(J['topFL'][2], J['topFR'][2]) + 0.0), 4)
        rep['withers_height'] = round(float(withers(V, J)), 4)
    (D / 'check.json').write_text(json.dumps(rep, indent=1))
    print(json.dumps({k: rep[k] for k in ('file', 'kb', 'triangles', 'size_xyz', 'joints', 'facing_+Z',
                                          'feet_at_0', 'draco', 'unweighted_vertices', 'weights')}), flush=True)


def withers(V, J):
    """Sorbalda-altuera: aurreko hanken gaineko gorputzaren goialdea (zurdak barne), Y-zerrenda batean."""
    yf = (J['topFL'][1] + J['topFR'][1]) / 2
    m = np.abs(V[:, 1] - yf) < 0.04
    return V[m, 2].max()


def get_co(me):
    V = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('co', V)
    return V.reshape(-1, 3)


def tri_idx(me):
    me.calc_loop_triangles()
    T = np.zeros(len(me.loop_triangles) * 3, dtype=np.int32)
    me.loop_triangles.foreach_get('vertices', T)
    return T.reshape(-1, 3)


def evaluated_co(bpy, ob):
    dg = bpy.context.evaluated_depsgraph_get()
    e = ob.evaluated_get(dg)
    m = e.to_mesh()
    V = np.zeros(len(m.vertices) * 3)
    m.vertices.foreach_get('co', V)
    e.to_mesh_clear()
    return V.reshape(-1, 3)


def edge_stretch(me, A, B):
    E = np.zeros(len(me.edges) * 2, dtype=np.int32)
    me.edges.foreach_get('vertices', E)
    E = E.reshape(-1, 2)
    la = np.linalg.norm(A[E[:, 0]] - A[E[:, 1]], axis=1)
    lb = np.linalg.norm(B[E[:, 0]] - B[E[:, 1]], axis=1)
    r = lb / np.maximum(la, 1e-9)
    r = np.maximum(r, 1 / np.maximum(r, 1e-9))
    return float(np.percentile(r, 99)), float(np.percentile(r, 99.9)), float(r.max())


def add_emissive(bpy, mat, base, name):
    """Laba distiratsua (laranja/hori argia) → igorpen-testura; gainerakoa beltza."""
    w, h = base.size
    px = np.zeros(w * h * 4, np.float32)
    base.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    rgb = px[..., :3]
    mx, mn = rgb.max(-1), rgb.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-6)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    hue = np.degrees(np.arctan2(np.sqrt(3) * (g - b), 2 * r - g - b)) % 360
    lava = (((hue < 68) | (hue > 350)) & (sat > 0.45) & (mx > 0.55) & (r >= g))
    m = lava.astype(np.float32)
    # ertz leunak (3x3 batezbestekoa bi aldiz)
    for _ in range(2):
        p = np.pad(m, 1, mode='edge')
        m = sum(p[i:i + h, j:j + w] for i in range(3) for j in range(3)) / 9
    m = np.clip((m - 0.15) / 0.6, 0, 1)
    out = np.zeros_like(px)
    out[..., :3] = rgb * m[..., None]
    out[..., 3] = 1
    em = bpy.data.images.new(name + '_emissive', w, h, alpha=False)
    em.pixels.foreach_set(out.ravel())
    em.pack()
    em.file_format = 'JPEG'
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = em
    tn.location = (-400, -300)
    nt.links.new(tn.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 1.0
    print(f'igorpena: lava pixelak {lava.mean()*100:.1f}%', flush=True)


def skin(bpy, ob, arm, size):
    me = ob.data
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    method = 'ARMATURE_AUTO (bone heat)'

    def empties():
        return [v.index for v in me.vertices if not v.groups or max(g.weight for g in v.groups) < 1e-4]
    empty = empties()
    print('pisurik gabeko erpinak', len(empty), '/', len(me.vertices), flush=True)
    if len(empty) > 0.02 * len(me.vertices):
        print('bone heat-ek huts egin du → inguratzaileak', flush=True)
        ob.parent = None
        for vg in list(ob.vertex_groups):
            ob.vertex_groups.remove(vg)
        ob.modifiers.clear()
        for b in arm.data.bones:
            b.head_radius = b.tail_radius = 0.05 * size
            b.envelope_distance = 0.12 * size
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        arm.select_set(True)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.parent_set(type='ARMATURE_ENVELOPE')
        method = 'ARMATURE_ENVELOPE (bone heat-ek huts egin zuen)'
        empty = empties()
    if empty:   # gutxi batzuk: segmentu hurbilenaren hezurra
        segs = [(b.name, np.array(b.head_local), np.array(b.tail_local)) for b in arm.data.bones]
        V = get_co(me)
        groups = {}
        for i in empty:
            p = V[i]
            best = min(segs, key=lambda s: seg_dist(p, s[1], s[2]))[0]
            groups.setdefault(best, []).append(i)
        for bn, idx in groups.items():
            vg = ob.vertex_groups.get(bn) or ob.vertex_groups.new(name=bn)
            vg.add(idx, 1.0, 'REPLACE')
        method += f' + {len(empty)} erpin hezur hurbilenari'
    return method


def seg_dist(p, a, b):
    ab = b - a
    t = np.clip(np.dot(p - a, ab) / max(np.dot(ab, ab), 1e-12), 0, 1)
    return float(np.linalg.norm(p - (a + t * ab)))


def pose(bpy, arm, kind):
    import math as m
    from mathutils import Matrix
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    pb = arm.pose.bones

    def rotw(name, axis, deg):  # biraketa munduko ardatzean (atseden-jarrerarekiko)
        p = pb[name]
        p.rotation_mode = 'QUATERNION'
        M = p.bone.matrix_local.to_3x3()
        p.rotation_quaternion = (M.inverted() @ Matrix.Rotation(m.radians(deg), 3, axis) @ M).to_quaternion()
    if kind == 'quad':
        rotw('legFL', 'X', 28)     # aurreko ezkerra aurrera
        rotw('legBR', 'X', 28)
        rotw('legFR', 'X', -28)    # aurreko eskuina atzera
        rotw('legBL', 'X', -28)
        rotw('head', 'X', 15)      # burua behera
        rotw('tail', 'X', -35)     # buztana gora
    else:
        rotw('upperarm_L', 'Y', -60)   # ezker besoa alboetara gora
        rotw('forearm_L', 'Y', -30)
        rotw('upperarm_R', 'X', 70)    # eskuin besoa aurrera
        rotw('forearm_R', 'X', 35)
        rotw('thigh_L', 'X', 35)       # ezker hanka aurrera
        rotw('shin_L', 'X', -45)
        rotw('thigh_R', 'X', -25)      # eskuina atzera
        rotw('head', 'Z', 20)
    bpy.ops.object.mode_set(mode='OBJECT')


def setup_render(bpy, samples, V):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'  # CPU (headless, GPU/EGL gabe)
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    sc.render.resolution_x = 640
    sc.render.resolution_y = 640
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.95, 0.92, 0.86, 1)
    bg.inputs[1].default_value = 0.9
    for nm, en, rot in (('sun', 3.0, (50, -20, -30)), ('fill', 1.2, (60, 10, 150))):
        sun = bpy.data.lights.new(nm, 'SUN')
        sun.energy = en
        so = bpy.data.objects.new(nm, sun)
        so.rotation_euler = tuple(math.radians(r) for r in rot)
        sc.collection.objects.link(so)
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co


def render(bpy, V, view, path):
    from mathutils import Vector
    lo, hi = V.min(0), V.max(0)
    c = Vector(((lo + hi) / 2).tolist())
    ext = float(np.ptp(V, 0).max())
    d = 3 * ext
    dirs = {'front': (0, -1, 0.0), 'side': (1, 0, 0.0), '34': (0.71, -0.71, 0.3), 'pose34': (0.8, -0.55, 0.25),
            'back': (0, 1, 0.0)}
    co = bpy.context.scene.camera
    co.data.ortho_scale = ext * 1.18
    co.location = c + Vector(dirs[view]).normalized() * d
    co.rotation_euler = (c - co.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def render_bones(bpy, ob, arm, V, D):
    """Hezurren egiaztapena: sarea erdi-gardena eta hezurrak gorriz (aurretik eta alboan)."""
    size = float(np.ptp(V, 0).max())
    red = bpy.data.materials.new('hezur')
    red.use_nodes = True
    nt = red.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (1, 0.05, 0.02, 1)
    em.inputs['Strength'].default_value = 2
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(em.outputs[0], out.inputs[0])
    xr = bpy.data.materials.new('xray')
    xr.use_nodes = True
    bs = next(n for n in xr.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bs.inputs['Base Color'].default_value = (0.6, 0.6, 0.65, 1)
    bs.inputs['Alpha'].default_value = 0.3
    orig = ob.data.materials[0]
    ob.data.materials[0] = xr
    made = []
    for b in arm.data.bones:
        h, t = b.head_local, b.tail_local
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.012 * size, location=h, segments=12, ring_count=8)
        made.append(bpy.context.object)
        v = t - h
        bpy.ops.mesh.primitive_cylinder_add(radius=0.005 * size, depth=v.length, location=(h + t) / 2, vertices=8)
        cyl = bpy.context.object
        cyl.rotation_mode = 'QUATERNION'
        cyl.rotation_quaternion = v.to_track_quat('Z', 'Y')
        made.append(cyl)
    for o in made:
        o.data.materials.append(red)
    render(bpy, V, 'front', D / 'render_bones.png')
    render(bpy, V, 'side', D / 'render_bones_side.png')
    for o in made:
        bpy.data.objects.remove(o, do_unlink=True)
    ob.data.materials[0] = orig


if __name__ == '__main__':
    main()
