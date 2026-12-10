"""Pick fresh, popular GitHub repos for a theme via the GitHub search API."""
import datetime as dt
import os
import requests

API = "https://api.github.com/search/repositories"


def _headers():
    h = {"Accept": "application/vnd.github+json", "User-Agent": "ytshorts-bot"}
    tok = os.environ.get("GITHUB_TOKEN")
    if tok:
        h["Authorization"] = f"Bearer {tok}"
    return h


def pick_repos(theme, cfg, already_posted, workdir):
    since = (dt.date.today() - dt.timedelta(days=cfg["max_age_days"])).isoformat()
    q = f'{theme["query"]} stars:>={cfg["min_stars"]} pushed:>{since} archived:false fork:false'
    r = requests.get(API, params={"q": q, "sort": "stars", "order": "desc", "per_page": 60},
                     headers=_headers(), timeout=30)
    r.raise_for_status()
    picked = []
    for it in r.json().get("items", []):
        desc = (it.get("description") or "").strip()
        if it["full_name"].lower() in already_posted or len(desc) < 20:
            continue
        picked.append({
            "full_name": it["full_name"],
            "owner": it["owner"]["login"],
            "name": it["name"],
            "description": desc,
            "stars": it["stargazers_count"],
            "language": it.get("language") or "",
            "url": it["html_url"],
            "avatar_url": it["owner"]["avatar_url"],
        })
        if len(picked) == cfg["repos_per_video"]:
            break
    if len(picked) < cfg["repos_per_video"]:
        raise RuntimeError(f"Only {len(picked)} new repos for theme {theme['title']!r}")
    for i, p in enumerate(picked):
        p["avatar_path"] = _download_avatar(p["avatar_url"], os.path.join(workdir, f"avatar{i}.png"))
    return picked


def _download_avatar(url, path):
    try:
        sep = "&" if "?" in url else "?"
        r = requests.get(f"{url}{sep}s=200", timeout=20)
        r.raise_for_status()
        with open(path, "wb") as f:
            f.write(r.content)
        return path
    except Exception:
        return None
