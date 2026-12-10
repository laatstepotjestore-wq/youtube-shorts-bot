"""Render a 1080x1920 Short with Pillow frames piped into ffmpeg."""
import math
import os
import subprocess
from functools import lru_cache

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 1080, 1920, 30
BG = (245, 241, 234)
ACCENT = (217, 116, 74)
ACCENT_DARK = (184, 92, 53)
INK = (30, 27, 24)
MUTED = (122, 115, 107)
TRACK = (227, 221, 211)
WHITE = (255, 255, 255)
NUM_WORDS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven"]
FONT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "fonts")
CAPTION_Y = 1480

# A different colour scheme per video, so the channel doesn't look like one copy-pasted template.
PALETTES = [
    dict(BG=(245, 241, 234), ACCENT=(217, 116, 74), ACCENT_DARK=(184, 92, 53), CHIP=(251, 236, 227)),   # terracotta
    dict(BG=(236, 242, 248), ACCENT=(52, 110, 214), ACCENT_DARK=(33, 80, 170), CHIP=(225, 235, 250)),    # blue
    dict(BG=(238, 246, 240), ACCENT=(34, 150, 96), ACCENT_DARK=(22, 112, 70), CHIP=(222, 243, 230)),     # green
    dict(BG=(244, 239, 250), ACCENT=(124, 77, 214), ACCENT_DARK=(94, 52, 175), CHIP=(236, 228, 250)),    # purple
    dict(BG=(250, 244, 230), ACCENT=(224, 150, 20), ACCENT_DARK=(176, 112, 8), CHIP=(252, 238, 205)),    # amber
    dict(BG=(249, 237, 240), ACCENT=(214, 64, 100), ACCENT_DARK=(170, 40, 74), CHIP=(250, 225, 232)),    # pink
]
CHIP = (251, 236, 227)


def use_palette(seed):
    global BG, ACCENT, ACCENT_DARK, CHIP
    p = PALETTES[seed % len(PALETTES)]
    BG, ACCENT, ACCENT_DARK, CHIP = p["BG"], p["ACCENT"], p["ACCENT_DARK"], p["CHIP"]
    caption_img.cache_clear()


# ---------- helpers ----------
@lru_cache(None)
def font(name, size):
    return ImageFont.truetype(os.path.join(FONT_DIR, name), size)


def tw(text, f):
    b = f.getbbox(text)
    return b[2] - b[0]


def fit(text, name, size, min_size, maxw):
    while size > min_size and tw(text, font(name, size)) > maxw:
        size -= 2
    return font(name, size)


def wrap(text, f, maxw, max_lines):
    words, lines, cur = text.split(), [], ""
    for w in words:
        test = (cur + " " + w).strip()
        if tw(test, f) <= maxw:
            cur = test
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        while tw(lines[-1] + "…", f) > maxw and " " in lines[-1]:
            lines[-1] = lines[-1].rsplit(" ", 1)[0]
        lines[-1] = lines[-1].rstrip(",.;:") + "…"
    return lines


def ease_out(x):
    x = min(max(x, 0.0), 1.0)
    return 1 - (1 - x) ** 3


def ease_back(x):
    x = min(max(x, 0.0), 1.0)
    c1, c3 = 1.70158, 2.70158
    return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2


def shadowed(layer, radius=26, offset=(0, 18), alpha=55):
    """Return layer with a soft drop shadow (adds padding of 2*radius)."""
    pad = radius * 2
    out = Image.new("RGBA", (layer.width + pad * 2, layer.height + pad * 2), (0, 0, 0, 0))
    sh = Image.new("RGBA", out.size, (0, 0, 0, 0))
    a = layer.getchannel("A").point(lambda v: alpha if v > 0 else 0)
    sh.paste((60, 40, 25, 255), (pad + offset[0], pad + offset[1]), a)
    sh = sh.filter(ImageFilter.GaussianBlur(radius))
    out.alpha_composite(sh)
    out.alpha_composite(layer, (pad, pad))
    return out


def rounded(size, r, fill, outline=None, width=0):
    im = Image.new("RGBA", size, (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), r, fill=fill,
                                         outline=outline, width=width)
    return im


def star(draw, cx, cy, r, fill):
    pts = []
    for k in range(10):
        ang = -math.pi / 2 + k * math.pi / 5
        rr = r if k % 2 == 0 else r * 0.45
        pts.append((cx + rr * math.cos(ang), cy + rr * math.sin(ang)))
    draw.polygon(pts, fill=fill)


def fmt_stars(n):
    return f"{n/1000:.1f}k".replace(".0k", "k") if n >= 1000 else str(n)


def paste_center(canvas, layer, cx, cy, scale=1.0, alpha=1.0):
    if scale <= 0.01 or alpha <= 0.01:
        return
    if abs(scale - 1) > 0.005:
        layer = layer.resize((max(1, int(layer.width * scale)), max(1, int(layer.height * scale))),
                             Image.BICUBIC)
    if alpha < 0.999:
        layer = layer.copy()
        layer.putalpha(layer.getchannel("A").point(lambda v: int(v * alpha)))
    canvas.alpha_composite(layer, (int(cx - layer.width / 2), int(cy - layer.height / 2)))


# ---------- static layers ----------
def make_bg():
    im = Image.new("RGB", (W, H), BG)
    glow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(glow).ellipse((-300, -200, W + 300, 1100), fill=60)
    glow = glow.filter(ImageFilter.GaussianBlur(180))
    im.paste((255, 252, 246), (0, 0), glow)
    return im.convert("RGBA")


def make_title(n, theme_title):
    layer = Image.new("RGBA", (W, 520), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    f1 = font("Inter-Black.otf", 150)
    num, rest = f"Top {n}", ""
    x = (W - tw(num, f1)) / 2
    d.text((x, 0), "Top ", font=f1, fill=INK)
    d.text((x + tw("Top ", f1), 0), str(n), font=f1, fill=ACCENT)
    f2 = font("CrimsonText-SemiBoldItalic.ttf", 92)
    lines = wrap(theme_title, f2, 900, 2)
    if len(lines) == 1:
        f2 = fit(theme_title, "CrimsonText-SemiBoldItalic.ttf", 108, 70, 900)
        lines = [theme_title]
    y = 200
    for ln in lines:
        w2 = tw(ln, f2)
        box = rounded((int(w2 + 60), 128), 18, ACCENT)
        bx = int((W - box.width) / 2)
        layer.alpha_composite(box, (bx, y))
        b = f2.getbbox(ln)
        d.text((bx + 30 - b[0], y + (128 - (b[3] - b[1])) / 2 - b[1]), ln, font=f2, fill=WHITE)
        y += 142
    return layer


def make_number_card(i):
    card = rounded((170, 230), 22, ACCENT, outline=ACCENT_DARK, width=4)
    d = ImageDraw.Draw(card)
    f = font("CrimsonText-SemiBoldItalic.ttf", 150)
    s = str(i + 1)
    b = f.getbbox(s)
    d.text(((170 - (b[2] - b[0])) / 2 - b[0], (230 - (b[3] - b[1])) / 2 - b[1]), s, font=f, fill=WHITE)
    return shadowed(card, 14, (0, 10), 60)


def make_tile(i):
    tile = rounded((300, 300), 64, ACCENT, outline=ACCENT_DARK, width=5)
    grad = Image.new("L", (300, 300), 0)
    gd = ImageDraw.Draw(grad)
    for y in range(150):
        gd.line([(0, y), (300, y)], fill=int(70 * (1 - y / 150)))
    hl = Image.new("RGBA", (300, 300), (255, 255, 255, 0))
    hl.putalpha(Image.composite(grad, Image.new("L", (300, 300), 0), tile.getchannel("A")))
    tile.alpha_composite(hl)
    d = ImageDraw.Draw(tile)
    f = font("CrimsonText-SemiBoldItalic.ttf", 260)
    s = str(i + 1)
    b = f.getbbox(s)
    d.text(((300 - (b[2] - b[0])) / 2 - b[0], (300 - (b[3] - b[1])) / 2 - b[1]), s, font=f, fill=WHITE)
    return shadowed(tile, 22, (0, 16), 70)


def make_label(i):
    f1 = font("Inter-SemiBold.otf", 46)
    f2 = font("CrimsonText-SemiBoldItalic.ttf", 64)
    word = NUM_WORDS[i]
    a, bw = "Number ", tw(word, f2) + 36
    total = tw(a, f1) + bw
    layer = Image.new("RGBA", (W, 100), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x = (W - total) / 2
    d.text((x, 24), a, font=f1, fill=INK)
    bx = x + tw(a, f1)
    layer.alpha_composite(rounded((int(bw), 84), 10, ACCENT), (int(bx), 8))
    b = f2.getbbox(word)
    d.text((bx + 18 - b[0], 8 + (84 - (b[3] - b[1])) / 2 - b[1]), word, font=f2, fill=WHITE)
    return layer


def avatar_img(repo, size):
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    p = repo.get("avatar_path")
    if p and os.path.exists(p):
        try:
            im = Image.open(p).convert("RGBA").resize((size, size), Image.LANCZOS)
            out.paste(im, (0, 0), mask)
            return out
        except Exception:
            pass
    out.paste(ACCENT + (255,), (0, 0), mask)
    d = ImageDraw.Draw(out)
    f = font("Inter-Black.otf", int(size * 0.5))
    s = repo["owner"][:1].upper()
    b = f.getbbox(s)
    d.text(((size - (b[2] - b[0])) / 2 - b[0], (size - (b[3] - b[1])) / 2 - b[1]), s, font=f, fill=WHITE)
    return out


def cover(im, w, h):
    """Scale + centre-crop an image to exactly w x h."""
    im = im.convert("RGBA")
    sc = max(w / im.width, h / im.height)
    im = im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))), Image.LANCZOS)
    x, y = (im.width - w) // 2, (im.height - h) // 2
    return im.crop((x, y, x + w, y + h))


def load_shot(repo, w, h):
    """The project's own screenshot (from its README), so viewers see the real thing."""
    p = repo.get("shot_path")
    if not p or not os.path.exists(p):
        return None
    try:
        im = Image.open(p)
        im.seek(0)
        if im.width < 300 or im.height < 150:
            return None
        shot = cover(im, w, h)
        mask = Image.new("L", (w, h), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), 26, fill=255)
        out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        out.paste(shot, (0, 0), mask)
        ImageDraw.Draw(out).rounded_rectangle((0, 0, w - 1, h - 1), 26, outline=(225, 220, 212), width=3)
        return out
    except Exception:
        return None


def make_repo_card(repo, description):
    cw, pad = 940, 40
    inner = cw - pad * 2
    shot = load_shot(repo, inner, 420)
    fname = fit(repo["name"], "Inter-ExtraBold.otf", 60, 38, inner - 130)
    fdesc = font("Inter-Medium.otf", 40)
    desc_lines = wrap(description, fdesc, inner, 3 if shot else 4)
    top = pad + (420 + 30 if shot else 0)
    ch = top + 104 + 26 + len(desc_lines) * 54 + 30 + 72 + pad
    card = rounded((cw, ch), 40, WHITE, outline=ACCENT, width=5)
    d = ImageDraw.Draw(card)
    if shot:
        card.alpha_composite(shot, (pad, pad))
    card.alpha_composite(avatar_img(repo, 104), (pad, top))
    nx = pad + 104 + 26
    d.text((nx, top + 4), wrap(repo["name"], fname, inner - 130, 1)[0], font=fname, fill=INK)
    d.text((nx, top + 70), repo["owner"], font=font("Inter-Medium.otf", 32), fill=MUTED)
    y = top + 104 + 26
    for ln in desc_lines:
        d.text((pad, y), ln, font=fdesc, fill=INK)
        y += 54
    y += 30
    fchip = font("Inter-Bold.otf", 36)
    chips = [("star", fmt_stars(repo["stars"]) + " stars")]
    if repo.get("language"):
        chips.append(("dot", repo["language"]))
    chips.append(("dot", "Free"))
    x = pad
    for kind, label in chips:
        w = tw(label, fchip) + 100
        if x + w > cw - pad:
            break
        card.alpha_composite(rounded((int(w), 72), 36, CHIP), (x, y))
        if kind == "star":
            star(d, x + 38, y + 36, 17, ACCENT)
        else:
            d.ellipse((x + 26, y + 24, x + 50, y + 48), fill=ACCENT)
        b = fchip.getbbox(label)
        d.text((x + 66 - b[0], y + (72 - (b[3] - b[1])) / 2 - b[1]), label, font=fchip, fill=ACCENT_DARK)
        x += int(w) + 16
    return shadowed(card, 28, (0, 20), 45)


def make_recap(repos, ticked):
    cw = 940
    rows = len(repos)
    ch = 150 + rows * 104 + 30
    card = rounded((cw, ch), 40, WHITE, outline=ACCENT, width=5)
    d = ImageDraw.Draw(card)
    d.text((56, 44), "Recap", font=font("Inter-ExtraBold.otf", 60), fill=INK)
    fr = font("Inter-Bold.otf", 44)
    for i, r in enumerate(repos):
        y = 150 + i * 104
        on = i < ticked
        cx, cy = 86, y + 40
        if on:
            d.ellipse((cx - 30, cy - 30, cx + 30, cy + 30), fill=ACCENT)
            d.line([(cx - 14, cy + 1), (cx - 4, cy + 12), (cx + 15, cy - 11)], fill=WHITE, width=8, joint="curve")
        else:
            d.ellipse((cx - 30, cy - 30, cx + 30, cy + 30), outline=TRACK, width=5)
        name = wrap(r["name"], fit(r["name"], "Inter-Bold.otf", 44, 32, 740), 740, 1)[0]
        d.text((140, y + 12), name, font=fit(r["name"], "Inter-Bold.otf", 44, 32, 740),
               fill=INK if on else (190, 183, 174))
        if i < rows - 1:
            d.line([(56, y + 92), (cw - 56, y + 92)], fill=(240, 235, 228), width=2)
    return shadowed(card, 28, (0, 20), 45)


def make_follow():
    f = font("Inter-ExtraBold.otf", 50)
    text = "Follow for tomorrow's list"
    w = tw(text, f) + 110
    btn = rounded((int(w), 116), 58, ACCENT)
    d = ImageDraw.Draw(btn)
    b = f.getbbox(text)
    d.text(((w - (b[2] - b[0])) / 2 - b[0], (116 - (b[3] - b[1])) / 2 - b[1]), text, font=f, fill=WHITE)
    return shadowed(btn, 18, (0, 12), 60)


# ---------- captions ----------
def caption_chunks(segments):
    chunks = []
    for seg in segments:
        cur = []
        for w in seg["words"]:
            cur.append(w)
            text = " ".join(x["w"] for x in cur)
            if len(cur) >= 3 or len(text) > 16 or w["w"][-1] in ".!?:,":
                chunks.append(cur)
                cur = []
        if cur:
            chunks.append(cur)
    return chunks


@lru_cache(512)
def caption_img(words, active):
    f = font("Inter-Black.otf", 80)
    gap = 24
    widths = [tw(w, f) for w in words]
    total = sum(widths) + gap * (len(words) - 1)
    scale = min(1.0, 980 / total) if total else 1
    if scale < 1:
        f = font("Inter-Black.otf", int(80 * scale))
        widths = [tw(w, f) for w in words]
        total = sum(widths) + gap * (len(words) - 1)
    im = Image.new("RGBA", (W, 160), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    x = (W - total) / 2
    for k, (w, wd) in enumerate(zip(words, widths)):
        fill = ACCENT if k == active else WHITE
        d.text((x, 30), w, font=f, fill=fill, stroke_width=10, stroke_fill=INK)
        x += wd + gap
    return im


# ---------- main render ----------
def render(segments, repos, descriptions, theme_title, audio_path, duration, out_path, seed=0):
    """repos arrive sorted low -> high stars and are shown as a countdown N..1."""
    use_palette(seed)
    n = len(repos)
    bg = make_bg()
    title = make_title(n, theme_title)
    num_cards = [make_number_card(n - 1 - i) for i in range(n)]
    tiles = [make_tile(n - 1 - i) for i in range(n)]
    labels = [make_label(n - 1 - i) for i in range(n)]
    cards = [make_repo_card(r, descriptions[i]) for i, r in enumerate(repos)]
    recaps = [make_recap(repos, k) for k in range(n + 1)]
    follow = make_follow()
    chunks = caption_chunks(segments)

    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
           "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", audio_path,
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p",
           "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", out_path]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    total_frames = int(duration * FPS)

    def seg_at(t):
        for s in segments:
            if t < s["end"]:
                return s
        return segments[-1]

    for fi in range(total_frames):
        t = fi / FPS
        seg = seg_at(t)
        lt = t - seg["start"] if t >= seg["start"] else t
        fr = bg.copy()

        # progress pills
        pw, gap = 70, 16
        x0 = (W - (n * pw + (n - 1) * gap)) / 2
        cur = seg.get("i", -1) if seg["kind"] == "repo" else (n if seg["kind"] == "outro" else -1)
        d = ImageDraw.Draw(fr)
        for k in range(n):
            col = ACCENT if k <= cur else TRACK
            d.rounded_rectangle((x0 + k * (pw + gap), 150, x0 + k * (pw + gap) + pw, 164), 7, fill=col)

        if seg["kind"] == "intro":
            e = 0.85 + 0.15 * ease_out(lt / 0.3)
            paste_center(fr, title, W / 2, 560, scale=e)
            for k, c in enumerate(num_cards):
                p = ease_back((lt - 0.15 - 0.12 * k) / 0.35)
                cx = W / 2 + (k - (n - 1) / 2) * 175
                ang = (k - (n - 1) / 2) * -5
                cy = 1020 + abs(k - (n - 1) / 2) * 18
                if p > 0:
                    layer = c.rotate(ang, resample=Image.BICUBIC, expand=True)
                    paste_center(fr, layer, cx, cy + 20 * math.sin(t * 2 + k), scale=p)
        elif seg["kind"] == "repo":
            i = seg["i"]
            p = ease_back(lt / 0.4)
            paste_center(fr, tiles[i], W / 2, 300 + 6 * math.sin(t * 2.2), scale=(0.35 + 0.25 * p))
            e = ease_out((lt - 0.05) / 0.3)
            paste_center(fr, labels[i], W / 2, 440, alpha=e)
            e2 = ease_out((lt - 0.1) / 0.4)
            card = cards[i]
            zoom = 1 + 0.015 * min(lt, 6) / 6  # slow push-in keeps the frame alive
            paste_center(fr, card, W / 2, 490 + card.height / 2 - 56 + 90 * (1 - e2), alpha=e2, scale=zoom)
        else:  # outro
            span = max(seg["end"] - seg["start"] - 0.8, 0.5)
            ticked = min(n, int(n * lt / span * 1.4) + 1)
            e = ease_out(lt / 0.4)
            rc = recaps[ticked]
            paste_center(fr, rc, W / 2, 320 + rc.height / 2 + 60 * (1 - e), alpha=e)
            pulse = 1 + 0.035 * math.sin(t * 6)
            paste_center(fr, follow, W / 2, 320 + rc.height + 110, scale=pulse * ease_back((lt - 0.3) / 0.4))

        # captions
        for ch in chunks:
            if ch[0]["start"] <= t < ch[-1]["end"] + 0.12:
                active = max((k for k, w in enumerate(ch) if w["start"] <= t), default=0)
                cap = caption_img(tuple(w["w"] for w in ch), active)
                pop = 1 + 0.06 * (1 - ease_out((t - ch[0]["start"]) / 0.12))
                paste_center(fr, cap, W / 2, CAPTION_Y, scale=pop)
                break

        proc.stdin.write(fr.convert("RGB").tobytes())
    proc.stdin.close()
    if proc.wait() != 0:
        raise RuntimeError("ffmpeg failed")
    return out_path
