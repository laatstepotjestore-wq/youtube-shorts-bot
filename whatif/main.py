"""Daily What-if Short: next premise -> voice -> 3D simulation render -> captions -> upload -> remember."""
import argparse
import datetime as dt
import glob
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, "src"))
STATE = os.path.join(ROOT, "state", "posted.json")


def load_json(p, default):
    if os.path.exists(p):
        with open(p) as f:
            return json.load(f)
    return default


def next_premise(state, only=None):
    for f in sorted(glob.glob(os.path.join(ROOT, "premises", "*.json"))):
        p = load_json(f, None)
        if only and p["id"] != only:
            continue
        if only or p["id"] not in state["premises"]:
            return p
    return None


def metadata(p, cfg):
    seen, tags = set(), []
    for h in p.get("hashtags", []) + cfg.get("base_hashtags", []):
        if h.lower() not in seen:
            seen.add(h.lower()); tags.append(h)
    tags = tags[:4]
    title = f"{p['title']} #shorts"
    srcs = []
    for line in p["lines"]:
        for k in ("fact", "counter"):
            if line.get(k):
                s = line[k]["source"]
                if s not in srcs:
                    srcs.append(s)
    desc = (f"{p['question']} A 3D simulation, second by second.\n\n"
            f"Sources: {', '.join(srcs)}.\n"
            f"Simplified simulation for fun: the facts are real, the scenario is not.\n\n"
            f"Tomorrow: {p.get('next', 'a new what-if')}\n"
            f"Which what-if should I simulate next? Tell me in the comments.\n\n" + " ".join(tags))
    keywords = ["what if", "simulation", "3d simulation", "science", "physics", "what would happen",
                "hypothetical", "5 seconds", "explained", "facts"]
    return title[:100], desc, keywords


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--premise", help="render this premise id (testing)")
    ap.add_argument("--seconds", type=float, help="only render the first N seconds (testing)")
    ap.add_argument("--out", default=os.path.join(ROOT, "out"))
    args = ap.parse_args()
    with open(os.path.join(ROOT, "config.json")) as f:
        cfg = json.load(f)
    state = load_json(STATE, {"premises": [], "runs": []})
    state.setdefault("premises", []); state.setdefault("runs", [])
    os.makedirs(args.out, exist_ok=True)

    p = next_premise(state, args.premise)
    if not p:
        sys.exit("No unposted premises left: add new files to premises/.")
    print("Premise:", p["id"], "-", p["question"])
    cfg["seed"] = dt.date.today().toordinal()

    from kokoro_onnx import Kokoro
    from timeline import build, write_ass
    kokoro = Kokoro(os.path.join(ROOT, "models/kokoro-v1.0.onnx"), os.path.join(ROOT, "models/voices-v1.0.bin"))
    wav = os.path.join(args.out, "voice.wav")
    plan, words = build(p, cfg, kokoro, wav)
    print(f"Audio {plan['duration']:.1f}s, event at {plan['eventStart']:.1f}s, {len(plan['shots'])} shots")
    plan_path = os.path.join(args.out, "plan.json")
    with open(plan_path, "w") as f:
        json.dump(plan, f)
    ass = os.path.join(args.out, "captions.ass")
    write_ass(words, ass)

    raw = os.path.join(args.out, "raw.mp4")
    cmd = ["node", os.path.join(ROOT, "render.mjs"), plan_path, raw]
    if args.seconds:
        cmd.append(str(args.seconds))
    subprocess.run(cmd, check=True)

    final = os.path.join(args.out, f"{p['id']}.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-i", wav,
                    "-vf", f"subtitles={ass}:fontsdir={os.path.join(ROOT, 'fonts')}",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", final],
                   check=True)
    print("Video:", final)
    title, desc, keywords = metadata(p, cfg)
    with open(os.path.join(args.out, "metadata.txt"), "w") as f:
        f.write(title + "\n\n" + desc)

    if args.dry_run:
        print("Dry run: not uploading.")
        return
    from upload import upload
    vid = upload(final, title, desc, keywords, cfg)
    print(f"Uploaded: https://youtube.com/shorts/{vid}")
    state["premises"].append(p["id"])
    state["runs"].append({"date": dt.date.today().isoformat(), "premise": p["id"], "video_id": vid})
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    with open(STATE, "w") as f:
        json.dump(state, f, indent=1)


if __name__ == "__main__":
    main()
