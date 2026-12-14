"""Original, copyright-free lo-fi background beat, synthesized fresh for every video.

No samples or external tracks are used, so Content ID can never claim it.
Each video gets its own key, tempo, chord loop and drum pattern from the seed.
"""
import numpy as np

SR = 24000

PROGRESSIONS = [  # semitone offsets of chord roots + minor/major flags
    [(0, "m"), (8, "M"), (3, "M"), (10, "M")],   # i  VI III VII
    [(0, "m"), (5, "m"), (8, "M"), (7, "M")],    # i  iv VI  V
    [(0, "M"), (9, "m"), (5, "M"), (7, "M")],    # I  vi IV  V
    [(0, "m"), (10, "M"), (8, "M"), (10, "M")],  # i  VII VI VII
]


def _note(freq, dur, kind="pad"):
    t = np.arange(int(dur * SR)) / SR
    if kind == "pad":
        w = (np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(2 * np.pi * freq * 2.003 * t)
             + 0.15 * np.sin(2 * np.pi * freq * 3.01 * t))
        env = np.minimum(1, t / 0.25) * np.exp(-t * 0.6)
    elif kind == "bass":
        w = np.sin(2 * np.pi * freq * t) + 0.2 * np.sin(2 * np.pi * freq * 2 * t)
        env = np.minimum(1, t / 0.01) * np.exp(-t * 2.5)
    else:  # pluck
        w = np.sign(np.sin(2 * np.pi * freq * t)) * 0.3 + np.sin(2 * np.pi * freq * t)
        env = np.minimum(1, t / 0.005) * np.exp(-t * 7)
    return (w * env).astype(np.float32)


def _kick(rng):
    t = np.arange(int(0.35 * SR)) / SR
    f = 110 * np.exp(-t * 18) + 45
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9)).astype(np.float32)


def _hat(rng):
    t = np.arange(int(0.06 * SR)) / SR
    n = rng.standard_normal(len(t)).astype(np.float32)
    n = np.diff(n, prepend=0)  # crude high-pass
    return n * np.exp(-t * 70).astype(np.float32) * 0.5


def _snare(rng):
    t = np.arange(int(0.2 * SR)) / SR
    n = rng.standard_normal(len(t)).astype(np.float32)
    return (n * np.exp(-t * 22) * 0.6 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30) * 0.4).astype(np.float32)


def _add(buf, sig, pos):
    i = int(pos * SR)
    if i >= len(buf):
        return
    j = min(len(buf), i + len(sig))
    buf[i:j] += sig[: j - i]


def make_beat(duration, seed):
    rng = np.random.default_rng(seed)
    bpm = int(rng.integers(84, 100))
    beat = 60 / bpm
    root = 110 * 2 ** (int(rng.integers(0, 7)) / 12)  # A2..E3
    prog = PROGRESSIONS[int(rng.integers(len(PROGRESSIONS)))]
    swing = 0.06 * beat
    buf = np.zeros(int((duration + 2) * SR), dtype=np.float32)
    kick, snare, hat = _kick(rng), _snare(rng), _hat(rng)
    hat_pattern = rng.random(8) > 0.25
    bar = 4 * beat
    nbars = int(duration / bar) + 2
    for b in range(nbars):
        t0 = b * bar
        semi, q = prog[b % len(prog)]
        f = root * 2 ** (semi / 12)
        third = 3 if q == "m" else 4
        for iv in (0, third, 7, 10 if q == "m" else 11):
            _add(buf, _note(f * 2 * 2 ** (iv / 12), bar * 1.05, "pad") * 0.10, t0)
        _add(buf, _note(f, beat * 1.5, "bass") * 0.35, t0)
        _add(buf, _note(f, beat * 1.2, "bass") * 0.25, t0 + 2.5 * beat)
        for k in range(4):
            if k in (0, 2) or (k == 3 and rng.random() < 0.3):
                _add(buf, kick * 0.8, t0 + k * beat)
            if k in (1, 3):
                _add(buf, snare * 0.35, t0 + k * beat)
        for k in range(8):
            if hat_pattern[k]:
                _add(buf, hat * (0.25 if k % 2 else 0.35), t0 + k * beat / 2 + (swing if k % 2 else 0))
        if rng.random() < 0.5:  # small melodic pluck
            iv = int(rng.choice([0, third, 7, 12]))
            _add(buf, _note(f * 4 * 2 ** (iv / 12), beat, "pluck") * 0.08, t0 + beat * int(rng.integers(0, 4)))
    buf = buf[: int(duration * SR)]
    # warm low-pass (one-pole) for lo-fi feel
    out = np.empty_like(buf)
    a, y = 0.35, 0.0
    for i, x in enumerate(buf):
        y += a * (x - y)
        out[i] = y
    fade = int(1.0 * SR)
    out[:int(0.3 * SR)] *= np.linspace(0, 1, int(0.3 * SR))
    out[-fade:] *= np.linspace(1, 0, fade)
    return out / (np.max(np.abs(out)) or 1)


def mix(voice, music, music_db=-20.0, duck_db=-6.0):
    """Music sits ~20 dB under the voice and dips further while someone talks."""
    n = len(voice)
    music = np.pad(music, (0, max(0, n - len(music))))[:n]
    env = np.abs(voice)
    win = int(0.15 * SR)
    env = np.convolve(env, np.ones(win) / win, mode="same")
    talking = np.clip(env / (env.max() or 1) * 8, 0, 1)
    gain = 10 ** (music_db / 20) * (1 - talking * (1 - 10 ** (duck_db / 20)))
    out = voice + music * gain
    return out / max(1.0, np.max(np.abs(out)) / 0.95)


# ---------------------------------------------------------------------------
# Cinematic tension score for What-if videos (also fully synthesized here):
# a dark pad + pulse before the event, a ticking countdown, a riser into the
# event, a slow airy pad during the slow-motion seconds and a lighter groove after.
def _lp(x, a):
    out = np.empty_like(x); y = 0.0
    for i, v in enumerate(x):
        y += a * (v - y); out[i] = y
    return out


def make_tension(duration, seed, countdown_start, event_start, event_end):
    rng = np.random.default_rng(seed)
    n = int((duration + 1) * SR); buf = np.zeros(n, np.float32); t = np.arange(n) / SR
    root = 55 * 2 ** (int(rng.integers(0, 6)) / 12)               # A1..D2
    minor = [0, 3, 7, 10, 14] if rng.random() < 0.5 else [0, 3, 7, 8, 12]
    # 1) drone pad over the whole piece (detuned saws, softened)
    for iv in minor[:4]:
        f = root * 2 * 2 ** (iv / 12)
        for d in (-0.15, 0.15):
            ph = 2 * np.pi * (f + d) * t
            buf += (0.5 * np.sin(ph) + 0.2 * np.sin(2 * ph) + 0.08 * np.sin(3 * ph)).astype(np.float32) * 0.05
    swell = 0.6 + 0.4 * np.sin(2 * np.pi * t / 9.0)
    buf *= swell.astype(np.float32)
    # 2) pulse (sub + soft kick) before the event, heartbeat-like
    bpm = int(rng.integers(92, 108)); beat = 60 / bpm
    kick = _kick(rng)
    tt = 0.0
    while tt < event_start - 0.3:
        _add(buf, kick * (0.35 if tt < countdown_start else 0.55), tt)
        _add(buf, _note(root, beat * 0.9, "bass") * 0.25, tt)
        tt += beat * (2 if tt < countdown_start else 1)
    # 3) clock ticks in the countdown, accelerating
    tick_t = countdown_start; k = 0
    while tick_t < event_start - 0.1:
        tl = np.arange(int(0.03 * SR)) / SR
        tick = (np.sin(2 * np.pi * 2600 * tl) * np.exp(-tl * 160)).astype(np.float32)
        _add(buf, tick * 0.35, tick_t)
        left = event_start - tick_t; tick_t += max(0.12, min(0.5, left / 6)); k += 1
    # 4) riser (filtered noise + rising tone) into the event
    rl = max(1.5, min(4.0, event_start - countdown_start))
    i0, i1 = int((event_start - rl) * SR), int(event_start * SR)
    if i1 > i0 > 0:
        m = i1 - i0; tr = np.arange(m) / SR; u = tr / rl
        noise = rng.standard_normal(m).astype(np.float32); noise = noise - _lp(noise, 0.05)
        tone = np.sin(2 * np.pi * np.cumsum(root * 4 * (1 + 3 * u ** 2)) / SR)
        buf[i0:i1] += ((noise * 0.12 + tone * 0.08) * u ** 2).astype(np.float32)
    # 5) during the slow-motion event: drop the pulse, keep an airy high pad, muffled
    a, b = int(event_start * SR), int(min(event_end, duration) * SR)
    if b > a:
        seg = buf[a:b].copy(); seg = _lp(seg, 0.08) * 1.2
        tb = np.arange(b - a) / SR
        for iv in (minor[2] + 12, minor[4] + 12):
            seg += (np.sin(2 * np.pi * root * 4 * 2 ** (iv / 12) * tb) * 0.025 * np.minimum(1, tb / 1.5)).astype(np.float32)
        buf[a:b] = seg
    # 6) after: a lighter groove (kick + hat) so the ending keeps moving
    hat = _hat(rng); tt = event_end
    while tt < duration - 1.5:
        _add(buf, kick * 0.4, tt); _add(buf, hat * 0.2, tt + beat / 2); tt += beat
    buf = buf[: int(duration * SR)]
    fade = int(1.2 * SR)
    buf[: int(0.4 * SR)] *= np.linspace(0, 1, int(0.4 * SR)); buf[-fade:] *= np.linspace(1, 0, fade)
    return buf / (np.max(np.abs(buf)) or 1)
