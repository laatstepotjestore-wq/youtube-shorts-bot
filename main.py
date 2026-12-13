"""Daily blocky story Short: next story -> voice -> 3D render -> captions -> upload -> remember."""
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


def next_story(state, only=None):
    files = sorted(glob.glob(os.path.join(ROOT, "stories", "*.json")))
    for f in files:
        s = load_json(f, None)
        if only and s["id"] != only:
            continue
        if only or s["id"] not in state["stories"]:
            return s
    return None


def metadata(story, cfg):
    tags = story.get("hashtags", []) + cfg.get("base_hashtags", [])
    seen, hashtags = set(), []
    for h in tags:
        if h.lower() not in seen:
            seen.add(h.lower()); hashtags.append(h)
    hashtags = hashtags[:5]
    title = f"{story['title']} #shorts"
    first = story["beats"][0][0]
    desc = f"{first}\n\nA new story from a world with one strange rule, every day.\nWhich rule should the next world have? Tell me in the comments.\n\n" + " ".join(hashtags)
    keywords = ["story", "animation", "short story", "storytime", "3d animation", "blocky", "kids story",
                "what if", "strange rule", "fantasy story"]
    return title[:100], desc, keywords


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--story", help="render this story id (testing)")
    ap.add_argument("--seconds", type=float, help="only render the first N seconds (testing)")
    ap.add_argument("--out", default=os.path.join(ROOT, "out"))
    args = ap.parse_args()
    with open(os.path.join(ROOT, "config.json")) as f:
        cfg = json.load(f)
    state = load_json(STATE, {"stories": [], "runs": []})
    state.setdefault("stories", []); state.setdefault("runs", [])
    os.makedirs(args.out, exist_ok=True)

    story = next_story(state, args.story)
    if not story:
        sys.exit("No unposted stories left: add new files to stories/.")
    print("Story:", story["id"], "-", story["title"])
    cfg["seed"] = dt.date.today().toordinal()

    from kokoro_onnx import Kokoro
    from story import build, write_ass
    kokoro = Kokoro(os.path.join(ROOT, "models/kokoro-v1.0.onnx"), os.path.join(ROOT, "models/voices-v1.0.bin"))
    wav = os.path.join(args.out, "voice.wav")
    plan, words = build(story, cfg, kokoro, wav)
    print(f"Voice: {plan['duration']:.1f}s, {len(plan['shots'])} shots")
    if plan["duration"] > 178:
        print("Warning: longer than 3 minutes, YouTube will not treat it as a Short.")
    with open(os.path.join(args.out, "plan.json"), "w") as f:
        json.dump(plan, f)
    ass = os.path.join(args.out, "captions.ass")
    write_ass(words, ass)

    raw = os.path.join(args.out, "raw.mp4")
    cmd = ["node", os.path.join(ROOT, "render.mjs"), os.path.join(args.out, "plan.json"), raw]
    if args.seconds:
        cmd.append(str(args.seconds))
    subprocess.run(cmd, check=True)

    final = os.path.join(args.out, f"{story['id']}.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-i", wav,
                    "-vf", f"subtitles={ass}:fontsdir={os.path.join(ROOT, 'fonts')}",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", final],
                   check=True)
    print("Video:", final)
    title, desc, keywords = metadata(story, cfg)
    with open(os.path.join(args.out, "metadata.txt"), "w") as f:
        f.write(title + "\n\n" + desc)

    if args.dry_run:
        print("Dry run: not uploading.")
        return
    from upload import upload
    vid = upload(final, title, desc, keywords, cfg)
    print(f"Uploaded: https://youtube.com/shorts/{vid}")
    state["stories"].append(story["id"])
    state["runs"].append({"date": dt.date.today().isoformat(), "story": story["id"], "video_id": vid})
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    with open(STATE, "w") as f:
        json.dump(state, f, indent=1)


if __name__ == "__main__":
    main()
