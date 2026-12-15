"""Merge this run's posted.json into the newest one on main, so parallel or queued runs never lose a post."""
import json
import sys

mine, theirs, out = sys.argv[1:4]
a = json.load(open(mine))
try:
    b = json.load(open(theirs))
except Exception:
    b = {}
res = {"premises": [], "runs": [], "slots": []}
for k in ("premises", "slots"):
    for x in b.get(k, []) + a.get(k, []):
        if x not in res[k]:
            res[k].append(x)
seen = set()
for r in b.get("runs", []) + a.get("runs", []):
    key = r.get("video_id")
    if key in seen:
        continue
    seen.add(key)
    res["runs"].append(r)
json.dump(res, open(out, "w"), indent=1)
