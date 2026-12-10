"""Local neural TTS (Kokoro, free, runs on CPU) with per-word timings for captions."""
import re

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

SR = 24000
GAP_SENT = 0.08   # pause between sentences
GAP_SEG = 0.30    # pause between segments (scene change)
LEAD = 0.15       # silence at start


def _sentences(text):
    parts = re.split(r"(?<=[.!?:])\s+", text.strip())
    return [p for p in parts if p]


def _trim(a, thr=0.01):
    idx = np.where(np.abs(a) > thr)[0]
    return a[max(idx[0] - 240, 0): idx[-1] + 480] if len(idx) else a


def synthesize(segments, cfg, model_dir, out_wav):
    k = Kokoro(f"{model_dir}/kokoro-v1.0.onnx", f"{model_dir}/voices-v1.0.bin")
    chunks = [np.zeros(int(LEAD * SR), dtype=np.float32)]
    t = LEAD
    for seg in segments:
        seg["start"] = t
        seg["words"] = []
        for sent in _sentences(seg["text"]):
            audio, sr = k.create(sent, voice=cfg["voice"], speed=cfg["speed"], lang="en-us")
            audio = _trim(audio.astype(np.float32))
            dur = len(audio) / SR
            words = sent.split()
            weights = [len(w) + 2 for w in words]
            total = sum(weights)
            wt = t
            for w, wgt in zip(words, weights):
                d = dur * wgt / total
                seg["words"].append({"w": w, "start": wt, "end": wt + d})
                wt += d
            chunks += [audio, np.zeros(int(GAP_SENT * SR), dtype=np.float32)]
            t += dur + GAP_SENT
        chunks.append(np.zeros(int(GAP_SEG * SR), dtype=np.float32))
        t += GAP_SEG
        seg["end"] = t
    chunks.append(np.zeros(int(0.6 * SR), dtype=np.float32))
    audio = np.concatenate(chunks)
    peak = np.max(np.abs(audio)) or 1.0
    audio = audio / peak * 0.89
    if cfg.get("music", True):
        from music import make_beat, mix
        beat = make_beat(len(audio) / SR, seed=cfg.get("seed", 0))
        audio = mix(audio, beat, music_db=cfg.get("music_db", -20.0))
    sf.write(out_wav, audio, SR)
    return len(audio) / SR
