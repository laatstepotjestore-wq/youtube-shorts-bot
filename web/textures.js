// Procedural textures (no image files needed). Everything is drawn on small canvases.
import * as THREE from 'three';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  t.magFilter = THREE.NearestFilter;
  return t;
}

const shade = (hex, f) => {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return '#' + c.getHexString();
};

export const TEX = {};

export function makeTextures() {
  TEX.cobble = (rep) => canvasTex(128, 128, (g, w, h) => {
    const r = rng(7);
    g.fillStyle = '#6f6a63'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const v = 0.82 + r() * 0.3;
      g.fillStyle = shade('#a39a8c', v);
      g.fillRect(x * 16 + (y % 2) * 8 + 1, y * 16 + 1, 14, 14);
    }
  }, rep);
  TEX.brick = (rep, base = '#8a4b3a') => canvasTex(128, 128, (g, w, h) => {
    const r = rng(3);
    g.fillStyle = '#c9b9a3'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 5; x++) {
      g.fillStyle = shade(base, 0.8 + r() * 0.35);
      g.fillRect(x * 28 + (y % 2) * 14 - 14, y * 8 + 1, 26, 6);
    }
  }, rep);
  TEX.stone = (rep) => canvasTex(128, 128, (g, w, h) => {
    const r = rng(11);
    g.fillStyle = '#7d7f86'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
      g.fillStyle = shade('#9a9ca4', 0.8 + r() * 0.3);
      g.fillRect(x * 32 + (y % 2) * 16 - 16 + 1, y * 16 + 1, 30, 14);
    }
  }, rep);
  TEX.wood = (rep, base = '#9b6a3f') => canvasTex(128, 128, (g, w, h) => {
    const r = rng(5);
    for (let y = 0; y < 8; y++) {
      g.fillStyle = shade(base, 0.85 + r() * 0.25);
      g.fillRect(0, y * 16, w, 15);
      g.fillStyle = shade(base, 0.6);
      g.fillRect(0, y * 16 + 15, w, 1);
      g.fillRect(Math.floor(r() * w), y * 16, 1, 15);
    }
  }, rep);
  TEX.grass = (rep) => canvasTex(64, 64, (g, w, h) => {
    const r = rng(9);
    g.fillStyle = '#5fa641'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = r() > 0.5 ? '#6db84c' : '#559636';
      g.fillRect(Math.floor(r() * w), Math.floor(r() * h), 2, 2);
    }
  }, rep);
  TEX.sand = (rep) => canvasTex(64, 64, (g, w, h) => {
    const r = rng(13);
    g.fillStyle = '#e8d39a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 200; i++) {
      g.fillStyle = r() > 0.5 ? '#f0dcaa' : '#d9c287';
      g.fillRect(Math.floor(r() * w), Math.floor(r() * h), 2, 2);
    }
  }, rep);
  TEX.carpet = (rep) => canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#b3242c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e0b13a';
    g.fillRect(4, 0, 3, h); g.fillRect(w - 7, 0, 3, h);
    for (let y = 0; y < h; y += 32) { g.fillRect(14, y + 10, w - 28, 3); }
  }, rep);
  TEX.window = canvasTex(32, 48, (g, w, h) => {
    g.fillStyle = '#3b2a1e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#9fd3ee'; g.fillRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#3b2a1e'; g.fillRect(w / 2 - 1, 3, 2, h - 6); g.fillRect(3, h / 2 - 1, w - 6, 2);
  });
  TEX.windowNight = canvasTex(32, 48, (g, w, h) => {
    g.fillStyle = '#3b2a1e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd27a'; g.fillRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#3b2a1e'; g.fillRect(w / 2 - 1, 3, 2, h - 6); g.fillRect(3, h / 2 - 1, w - 6, 2);
  });
  TEX.board = canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#2f4a3a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#e8e8e8'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(14, 20); g.lineTo(60, 20); g.moveTo(14, 32); g.lineTo(90, 32); g.moveTo(14, 44); g.lineTo(50, 44); g.stroke();
  });
  TEX.clock = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#f4efe2'; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#333'; g.lineWidth = 3; g.stroke();
    g.beginPath(); g.moveTo(32, 32); g.lineTo(32, 12); g.moveTo(32, 32); g.lineTo(46, 36); g.stroke();
  });
  return TEX;
}

// ---------- faces ----------
// One "face sheet": the same expressions every shot.
export const FACES = ['neutral', 'happy', 'smile', 'laugh', 'surprised', 'sad', 'angry', 'smug', 'scared', 'sleepy', 'wink', 'worried'];

export function faceTexture(skin, expr, look = 0) {
  const t = canvasTex(128, 128, (g, w, h) => {
    g.scale(2, 2); w = 64; h = 64;
    g.fillStyle = skin; g.fillRect(0, 0, w, h);
    const c = new THREE.Color(skin);
    const ink = (0.3 * c.r + 0.59 * c.g + 0.11 * c.b) < 0.12 ? '#f2f2f2' : '#1b1b1b';
    g.fillStyle = ink; g.strokeStyle = ink; g.lineCap = 'round';
    const eyeY = 26, lx = 22 + look, rx = 42 + look;
    const eye = (x, kind) => {
      if (kind === 'closed') { g.lineWidth = 3; g.beginPath(); g.arc(x, eyeY + 1, 4, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); return; }
      if (kind === 'flat') { g.lineWidth = 3; g.beginPath(); g.moveTo(x - 4, eyeY); g.lineTo(x + 4, eyeY); g.stroke(); return; }
      if (kind === 'big') {
        g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, eyeY, 6, 7, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = ink; g.beginPath(); g.ellipse(x, eyeY + 1, 3, 3.5, 0, 0, Math.PI * 2); g.fill(); return;
      }
      g.beginPath(); g.ellipse(x, eyeY, 3, 4.5, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.fillRect(x - 1, eyeY - 3, 2, 2); g.fillStyle = ink;
    };
    const brows = (tilt, y = 17) => {
      g.lineWidth = 2.5; g.beginPath();
      g.moveTo(lx - 5, y + tilt); g.lineTo(lx + 4, y - tilt);
      g.moveTo(rx - 4, y - tilt); g.lineTo(rx + 5, y + tilt); g.stroke();
    };
    const mouth = (kind) => {
      g.lineWidth = 3;
      const mx = 32 + look * 0.5, my = 44;
      if (kind === 'smile') { g.beginPath(); g.arc(mx, my - 4, 8, Math.PI * 0.15, Math.PI * 0.85); g.stroke(); }
      else if (kind === 'grin') {
        g.beginPath(); g.moveTo(mx - 10, my - 2); g.quadraticCurveTo(mx, my + 12, mx + 10, my - 2); g.closePath(); g.fill();
        g.fillStyle = '#fff'; g.fillRect(mx - 7, my - 1, 14, 3); g.fillStyle = ink;
      }
      else if (kind === 'o') { g.beginPath(); g.ellipse(mx, my, 4, 5.5, 0, 0, Math.PI * 2); g.fill(); }
      else if (kind === 'frown') { g.beginPath(); g.arc(mx, my + 7, 7, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); }
      else if (kind === 'flat') { g.beginPath(); g.moveTo(mx - 6, my); g.lineTo(mx + 6, my); g.stroke(); }
      else if (kind === 'smirk') { g.beginPath(); g.moveTo(mx - 6, my + 1); g.quadraticCurveTo(mx + 3, my + 3, mx + 8, my - 3); g.stroke(); }
      else if (kind === 'wavy') { g.beginPath(); g.moveTo(mx - 8, my); g.quadraticCurveTo(mx - 4, my - 4, mx, my); g.quadraticCurveTo(mx + 4, my + 4, mx + 8, my); g.stroke(); }
    };
    switch (expr) {
      case 'happy': eye(lx); eye(rx); brows(-1); mouth('grin'); break;
      case 'smile': eye(lx); eye(rx); mouth('smile'); break;
      case 'laugh': eye(lx, 'closed'); eye(rx, 'closed'); mouth('grin'); break;
      case 'surprised': eye(lx, 'big'); eye(rx, 'big'); brows(-2, 13); mouth('o'); break;
      case 'sad': eye(lx); eye(rx); brows(3, 18); mouth('frown'); break;
      case 'angry': eye(lx); eye(rx); brows(-4, 19); g.lineWidth = 3; mouth('frown'); break;
      case 'smug': eye(lx, 'flat'); eye(rx, 'flat'); brows(-1); mouth('smirk'); break;
      case 'scared': eye(lx, 'big'); eye(rx, 'big'); brows(3, 14); mouth('wavy'); break;
      case 'sleepy': eye(lx, 'flat'); eye(rx, 'flat'); mouth('flat'); break;
      case 'wink': eye(lx); eye(rx, 'closed'); mouth('smile'); break;
      case 'worried': eye(lx); eye(rx); brows(3, 16); mouth('wavy'); break;
      default: eye(lx); eye(rx); mouth('flat');
    }
    // cheeks
    if (['happy', 'smile', 'laugh', 'wink'].includes(expr)) {
      g.fillStyle = 'rgba(230,90,90,0.25)';
      g.beginPath(); g.arc(14, 38, 4, 0, Math.PI * 2); g.arc(50, 38, 4, 0, Math.PI * 2); g.fill();
    }
  });
  t.magFilter = THREE.LinearFilter;
  return t;
}

export function shirtTexture(color, pattern, accent) {
  return canvasTex(32, 32, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    if (pattern === 'stripes') { g.fillStyle = accent || '#ffffff'; for (let y = 2; y < h; y += 6) g.fillRect(0, y, w, 3); }
    if (pattern === 'buttons') { g.fillStyle = accent || '#e0b13a'; for (let y = 6; y < h; y += 8) g.fillRect(15, y, 3, 3); }
    if (pattern === 'jacket') { g.fillStyle = accent || '#ffffff'; g.fillRect(13, 0, 6, h); g.fillStyle = color; g.fillRect(15, 0, 2, h); }
    if (pattern === 'overalls') { g.fillStyle = accent || '#3b5ba8'; g.fillRect(6, 10, 20, 22); g.fillRect(7, 0, 4, 10); g.fillRect(21, 0, 4, 10); }
    if (pattern === 'star') { g.fillStyle = accent || '#ffd54a'; g.font = 'bold 18px sans-serif'; g.textAlign = 'center'; g.fillText('★', 16, 22); }
  });
}
