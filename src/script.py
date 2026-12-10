"""Turn repos into a narration script. Free template by default; optional cheap LLM polish."""
import json
import os
import random
import re

import requests

NUM_WORDS = ["one", "two", "three", "four", "five", "six", "seven"]

# Countdown format: shown from number N down to number 1 (the most starred),
# so viewers stay until the end. Hooks are short: the first 2 seconds decide the swipe.
HOOKS = [
    "{n} {title}. Number one is insane.",
    "Save this: {n} {title}.",
    "Nobody talks about these {n} {title}.",
    "{n} {title} you'll wish you knew sooner.",
    "Stop scrolling. {n} {title}, and number one is my favorite.",
]
OUTROS = [
    "Which one are you trying first? Follow for tomorrow's list.",
    "Follow for a new list tomorrow. Links in the description.",
    "Comment the one you'd use. New list every day.",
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
    hook = rnd.choice(HOOKS).format(n=NUM_WORDS[n - 1], title=theme["title"])
    segs = [{"kind": "intro", "text": hook[0].upper() + hook[1:]}]
    for i, r in enumerate(repos):  # repos arrive sorted low -> high stars
        num = n - i
        line = f"Number {NUM_WORDS[num - 1]}: {spoken_name(r['name'])}. {clean_description(r['description'], max_words=16, name=r['name'])}"
        if num == 1:
            line += f" It has {stars_phrase(r['stars'])}."
        segs.append({"kind": "repo", "i": i, "text": line})
    segs.append({"kind": "outro", "text": rnd.choice(OUTROS)})
    return segs


def llm_script(theme, repos, cfg):
    """One small Haiku call (~1 cent). Returns None on any problem -> template is used."""
    key = os.environ.get("ANTHROPIC_API_KEY")
    if not key or cfg.get("use_llm") == "off":
        return None
    payload = [{"name": r["name"], "description": r["description"], "stars": r["stars"],
                "readme_excerpt": r.get("readme", "")[:1200]} for r in repos]
    n = len(repos)
    prompt = (
        f"You write narration for a ~25 second YouTube Short titled '{n} {theme['title']}'.\n"
        "Audience: normal people who like useful tech, NOT developers. Avoid jargon (no 'framework', 'CLI', "
        "'self-hosted', 'repo' unless explained). Explain what each tool lets you DO in everyday words and why it "
        "is cool (e.g. what paid app it can replace, IF the readme says so).\n"
        f"Tools in order (a countdown, the first is 'Number {NUM_WORDS[n - 1].lower()}', the last is 'Number one'):\n"
        f"{json.dumps(payload)}\n"
        'Return ONLY JSON: {"hook": str, "lines": [str per tool], "outro": str, "card_texts": [str per tool]}.\n'
        "Rules: hook max 10 words, makes people stop scrolling, honest (no fake claims). Each line max 18 words, "
        "starts with 'Number three:', 'Number two:', 'Number one:' etc, then the name, then the benefit. "
        "Use ONLY facts from the description/readme; never invent features, prices or numbers. "
        "card_texts: the same benefit in max 14 words for on-screen text. "
        "Outro max 12 words: a question that invites comments, or follow for tomorrow's list. No emojis, no hashtags."
    )
    try:
        r = requests.post("https://api.anthropic.com/v1/messages", timeout=60, headers={
            "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"},
            json={"model": cfg.get("llm_model", "claude-haiku-5-5"), "max_tokens": 900,
                  "messages": [{"role": "user", "content": prompt}]})
        r.raise_for_status()
        txt = r.json()["content"][0]["text"]
        data = json.loads(txt[txt.index("{"): txt.rindex("}") + 1])
        lines = data["lines"]
        if len(lines) != len(repos) or not data["hook"] or not data["outro"]:
            return None
        cards = data.get("card_texts") or []
        if len(cards) == len(repos):
            for r, c in zip(repos, cards):
                r["card_text"] = c.strip()
        segs = [{"kind": "intro", "text": data["hook"].strip()}]
        segs += [{"kind": "repo", "i": i, "text": l.strip()} for i, l in enumerate(lines)]
        segs.append({"kind": "outro", "text": data["outro"].strip()})
        return segs
    except Exception as e:  # noqa: BLE001
        print(f"LLM script failed, using template: {e}")
        return None


def build_script(theme, repos, cfg, seed):
    return llm_script(theme, repos, cfg) or template_script(theme, repos, seed)
