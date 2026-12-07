#!/usr/bin/env python3
"""HARRI · fal.ai arte-pipeline-a (Python stdlib + Pillow).

  python3 tools/harri/ai/sortu.py tex [rock moss ...]   # testura jarraituak → public/harri/assets/tex/*.jpg
  python3 tools/harri/ai/sortu.py tex lava cliff basalt paving   # testura berriak (ebaketa minimoko josturak)
  python3 tools/harri/ai/sortu.py backdrop [kastroa laba]        # zilindro-hondoak → public/harri/assets/backdrop_*.jpg
  python3 tools/harri/ai/sortu.py harri                 # 02 lamina → kontext (A-pose) → Tripo GLB
  python3 tools/harri/ai/sortu.py azala                 # atariko azala → public/harri/assets/azala.jpg
  python3 tools/harri/ai/sortu.py seamless [izena ...]  # testurak berriz jarraitu (fal deirik gabe)

Gakoa: saioaren proxyak txertatzen du (queue.fal.run), edo FAL_KEY ingurune-aldagaia. Ez idatzi gakorik hemen.
Emaitza bakoitzak `tools/harri/ai/<izena>/meta.json` du (modeloa, prompt-a, seed-a eta URL-a).
Dagoeneko sortutako fitxategiak ez dira berriz eskatzen (ezabatu raw/concept fitxategia berriz sortzeko).
Arau finkoa: Harriren bularra harri leuna, ikurrik/letrarik gabe; irudietan testurik ez.
"""
import base64, io, json, os, pathlib, sys, time, urllib.request
from PIL import Image, ImageChops, ImageFilter

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[2]
TEX_OUT = ROOT / 'public/harri/assets/tex'
PLATE = ROOT / 'tools/harri/biblia/02_eredu_nagusia_harri_ikurrik_gabe.jpg'
CROP = (598, 18, 790, 226)  # 02 laminako aurreko ikuspegia (txandakatzearen ezkerreko irudia)

TEX_STYLE = ('uniform close-up material surface texture, the entire image is evenly covered with the same material, '
             'repeating pattern with no focal point and no empty area, orthographic view straight down, '
             'stylized hand-painted game texture, flat even diffuse lighting, no cast shadows, no vignette, '
             'warm natural colors, no text, no letters, no symbols')
TEXTURES = {
    'rock': 'solid warm tan-grey granite stone surface, fine grey and beige mineral speckles, subtle cracks, a few small pale green and ochre lichen spots',
    'moss': 'thick soft green moss carpet with small variations of yellow-green and dark green tufts',
    'grass': 'stylized lush green meadow grass seen from above, short grass blades, a few tiny scattered white daisies',
    'dirt': 'packed brown earth footpath with tiny pebbles and fine soil texture',
    'block': 'roughly dressed warm grey granite stone face, coarse granular grain, fine diagonal chisel tool marks, small chips and a few faint ochre stains',
    'thatch': 'golden straw thatch roof, long parallel bundles of dry straw running vertically',
    'wood': 'weathered grey-brown oak wooden planks running horizontally, visible grain and a few knots',
    # 2. txanda (laba-arroila, itsaslabarrak, harlauza-bideak)
    'lava': 'stylized molten lava seen from directly above: a network of glowing bright orange and yellow molten lava '
            'rivers flowing between many irregular dark charcoal-grey cooled crust plates with slightly lighter cracked '
            'edges, thin glowing cracks across the crust',
    'cliff': 'vertical rock cliff face seen straight from the front, horizontal stratified layers of warm grey and tan '
             'sedimentary rock of varied thickness, small ledges, vertical fractures, a few thin streaks of green moss '
             'running down the rock',
    'basalt': 'dark grey volcanic basalt rock surface with a warm brownish undertone, fine porous grain, small vesicle '
              'pits and subtle thin cracks',
    'paving': 'old stone paved path seen from directly above, irregular roughly rectangular flat flagstones of varied '
              'sizes with worn rounded edges, warm light grey stone with subtle beige tones, thin lines of green grass '
              'and moss growing in the narrow joints between the stones',
}
SEEDS = {'rock': 11, 'moss': 12, 'grass': 13, 'dirt': 14, 'block': 25, 'thatch': 16, 'wood': 17,
         'lava': 41, 'cliff': 42, 'basalt': 43, 'paving': 44}
# Estilo berezia (horma bertikala: aurretik ikusita, ez goitik)
TEX_STYLE_OF = {
    'cliff': ('uniform close-up material surface texture, the entire image is filled edge to edge with the same rock '
              'wall, repeating pattern with no focal point, orthographic front view, stylized hand-painted game texture, '
              'flat even diffuse lighting, no cast shadows, no vignette, warm natural colors, no text, no letters, '
              'no symbols'),
}
# Testura berriek ebaketa minimoko josturak erabiltzen dituzte (make_seamless_cut); zaharrek, lehengo metodoa.
#   flat: argi-berdintzearen indarra · overlap: gainjartze-zerrenda (%) · feather: ebakiaren lausotzea (px)
TEX_CUT = {
    'lava': {'flat': 0.35, 'overlap': 0.30, 'feather': 4, 'box': (0.06, 0.0, 0.84, 0.78)},  # behealdea lausoa
    'cliff': {'flat': 0.6, 'overlap': 0.22, 'feather': 6},
    'basalt': {'flat': 0.75, 'overlap': 0.2, 'feather': 6},
    'paving': {'flat': 0.6, 'overlap': 0.26, 'feather': 4},
}

HARRI_PROMPT = ('Show the exact same small stone golem character from the left figure (front view), alone, full body from '
                'head to feet, standing in a relaxed A-pose with both arms held slightly away from the body so there is clear '
                'space between arms and torso, legs slightly apart, facing the camera straight on, symmetrical. Keep the '
                'same warm tan-grey rounded stones, green moss and small white daisies on the head and shoulders, the same '
                'big amber eyes and friendly face. The chest is smooth natural stone with no symbols, no marks, no carvings. '
                'Plain pure white background, soft even studio lighting, no shadow, no text, single character only, '
                'remove the second figure.')
AZALA_PROMPT = ('Painterly game key art illustration, wide 16:9 landscape. The same small friendly mossy stone golem '
                'character from the reference (rounded warm grey stones, green moss with tiny white daisies on its head, big '
                'amber eyes, smooth unmarked stone chest) stands on a grassy dirt path in the foreground, smiling. Behind him '
                'on a green hill, an Iron Age Basque hillfort: round dry-stone huts with conical straw thatch roofs and a '
                'wooden palisade. Golden early morning light, soft mist, rolling green Basque mountains in the distance, '
                'wildflowers. Rich hand-painted colors, cinematic depth. No text, no letters, no logo, no symbols, no emblems.')


def call(model, payload, wait=900):
    """fal.ai ilara: bidali → status_url itxaron → response_url."""
    hdr = {'Content-Type': 'application/json'}
    if os.environ.get('FAL_KEY'):
        hdr['Authorization'] = 'Key ' + os.environ['FAL_KEY']
    req = urllib.request.Request('https://queue.fal.run/' + model, data=json.dumps(payload).encode(), headers=hdr)
    sub = json.load(urllib.request.urlopen(req, timeout=120))
    t0 = time.time()
    while time.time() - t0 < wait:
        st = json.load(urllib.request.urlopen(urllib.request.Request(sub['status_url'], headers=hdr), timeout=60))
        if st.get('status') == 'COMPLETED':
            return json.load(urllib.request.urlopen(urllib.request.Request(sub['response_url'], headers=hdr), timeout=120))
        if st.get('status') not in ('IN_QUEUE', 'IN_PROGRESS'):
            sys.exit(f'{model}: {st}')
        time.sleep(4)
    sys.exit(f'{model}: denbora agortuta')


def fetch(url, out):
    with urllib.request.urlopen(url, timeout=300) as r:
        pathlib.Path(out).write_bytes(r.read())
    return out


def save_meta(name, key, data):
    d = HERE / name
    d.mkdir(parents=True, exist_ok=True)
    p = d / 'meta.json'
    meta = json.loads(p.read_text()) if p.exists() else {}
    meta[key] = data
    p.write_text(json.dumps(meta, ensure_ascii=False, indent=1))


def data_uri(img, fmt='PNG'):
    b = io.BytesIO()
    img.save(b, fmt)
    return f'data:image/{fmt.lower()};base64,' + base64.b64encode(b.getvalue()).decode()


# ---------------------------------------------------------------- testurak
def flatten(img, strength=0.75):
    """Eskala handiko argi-aldaketak kendu (high-pass leuna): mosaikoan banda/orban errepikatuak saihesteko."""
    from PIL import ImageStat
    blur = img.filter(ImageFilter.GaussianBlur(img.width / 6))
    mean = ImageStat.Stat(img).mean
    flat = Image.new('RGB', (1, 1), tuple(int(c) for c in mean)).resize(img.size)
    diff = ImageChops.subtract(flat, blur, 1, 128)  # (mean - blur) + 128
    corr = ImageChops.add(img, diff, 1, -128)       # img + mean - blur
    return Image.blend(img, corr, strength)


TWEAK = {'rock': 0.6}  # saturazioa (rock: gris epelagoa, ez laranja)


def make_seamless(img, size=512, margin=0.06, blend=0.18):
    """Ertz-nahasketa: ertz-marjina moztu, gero eskuineko/beheko zerrenda ezkerreko/goiko ertzaren gainean
    gurutzatu (smoothstep). Emaitzaren ertz kontrakoak jatorrian aldameneko pixelak dira → jostura gabe."""
    img = img.convert('RGB')
    w, h = img.size
    m = int(w * margin)
    img = img.crop((m, m, w - m, h - m))
    img = flatten(img)
    def axis(im, horiz):
        n = im.width if horiz else im.height
        b = int(n * blend)
        out_n = n - b
        body = im.crop((0, 0, out_n, im.height)) if horiz else im.crop((0, 0, im.width, out_n))
        tail = im.crop((out_n, 0, n, im.height)) if horiz else im.crop((0, out_n, im.width, n))
        head = body.crop((0, 0, b, im.height)) if horiz else body.crop((0, 0, im.width, b))
        mask = Image.new('L', head.size)
        mp = mask.load()
        for i in range(b):
            t = i / (b - 1)
            v = int(255 * t * t * (3 - 2 * t))  # 0 → isatsa (tail), 1 → burua (head)
            for j in range(head.height if horiz else head.width):
                if horiz:
                    mp[i, j] = v
                else:
                    mp[j, i] = v
        body.paste(Image.composite(head, tail, mask), (0, 0))
        return body
    img = axis(axis(img, True), False)
    return img.resize((size, size), Image.LANCZOS)


def save_jpeg(img, path, max_kb):
    for q in (82, 78, 74, 70, 65, 60):
        b = io.BytesIO()
        img.save(b, 'JPEG', quality=q, optimize=True, progressive=True)
        if b.tell() <= max_kb * 1024:
            break
    pathlib.Path(path).write_bytes(b.getvalue())
    return q, b.tell() // 1024


def tile_check(name, img):
    t = Image.new('RGB', (img.width * 2, img.height * 2))
    for i in range(2):
        for j in range(2):
            t.paste(img, (i * img.width, j * img.height))
    t.save(HERE / 'tex' / f'{name}_2x2.jpg', quality=80)


# ---------------------------------------------------------------- ebaketa minimoko josturak (testura berriak)
def _wrap_pad(img, px_x=0, px_y=0):
    """Irudia ertzetan inguratuz (wrap) zabaldu, iragazkiek eta eskalatzeak jostura ez hausteko (px <= tamaina)."""
    w, h = img.size
    out = Image.new(img.mode, (w + 2 * px_x, h + 2 * px_y))
    for dx in ((-1, 0, 1) if px_x else (0,)):
        for dy in ((-1, 0, 1) if px_y else (0,)):
            out.paste(img, (px_x + dx * w, px_y + dy * h))
    return out


def wrap_resize(img, size, horiz=True, vert=True):
    """LANCZOS eskalatzea mosaiko gisa (3x kopiak inguruan): ertzetan ez da lerrorik sortzen."""
    w, h = img.size
    tw, th = size
    big = _wrap_pad(img, w if horiz else 0, h if vert else 0)
    big = big.resize((tw * (3 if horiz else 1), th * (3 if vert else 1)), Image.LANCZOS)
    ox, oy = (tw if horiz else 0), (th if vert else 0)
    return big.crop((ox, oy, ox + tw, oy + th))


def _seam_path(cost, w, h, lo, hi, fixed=None):
    """Kostu txikieneko bidea goitik behera (errenkada bakoitzeko x bat, 8-lotura), x ∈ [lo, hi].
    fixed: bidea x=fixed-en hasi eta amaitu (bide ziklikoa)."""
    inf = float('inf')
    prev = [inf] * w
    for x in ((fixed,) if fixed is not None else range(lo, hi + 1)):
        prev[x] = cost[0][x]
    back = []
    for y in range(1, h):
        row = cost[y]
        cur = [inf] * w
        bp = [0] * w
        for x in range(lo, hi + 1):
            best, bx = prev[x], x
            if x > lo and prev[x - 1] < best:
                best, bx = prev[x - 1], x - 1
            if x < hi and prev[x + 1] < best:
                best, bx = prev[x + 1], x + 1
            cur[x] = best + row[x]
            bp[x] = bx
        back.append(bp)
        prev = cur
    x = fixed if fixed is not None else min(range(lo, hi + 1), key=prev.__getitem__)
    total, path = prev[x], [x]
    for bp in reversed(back):
        x = bp[x]
        path.append(x)
    path.reverse()
    return path, total


def _cut_axis(im, horiz, frac, feather, cyclic, blur=1.5, step=3):
    """make_seamless-en ertz-nahasketa bera, baina smoothstep-aren ordez ebaketa minimoa (Efros-Freeman):
    gainjartze-zerrendan isatsa (tail) eta burua (head) gehien bat datozen bidetik josten dira, ertz leun estu batekin.
    Hala junturak eta geruzak ez dira bikoiztuta (mamurik gabe) agertzen. Ertz kontrakoak jatorrian aldamenekoak dira.
    cyclic: bidea beste ardatzean ere ziklikoa (bigarren pasaldia, lehenengoaren jarraitutasuna ez hausteko)."""
    n = im.width if horiz else im.height
    b = int(n * frac)
    out_n = n - b
    if horiz:
        body = im.crop((0, 0, out_n, im.height))
        tail = im.crop((out_n, 0, n, im.height))
    else:
        body = im.crop((0, 0, im.width, out_n))
        tail = im.crop((0, out_n, im.width, n))
    head = body.crop((0, 0) + tail.size)
    T = Image.Transpose.TRANSPOSE
    ht, tt = (head, tail) if horiz else (head.transpose(T), tail.transpose(T))  # zerrenda bertikala: b × L
    if blur:
        ht, tt = ht.filter(ImageFilter.GaussianBlur(blur)), tt.filter(ImageFilter.GaussianBlur(blur))
    d = ImageChops.difference(ht, tt).convert('L')
    L = d.height
    buf = d.tobytes()
    cost = [[v * v for v in buf[y * b:(y + 1) * b]] for y in range(L)]
    guard = int(3 * feather) + 2
    lo, hi = guard, b - 1 - guard
    if cyclic:
        path = min((_seam_path(cost, b, L, lo, hi, fixed=x0) for x0 in range(lo, hi + 1, step)),
                   key=lambda r: r[1])[0]
    else:
        path = _seam_path(cost, b, L, lo, hi)[0]
    buf = bytearray(b * L)
    for y, p in enumerate(path):
        buf[y * b + p + 1:(y + 1) * b] = b'\xff' * (b - p - 1)  # bidearen eskuinean burua (255)
    mask = Image.frombytes('L', (b, L), bytes(buf))
    if feather:
        if cyclic:
            pad = min(L, int(4 * feather) + 1)
            mask = _wrap_pad(mask, 0, pad).filter(ImageFilter.GaussianBlur(feather)).crop((0, pad, b, pad + L))
        else:
            mask = mask.filter(ImageFilter.GaussianBlur(feather))
    if not horiz:
        mask = mask.transpose(T)
    body.paste(Image.composite(head, tail, mask), (0, 0))
    return body


def make_seamless_cut(img, size=512, margin=0.06, overlap=0.22, feather=6, flat=0.75, box=None):
    """Ertz-marjina moztu → argia berdindu → ebaketa minimoko josturak (X, gero Y ziklikoa) → mosaiko-eskalatzea.
    box: (x0, y0, x1, y1) zatikiak; Flux-ek eremu-sakonera (lausotzea) marrazten duenean zati zorrotza bakarrik hartzeko."""
    img = img.convert('RGB')
    w, h = img.size
    m = int(w * margin)
    img = img.crop(tuple(int(f * s) for f, s in zip(box, (w, h, w, h))) if box else (m, m, w - m, h - m))
    if flat:
        img = flatten(img, flat)
    img = _cut_axis(img, True, overlap, feather, cyclic=False)
    img = _cut_axis(img, False, overlap, feather, cyclic=True)
    return wrap_resize(img, (size, size))


def tex(names):
    (HERE / 'tex').mkdir(exist_ok=True)
    TEX_OUT.mkdir(parents=True, exist_ok=True)
    for name in names or list(TEXTURES):
        raw = HERE / 'tex' / f'{name}_raw.jpg'
        if not raw.exists():
            prompt = TEXTURES[name] + '. ' + TEX_STYLE_OF.get(name, TEX_STYLE)
            r = call('fal-ai/flux/dev', {'prompt': prompt, 'image_size': 'square_hd', 'num_inference_steps': 30,
                                         'guidance_scale': 3.5, 'seed': SEEDS[name], 'num_images': 1,
                                         'enable_safety_checker': True})
            fetch(r['images'][0]['url'], raw)
            save_meta('tex', name, {'model': 'fal-ai/flux/dev', 'prompt': prompt, 'seed': SEEDS[name],
                                    'url': r['images'][0]['url']})
        seamless_one(name)


def lava_grade(img):
    """Emisio-mapa: lurrazal hoztua ia beltz epela (Flux-ek urdinxka marraztu zuen), laba urtua bere horretan.
    Beroa = R - B (laba urtuan R >> B; lurrazalean B >= R). Pixelka soilik, beraz jarraitasuna ez da hausten."""
    from PIL import ImageOps
    r, g, b = img.split()
    heat = ImageChops.subtract(r, b).point(lambda v: max(0, min(255, (v - 40) * 3)))
    crust = ImageOps.colorize(img.convert('L'), (4, 3, 3), (160, 140, 128))
    return Image.composite(img, crust, heat)


GRADE = {'lava': lava_grade}


def seamless_one(name):
    raw = HERE / 'tex' / f'{name}_raw.jpg'
    if name in TEX_CUT:
        img = make_seamless_cut(Image.open(raw), **TEX_CUT[name])
    else:
        img = make_seamless(Image.open(raw))
    if name in GRADE:
        img = GRADE[name](img)
    if name in TWEAK:
        from PIL import ImageEnhance
        img = ImageEnhance.Color(img).enhance(TWEAK[name])
    q, kb = save_jpeg(img, TEX_OUT / f'{name}.jpg', 120)
    tile_check(name, img)
    print(f'{name}.jpg  q={q}  {kb} KB', flush=True)


# ---------------------------------------------------------------- zilindro-hondoak (backdrop)
BACKDROP_STYLE = ('Stylized hand-painted video game background, painterly brushwork with soft edges, lush warm colors, '
                  'atmospheric perspective, no text, no letters, no symbols.')
BACKDROPS = {
    'kastroa': {
        'seed': 51,
        'prompt': ('Ultra-wide panoramic landscape painting seen from very far away: distant green Basque mountains with '
                   'rounded grassy ridges and pale limestone crags, deep green valleys filled with layers of soft white '
                   'morning mist, the ridges fading into pale blue-green haze in the distance, a few thin white '
                   'waterfalls far away on green cliffs, on two distant hilltops tiny Iron Age villages of round stone '
                   'huts with conical golden straw roofs surrounded by wooden palisades, warm golden morning sunlight. '
                   'The upper quarter of the image is plain clear sky with a smooth gradient from light blue at the top '
                   'to pale warm cream near the horizon, with no clouds. The bottom of the image fades into a soft pale '
                   'bank of morning mist.'),
    },
    'laba': {
        'seed': 52,
        'prompt': ('Ultra-wide panoramic landscape painting seen from very far away: a distant volcanic canyon with '
                   'towering dark basalt cliffs and tall jagged basalt rock spires standing in layered silhouettes that '
                   'recede into smoky haze, two far away volcanoes on the horizon with a faint orange glow in their '
                   'craters and thin plumes of smoke, faint glints of orange lava deep in the canyon, warm smoky amber '
                   'light. The upper quarter of the image is plain hazy sky with a smooth gradient from dusky '
                   'amber-brown at the top to bright warm amber near the horizon, with no clouds. The bottom of the '
                   'image fades into a soft bank of smoky amber haze.'),
    },
}
BACKDROP_GEN = (2048, 512)   # Flux-en eskaera: 4:1, 16ren multiploak (~1 MP, modeloaren eremu onena)
BACKDROP_OUT = (4096, 1024)


def backdrop_raw(name):
    d = HERE / 'backdrop'
    d.mkdir(exist_ok=True)
    raw = d / f'{name}_raw.png'
    if not raw.exists():
        cfg = BACKDROPS[name]
        prompt = cfg['prompt'] + ' ' + BACKDROP_STYLE
        w, h = BACKDROP_GEN
        model = 'fal-ai/flux/dev'
        r = call(model, {'prompt': prompt, 'image_size': {'width': w, 'height': h}, 'num_inference_steps': 30,
                         'guidance_scale': 3.5, 'seed': cfg['seed'], 'num_images': 1,
                         'enable_safety_checker': True, 'output_format': 'png'})
        url = r['images'][0]['url']
        tmp = d / f'{name}_raw.download'
        fetch(url, tmp)
        Image.open(tmp).convert('RGB').save(raw)
        tmp.unlink()
        save_meta('backdrop', name, {'model': model, 'prompt': prompt, 'seed': cfg['seed'],
                                     'image_size': {'width': w, 'height': h}, 'url': url})
        print('raw:', raw, Image.open(raw).size, flush=True)
    return raw


# ---------------------------------------------------------------- Harri
def harri():
    d = HERE / 'harri'
    d.mkdir(exist_ok=True)
    crop_p = d / 'plate02_crop.png'
    if not crop_p.exists():
        c = Image.open(PLATE).convert('RGB').crop(CROP)
        c.resize((c.width * 4, c.height * 4), Image.LANCZOS).save(crop_p)
    meta_p = d / 'meta.json'
    meta = json.loads(meta_p.read_text()) if meta_p.exists() else {}
    if not (d / 'concept.png').exists():
        model = 'fal-ai/flux-pro/kontext'
        r = call(model, {'prompt': HARRI_PROMPT, 'image_url': data_uri(Image.open(crop_p)), 'seed': 21,
                         'guidance_scale': 3.5, 'aspect_ratio': '3:4', 'output_format': 'png',
                         'num_images': 1, 'safety_tolerance': '2'})
        url = r['images'][0]['url']
        fetch(url, d / 'concept.png')
        save_meta('harri', 'concept', {'model': model, 'prompt': HARRI_PROMPT, 'seed': 21, 'url': url,
                                       'input': 'plate02_crop.png (02 lamina, ' + str(CROP) + ')'})
        meta = json.loads(meta_p.read_text())
        print('kontzeptua:', d / 'concept.png', flush=True)
    if not (d / 'tripo.glb').exists():
        model = 'tripo3d/tripo/v2.5/image-to-3d'
        r = call(model, {'image_url': meta['concept']['url'], 'texture': 'standard', 'pbr': False,
                         'face_limit': 12000, 'auto_size': True, 'orientation': 'default', 'seed': 21}, wait=1200)
        mesh = r.get('model_mesh') or r.get('base_model') or {}
        fetch(mesh['url'], d / 'tripo.glb')
        if r.get('rendered_image'):
            fetch(r['rendered_image']['url'], d / 'tripo_render.webp')
        save_meta('harri', 'tripo', {'model': model, 'seed': 21, 'face_limit': 12000, 'texture': 'standard',
                                     'task_id': r.get('task_id'), 'url': mesh.get('url')})
        print('3D:', d / 'tripo.glb', (d / 'tripo.glb').stat().st_size // 1024, 'KB', flush=True)


# ---------------------------------------------------------------- azala
def azala():
    d = HERE / 'azala'
    d.mkdir(exist_ok=True)
    raw = d / 'azala_raw.png'
    if not raw.exists():
        ref = HERE / 'harri' / 'concept.png'
        ref = ref if ref.exists() else HERE / 'harri' / 'plate02_crop.png'
        model = 'fal-ai/flux-pro/kontext'
        r = call(model, {'prompt': AZALA_PROMPT, 'image_url': data_uri(Image.open(ref).convert('RGB'), 'JPEG'),
                         'seed': 31, 'guidance_scale': 3.5, 'aspect_ratio': '16:9', 'output_format': 'png',
                         'num_images': 1, 'safety_tolerance': '2'})
        url = r['images'][0]['url']
        fetch(url, raw)
        save_meta('azala', 'azala', {'model': model, 'prompt': AZALA_PROMPT, 'seed': 31, 'url': url,
                                     'input': ref.name})
    img = Image.open(raw).convert('RGB')
    w, h = img.size  # 16:9 moztu eta 960x540
    th = int(w * 9 / 16)
    if th <= h:
        img = img.crop((0, (h - th) // 2, w, (h - th) // 2 + th))
    else:
        tw = int(h * 16 / 9)
        img = img.crop(((w - tw) // 2, 0, (w - tw) // 2 + tw, h))
    img = img.resize((960, 540), Image.LANCZOS)
    out = ROOT / 'public/harri/assets/azala.jpg'
    out.parent.mkdir(parents=True, exist_ok=True)
    q, kb = save_jpeg(img, out, 150)
    print(f'azala.jpg q={q} {kb} KB', flush=True)


if __name__ == '__main__':
    cmd, rest = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 1 else ('', [])
    if cmd == 'tex':
        tex(rest)
    elif cmd == 'seamless':
        for n in rest or TEXTURES:
            seamless_one(n)
    elif cmd == 'backdrop':
        backdrop(rest)
    elif cmd == 'harri':
        harri()
    elif cmd == 'azala':
        azala()
    else:
        sys.exit(__doc__)
