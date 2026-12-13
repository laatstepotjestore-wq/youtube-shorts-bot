// 2D overlay drawn on top of each 3D frame: question title, location chip, countdown, event clock,
// fact cards with their source, big counters, and the end card.

export async function loadFonts() {
  const list = [
    ['Inter', '/fonts/Inter-Black.otf', '900'], ['Inter', '/fonts/Inter-ExtraBold.otf', '800'],
    ['Inter', '/fonts/Inter-Bold.otf', '700'], ['Inter', '/fonts/Inter-SemiBold.otf', '600'],
    ['Crimson', '/fonts/CrimsonText-Regular.ttf', '400'], ['Mono', '/fonts/AnonymousPro-Bold.ttf', '700'],
  ];
  for (const [fam, url, w] of list) { const f = new FontFace(fam, `url(${url})`, { weight: w }); await f.load(); document.fonts.add(f); }
}

const YELLOW = '#ffd33d';
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function balanced(g, text, maxW) {
  let lines = wrap(g, text, maxW);
  if (lines.length === 2) {
    const ws = text.split(' '); let best = null;
    for (let k = 1; k < ws.length; k++) { const a = ws.slice(0, k).join(' '), b = ws.slice(k).join(' '); const m = Math.max(g.measureText(a).width, g.measureText(b).width); if (m < maxW && (!best || m < best[0])) best = [m, [a, b]]; }
    if (best) lines = best[1];
  }
  return lines;
}
function wrap(g, text, maxW) {
  const words = text.split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

function pill(g, x, y, text, hi) { // top header pill like "STEP 1 · ONE LINE"
  g.font = '800 30px Inter'; const w = g.measureText(text + (hi ? ' ' + hi : '')).width + 56;
  rr(g, x - w / 2, y, w, 62, 16); g.fillStyle = 'rgba(10,14,28,0.78)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 2; g.stroke();
  g.textAlign = 'left'; g.textBaseline = 'middle';
  let tx = x - w / 2 + 28; g.fillStyle = '#fff'; g.fillText(text, tx, y + 32);
  if (hi) { tx += g.measureText(text + ' ').width; g.fillStyle = YELLOW; g.fillText(hi, tx, y + 32); }
}

export function drawOverlay(g, plan, t, st) {
  const W = plan.width, H = plan.height;
  // subtle top gradient for legibility
  const gr = g.createLinearGradient(0, 0, 0, 520); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, 520);

  // location + stat (mono, top-left of the title block)
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = '700 26px Mono'; g.fillStyle = 'rgba(255,255,255,0.82)';
  if (plan.stat) g.fillText(plan.stat, 70, 150);
  if (plan.location) g.fillText(plan.location, 70, 186);

  // the question in serif
  g.font = '400 66px Crimson'; g.textAlign = 'center'; g.fillStyle = '#ffffff';
  g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 18;
  let lines = wrap(g, plan.question, W - 150);
  if (lines.length === 2) { // balance two lines so no single orphan word
    const ws = plan.question.split(' '); let best = null;
    for (let k = 1; k < ws.length; k++) { const a = ws.slice(0, k).join(' '), b = ws.slice(k).join(' '); const m = Math.max(g.measureText(a).width, g.measureText(b).width); if (m < W - 150 && (!best || m < best[0])) best = [m, [a, b]]; }
    if (best) lines = best[1];
  }
  lines.forEach((ln, i) => g.fillText(ln, W / 2, 270 + i * 74));
  g.shadowBlur = 0;
  const below = 270 + lines.length * 74;

  const { e } = st;
  const len = plan.eventLen || 5;
  // countdown before the event
  if (t >= plan.countdownStart && t < plan.eventStart) {
    const left = plan.eventStart - t;
    g.textAlign = 'left'; g.font = '700 26px Mono'; g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillText(plan.countdownLabel || 'IT HAPPENS IN', 70, below + 40);
    g.font = '900 92px Inter'; g.fillStyle = YELLOW; g.fillText(left.toFixed(1) + ' s', 66, below + 130);
  }
  // event clock during the 5 seconds
  if (e >= 0 && e < len + 0.01 && t < plan.eventStart + plan.eventDur) {
    g.textAlign = 'left'; g.font = '700 26px Mono'; g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillText(plan.clockLabel || 'TIME SINCE IT STARTED', 70, below + 40);
    g.font = '900 92px Inter'; g.fillStyle = YELLOW; g.fillText(Math.min(e, len).toFixed(1) + ' s', 66, below + 130);
    g.font = '700 30px Inter'; g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillText('/ ' + len.toFixed(1) + ' s', 330, below + 128);
    rr(g, 70, below + 155, 420, 14, 7); g.fillStyle = 'rgba(255,255,255,0.18)'; g.fill();
    rr(g, 70, below + 155, 420 * Math.min(1, e / len), 14, 7); g.fillStyle = YELLOW; g.fill();
    if (plan.slowmo) { g.font = '800 26px Inter'; g.fillStyle = '#ff5c5c'; g.fillText('● SLOW MOTION', 70, below + 215); }
  }

  // timed overlays
  for (const o of plan.overlays || []) {
    if (t < o.start || t >= o.end) continue;
    const a = ease((t - o.start) / 0.25) * (1 - ease((t - (o.end - 0.2)) / 0.2));
    g.globalAlpha = a;
    if (o.type === 'fact') {
      const y0 = 760 - (1 - a) * 20, x0 = 70, w = W - 140;
      g.font = '700 46px Inter'; const ls = wrap(g, o.text, w - 80);
      const h = 120 + ls.length * 58;
      rr(g, x0, y0, w, h, 26); g.fillStyle = 'rgba(10,14,28,0.84)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 2; g.stroke();
      g.textAlign = 'left'; g.font = '700 24px Mono'; g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillText(o.label || 'EVERY NUMBER GETS A SOURCE', x0 + 40, y0 + 52);
      g.font = '700 46px Inter'; g.fillStyle = '#fff'; ls.forEach((l, i) => g.fillText(l, x0 + 40, y0 + 112 + i * 58));
      g.font = '800 24px Inter'; const sw = g.measureText('SOURCE · ' + o.source).width + 36;
      rr(g, x0 + w - sw - 30, y0 + 24, sw, 42, 12); g.fillStyle = 'rgba(52,211,153,0.18)'; g.fill();
      g.fillStyle = '#34d399'; g.fillText('SOURCE · ' + o.source, x0 + w - sw - 12, y0 + 53);
    }
    if (o.type === 'counter') {
      const u = Math.min(1, (t - o.start) / Math.max(0.4, (o.end - o.start) * 0.7));
      const v = o.from + (o.to - o.from) * ease(u);
      const txt = (o.prefix || '') + Math.round(v).toLocaleString('en-US') + (o.suffix || '');
      g.textAlign = 'center'; g.font = '700 28px Mono'; g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillText(o.label, W / 2, 790);
      g.font = '900 150px Inter'; g.fillStyle = YELLOW; g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 20; g.fillText(txt, W / 2, 940); g.shadowBlur = 0;
      if (o.source) { g.font = '800 24px Inter'; g.fillStyle = '#34d399'; g.fillText('SOURCE · ' + o.source, W / 2, 990); }
    }
    if (o.type === 'pill') pill(g, W / 2, 60, o.text, o.hi);
    if (o.type === 'end') {
      g.fillStyle = 'rgba(5,8,18,0.55)'; g.fillRect(0, 0, W, H);
      g.textAlign = 'center'; g.font = '900 84px Inter'; g.fillStyle = '#fff'; g.fillText(o.text || 'Tomorrow:', W / 2, 860);
      g.font = '400 64px Crimson'; g.fillStyle = YELLOW; balanced(g, o.next || '', W - 160).forEach((l, i) => g.fillText(l, W / 2, 960 + i * 72));
      g.font = '800 40px Inter'; g.fillStyle = '#fff'; g.fillText('Follow so you don\'t miss it', W / 2, 1200);
    }
    g.globalAlpha = 1;
  }
}
