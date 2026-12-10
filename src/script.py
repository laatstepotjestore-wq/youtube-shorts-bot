"""Turn repos into a narration script. Free template by default; optional cheap LLM polish."""
import json
import os
import random
import re

import requests

NUM_WORDS = ["one", "two", "three", "four", "five", "six", "seven"]

HOOKS = [
    "{n} free GitHub repos {theme} that most people have never heard of.",
    "Stop scrolling. These {n} open source repos {theme} are seriously useful.",
    "Bookmark this. {n} GitHub repos {theme} you should know about.",
    "{n} GitHub repos {theme} that feel illegal to know about for free.",
]
OUTROS = [
    "Follow for a new list of repos every day. All links are in the description.",
    "Follow for daily repo drops. Links are in the description.",
]


def clean_description(text, max_words=20, name=None):
    text = re.sub(r"https?://\S+", "", text)
    if name:  # drop a leading "Name:" / "Name -" / "Name is" that repeats the repo name
        text = re.sub(rf"^\s*{re.escape(name)}\s*(?:[:\-–|]\s*|is\s+)", "", text, flags=re.I)
    text = re.sub(r":[a-z0-9_+-]+:", "", text)            # :emoji: shortcodes
    text = text.encode("ascii", "ignore").decode()       # emojis / odd glyphs
    text = re.sub(r"[\[\]{}<>|*_`#]", " ", text)
    text = re.sub(r"\s+", " ", text).strip(" -–:;,.")
    first = re.split(r"(?<=[.!?])\s", text)[0].rstrip(" .!?,;:")
    words = first.split()
    if len(words) > max_words:
        words = words[:max_words]
        while words and words[-1].lower() in {"and", "or", "the", "a", "an", "for", "with", "to", "of", "in", "on", "by"}:
            words.pop()
    out = " ".join(words).rstrip(" ,;:-")
    return (out[0].upper() + out[1:] + ".") if out else ""


def spoken_name(name):
    s = re.sub(r"[-_.]+", " ", name)
    return s.strip()


def stars_phrase(stars):
    if stars >= 1000:
        return f"over {stars // 1000} thousand stars"
    return f"{stars} stars"


def template_script(theme, repos, seed):
    rnd = random.Random(seed)
    n = len(repos)
    hook = rnd.choice(HOOKS).format(n=NUM_WORDS[n - 1], theme=theme["title"])
    segs = [{"kind": "intro", "text": hook[0].upper() + hook[1:]}]
    for i, r in enumerate(repos):
        line = f"Number {NUM_WORDS[i]}: {spoken_name(r['name'])}. {clean_description(r['description'], name=r['name'])}"
        if i in (0, n - 1):
            line += f" It already has {stars_phrase(r['stars'])}."
        segs.append({"kind": "repo", "i": i, "text": line})
    segs.append({"kind": "outro", "text": rnd.choice(OUTROS)})
    return segs


def llm_script(theme, repos, cfg):
    """One small Haiku call (~1 cent). Returns None on any problem -> template is used."""
    key = os.environ.get("ANTHROPIC_API_KEY")
    if not key or cfg.get("use_llm") == "off":
        return None
    payload = [{"name": r["name"], "description": r["description"], "stars": r["stars"]} for r in repos]
    prompt = (
        f"Write narration for a 40-50 second YouTube Short titled '{len(repos)} GitHub repos {theme['title']}'.\n"
        f"Repos (in order): {json.dumps(payload)}\n"
        "Return ONLY JSON: {\"hook\": str, \"lines\": [str per repo], \"outro\": str}.\n"
        "Rules: hook max 14 words, curiosity-driven, no clickbait lies. Each line max 22 words, starts with "
        "'Number one:', 'Number two:' etc, then the repo name, then what it does in plain words based ONLY on "
        "the description (never invent features or numbers). Outro max 14 words asking to follow for daily repos. "
        "No emojis, no hashtags."
    )
    try:
        r = requests.post("https://api.anthropic.com/v1/messages", timeout=60, headers={
            "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"},
            json={"model": cfg.get("llm_model", "claude-haiku-5-5"), "max_tokens": 700,
                  "messages": [{"role": "user", "content": prompt}]})
        r.raise_for_status()
        txt = r.json()["content"][0]["text"]
        data = json.loads(txt[txt.index("{"): txt.rindex("}") + 1])
        lines = data["lines"]
        if len(lines) != len(repos) or not data["hook"] or not data["outro"]:
            return None
        segs = [{"kind": "intro", "text": data["hook"].strip()}]
        segs += [{"kind": "repo", "i": i, "text": l.strip()} for i, l in enumerate(lines)]
        segs.append({"kind": "outro", "text": data["outro"].strip()})
        return segs
    except Exception as e:  # noqa: BLE001
        print(f"LLM script failed, using template: {e}")
        return None


def build_script(theme, repos, cfg, seed):
    return llm_script(theme, repos, cfg) or template_script(theme, repos, seed)
