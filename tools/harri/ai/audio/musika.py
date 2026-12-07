#!/usr/bin/env python3
"""HARRI · musika eta giro-soinuak: fal.ai → ffmpeg + numpy → public/harri/assets/audio/*.mp3

  python3 tools/harri/ai/audio/musika.py                       # dena: fal (falta direnak) → prozesatu → egiaztatu
  python3 tools/harri/ai/audio/musika.py fal [izena[:zatia] ...]  # fal etapa bakarrik (adib. amb_laba:b)
  python3 tools/harri/ai/audio/musika.py proc [izena ...]      # raw-etatik MP3-ak berriz egin (fal deirik gabe)
  python3 tools/harri/ai/audio/musika.py check                 # azken MP3-en neurketak (iraupena, LUFS, TP, jostura)
  python3 tools/harri/ai/audio/musika.py dry                   # fal payload-ak erakutsi, deirik egin gabe

Gakoa: saioaren proxyak txertatzen du (queue.fal.run) edo FAL_KEY ingurune-aldagaia. Ez idatzi gakorik hemen.
Dauden raw fitxategiak (raw/<izena>[_a|_b].flac|mp3) ez dira berriz eskatzen: ezabatu bat berriz sortzeko.
Aurrekontua: meta.json-eko `requests` zerrendak fal eskaera guztiak zenbatzen ditu (hutsak barne); HARRI_AUDIO_MAX_REQ
(lehenetsia 9) beteta badago, ez da eskaera berririk bidaltzen.
Musika guztia originala eta instrumentala da (ElevenLabs Music, force_instrumental); ez dago ahotsik ez letrarik.
"""
import datetime, json, os, pathlib, re, subprocess, sys, tempfile
import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[3]
RAW, CHECK = HERE / 'raw', HERE / 'check'
OUT = ROOT / 'public/harri/assets/audio'
META = HERE / 'meta.json'
SR = 44100
MAX_REQ = int(os.environ.get('HARRI_AUDIO_MAX_REQ', '9'))
TP_MAX = -1.5   # dBTP azken MP3-an
TP_PRE = -2.6   # dBTP kodetu aurretik (MP3 kodeketak gailurra ~0,5–1 dB igo dezake)

MUSIC = 'fal-ai/elevenlabs/music'
SFX = 'fal-ai/elevenlabs/sound-effects/v2'
LOOPABLE = ('Loopable game background music: steady tempo and the same energy from start to end, '
            'no long intro, no fade-out, no final ending.')
NO_VOX = 'Instrumental only: no vocals, no choir, no humming.'

P_KASTROA = (
    'Instrumental video game exploration music. A warm, gentle and hopeful pastoral adventure theme: a small kind '
    'stone golem walks through sunny green meadows, old ruins and an Iron Age hillfort in the Basque mountains. '
    'Original folk melody with a Basque flavour. 90 BPM, relaxed steady 4/4 groove, D major. Lead melody on a bright '
    'three-hole wooden pipe played pipe-and-tabor style (txistu), answered by a soft, nasal, reedy double hornpipe '
    '(alboka-like). A gentle frame drum with soft jingles (pandero) and light tabor taps keep the pulse; fingerpicked '
    'plucked strings (acoustic guitar, harp, mandolin) carry the harmony over a warm soft string pad with a low cello '
    'drone. Structure: main theme, a contrasting answer phrase, then the main theme returns. ' + LOOPABLE +
    ' Natural acoustic recording, warm and clean mix. ' + NO_VOX)
P_LABA = (
    'Instrumental video game exploration music. Tense, ominous and mysterious: a volcanic canyon with glowing rivers '
    'of lava and rumbling rocks; dangerous and adventurous, not horror. 96 BPM, slow heavy 4/4 pulse, D minor. A deep '
    'sustained low drone (cellos, double basses and a low reed drone), big deep drums and low toms beating a slow '
    'powerful rhythm, a dry interlocking pattern of wooden planks struck with thick sticks (txalaparta-like wooden '
    'percussion), and ominous low brass swells (horns and trombones) that rise and fall. Sparse dark wooden flute '
    'phrases now and then. ' + LOOPABLE + ' Cinematic acoustic recording, dark and clean mix. ' + NO_VOX +
    ' No synths, no electric guitars.')
P_BORROKA = (
    'Instrumental video game boss battle music. Energetic, heroic and driving: a brave little stone golem fights a '
    'giant magma golem in a lava canyon. 130 BPM, fast driving 4/4, E minor. Fast interlocking rhythm of wooden planks '
    'struck with sticks (txalaparta-like wooden percussion) locked with powerful toms, big drums and a frame drum; an '
    'urgent staccato string ostinato; bold brass hits; and a heroic, catchy original melody on a bright wooden pipe '
    'flute (txistu-like) doubled by a reedy hornpipe (alboka-like). High energy from start to end. Loopable game '
    'battle music: steady tempo and the same intensity throughout, no intro, no fade-out, no final ending. Epic '
    'acoustic orchestral folk recording, punchy and clean mix. ' + NO_VOX + ' No synths, no electric guitars.')
P_GARAIPENA = (
    'Short instrumental victory jingle for a video game, about five seconds long: bright, warm and joyful. A quick '
    'rising triumphant flourish on a bright wooden pipe flute (txistu-like) over plucked harp and strummed acoustic '
    'guitar, a short frame drum roll and warm horns and strings, ending on a big sustained D major chord that rings '
    'out and fades away naturally. Basque folk flavour, clean warm mix. Instrumental only: no vocals.')
P_BASO = (
    'Peaceful mountain meadow ambience on a sunny morning: small songbirds chirping and singing softly near and far, '
    'a light breeze rustling through tall grass and leaves, and a gentle stream babbling quietly in the distance. '
    'Continuous, calm, steady natural field recording. No music, no voices, no footsteps, no insects.')
P_LABA_AMB = (
    'Volcanic lava canyon ambience: a deep continuous low rumble of the earth, thick molten lava slowly bubbling and '
    'popping, small rocks crackling and cracking in the heat, soft hisses of steam and occasional distant pebbles '
    'falling. Continuous, steady, ominous natural sound design. No music, no voices, no explosions.')


def music(prompt, ms):
    return MUSIC, {'prompt': prompt, 'music_length_ms': ms, 'force_instrumental': True, 'output_format': 'pcm_44100'}


def sfx(text, s=22):
    assert len(text) <= 450, len(text)
    return SFX, {'text': text, 'duration_seconds': s, 'loop': True, 'prompt_influence': 0.5,
                 'output_format': 'pcm_44100'}


# kind: jingle (begiztarik ez) · music (begizta estereoa, 128 kbps) · amb (begizta monoa, 96 kbps)
TRACKS = {
    'harri_garaipena': dict(kind='jingle', parts={'': music(P_GARAIPENA, 6000)}, lufs=-16.0, dur=(4.0, 7.0)),
    'harri_kastroa': dict(kind='music', parts={'': music(P_KASTROA, 60000)}, lufs=-16.0, loop=(32.0, 56.0)),
    'harri_laba': dict(kind='music', parts={'': music(P_LABA, 60000)}, lufs=-16.0, loop=(32.0, 56.0)),
    'harri_borroka': dict(kind='music', parts={'': music(P_BORROKA, 56000)}, lufs=-16.0, loop=(30.0, 50.0)),
    'amb_baso': dict(kind='amb', parts={'a': sfx(P_BASO), 'b': sfx(P_BASO)}, lufs=-22.0),
    'amb_laba': dict(kind='amb', parts={'a': sfx(P_LABA_AMB), 'b': sfx(P_LABA_AMB)}, lufs=-22.0),
}
XFADE = {'music': 1.5, 'amb': 2.0}


# ------------------------------------------------------------------ tresna orokorrak
def run(cmd, inp=None):
    r = subprocess.run([str(c) for c in cmd], input=inp, capture_output=True)
    if r.returncode:
        raise RuntimeError(f'{cmd[0]} huts: {r.stderr.decode(errors="replace")[-800:]}')
    return r


def load(path, ch):
    """Edozein audio → float32 (N, ch), 44,1 kHz (soxr). MP3-en gapless goiburua ffmpeg-ek errespetatzen du."""
    r = run(['ffmpeg', '-v', 'error', '-i', path, '-af', f'aresample={SR}:resampler=soxr:precision=28',
             '-ac', ch, '-f', 'f32le', '-'])
    return np.frombuffer(r.stdout, '<f4').reshape(-1, ch).copy()


def write_wav(y, path):
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', SR, '-ac', y.shape[1], '-i', '-', '-c:a', 'pcm_f32le',
         path], np.ascontiguousarray(y, '<f4').tobytes())


def probe(path):
    r = run(['ffprobe', '-v', 'error', '-show_entries', 'stream=sample_rate,channels,bit_rate,codec_name:'
             'format=duration,bit_rate', '-of', 'json', path])
    j = json.loads(r.stdout)
    s, f = j['streams'][0], j['format']
    return {'codec': s.get('codec_name'), 'sample_rate': int(s['sample_rate']), 'channels': int(s['channels']),
            'duration_s': round(float(f['duration']), 3),
            'bit_rate': int(s.get('bit_rate') or f.get('bit_rate') or 0)}


def ebur(path):
    """EBU R128 (ffmpeg ebur128, true peak 4× gainlaginketaz): (I LUFS, LRA LU, TP dBTP)."""
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(path), '-af',
                        'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], capture_output=True, text=True)
    s = r.stderr[r.stderr.rfind('Summary:'):]
    num = r'(-?[\d.]+|-inf)'
    return (float(re.search(r'I:\s+' + num + ' LUFS', s).group(1)), float(re.search(r'LRA:\s+' + num + ' LU', s).group(1)),
            float(re.search(r'Peak:\s+' + num + ' dBFS', s).group(1)))


def ebur_arr(y):
    with tempfile.TemporaryDirectory() as td:
        p = pathlib.Path(td) / 'm.wav'
        write_wav(y, p)
        return ebur(p)


def silences(path, thr=-50, d=0.5):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(path), '-af', f'silencedetect=n={thr}dB:d={d}',
                        '-f', 'null', '-'], capture_output=True, text=True)
    return [float(v) for v in re.findall(r'silence_duration: ([\d.]+)', r.stderr)]


def mono(x):
    return x.mean(axis=1) if x.ndim == 2 else x


def movavg(a, k):
    """Batez besteko mugikorra (2k+1 leihoa) 0 ardatzean, ertzak errepikatuta."""
    if k <= 0:
        return a
    p = np.pad(a, ((k + 1, k),) + ((0, 0),) * (a.ndim - 1), mode='edge')
    c = np.cumsum(p, axis=0, dtype=np.float64)
    return (c[2 * k + 1:] - c[:-2 * k - 1]) / (2 * k + 1)


def ncorr(a, b):
    a = a - a.mean()
    b = b - b.mean()
    return float((a * b).sum() / (np.sqrt((a * a).sum() * (b * b).sum()) + 1e-12))


def stft_mag(m, nfft, hop):
    win = np.hanning(nfft).astype(np.float32)
    v = np.lib.stride_tricks.sliding_window_view(m.astype(np.float32), nfft)[::hop]
    S = np.empty((len(v), nfft // 2 + 1), np.float32)
    for i in range(0, len(v), 256):
        S[i:i + 256] = np.abs(np.fft.rfft(v[i:i + 256] * win, axis=1))
    return S


def logmag(S):
    return np.log1p(S * (1000.0 / (S.max() + 1e-12)))


def onset_env(m, nfft, hop):
    L = logmag(stft_mag(m, nfft, hop))
    o = np.concatenate([[0.0], np.maximum(np.diff(L, axis=0), 0).sum(1)])
    return o - movavg(o[:, None], int(0.5 * SR / hop))[:, 0]


def chroma(S, nfft):
    f = np.fft.rfftfreq(nfft, 1 / SR)
    sel = np.where((f >= 55) & (f <= 5000))[0]
    C = np.zeros((len(f), 12), np.float32)
    C[sel, np.mod(np.round(12 * np.log2(f[sel] / 440.0)).astype(int) + 9, 12)] = 1  # 0 = C
    return logmag(S) @ C


def bands_db(S, nfft, nb=24):
    f = np.fft.rfftfreq(nfft, 1 / SR)
    e = np.geomspace(40, 16000, nb + 1)
    B = np.zeros((len(f), nb), np.float32)
    for i in range(nb):
        B[(f >= e[i]) & (f < e[i + 1]), i] = 1
    B /= np.maximum(B.sum(0), 1)
    return 10 * np.log10((S.astype(np.float64) ** 2) @ B + 1e-12)


def l2n(a):
    return a / (np.linalg.norm(a, axis=1, keepdims=True) + 1e-9)


def xf_gains(n, r):
    """Gurutze-nahasketa (0→1): korrelazioaren araberako potentzia konstantea (r=0 → sin/cos, r=1 → lineala)."""
    t = np.arange(n) / n
    fi = np.sin(0.5 * np.pi * t) ** 2
    fo = 1 - fi
    r = min(max(r, 0.0), 1.0)
    k = np.sqrt(fi ** 2 + fo ** 2 + 2 * r * fi * fo)
    return (fi / k).astype(np.float32), (fo / k).astype(np.float32)


def trim(x, rel_db=-50.0):
    """Hasierako/amaierako isiltasuna kendu (gailurrarekiko -50 dB), 2 ms-ko marjinarekin."""
    a = np.abs(x).max(axis=1)
    idx = np.where(a > a.max() * 10 ** (rel_db / 20))[0]
    s, e = max(idx[0] - int(0.002 * SR), 0), min(idx[-1] + int(0.002 * SR), len(x))
    return x[s:e], s / SR, (len(x) - e) / SR


# ------------------------------------------------------------------ begiztak
HOP, NFFT = 512, 4096


def fr(sec):
    return int(round(sec * SR / HOP))


def find_loop(x, lo_s, hi_s, xf_s):
    """Begizta-puntuak bilatu: A (hasiera) eta L (luzera) non x[A+L…] ≈ x[A…] (kroma + tinbrea + maila),
    gero erritmoa lerrokatu (onset-ak, 2,9 ms) eta fasea fintu (uhina, ±1,5 ms)."""
    m = mono(x)
    S = stft_mag(m, NFFT, HOP)
    nF = len(S)
    ch = l2n(movavg(chroma(S, NFFT), 8))
    bd = bands_db(S, NFFT)
    shape = l2n(movavg(bd - bd.mean(1, keepdims=True), 8))
    Fz = np.hstack([ch, 0.8 * shape]).astype(np.float32)
    M = (Fz @ Fz.T) / 1.64
    lv = 10 * np.log10((S.astype(np.float64) ** 2).mean(1) + 1e-12)
    lvs = movavg(lv[:, None], fr(0.25))[:, 0]
    env = movavg(lv[:, None], fr(0.5))[:, 0]
    med = np.median(env[int(.2 * nF):int(.8 * nF)])
    ok = np.where(env > med - 6)[0]          # maila egonkorreko eremua (intro/amaiera ahulak kanpoan)
    k1, k2 = fr(1.0), fr(xf_s + 3.0)
    a_lo = max(ok[0] + fr(1.0), k1)
    b_end = min(ok[-1] - fr(0.5), nF - 1)
    cands = []
    for l in range(fr(lo_s), fr(hi_s) + 1):
        a_hi = b_end - l - k2
        if a_hi <= a_lo:
            continue
        d = np.diagonal(M, offset=l)
        e = np.abs(lvs[:-l] - lvs[l:])
        cd = np.concatenate([[0.0], np.cumsum(d, dtype=np.float64)])
        ce = np.concatenate([[0.0], np.cumsum(e)])
        a = np.arange(a_lo, a_hi)
        s = (cd[a + k2] - cd[a - k1] - 0.02 * (ce[a + k2] - ce[a - k1])) / (k1 + k2)
        i = int(s.argmax())
        cands.append((float(s[i]), int(a[i]), l))
    if not cands:
        raise RuntimeError('begizta-hautagairik ez (audioa laburregia?)')
    cands.sort(reverse=True)
    picked = []
    for c in cands:
        if all(abs(c[2] - p[2]) > fr(0.25) for p in picked):
            picked.append(c)
        if len(picked) >= 40:
            break
    # erritmo-lerrokatzea onset-ekin (hop 128 = 2,9 ms)
    o = onset_env(m, 1024, 128)
    k1o, k2o = int(1.0 * SR / 128), int((xf_s + 3.0) * SR / 128)
    best = None
    for sc, a, l in picked:
        A, L = a * HOP + NFFT // 2, l * HOP
        ja = (A - 512) // 128
        ref = o[ja - k1o:ja + k2o]
        rc, dl = -2.0, 0
        for d in range(-16, 17):
            jb = ja + L // 128 + d
            if jb - k1o < 0 or jb + k2o > len(o):
                continue
            c = ncorr(ref, o[jb - k1o:jb + k2o])
            if c > rc:
                rc, dl = c, d
        L += dl * 128
        if A + L + int((xf_s + 0.1) * SR) > len(x):
            continue
        tot = sc + 0.3 * rc + 0.003 * L / SR
        if best is None or tot > best['score']:
            best = dict(score=tot, sim=sc, onset_corr=rc, A=A, L=L)
    A, L = best['A'], best['L']
    X = int(xf_s * SR)
    # fase-fintzea (±64 lagin) gurutze-nahasketa eremuan
    ref = m[A:A + X]
    c0 = ncorr(ref, m[A + L:A + L + X])
    cb, db = c0, 0
    for d in range(-64, 65):
        if A + L + d + X > len(m):
            break
        c = ncorr(ref, m[A + L + d:A + L + d + X])
        if c > cb:
            cb, db = c, d
    if cb > c0 + 0.05:
        L += db
    best.update(L=L, X=X, wave_corr=round(max(cb, c0) if cb > c0 + 0.05 else c0, 3),
                sim=round(best['sim'], 3), onset_corr=round(best['onset_corr'], 3), score=round(best['score'], 3))
    return best


def make_loop(x, A, L, X):
    """y = x[A:A+L]; hasierako X laginetan x[A+L…] (begiztaren jarraipena) x[A…]-rekin gurutzatzen da.
    Beraz y[-1] = x[A+L-1] eta y[0] = x[A+L]: jostura jatorrizko seinalean bertan jarraitua da."""
    B = A + L
    r = ncorr(mono(x[A:A + X]), mono(x[B:B + X]))
    fi, fo = xf_gains(X, r)
    y = x[A:B].copy()
    y[:X] = fi[:, None] * x[A:A + X] + fo[:, None] * x[B:B + X]
    return y, r


def quiet_edge(m, X, at_end, search_s=2.0):
    """Gurutze-nahasketarako leiho lasaiena (onset gutxien) clip-aren hasieran/amaieran."""
    o = np.maximum(onset_env(m, 1024, 128), 0)
    cs = np.concatenate([[0.0], np.cumsum(o)])
    w = X // 128
    n = int(search_s * SR / 128)
    if at_end:
        ends = np.arange(len(o) - n, len(o) + 1)
        e = ends[int(np.argmin(cs[ends] - cs[ends - w]))]
        return min(len(m), e * 128 + 512)
    starts = np.arange(0, n + 1)
    return int(starts[int(np.argmin(cs[starts + w] - cs[starts]))] * 128)


def stitch(clips, X):
    """Bi clip (edo gehiago) begizta zirkular batean: A … ⨯ B … ⨯ (A-ra itzuli). Lotura bakoitza leiho lasaienean."""
    segs, cuts = [], []
    for c in clips:
        s, e = quiet_edge(c, X, False), quiet_edge(c, X, True)
        segs.append(c[s:e])
        cuts.append((round(s / SR, 3), round(e / SR, 3)))
    parts, rs = [], []
    for i, cur in enumerate(segs):
        nxt = segs[(i + 1) % len(segs)]
        parts.append(cur[X:len(cur) - X])
        r = ncorr(cur[-X:], nxt[:X])
        fi, fo = xf_gains(X, r)
        parts.append(fo * cur[-X:] + fi * nxt[:X])
        rs.append(round(r, 3))
    return np.concatenate(parts), cuts, rs


def seam_stats(y):
    """Josturaren egiaztapena (y[-1] → y[0]): jauzia vs |Δy|-ren p99,9, eta HF energiaren pertzentila josturan."""
    y = y if y.ndim == 2 else y[:, None]
    d = np.abs(np.diff(y, axis=0)).max(axis=1)
    p999 = float(np.percentile(d, 99.9))
    jump = float(np.abs(y[0] - y[-1]).max())
    yy = np.concatenate([y[-1:], y, y[:1]])
    e = ((yy[2:] - 2 * yy[1:-1] + yy[:-2]) ** 2).sum(axis=1)
    w = int(0.002 * SR)
    c = np.cumsum(np.concatenate([e[-w:], e, e[:w]]))
    E = c[2 * w:] - np.concatenate([[0.0], c[:-2 * w - 1]])   # zentratutako leihoa (2w+1), zirkularra
    return {'jump': round(jump, 5), 'p99_9_step': round(p999, 5), 'jump_ratio': round(jump / (p999 + 1e-12), 3),
            'hf_pct': round(float((E < E[0]).mean() * 100), 1),
            'hf_ratio_p99': round(float(E[0] / (np.percentile(E, 99) + 1e-12)), 3)}


# ------------------------------------------------------------------ maila
def tp_env(y, circular, os_=4):
    """Lagin bakoitzeko true-peak estimazioa (FFT bidezko 4× gainlaginketa; begiztetan zirkularra)."""
    pad = 0 if circular else 4096
    yy = np.pad(y, ((pad, pad), (0, 0))) if pad else y
    n = len(yy)
    pk = np.zeros(n)
    for c in range(yy.shape[1]):
        Y = np.fft.rfft(yy[:, c].astype(np.float64))
        Z = np.zeros(n * os_ // 2 + 1, complex)
        Z[:len(Y)] = Y
        up = np.fft.irfft(Z, n * os_) * os_
        pk = np.maximum(pk, np.abs(up).reshape(n, os_).max(axis=1))
    return pk[pad:n - pad] if pad else pk


def limit(y, ceil_db, circular, blk=32, hold_ms=20):
    """True-peak mugatzaile leuna (aurrera begiratuz): g ≤ c/tp beti; begiztetan zirkularra (josturan jarraitua)."""
    c = 10 ** (ceil_db / 20)
    for _ in range(4):
        pk = tp_env(y, circular)
        if pk.max() <= c:
            break
        r = np.minimum(1.0, c / np.maximum(pk, 1e-9))
        n = len(r)
        nb = -(-n // blk)
        rb = np.pad(r, (0, nb * blk - n), constant_values=1.0).reshape(nb, blk).min(axis=1)
        K = max(3, int(hold_ms * SR / 1000 / blk))
        H = (K - 1) // 2
        mode = 'wrap' if circular else 'edge'
        mm = np.lib.stride_tricks.sliding_window_view(np.pad(rb, K, mode=mode), 2 * K + 1).min(axis=1)
        for _ in range(2):  # bi batez besteko mugikor (H + H ≤ K - 1) → g ≤ r
            p = np.pad(mm, (H + 1, H), mode=mode)
            cs = np.cumsum(p)
            mm = (cs[2 * H + 1:] - cs[:-2 * H - 1]) / (2 * H + 1)
        g = np.interp(np.arange(n), np.arange(nb) * blk + blk / 2, mm)
        y = (y * g[:, None]).astype(np.float32)
    return y


def normalize(y, target, circular, ceil=TP_PRE):
    """Irabazi lineala target LUFS-era; true peak `ceil` gainetik badago, mugatzailea eta berriz neurtu."""
    for _ in range(6):
        I, lra, tp = ebur_arr(y)
        if abs(I - target) <= 0.1 and tp <= ceil:
            break
        g = target - I
        y = (y * 10 ** (g / 20)).astype(np.float32)
        if tp + g > ceil:
            y = limit(y, ceil - 0.3, circular)
    return y, (I, lra, tp)


def finish(y, target, circular, out, br):
    """Normalizatu → MP3 → MP3 deskodetua neurtu; LUFS ±0,15 edo TP > TP_MAX bada, zuzendu eta berriz kodetu."""
    ceil = TP_PRE
    y, _ = normalize(y, target, circular, ceil)
    for it in range(4):
        encode(y, out, br)
        I, lra, tp = ebur(out)
        if abs(I - target) <= 0.15 and tp <= TP_MAX - 0.1:
            break
        if tp > TP_MAX - 0.1:
            ceil -= tp - (TP_MAX - 0.4)
        y = (y * 10 ** ((target - I) / 20)).astype(np.float32)
        y = limit(y, ceil - 0.3, circular)
    return y, {'lufs': I, 'lra': lra, 'true_peak_dbtp': tp, 'ceiling_pre_dbtp': round(ceil, 2), 'passes': it + 1}


def encode(y, out, br):
    with tempfile.TemporaryDirectory() as td:
        w = pathlib.Path(td) / 'e.wav'
        write_wav(y, w)
        run(['ffmpeg', '-v', 'error', '-y', '-i', w, '-c:a', 'libmp3lame', '-b:a', f'{br}k', '-compression_level', 2,
             '-ar', SR, '-ac', y.shape[1], '-map_metadata', -1, '-id3v2_version', 0, '-write_id3v1', 0,
             '-write_xing', 1, out])


# ------------------------------------------------------------------ analisia (ebidentzia, ez entzumena)
KS_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
KS_MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
NOTE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']


def analyse(y):
    m = mono(y)
    S = stft_mag(m, 4096, 1024)
    f = np.fft.rfftfreq(4096, 1 / SR)
    P = S.astype(np.float64) ** 2
    tot = P.sum()
    cm = chroma(S, 4096).mean(0)
    keys = sorted(((ncorr(np.roll(np.array(p), k), cm), NOTE[k] + md) for k in range(12)
                   for p, md in ((KS_MAJ, ' maj'), (KS_MIN, ' min'))), reverse=True)
    o = np.maximum(onset_env(m, 2048, 512), 0)
    fps = SR / 512
    F = np.fft.rfft(o - o.mean(), 2 * len(o))
    ac = np.fft.irfft(np.abs(F) ** 2)[:len(o)]
    bpms = np.arange(60.0, 200.0, 0.5)
    lag = 60 * fps / bpms
    sc = np.interp(lag, np.arange(len(ac)), ac) / ac[0]
    tempo = sorted(zip(sc, bpms), reverse=True)
    top = [float(tempo[0][1])]
    for s_, b in tempo[1:]:
        if all(abs(b - t) > 8 for t in top):
            top.append(float(b))
        if len(top) == 2:
            break
    return {'centroid_hz': int((P @ f).sum() / tot), 'below_150hz_pct': round(float(100 * P[:, f < 150].sum() / tot), 1),
            'above_4khz_pct': round(float(100 * P[:, f > 4000].sum() / tot), 2), 'key': keys[0][1],
            'key_corr': round(keys[0][0], 2), 'tempo_bpm': top}


# ------------------------------------------------------------------ fal
def load_meta():
    return json.loads(META.read_text()) if META.exists() else {'requests': [], 'outputs': {}}


def save_meta(meta):
    meta['budget'] = {'max': MAX_REQ, 'used': len(meta['requests'])}
    META.write_text(json.dumps(meta, ensure_ascii=False, indent=1))


def stem(name, part):
    return name + (f'_{part}' if part else '')


def raw_of(name, part):
    for ext in ('.flac', '.mp3'):
        p = RAW / (stem(name, part) + ext)
        if p.exists():
            return p
    return None


def jobs(sel):
    out = []
    for name, t in TRACKS.items():
        for part in t['parts']:
            if not sel or name in sel or f'{name}:{part}' in sel:
                out.append((name, part))
    return out


def store_raw(tmp, st, payload):
    """Deskarga gorde: PCM gordina/WAV → FLAC (galerarik gabe), MP3/FLAC → bere horretan."""
    head = tmp.read_bytes()[:4]
    fmt = payload.get('output_format', 'mp3')
    if head == b'fLaC' or (head[:3] == b'ID3' and fmt.startswith('mp3')) or (fmt.startswith('mp3') and head[:4] != b'RIFF'):
        dest = RAW / (st + ('.flac' if head == b'fLaC' else '.mp3'))
        tmp.replace(dest)
        src_fmt = 'flac' if head == b'fLaC' else 'mp3'
    else:
        dest = RAW / (st + '.flac')
        if head in (b'RIFF', b'OggS'):
            src, src_fmt = ['-i', tmp], 'wav' if head == b'RIFF' else 'ogg'
        else:  # PCM gordina s16le: kanal-kopurua eskatutako iraupenetik
            exp = payload.get('music_length_ms', 0) / 1000 or payload.get('duration_seconds') or 10
            n = tmp.stat().st_size / 2
            chn = 2 if abs(n / (2 * SR) - exp) < abs(n / SR - exp) else 1
            src, src_fmt = ['-f', 's16le', '-ar', SR, '-ac', chn, '-i', tmp], f'pcm_s16le {SR} Hz {chn}ch'
        run(['ffmpeg', '-v', 'error', '-y', *src, '-c:a', 'flac', '-compression_level', 8, dest])
        tmp.unlink()
    return dest, {'source_format': src_fmt, **probe(dest)}


def fal_stage(sel=None, dry=False):
    RAW.mkdir(parents=True, exist_ok=True)
    meta = load_meta()
    if not dry:
        import urllib.error
        sys.dont_write_bytecode = True       # ez idatzi __pycache__ tools/harri/ai/-n
        sys.path.insert(0, str(HERE.parent))
        from sortu import call, fetch       # fal ilara (proxyak gakoa txertatzen du)
    for name, part in jobs(sel):
        model, payload = TRACKS[name]['parts'][part]
        st = stem(name, part)
        if raw_of(name, part):
            print(f'  {st}: raw badago, ez da eskatzen', flush=True)
            continue
        if dry:
            print(f'  {st}: {model} {json.dumps(payload, ensure_ascii=False)[:400]}…')
            continue
        if len(meta['requests']) >= MAX_REQ:
            print(f'  {st}: AUREKONTUA BETETA ({MAX_REQ} eskaera) — ez da bidaltzen', flush=True)
            continue
        e = {'n': len(meta['requests']) + 1, 'name': name, 'part': part or None, 'model': model,
             'prompt': payload.get('prompt') or payload.get('text'), 'seed': payload.get('seed'),
             'seed_note': 'endpoint-ak ez du seed parametrorik' if 'seed' not in payload else None,
             'input': {k: v for k, v in payload.items() if k not in ('prompt', 'text')},
             'time': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')}
        meta['requests'].append(e)
        save_meta(meta)  # bidali aurretik zenbatu (aurrekontua)
        print(f'  {st}: fal → {model} (eskaera {e["n"]}/{MAX_REQ})', flush=True)
        try:
            r = call(model, payload)
            f = r.get('audio') or r.get('audio_file')
            e['url'] = f['url']
            e['response_file'] = {k: v for k, v in f.items() if k != 'url'}
            tmp = RAW / (st + '.part')
            fetch(f['url'], tmp)
            dest, info = store_raw(tmp, st, payload)
            e.update(status='ok', raw=str(dest.relative_to(HERE)), **info)
            print(f'    ok: {dest.name} {info}', flush=True)
        except SystemExit as ex:
            e.update(status='failed', error=str(ex))
        except urllib.error.HTTPError as ex:
            e.update(status='failed', error=f'HTTP {ex.code}: {ex.read()[:1500].decode(errors="replace")}')
        except Exception as ex:  # noqa: BLE001 — huts guztiak meta.json-en gorde
            e.update(status='failed', error=repr(ex))
        if e.get('status') != 'ok':
            print(f'    HUTS: {e.get("error")}', flush=True)
        save_meta(meta)


# ------------------------------------------------------------------ prozesatu
def proc_one(name, meta):
    t = TRACKS[name]
    kind = t['kind']
    raws = [(p, raw_of(name, p)) for p in t['parts']]
    raws = [(p, r) for p, r in raws if r]
    if not raws:
        print(f'  {name}: raw-ik ez, saltatu', flush=True)
        return
    OUT.mkdir(parents=True, exist_ok=True)
    info = {'kind': kind, 'sources': [str(r.relative_to(HERE)) for _, r in raws]}
    if kind == 'jingle':
        x, t0, t1 = trim(load(raws[0][1], 2), -55)
        a = np.abs(x).max(axis=1)
        env = 20 * np.log10(movavg(a[:, None], int(0.01 * SR))[:, 0] + 1e-9) - 20 * np.log10(a.max())
        end = int(np.where(env > -45)[0][-1]) + int(0.05 * SR)       # akorde-isatsaren amaiera naturala
        end = min(end, len(x), int(t['dur'][1] * SR))
        y = x[:end].copy()
        tail_db = float(env[max(end - int(0.25 * SR), 0):end].max())
        fo = int((0.9 if tail_db > -24 else 0.25) * SR)               # moztua bada, fade luzeagoa
        y[:int(0.004 * SR)] *= np.linspace(0, 1, int(0.004 * SR), dtype=np.float32)[:, None]
        y[-fo:] *= (np.cos(np.linspace(0, np.pi / 2, fo)) ** 2).astype(np.float32)[:, None]
        info.update(trim_start_s=round(t0, 3), end_s=round(t0 + end / SR, 3), tail_db=round(tail_db, 1),
                    fade_out_s=round(fo / SR, 2))
        circ, br = False, 128
    elif kind == 'music':
        x, t0, t1 = trim(load(raws[0][1], 2))
        lp = find_loop(x, *t['loop'], XFADE['music'])
        y, r = make_loop(x, lp['A'], lp['L'], lp['X'])
        info.update(trim_start_s=round(t0, 3), trim_end_s=round(t1, 3),
                    loop={'src_start_s': round((lp['A']) / SR + t0, 3),
                          'src_end_s': round((lp['A'] + lp['L']) / SR + t0, 3),
                          'length_samples': int(lp['L']), 'length_s': round(lp['L'] / SR, 4),
                          'crossfade_s': XFADE['music'], 'xfade_corr': round(r, 3),
                          'similarity': lp['sim'], 'onset_corr': lp['onset_corr'], 'wave_corr': lp['wave_corr']})
        circ, br = True, 128
    else:  # amb
        X = int(XFADE['amb'] * SR)
        clips = []
        for _, r in raws:
            c = mono(load(r, 2))
            g = 10 ** ((t['lufs'] - ebur_arr(c[:, None])[0]) / 20)   # clip-ak maila berera lotu aurretik
            clips.append((c * g).astype(np.float32))
        if len(clips) > 1:
            y, cuts, rs = stitch(clips, X)
            info.update(stitch={'clip_cuts_s': cuts, 'xfade_corr': rs, 'crossfade_s': XFADE['amb']})
        else:
            c = clips[0]
            st = seam_stats(c[:, None])
            if st['jump_ratio'] < 1.0 and st['hf_pct'] < 99.0:
                y = c                                               # ElevenLabs loop=true jostura garbia
                info.update(loop={'native': True, 'seam': st})
            else:
                y, r = make_loop(c[:, None], 0, len(c) - X, X)
                y = y[:, 0]
                info.update(loop={'native': False, 'seam_raw': st, 'crossfade_s': XFADE['amb'], 'xfade_corr': round(r, 3)})
        y, circ, br = y[:, None], True, 96
    out = OUT / f'{name}.mp3'
    y, info['level'] = finish(y, t['lufs'], circ, out, br)
    info['seam_master'] = seam_stats(y) if circ else None
    info['length_samples'] = len(y)
    info['analysis'] = analyse(y)
    meta['outputs'][out.name] = info
    print(f'  {out.name}: {len(y) / SR:.2f} s · {json.dumps(info, ensure_ascii=False)[:600]}', flush=True)


def check_one(path, meta):
    info = meta['outputs'].setdefault(path.name, {})
    pr = probe(path)
    I, lra, tp = ebur(path)
    d = load(path, pr['channels'])
    res = {**pr, 'decoded_samples': len(d), 'lufs': I, 'lra': lra, 'true_peak_dbtp': tp,
           'size_bytes': path.stat().st_size, 'silences_over_0_5s': silences(path)}
    if info.get('kind') != 'jingle':
        res['seam_mp3'] = seam_stats(d)
    info['final'] = res
    return res


def check_all(meta):
    rows, total = [], 0
    for p in sorted(OUT.glob('*.mp3')):
        r = check_one(p, meta)
        total += r['size_bytes']
        CHECK.mkdir(parents=True, exist_ok=True)
        run(['ffmpeg', '-v', 'error', '-y', '-i', p, '-lavfi', 'showspectrumpic=s=900x240:legend=1:fscale=log:scale=log',
             CHECK / (p.stem + '.png')])
        seam = r.get('seam_mp3') or {}
        rows.append(f'| {p.name} | {r["duration_s"]:.2f} s | {r["lufs"]:.1f} | {r["true_peak_dbtp"]:.1f} | '
                    f'{r["lra"]:.1f} | {r["channels"]}ch {r["bit_rate"] // 1000} kbps | {r["size_bytes"] / 1024:.0f} KB | '
                    f'{seam.get("jump_ratio", "–")} / {seam.get("hf_pct", "–")} |')
    print('| fitxategia | iraupena | LUFS | TP dBTP | LRA | formatua | tamaina | jostura (jauzia/p99,9 · HF %) |')
    print('|---|---|---|---|---|---|---|---|')
    print('\n'.join(rows))
    print(f'GUZTIRA: {total / 1024:.0f} KB ({total / 1048576:.2f} MB) · fal eskaerak: {len(meta["requests"])}/{MAX_REQ}')
    meta['total_bytes'] = total


if __name__ == '__main__':
    cmd, rest = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 1 else ('all', [])
    meta = load_meta()
    if cmd in ('all', 'fal', 'dry'):
        fal_stage(rest if cmd != 'all' else None, dry=cmd == 'dry')
        meta = load_meta()
    if cmd in ('all', 'proc'):
        for n in (rest if cmd == 'proc' and rest else TRACKS):
            proc_one(n, meta)
        save_meta(meta)
    if cmd in ('all', 'proc', 'check'):
        check_all(meta)
        save_meta(meta)
    if cmd not in ('all', 'fal', 'proc', 'check', 'dry'):
        sys.exit(__doc__)
