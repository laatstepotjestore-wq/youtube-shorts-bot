"""Premise -> voice per line, timeline (countdown, 5-second event, aftermath), overlays, shots, captions."""
import re

import numpy as np
import soundfile as sf

SR = 24000
PHASES = ("intro", "countdown", "event", "after")
DEFAULT_CAMS = {"intro": ["pov", "aerial"], "countdown": ["pov"], "event": ["car", "street", "crowd", "car"],
                "after": ["pov", "street", "aerial"]}
BEACH_CAMS = {"intro": ["pov", "beachwide"], "countdown": ["pov"], "event": ["beachwide", "crowd", "aerial", "street"],
              "after": ["beachwide", "pov", "aerial"]}


def _trim(a, thr=0.01):
    idx = np.where(np.abs(a) > thr)[0]
    return a[max(idx[0] - 240, 0): idx[-1] + 600] if len(idx) else a


def _sentences(text):
    return [p for p in re.split(r"(?<=[.!?])\s+", text.strip()) if p]


def _boom(dur=2.2, seed=0):
    """Low synthetic impact + air whoosh for the moment the event starts (made here, no samples)."""
    rng = np.random.default_rng(seed)
    t = np.arange(int(dur * SR)) / SR
    sub = np.sin(2 * np.pi * (70 * np.exp(-t * 2.2) + 32) * t) * np.exp(-t * 2.0)
    noise = rng.standard_normal(len(t)).astype(np.float32)
    k = np.ones(40) / 40
    whoosh = np.convolve(noise, k, "same") * np.exp(-((t - 0.25) ** 2) / 0.05) * 1.5
    return (0.9 * sub + 0.35 * whoosh).astype(np.float32)


def build(premise, cfg, kokoro, out_wav):
    voice, speed = premise.get("voice", cfg["voice"]), premise.get("speed", cfg["speed"])
    cams = BEACH_CAMS if premise.get("scene") == "beach" else DEFAULT_CAMS
    chunks, words, segs = [np.zeros(int(0.2 * SR), np.float32)], [], []
    t = 0.2
    prev_phase = None
    lines = premise["lines"]
    if cfg.get("tight", True):
        # hook-first pacing: no filler countdown lines, so the event lands within ~8 s instead of ~15 s
        lines = [l for l in lines if l["phase"] != "countdown"]
        intro = [l for l in lines if l["phase"] == "intro"]
        if len(intro) > 1:
            # only the question before the event; the context fact plays right after the first event beat
            rest = [l for l in lines if l["phase"] != "intro"]
            k = next((i for i, l in enumerate(rest) if l["phase"] == "event"), 0) + 1
            moved = [{**l, "phase": "event"} for l in intro[1:]]
            lines = [intro[0]] + rest[:k] + moved + rest[k:]
    for li, line in enumerate(lines):
        ph = line["phase"]
        assert ph in PHASES, ph
        if ph == "event" and prev_phase != "event":
            gap = 0.9  # a beat of silence when it happens: the boom lands here
            chunks.append(np.zeros(int(gap * SR), np.float32)); t += gap
            event_mark = t - 0.6
        start = t
        for sent in _sentences(line["text"]):
            clean = sent.replace("*", "")
            audio, _ = kokoro.create(clean, voice=voice, speed=speed, lang="en-us")
            audio = _trim(audio.astype(np.float32))
            dur = len(audio) / SR
            ws = sent.split()
            weights = [len(w.strip("*")) + 2 for w in ws]
            tot, wt = sum(weights), t
            for w, g in zip(ws, weights):
                d = dur * g / tot
                words.append({"w": w, "start": wt, "end": wt + d})
                wt += d
            gap = 0.12 if sent.endswith(",") else 0.25
            chunks += [audio, np.zeros(int(gap * SR), np.float32)]
            t += dur + gap
        segs.append({"i": li, "phase": ph, "start": start, "end": t, "line": line})
        prev_phase = ph
    end_card = 3.0
    chunks.append(np.zeros(int(end_card * SR), np.float32))
    voice_audio = np.concatenate(chunks)
    voice_audio = voice_audio / (np.max(np.abs(voice_audio)) or 1) * 0.89
    duration = len(voice_audio) / SR

    ev = [s for s in segs if s["phase"] == "event"]
    cd = [s for s in segs if s["phase"] == "countdown"]
    event_start = event_mark
    event_end = max(ev[-1]["end"], event_start + 8.0) if ev else event_start + 8.0
    countdown_start = cd[0]["start"] if cd else max(0.5, event_start - 3)

    audio = voice_audio
    if cfg.get("music", True):
        from music import make_tension, mix
        score = make_tension(duration, cfg.get("seed", 0), countdown_start, event_start, event_end)
        audio = mix(audio, score, music_db=cfg.get("music_db", -16), duck_db=-4)
    b = _boom(seed=cfg.get("seed", 0)); i0 = int(event_start * SR)
    audio[i0:i0 + len(b)] += 0.55 * b[: len(audio) - i0]
    audio = audio / max(1.0, np.max(np.abs(audio)) / 0.95)
    sf.write(out_wav, audio.astype(np.float32), SR)

    # shots: one per line, long lines split ~3.5 s; aftermath shots continue the cycle
    shots, counters = [], {p: 0 for p in PHASES}
    for s in segs:
        ph, line = s["phase"], s["line"]
        n = max(1, round((s["end"] - s["start"]) / 3.5))
        for c in range(n):
            if c == 0 and line.get("cam"):
                cam = line["cam"]
            else:
                cam = cams[ph][counters[ph] % len(cams[ph])]; counters[ph] += 1
            shots.append({"start": s["start"] + (s["end"] - s["start"]) * c / n,
                          "end": s["start"] + (s["end"] - s["start"]) * (c + 1) / n, "cam": cam})
    for x, y in zip(shots, shots[1:]):
        y["start"] = x["end"]  # contiguous (the silence before the event joins the countdown shot)
    first_ev = next((k for k, sh in enumerate(shots) if sh["start"] >= event_start - 1.0), None)
    if first_ev:
        shots[first_ev]["start"] = shots[first_ev - 1]["end"] = event_start  # hard cut on the boom
    shots[0]["start"] = 0
    if cfg.get("teaser", True) and ev:
        # cold open: the first 1.5 s show the climax (simulated time mid-event), then the story starts
        tz = 1.5
        tcam = ev[0]["line"].get("cam") or cams["event"][0]
        shots = [{"start": 0, "end": tz, "cam": tcam, "simT": event_start + 0.55 * (event_end - event_start)}] + \
                [sh for sh in shots if sh["end"] > tz]
        shots[1]["start"] = tz
    last_cam = premise.get("end_cam", "top" if premise.get("scene") != "beach" else "beachwide")
    shots.append({"start": shots[-1]["end"], "end": duration + 0.2, "cam": last_cam})

    overlays = []
    for s in segs:
        line = s["line"]
        dur = max(2.6, s["end"] - s["start"])
        if line.get("fact"):
            overlays.append({"type": "fact", "start": s["start"], "end": s["start"] + dur, **line["fact"]})
        if line.get("counter"):
            overlays.append({"type": "counter", "start": s["start"], "end": s["start"] + dur, **line["counter"]})
        if line.get("pill"):
            overlays.append({"type": "pill", "start": s["start"], "end": s["end"], "text": line["pill"]})
    nxt = premise.get("next") or ""
    overlays.append({"type": "end", "start": duration - end_card + 0.2, "end": duration + 1,
                     "text": "Next:" if nxt else "Your turn:",
                     "next": nxt or "Comment the next what-if you want simulated"})

    plan = {"width": 1080, "height": 1920, "fps": cfg.get("fps", 24), "duration": duration,
            "scene": premise.get("scene", "city"), "time": premise.get("time", "day"), "seed": premise.get("seed", 7),
            "effect": premise["effect"], "question": premise["question"], "location": premise.get("location", ""),
            "stat": premise.get("stat", ""), "countdownLabel": premise.get("countdown_label", "IT HAPPENS IN"),
            "clockLabel": premise.get("clock_label", "TIME SINCE IT STARTED"),
            "countdownStart": countdown_start, "eventStart": event_start, "eventDur": event_end - event_start,
            "eventLen": premise.get("event_len", 5), "slowmo": True, "shake": premise.get("shake", True),
            "shots": shots, "overlays": overlays}
    return plan, words


def write_ass(words, path, font="Inter Black"):
    """Word-by-word captions; *starred* words light up yellow."""
    def ts(x):
        return f"{int(x // 3600)}:{int(x % 3600 // 60):02d}:{x % 60:05.2f}"
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: W,{font},118,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,9,4,2,60,60,700,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    out = []
    for i, w in enumerate(words):
        end = words[i + 1]["start"] if i + 1 < len(words) and words[i + 1]["start"] - w["end"] < 0.35 else w["end"] + 0.15
        raw = re.sub(r"[{}\\]", "", w["w"]).strip("\"“”")
        hot = "*" in raw
        text = raw.replace("*", "").upper()
        col = r"\c&H3DD3FF&" if hot else ""  # ASS is BGR: #ffd33d
        pop = r"{" + col + r"\fscx114\fscy114\t(0,90,\fscx100\fscy100)}"
        out.append(f"Dialogue: 0,{ts(w['start'])},{ts(end)},W,,0,0,0,,{pop}{text}")
    with open(path, "w") as f:
        f.write(head + "\n".join(out) + "\n")
