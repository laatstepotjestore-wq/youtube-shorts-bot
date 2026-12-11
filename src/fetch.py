"""Pick fresh, popular GitHub projects for a theme, plus a real screenshot from each README."""
import datetime as dt
import os
import re
from urllib.parse import urljoin

import requests

API = "https://api.github.com"
IMG_RE = re.compile(r"""(?:!\[[^\]]*\]\(\s*<?([^)\s>]+)|<img[^>]+src=["']([^"']+)["'])""", re.I)
SKIP = ("shields.io", "badge", "badgen", "travis", "codecov", "circleci", "star-history", "contrib.rocks",
        "githubusercontent.com/u/", "avatars", "sponsor", "logo", "icon", "favicon", "banner-ad", "trendshift")


def _headers(raw=False):
    h = {"Accept": "application/vnd.github.raw" if raw else "application/vnd.github+json",
         "User-Agent": "ytshorts-bot"}
    tok = os.environ.get("GITHUB_TOKEN")
    if tok:
        h["Authorization"] = f"Bearer {tok}"
    return h


def _expand(query):
    """{d30} -> date 30 days ago, so 'created:>{d30}' finds projects that are new and blowing up."""
    today = dt.date.today()
    return re.sub(r"\{d(\d+)\}", lambda m: (today - dt.timedelta(days=int(m.group(1)))).isoformat(), query)


def pick_repos(theme, cfg, already_posted, workdir):
    since = (dt.date.today() - dt.timedelta(days=cfg["max_age_days"])).isoformat()
    min_stars = theme.get("min_stars", cfg["min_stars"])
    q = f'{_expand(theme["query"])} stars:>={min_stars} pushed:>{since} archived:false fork:false'
    r = requests.get(f"{API}/search/repositories", params={"q": q, "sort": "stars", "order": "desc", "per_page": 60},
                     headers=_headers(), timeout=30)
    r.raise_for_status()
    picked = []
    for it in r.json().get("items", []):
        desc = (it.get("description") or "").strip()
        if it["full_name"].lower() in already_posted or len(desc) < 20:
            continue
        topics = [t.lower() for t in it.get("topics", [])]
        if it["name"].lower().startswith("awesome") or "awesome-list" in topics or "awesome" in topics:
            continue  # link lists are not tools people can use
        picked.append({
            "full_name": it["full_name"],
            "owner": it["owner"]["login"],
            "name": it["name"],
            "description": desc,
            "stars": it["stargazers_count"],
            "language": it.get("language") or "",
            "url": it["html_url"],
            "homepage": it.get("homepage") or "",
            "topics": it.get("topics", [])[:8],
            "avatar_url": it["owner"]["avatar_url"],
            "default_branch": it.get("default_branch") or "main",
        })
        if len(picked) == cfg["repos_per_video"]:
            break
    if len(picked) < cfg["repos_per_video"]:
        raise RuntimeError(f"Only {len(picked)} new repos for theme {theme['title']!r}")
    for i, p in enumerate(picked):
        p["avatar_path"] = _download(p["avatar_url"] + ("&" if "?" in p["avatar_url"] else "?") + "s=200",
                                     os.path.join(workdir, f"avatar{i}.png"))
        readme = _readme(p)
        p["readme"] = _readme_text(readme)[:2500]
        p["shot_path"] = _screenshot(p, readme, os.path.join(workdir, f"shot{i}"))
    return picked


def _download(url, path, max_bytes=8_000_000):
    try:
        r = requests.get(url, timeout=20, headers={"User-Agent": "ytshorts-bot"})
        r.raise_for_status()
        if len(r.content) > max_bytes:
            return None
        with open(path, "wb") as f:
            f.write(r.content)
        return path
    except Exception:
        return None


def _readme(p):
    try:
        r = requests.get(f"{API}/repos/{p['full_name']}/readme", headers=_headers(raw=True), timeout=20)
        return r.text if r.ok else ""
    except Exception:
        return ""


def _readme_text(md):
    md = re.sub(r"<[^>]+>", " ", md)
    md = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", md)
    md = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", md)
    md = re.sub(r"```.*?```", " ", md, flags=re.S)
    return re.sub(r"\s+", " ", md).strip()


def _screenshot(p, readme, base):
    """First real image in the README (skipping badges/logos); fall back to GitHub's social card."""
    raw_base = f"https://raw.githubusercontent.com/{p['full_name']}/{p['default_branch']}/"
    for m in IMG_RE.finditer(readme or ""):
        src = (m.group(1) or m.group(2) or "").strip()
        low = src.lower()
        if not src or low.endswith(".svg") or any(s in low for s in SKIP):
            continue
        if not re.search(r"\.(png|jpe?g|gif|webp)(\?|$)", low) and "user-attachments" not in low:
            continue
        url = src if src.startswith("http") else urljoin(raw_base, src.lstrip("./"))
        url = url.replace("github.com/", "raw.githubusercontent.com/", 1).replace("/blob/", "/") \
            if "github.com/" in url and "/blob/" in url else url
        path = _download(url, base + ".img")
        if path and _looks_like_screenshot(path):
            return path
    return _download(f"https://opengraph.githubassets.com/1/{p['full_name']}", base + "_og.png")


def _looks_like_screenshot(path):
    try:
        from PIL import Image
        with Image.open(path) as im:
            w, h = im.size
            return w >= 400 and h >= 220 and 0.6 <= w / h <= 3.2
    except Exception:
        return False
