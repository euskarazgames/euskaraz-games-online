#!/usr/bin/env python3
"""HARRI · aktoreak (basurdea, neska, galdar): erreferentzia → fal-ai/flux-pro/kontext → tripo v2.5 image-to-3d.

  python3 -I tools/harri/ai/aktoreak/sortu_aktoreak.py crop [izenak]      # erreferentziak moztu eta garbitu (fal gabe)
  python3 -I tools/harri/ai/aktoreak/sortu_aktoreak.py concept <izena> [--tag r1] [--seed N] [--extra "..."]
  python3 -I tools/harri/ai/aktoreak/sortu_aktoreak.py tripo <izena> [--concept concept.png] [--seed N]
  python3 -I tools/harri/ai/aktoreak/sortu_aktoreak.py ledger              # fal eskaerak eta aurrekontua

Gakoa: saioaren proxyak txertatzen du (queue.fal.run), edo FAL_KEY ingurune-aldagaia. Ez idatzi gakorik hemen.
fal eskaera bakoitza `fal_ledger.json`-en idazten da BIDALI AURRETIK eta `<izena>/meta.json`-en (modeloa, prompt-a,
seed-a, emaitza-URL-a). Aurrekontua: MAX_FAL eskaera guztira (8); muga gaindituz gero script-ak ez du deirik egiten.
Dagoeneko sortutako fitxategiak (concept*.png, tripo.glb) ez dira berriz eskatzen.
`call()` sortu.py-koaren bertsio orokortua da (ledger-arekin); `fetch()` eta `data_uri()` sortu.py-tik berrerabiltzen dira.
"""
import argparse, fcntl, json, os, pathlib, sys, time, urllib.error, urllib.request

HERE = pathlib.Path(__file__).resolve().parent          # tools/harri/ai/aktoreak
AI = HERE.parent                                        # tools/harri/ai
ROOT = HERE.parents[3]
sys.path.insert(0, str(AI))
from sortu import fetch, data_uri  # noqa: E402  (pipeline-a berrerabili)
from PIL import Image  # noqa: E402

import numpy as np  # noqa: E402

MAX_FAL = 8
LEDGER = HERE / 'fal_ledger.json'
PLATE07 = ROOT / 'tools/harri/biblia/07_etsaiak_aliatuak_bildumagarriak.jpg'
# Galdar-en erreferentzia: bideo baten fotograma (ez dago repo-an; aldi baterako scratchpad-ean zegoen).
# Moztutako eta garbitutako bertsioa galdar/ref_crop.png-n gordetzen da, beraz hori nahikoa da berriz exekutatzeko.
GALDAR_FRAME = os.environ.get('GALDAR_FRAME', '')

KONTEXT = 'fal-ai/flux-pro/kontext'
TRIPO = 'tripo3d/tripo/v2.5/image-to-3d'

CHARS = {
    'basurdea': dict(
        src=str(PLATE07), box=(280, 115, 452, 222), up=4, white_rows=[(0, 4), (101, 107)],
        aspect='1:1', seed=41,
        prompt=('Show the exact same stylized cartoon wild boar from the image, alone, full body, standing still on all '
                'four legs in a side three-quarter view facing right, all four legs clearly visible, straight and '
                'separated from each other with clear space between them, hooves flat on the ground. Keep the same '
                'chunky body with brown bristly fur, the spiky dark brown mane of bristles along the back, the big '
                'curved ivory tusks, the pink snout, the angry eyebrows, the pointed ears and the small tufted tail. '
                'Mouth closed. Plain pure white background, soft even studio lighting, no shadow, no grass, no ground, '
                'no text, no letters, no symbols, single animal only.')),
    'neska': dict(
        src=str(PLATE07), box=(268, 350, 414, 452), up=4, white_rows=[(0, 3)],
        aspect='3:4', seed=42,
        prompt=('Show the exact same young girl from the image, alone, full body from head to feet, front view facing '
                'the camera, standing straight in a relaxed A-pose with both arms held slightly away from the body so '
                'there is clear space between the arms and the torso, legs slightly apart and visible. Keep her '
                'friendly smiling face, big brown eyes, brown hair in a long braid hanging down her back, and the '
                'yellow headband. Simple Iron Age clothes: a plain undyed natural wool tunic ending above the knees, '
                'a red scarf around the neck, a plain leather belt and simple leather sandals. No symbols, no letters, '
                'no emblems, no patterns on the clothing. Plain pure white background, soft even studio lighting, '
                'no shadow, no text, single character only.'),
        # 1. saiakera (goikoa) segurtasun-iragazkiak blokeatu zuen (positibo faltsua): adinaren/gorputzaren deskribapenik
        # gabe, arropa luzeagoarekin (galtzak: hankak bereizita, rig-erako ere hobe) errepikatu da.
        prompt_r1=('Turn this cartoon character into a full-body character design: the same character with the same '
                   'face, big brown eyes, friendly smile, brown hair in a long braid hanging down the back and the '
                   'yellow headband, shown from head to toe in a front view facing the camera, standing straight in a '
                   'neutral A-pose with both arms held a little away from the sides of the body, feet a little apart. '
                   'Simple Iron Age village clothing: an undyed natural wool tunic down to the knees, loose brown wool '
                   'trousers, a red scarf around the neck, a plain leather belt and leather sandals. No symbols, no '
                   'letters, no emblems on the clothing. Plain pure white background, soft even studio lighting, '
                   'no shadow, no text, single character only.')),
    'galdar': dict(
        src=GALDAR_FRAME, box=(500, 115, 810, 395), up=3, crosshair=True,
        aspect='1:1', seed=43,
        prompt=('Show the exact same magma golem from the image, alone, full body from head to feet, front view facing '
                'the camera, symmetrical, standing in an A-pose with both huge arms held away from the body so there '
                'is clear space between the arms and the torso, legs apart with space between them. Keep the same '
                'dark basalt rock body covered in glowing orange and yellow lava cracks, the two curved flame horns on '
                'the head, the sharp grey rock spikes on the head, shoulders and arms, the glowing yellow eyes and '
                'mouth. Remove the white crosshair and the small green mossy character in the lower left corner. '
                'Plain pure white background, soft even studio lighting, no shadow, no fire sparks, no text, '
                'no letters, no symbols, single character only.')),
}


# ---------------------------------------------------------------- ledger + fal
def _ledger_rw(fn):
    """Ledger-a blokeoarekin irakurri/idatzi (prozesu paraleloak)."""
    LEDGER.touch(exist_ok=True)
    with open(LEDGER, 'r+') as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        txt = f.read()
        led = json.loads(txt) if txt.strip() else []
        out = fn(led)
        f.seek(0)
        f.truncate()
        f.write(json.dumps(led, ensure_ascii=False, indent=1))
        fcntl.flock(f, fcntl.LOCK_UN)
    return out


def call(name, key, model, payload, wait=900):
    """fal.ai ilara (sortu.call bezala) + ledger: eskaera bidali aurretik zenbatu, mugaz gain ez bidali."""
    def reserve(led):
        if len(led) >= MAX_FAL:
            return None
        led.append({'n': len(led) + 1, 'name': name, 'key': key, 'model': model,
                    'time': time.strftime('%Y-%m-%dT%H:%M:%S'), 'status': 'SENDING'})
        return len(led) - 1
    idx = _ledger_rw(reserve)
    if idx is None:
        sys.exit(f'fal aurrekontua agortuta ({MAX_FAL} eskaera): ez da deirik egin')

    def upd(**kw):
        _ledger_rw(lambda led: led[idx].update(kw))
    hdr = {'Content-Type': 'application/json'}
    if os.environ.get('FAL_KEY'):
        hdr['Authorization'] = 'Key ' + os.environ['FAL_KEY']
    req = urllib.request.Request('https://queue.fal.run/' + model, data=json.dumps(payload).encode(), headers=hdr)
    try:
        sub = json.load(urllib.request.urlopen(req, timeout=120))
    except urllib.error.HTTPError as e:
        upd(status=f'HTTP {e.code}', error=e.read().decode(errors='replace')[:500])
        raise
    upd(status='SUBMITTED', request_id=sub.get('request_id'))
    print(name, key, model, 'request_id', sub.get('request_id'), flush=True)
    t0 = time.time()
    while time.time() - t0 < wait:
        st = json.load(urllib.request.urlopen(urllib.request.Request(sub['status_url'], headers=hdr), timeout=60))
        if st.get('status') == 'COMPLETED':
            res = json.load(urllib.request.urlopen(urllib.request.Request(sub['response_url'], headers=hdr),
                                                   timeout=120))
            upd(status='COMPLETED', seconds=round(time.time() - t0))
            return res, sub.get('request_id')
        if st.get('status') not in ('IN_QUEUE', 'IN_PROGRESS'):
            upd(status=str(st.get('status')))
            sys.exit(f'{model}: {st}')
        time.sleep(4)
    upd(status='TIMEOUT')
    sys.exit(f'{model}: denbora agortuta')


def save_meta(name, key, data):
    p = HERE / name / 'meta.json'
    p.parent.mkdir(parents=True, exist_ok=True)
    meta = json.loads(p.read_text()) if p.exists() else {}
    meta[key] = data
    p.write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    return meta


# ---------------------------------------------------------------- erreferentziak
def inpaint(arr, mask, iters=400):
    """Difusio-betegarria (Jacobi): maskarako pixelak inguruko koloreekin bete."""
    a = arr.astype(np.float64).copy()
    m = mask.copy()
    a[m] = a[~m].mean(0)
    for _ in range(iters):
        p = np.pad(a, ((1, 1), (1, 1), (0, 0)), mode='edge')
        avg = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4
        a[m] = avg[m]
    return a


def crosshair_mask(c):
    """Bideoko mira zuria (eraztuna + 4 marra): kolore-detekzioz zentroa/erradioa, gero maskara geometrikoa."""
    f = c.astype(float) / 255
    mx, mn = f.max(2), f.min(2)
    white = (mn > 0.70) & ((mx - mn) / (mx + 1e-6) < 0.18)
    ys, xs = np.nonzero(white)
    cx0, cy0 = 137, 147                       # mira gutxi gorabehera (fotogramako 637,262)
    d = np.hypot(xs - cx0, ys - cy0)
    ring = (d > 22) & (d < 42)
    xr, yr = xs[ring].astype(float), ys[ring].astype(float)
    # zirkulu-doikuntza (karratu txikienak): x²+y² = 2ax + 2by + c
    A = np.stack([2 * xr, 2 * yr, np.ones_like(xr)], 1)
    sol = np.linalg.lstsq(A, xr ** 2 + yr ** 2, rcond=None)[0]
    cx, cy = sol[0], sol[1]
    r = np.sqrt(sol[2] + cx ** 2 + cy ** 2)
    Y, X = np.mgrid[:c.shape[0], :c.shape[1]]
    dd = np.hypot(X - cx, Y - cy)
    m = np.abs(dd - r) < 5                    # eraztuna + antialiasing-aren halo-a
    tick, inner = 50, 15                      # marrak eraztunaren barrura ere sartzen dira
    m |= (np.abs(Y - cy) < 4.5) & (np.abs(X - cx) > inner) & (np.abs(X - cx) < tick)
    m |= (np.abs(X - cx) < 4.5) & (np.abs(Y - cy) > inner) & (np.abs(Y - cy) < tick)
    print(f'mira: zentroa ({cx:.1f},{cy:.1f}) r={r:.1f} pixelak={int(m.sum())}', flush=True)
    return m


def crop(name):
    cfg = CHARS[name]
    d = HERE / name
    d.mkdir(parents=True, exist_ok=True)
    out = d / 'ref_crop.png'
    if out.exists():
        return out
    if not cfg['src'] or not pathlib.Path(cfg['src']).exists():
        sys.exit(f'{name}: iturburu-irudirik ez ({cfg["src"]!r}); ezarri GALDAR_FRAME=/bidea/g_16.5.jpg')
    c = np.asarray(Image.open(cfg['src']).convert('RGB').crop(cfg['box'])).copy()
    for r0, r1 in cfg.get('white_rows', []):        # laminaren izenburu/testu-zatiak zuriz estali
        c[r0:r1] = 255
    if cfg.get('crosshair'):
        c = inpaint(c, crosshair_mask(c)).clip(0, 255).astype(np.uint8)
    im = Image.fromarray(c)
    im = im.resize((im.width * cfg['up'], im.height * cfg['up']), Image.LANCZOS)
    im.save(out)
    print(name, 'ref_crop.png', im.size, flush=True)
    return out


# ---------------------------------------------------------------- kontext
def concept(name, tag='', seed=None, extra=''):
    cfg = CHARS[name]
    d = HERE / name
    ref = crop(name)
    fn = d / (f'concept_{tag}.png' if tag else 'concept.png')
    key = f'concept_{tag}' if tag else 'concept'
    if fn.exists():
        print(fn, 'badago (ezabatu berriz eskatzeko)', flush=True)
        return fn
    seed = cfg['seed'] if seed is None else seed
    prompt = cfg.get(f'prompt_{tag}', cfg['prompt']) + (' ' + extra if extra else '')
    payload = {'prompt': prompt, 'image_url': data_uri(Image.open(ref).convert('RGB')), 'seed': seed,
               'guidance_scale': 3.5, 'aspect_ratio': cfg['aspect'], 'output_format': 'png',
               'num_images': 1, 'safety_tolerance': '2'}
    r, rid = call(name, key, KONTEXT, payload)
    url = r['images'][0]['url']
    fetch(url, fn)
    save_meta(name, key, {'model': KONTEXT, 'prompt': prompt, 'seed': seed, 'aspect_ratio': cfg['aspect'],
                          'guidance_scale': 3.5, 'url': url, 'request_id': rid, 'file': fn.name,
                          'input': f'ref_crop.png ({pathlib.Path(cfg["src"]).name or "g_16.5.jpg"}, {cfg["box"]})',
                          'has_nsfw_concepts': r.get('has_nsfw_concepts')})
    print('kontzeptua:', fn, Image.open(fn).size, flush=True)
    return fn


# ---------------------------------------------------------------- tripo
def tripo(name, concept_file='concept.png', seed=None):
    cfg = CHARS[name]
    d = HERE / name
    out = d / 'tripo.glb'
    if out.exists():
        print(out, 'badago (ezabatu berriz eskatzeko)', flush=True)
        return out
    meta = json.loads((d / 'meta.json').read_text())
    src = next((v for v in meta.values() if isinstance(v, dict) and v.get('file') == concept_file), None)
    if not src:
        sys.exit(f'{name}: {concept_file} ez dago meta.json-en')
    seed = cfg['seed'] if seed is None else seed
    payload = {'image_url': src['url'], 'texture': 'standard', 'pbr': False, 'face_limit': 9000,
               'auto_size': True, 'orientation': 'default', 'seed': seed}
    r, rid = call(name, 'tripo', TRIPO, payload, wait=1500)
    mesh = r.get('model_mesh') or r.get('base_model') or {}
    fetch(mesh['url'], out)
    if r.get('rendered_image'):
        fetch(r['rendered_image']['url'], d / 'tripo_render.webp')
    save_meta(name, 'tripo', {'model': TRIPO, 'seed': seed, 'face_limit': 9000, 'texture': 'standard', 'pbr': False,
                              'input': concept_file + ' (' + src['url'] + ')', 'task_id': r.get('task_id'),
                              'request_id': rid, 'url': mesh.get('url')})
    print('3D:', out, out.stat().st_size // 1024, 'KB', flush=True)
    return out


def show_ledger():
    led = json.loads(LEDGER.read_text()) if LEDGER.exists() else []
    for e in led:
        print(e)
    print(f'fal eskaerak: {len(led)} / {MAX_FAL}')


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cmd', choices=['crop', 'concept', 'tripo', 'ledger'])
    ap.add_argument('names', nargs='*')
    ap.add_argument('--tag', default='')
    ap.add_argument('--seed', type=int)
    ap.add_argument('--extra', default='')
    ap.add_argument('--concept', default='concept.png')
    a = ap.parse_args()
    if a.cmd == 'ledger':
        show_ledger()
    elif a.cmd == 'crop':
        for n in a.names or list(CHARS):
            crop(n)
    elif a.cmd == 'concept':
        for n in a.names:
            concept(n, a.tag, a.seed, a.extra)
    elif a.cmd == 'tripo':
        for n in a.names:
            tripo(n, a.concept, a.seed)
