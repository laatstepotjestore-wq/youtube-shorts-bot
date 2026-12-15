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
    """Title with 2 hashtags, a comment prompt, the sources, and 5 hashtags (#whatif first: the first tag
    is the strongest category signal; 3-5 specific tags beat long generic lists)."""
    base = cfg.get("base_hashtags", ["#whatif", "#pov", "#simulation", "#science", "#physics"])
    topic = [h for h in p.get("hashtags", []) if h.lower() not in {b.lower() for b in base}]
    tags = (base[:4] + topic[:1] + base[4:])[:5]
    title = f"{p['title']} #whatif #simulation"
    if len(title) > 100:
        title = f"{p['title']} #whatif"
    srcs = []
    for line in p["lines"]:
        for k in ("fact", "counter"):
            if line.get(k):
                s = line[k]["source"]
                if s not in srcs:
                    srcs.append(s)
    nxt = p.get("next") or "a new what-if"
    desc = (f"{p['question']} Simulated second by second.\n"
            f"Would you survive it? Which one next? 👇\n\n"
            f"Sources: {', '.join(srcs)}.\n"
            f"Simplified 3D simulation: the facts are real, the scenario is not.\n"
            f"Next: {nxt}\n\n" + " ".join(tags))
    keywords = ["what if", "simulation", "3d simulation", "science", "physics", "what would happen",
                "hypothetical", "5 seconds", "pov", "explained", "facts"]
    return title[:100], desc, keywords


def publish_time(cfg, now=None):
    """Next posting slot (US Eastern, where most English Shorts viewers are). Uploads are scheduled for the
    slot; if this run is running late and the next slot is far away, the video goes out right away."""
    from zoneinfo import ZoneInfo
    slots = cfg.get("publish_slots_et", [])
    if not slots:
        return None
    tz = ZoneInfo("America/New_York")
    now = now or dt.datetime.now(dt.timezone.utc)
    local = now.astimezone(tz)
    cands = []
    for d in (0, 1):
        day = (local + dt.timedelta(days=d)).date()
        for s in slots:
            hh, mm = map(int, s.split(":"))
            cands.append(dt.datetime(day.year, day.month, day.day, hh, mm, tzinfo=tz))
    nxt = min(c for c in cands if c >= local + dt.timedelta(minutes=5))
    if nxt - local > dt.timedelta(minutes=100):
        return None
    return nxt.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def due_slot(cfg, state, now=None):
    """The posting slot this run should fill, or None. A slot can be filled from 3 h before it (the video is then scheduled) until
    2 h after it (runs take 40-60 min), and each slot is filled only once."""
    from zoneinfo import ZoneInfo
    tz = ZoneInfo("America/New_York")
    now = now or dt.datetime.now(dt.timezone.utc)
    local = now.astimezone(tz)
    done = set(state.get("slots", [])) | set(load_json(os.path.join(ROOT, "state", "skip_slots.json"), []))
    for d in (-1, 0, 1):
        day = (local + dt.timedelta(days=d)).date()
        for s in sorted(cfg.get("publish_slots_et", [])):
            hh, mm = map(int, s.split(":"))
            slot = dt.datetime(day.year, day.month, day.day, hh, mm, tzinfo=tz)
            key = slot.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            if key in done:
                continue
            if slot - dt.timedelta(minutes=180) <= local <= slot + dt.timedelta(hours=2):
                return key
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--premise", help="render this premise id (testing)")
    ap.add_argument("--seconds", type=float, help="only render the first N seconds (testing)")
    ap.add_argument("--out", default=os.path.join(ROOT, "out"))
    ap.add_argument("--gate", action="store_true", help="only check whether a posting slot is due")
    ap.add_argument("--slot", help="the posting slot (UTC ISO) this run fills")
    args = ap.parse_args()
    with open(os.path.join(ROOT, "config.json")) as f:
        cfg = json.load(f)
    state = load_json(STATE, {"premises": [], "runs": []})
    state.setdefault("premises", []); state.setdefault("runs", []); state.setdefault("slots", [])
    if args.gate:
        slot = due_slot(cfg, state)
        print("Due slot:", slot or "none")
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a") as f:
                f.write(f"slot={slot or ''}\n")
        return
    os.makedirs(args.out, exist_ok=True)

    p = next_premise(state, args.premise)
    if not p:
        sys.exit("No unposted premises left: add new files to premises/.")
    print("Premise:", p["id"], "-", p["question"])
    # the end card teases whatever comes next in the queue
    state_after = {"premises": state["premises"] + [p["id"]]}
    nxt = next_premise(state_after)
    p["next"] = nxt["question"] if nxt else ""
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
    if args.slot:
        slot_t = dt.datetime.strptime(args.slot, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
        when = args.slot if slot_t - dt.datetime.now(dt.timezone.utc) >= dt.timedelta(minutes=10) else None
    else:
        when = publish_time(cfg)
    vid = upload(final, title, desc, keywords, cfg, publish_at=when)
    print(f"Uploaded: https://youtube.com/shorts/{vid}", f"(goes public at {when})" if when else "(public now)")
    state["premises"].append(p["id"])
    state["runs"].append({"date": dt.date.today().isoformat(), "premise": p["id"], "video_id": vid, "publish_at": when, "slot": args.slot})
    if args.slot:
        state["slots"].append(args.slot)
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    with open(STATE, "w") as f:
        json.dump(state, f, indent=1)


if __name__ == "__main__":
    main()
