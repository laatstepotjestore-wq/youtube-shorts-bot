"""Turn a story file into a render plan: voice per beat, shot list, word timings, captions."""
import re

import numpy as np
import soundfile as sf

SR = 24000
SETS = {"street", "square", "castle", "room", "school", "park", "beach"}
TIMES = {"day", "sunset", "night"}
CAMS = {"face", "close", "medium", "wide", "low", "orbit", "top"}
ACTS = {"idle", "wave", "cheer", "shrug", "point", "hold", "think", "nod", "talk", "sad", "scared", "jump",
        "walk", "run", "dance", "sleep", "bow", "look"}
FACES = {"neutral", "happy", "smile", "laugh", "surprised", "sad", "angry", "smug", "scared", "sleepy", "wink", "worried"}
PROPS = {"key", "lantern", "bread", "book", "coin", "crown", "star", "flower", "cake", "gift", "letter", "umbrella", "phone"}
CAM_CYCLE = ["medium", "close", "wide", "face", "low", "medium", "orbit", "close"]


def parse_tags(tag_str, cast_names):
    """'street night nell:hold:smug:key me:scared close crowd' -> dict."""
    out = {"actors": []}
    for tok in tag_str.split():
        low = tok.lower()
        if ":" in low:
            name, *mods = low.split(":")
            if name in cast_names:
                a = {"name": name}
                for m in mods:
                    if m in ACTS: a["act"] = m
                    elif m in FACES: a["face"] = m
                    elif m in PROPS: a["prop"] = m
                out["actors"].append(a)
            continue
        if low in SETS: out["set"] = low
        elif low in TIMES: out["time"] = low
        elif low in CAMS: out["cam"] = low
        elif low in ("crowd", "crowd-cheer"): out["crowd"] = "cheer" if low.endswith("cheer") else "idle"
        elif low in cast_names: out["actors"].append({"name": low})
    return out


def _trim(a, thr=0.01):
    idx = np.where(np.abs(a) > thr)[0]
    return a[max(idx[0] - 240, 0): idx[-1] + 600] if len(idx) else a


def _split_sentences(text):
    return [p for p in re.split(r"(?<=[.!?])\s+", text.strip()) if p]


def build(story, cfg, kokoro, out_wav):
    cast_names = set(story["cast"].keys())
    voice, speed = story.get("voice", cfg["voice"]), story.get("speed", cfg["speed"])
    chunks, words, shots = [np.zeros(int(0.15 * SR), np.float32)], [], []
    t = 0.15
    prev = {"set": "street", "time": "day", "actors": [{"name": next(iter(cast_names))}]}
    cam_i = 0
    for bi, (text, tags) in enumerate(story["beats"]):
        info = parse_tags(tags, cast_names)
        setk = info.get("set", prev["set"])
        time = info.get("time", prev["time"] if setk == prev["set"] else "day")
        actors = info["actors"] or [{"name": a["name"]} for a in prev["actors"]]
        start = t
        for sent in _split_sentences(text):
            audio, _ = kokoro.create(sent, voice=voice, speed=speed, lang="en-us")
            audio = _trim(audio.astype(np.float32))
            dur = len(audio) / SR
            ws = sent.split()
            weights = [len(w) + 2 for w in ws]
            tot = sum(weights)
            wt = t
            for w, g in zip(ws, weights):
                d = dur * g / tot
                words.append({"w": w, "start": wt, "end": wt + d})
                wt += d
            gap = 0.12 if sent.endswith(",") else 0.22
            chunks += [audio, np.zeros(int(gap * SR), np.float32)]
            t += dur + gap
        end = t
        cam = info.get("cam") or CAM_CYCLE[cam_i % len(CAM_CYCLE)]
        cam_i += 1
        # long beats get a second camera angle so the picture keeps moving (~every 3-4 s)
        n_cuts = max(1, round((end - start) / 3.6))
        for c in range(n_cuts):
            s0 = start + (end - start) * c / n_cuts
            s1 = start + (end - start) * (c + 1) / n_cuts
            cc = cam if c == 0 else CAM_CYCLE[(cam_i + c * 3) % len(CAM_CYCLE)]
            shots.append({"start": round(s0, 3), "end": round(s1, 3), "set": setk, "time": time, "cam": cc,
                          "crowd": info.get("crowd"), "seed": bi * 7 + c + 1, "actors": actors})
        prev = {"set": setk, "time": time, "actors": actors}
    chunks.append(np.zeros(int(0.8 * SR), np.float32))
    audio = np.concatenate(chunks)
    audio = audio / (np.max(np.abs(audio)) or 1) * 0.89
    if cfg.get("music", True):
        from music import make_beat, mix
        audio = mix(audio, make_beat(len(audio) / SR, seed=cfg.get("seed", 0)), music_db=cfg.get("music_db", -22))
    sf.write(out_wav, audio, SR)
    duration = len(audio) / SR
    shots[0]["start"] = 0
    shots[-1]["end"] = duration + 0.1
    return {"width": 1080, "height": 1920, "fps": cfg.get("fps", 24), "duration": duration,
            "cast": story["cast"], "shots": shots}, words


def write_ass(words, path, font="Inter Black"):
    """Big word-by-word captions in the lower-middle of the frame."""
    def ts(x):
        h, m = int(x // 3600), int(x % 3600 // 60)
        return f"{h}:{m:02d}:{x % 60:05.2f}"
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: W,{font},136,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,10,5,2,60,60,700,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lines = []
    for i, w in enumerate(words):
        end = words[i + 1]["start"] if i + 1 < len(words) and words[i + 1]["start"] - w["end"] < 0.35 else w["end"] + 0.15
        text = re.sub(r"[{}\\]", "", w["w"]).strip("\"“”")
        pop = r"{\fscx112\fscy112\t(0,90,\fscx100\fscy100)}"
        lines.append(f"Dialogue: 0,{ts(w['start'])},{ts(end)},W,,0,0,0,,{pop}{text}")
    with open(path, "w") as f:
        f.write(head + "\n".join(lines) + "\n")
