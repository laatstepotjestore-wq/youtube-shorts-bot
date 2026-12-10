"""Daily pipeline: pick repos -> script -> voice -> video -> upload -> remember."""
import argparse
import datetime as dt
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "src"))

from script import build_script, clean_description  # noqa: E402

ROOT = os.path.dirname(os.path.abspath(__file__))
STATE = os.path.join(ROOT, "state", "posted.json")


def load_state():
    if os.path.exists(STATE):
        with open(STATE) as f:
            return json.load(f)
    return {"repos": [], "runs": []}


def save_state(state):
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    with open(STATE, "w") as f:
        json.dump(state, f, indent=1)


def make_metadata(theme, repos, cfg):
    n = len(repos)
    title = f"{n} GitHub Repos {theme['title'].title().replace('Ai ', 'AI ').replace('Llm', 'LLM').replace('Mcp', 'MCP')} #shorts"
    lines = [f"{n} open source GitHub repos {theme['title']}:", ""]
    for i, r in enumerate(repos, 1):
        lines.append(f"{i}. {r['name']} - {clean_description(r['description'], 25, r['name'])}")
        lines.append(f"   {r['url']}")
    lines += ["", "New repo list every day. Follow so you don't miss one.", "", " ".join(cfg["hashtags"])]
    tags = ["github", "open source", "github repos", "developer tools", "programming"] + \
        [w for w in theme["title"].replace("for ", "").replace("to ", "").split() if len(w) > 2]
    return title, "\n".join(lines), tags


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="render only, no upload, no state change")
    ap.add_argument("--fixture", help="JSON file with repos instead of the GitHub API (for testing)")
    ap.add_argument("--theme", type=int, help="force theme index")
    ap.add_argument("--out", default=os.path.join(ROOT, "out"))
    args = ap.parse_args()

    with open(os.path.join(ROOT, "config.json")) as f:
        cfg = json.load(f)
    state = load_state()
    os.makedirs(args.out, exist_ok=True)

    idx = args.theme if args.theme is not None else len(state["runs"]) % len(cfg["themes"])
    theme = cfg["themes"][idx]
    print(f"Theme: {theme['title']}")

    if args.fixture:
        with open(args.fixture) as f:
            repos = json.load(f)[: cfg["repos_per_video"]]
    else:
        from fetch import pick_repos
        repos = None
        for k in range(len(cfg["themes"])):  # fall through to next theme if one runs dry
            theme = cfg["themes"][(idx + k) % len(cfg["themes"])]
            try:
                repos = pick_repos(theme, cfg, {r.lower() for r in state["repos"]}, args.out)
                break
            except RuntimeError as e:
                print(e)
        if not repos:
            sys.exit("No fresh repos found for any theme.")
    print("Repos:", ", ".join(r["full_name"] for r in repos))

    segments = build_script(theme, repos, cfg, seed=dt.date.today().toordinal())
    for s in segments:
        print(f"  [{s['kind']}] {s['text']}")

    from tts import synthesize
    from render import render
    wav = os.path.join(args.out, "voice.wav")
    duration = synthesize(segments, cfg, os.path.join(ROOT, "models"), wav)
    print(f"Voice: {duration:.1f}s")
    if duration > 58:
        print("Warning: longer than 58s; consider repos_per_video=4 or a higher speed.")

    descriptions = [clean_description(r['description'], 26, r['name']) for r in repos]
    video = os.path.join(args.out, f"short-{dt.date.today().isoformat()}.mp4")
    render(segments, repos, descriptions, theme["title"], wav, duration, video)
    print("Video:", video)

    title, desc, tags = make_metadata(theme, repos, cfg)
    with open(os.path.join(args.out, "metadata.txt"), "w") as f:
        f.write(title + "\n\n" + desc + "\n\nTags: " + ", ".join(tags))

    if args.dry_run:
        print("Dry run: not uploading.")
        return
    from upload import upload
    vid = upload(video, title, desc, tags, cfg)
    print(f"Uploaded: https://youtube.com/shorts/{vid}")
    state["repos"] += [r["full_name"] for r in repos]
    state["runs"].append({"date": dt.date.today().isoformat(), "theme": theme["title"], "video_id": vid})
    save_state(state)


if __name__ == "__main__":
    main()
