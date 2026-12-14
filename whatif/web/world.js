// "What if" simulation world v2: a city avenue or a beach road with instanced traffic and pedestrians.
// Real-world scale: 1 unit = 1 metre. Cars, people and buildings are built from merged, bevelled geometry.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function rnd(seed) { let s = (seed * 2654435761) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const std = (c, o = {}) => { if (window.LAM) { const { roughness, metalness, envMapIntensity, flatShading, ...rest } = o; return new THREE.MeshLambertMaterial({ color: c, ...rest }); } return new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0, ...o }); };
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
// matte surfaces: Lambert is far cheaper in software rendering; PBR (std) is kept for paint, glass, metal and water
const matte = (c, o = {}) => { const { roughness, metalness, envMapIntensity, flatShading, ...rest } = o; return new THREE.MeshLambertMaterial({ color: c, flatShading, ...rest }); };
export const LANES = [-5.25, -1.75, 1.75, 5.25];

function canvasTex(w, h, draw, rep = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]);
  t.anisotropy = 8; return t;
}
function noise(g, w, h, n, cols, r, size = 2) { for (let i = 0; i < n; i++) { g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(r() * w, r() * h, size, size); } }
// colour every vertex of a geometry (for merged multi-colour parts; instance colour multiplies it)
function paint(geo, hex) {
  geo = geo.index ? geo.toNonIndexed() : geo; const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'color', 'uv'].includes(k)) geo.deleteAttribute(k);
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return geo;
}
const at = (geo, x, y, z, rx = 0, ry = 0, rz = 0, s = null) => {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), s || new THREE.Vector3(1, 1, 1));
  return geo.applyMatrix4(m);
};
const merge = (list) => mergeGeometries(list, false);
// scale a box's UVs so a 6 m x 7 m texture tile repeats across its sides (roof gets a flat texel)
function boxUV(geo, d, h, w) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const f = Math.floor(i / 4);
    if (f === 2 || f === 3) { uv.setXY(i, 0.01, 0.01); continue; }
    const su = f < 2 ? w / 6 : d / 6; uv.setXY(i, uv.getX(i) * su, uv.getY(i) * h / 7);
  }
  return geo;
}

// ---------- textures ----------
function facadeTex(style, base, lit, r, mode = 'normal') {
  // one tile = 2 floors x 2 bays (each bay 3 m wide, floor 3.5 m high)
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = mode === 'frozen' ? '#dfeef7' : base; g.fillRect(0, 0, w, h);
    noise(g, w, h, 900, ['rgba(0,0,0,0.05)', 'rgba(255,255,255,0.05)'], r, 3);
    for (let fy = 0; fy < 2; fy++) for (let bx = 0; bx < 2; bx++) {
      const x0 = bx * 128, y0 = fy * 128;
      // floor slab line
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x0, y0 + 122, 128, 6);
      const wx = x0 + (style === 1 ? 10 : 22), ww = style === 1 ? 108 : 84, wy = y0 + 24, wh = 80;
      // frame
      g.fillStyle = style === 2 ? '#e9e4da' : 'rgba(30,30,35,0.75)'; g.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
      let glass;
      if (mode === 'glassless') glass = '#0d0e10';
      else if (mode === 'off') glass = r() < 0.08 ? '#3a2f1c' : '#07090d';
      else if (mode === 'frozen') glass = '#c7e4f5';
      else if (lit) glass = r() < 0.55 ? '#ffd98a' : '#1f2a44';
      else { const gr = g.createLinearGradient(wx, wy, wx + ww, wy + wh); gr.addColorStop(0, '#a9cbe6'); gr.addColorStop(0.5, '#5c86ad'); gr.addColorStop(1, '#34506f'); glass = gr; }
      g.fillStyle = glass; g.fillRect(wx, wy, ww, wh);
      if (mode === 'glassless') { g.fillStyle = 'rgba(70,60,50,0.6)'; g.fillRect(wx + 8, wy + wh - 22, ww - 16, 22); } // room inside
      else if (!lit && mode === 'normal') {
        g.fillStyle = 'rgba(255,255,255,0.22)'; g.beginPath(); g.moveTo(wx, wy + wh); g.lineTo(wx + ww * 0.35, wy); g.lineTo(wx + ww * 0.55, wy); g.lineTo(wx + ww * 0.2, wy + wh); g.fill();
        if (r() < 0.35) { g.fillStyle = 'rgba(230,225,210,0.85)'; g.fillRect(wx, wy, ww, wh * (0.2 + r() * 0.5)); } // blinds
      }
      if (mode !== 'glassless') { g.fillStyle = style === 2 ? '#e9e4da' : 'rgba(25,25,30,0.9)'; g.fillRect(wx + ww / 2 - 2, wy, 4, wh); g.fillRect(wx, wy + wh * 0.62, ww, 3); }
      if (style === 2) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(wx - 7, wy + wh + 5, ww + 14, 6); } // sill
    }
  });
}
function shopTex(r, i) {
  const awn = ['#b91c1c', '#065f46', '#1e3a8a', '#7c2d12', '#334155', '#a16207'][i % 6];
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#2b2b30'; g.fillRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 40, 0, h); gr.addColorStop(0, '#f5e7c6'); gr.addColorStop(1, '#8a7a5c');
    g.fillStyle = gr; g.fillRect(12, 40, 150, 80); g.fillRect(180, 40, 64, 88);
    noise(g, 150, 30, 40, ['#c2410c', '#0f766e', '#a21caf', '#ca8a04', '#334155'], r, 8);
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(12, 40, 40, 80);
    g.fillStyle = awn; g.fillRect(0, 0, w, 30); g.fillStyle = 'rgba(255,255,255,0.85)'; g.font = 'bold 18px Inter, sans-serif';
    g.fillText(['CAFE', 'DELI', 'BOOKS', 'PIZZA', 'FLOWERS', 'BAKERY', 'SHOES', 'MARKET'][i % 8], 16, 22);
  });
}
const BILL_COLORS = [['#ff2d6f', '#ffd400'], ['#00c2ff', '#ffffff'], ['#7c3aed', '#22d3ee'], ['#ff7a00', '#111111'], ['#10b981', '#f8fafc'], ['#f43f5e', '#1e293b']];
const BILL_WORDS = ['NEWS', 'SALE', 'LIVE', 'MUSIC', 'NOW', 'OPEN', 'DRINK', 'SHOW', 'GAME', '24/7'];
function billboardTex(i) {
  const [a, b] = BILL_COLORS[i % BILL_COLORS.length];
  return canvasTex(256, 384, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, a); gr.addColorStop(1, b);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.16)';
    for (let k = 0; k < 7; k++) { g.beginPath(); g.arc((k * 77) % w, (k * 113) % h, 30 + k * 9, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#ffffff'; g.font = '900 64px Inter, sans-serif'; g.textAlign = 'center';
    g.fillText(BILL_WORDS[i % BILL_WORDS.length], w / 2, h / 2 + 22);
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 10; g.strokeRect(0, 0, w, h);
  });
}
const roadTex = (r) => canvasTex(256, 512, (g, w, h) => {
  g.fillStyle = '#3b3e43'; g.fillRect(0, 0, w, h);
  noise(g, w, h, 6000, ['#34373c', '#44474d', '#2f3236', '#4a4d52'], r, 2);
  g.fillStyle = 'rgba(0,0,0,0.12)'; for (const x of [28, 84, 172, 228]) g.fillRect(x - 10, 0, 20, h); // tyre tracks
  g.fillStyle = '#f2c230'; g.fillRect(124, 0, 3, h); g.fillRect(130, 0, 3, h);
  g.fillStyle = '#ececec'; for (let y = 0; y < h; y += 96) { g.fillRect(70, y, 3, 48); g.fillRect(184, y, 3, 48); }
  g.fillRect(4, 0, 3, h); g.fillRect(w - 7, 0, 3, h);
}, [1, 24]);
const walkTex = (r) => canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#bdb8af'; g.fillRect(0, 0, w, h); noise(g, w, h, 900, ['#b1aca3', '#c8c3ba', '#a9a49b'], r, 2);
  g.fillStyle = '#9e998f'; for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 2); for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 2, h);
}, [3, 160]);
const sandTex = (r) => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#d9c08a'; g.fillRect(0, 0, w, h);
  noise(g, w, h, 6000, ['#e3cc98', '#c9ae78', '#dcc290', '#bfa26c'], r, 2);
}, [60, 120]);
const faceTex = () => canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b1b1b';
  // the front of the sphere sits at u≈0.25 (three.js sphere uv); eyes + smile there
  g.beginPath(); g.arc(12, 27, 2.6, 0, 7); g.arc(20, 27, 2.6, 0, 7); g.fill();
  g.strokeStyle = '#5a2e22'; g.lineWidth = 1.6; g.beginPath(); g.arc(16, 33, 4, 0.3, Math.PI - 0.3); g.stroke();
});
const umbrellaTex = (a, b) => canvasTex(128, 16, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(i * 16, 0, 16, h); } });

// ---------- vehicle models (length along +z = front) ----------
function carModel(kind) {
  const P = {
    sedan: { L: 4.6, W: 1.8, base: 0.32, belt: 0.78, roof: 1.42, cabF: 0.65, cabR: -1.25, slopeF: 0.62, slopeR: 0.45, wb: 1.38, tr: 0.33 },
    suv: { L: 4.8, W: 1.95, base: 0.42, belt: 0.98, roof: 1.78, cabF: 0.85, cabR: -2.05, slopeF: 0.55, slopeR: 0.12, wb: 1.5, tr: 0.38 },
    hatch: { L: 4.0, W: 1.75, base: 0.32, belt: 0.8, roof: 1.48, cabF: 0.55, cabR: -1.8, slopeF: 0.6, slopeR: 0.15, wb: 1.25, tr: 0.31 },
    van: { L: 5.2, W: 2.0, base: 0.4, belt: 1.05, roof: 2.15, cabF: 1.55, cabR: -2.5, slopeF: 0.55, slopeR: 0.02, wb: 1.75, tr: 0.36 },
  }[kind];
  const { L, W, base, belt, wb, tr } = P, ar = tr + 0.07;
  // body side profile with wheel arches, extruded across the width with a bevel
  const s = new THREE.Shape();
  s.moveTo(-L / 2, base); s.lineTo(-wb - ar, base); s.absarc(-wb, base, ar, Math.PI, 0, true);
  s.lineTo(wb - ar, base); s.absarc(wb, base, ar, Math.PI, 0, true); s.lineTo(L / 2, base);
  s.lineTo(L / 2, belt - 0.18); s.quadraticCurveTo(L / 2, belt, L / 2 - 0.25, belt); s.lineTo(-L / 2 + 0.2, belt + 0.02);
  s.quadraticCurveTo(-L / 2, belt, -L / 2, belt - 0.2); s.closePath();
  const bev = { bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1, curveSegments: 6 };
  const body = new THREE.ExtrudeGeometry(s, { depth: W - 0.1, ...bev }); body.translate(0, 0, -(W - 0.1) / 2); body.rotateY(-Math.PI / 2);
  // cabin (glass) + roof + pillars
  const top = P.roof, f = P.cabF, rr = P.cabR;
  const cs = new THREE.Shape(); cs.moveTo(rr, belt); cs.lineTo(f, belt); cs.lineTo(f - P.slopeF, top); cs.lineTo(rr + P.slopeR, top); cs.closePath();
  const cw = W - 0.28;
  const glass = new THREE.ExtrudeGeometry(cs, { depth: cw, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 });
  glass.translate(0, 0, -cw / 2); glass.rotateY(-Math.PI / 2);
  const roofS = new THREE.Shape(); roofS.moveTo(rr + P.slopeR - 0.04, top - 0.02); roofS.lineTo(f - P.slopeF + 0.04, top - 0.02); roofS.lineTo(f - P.slopeF, top + 0.06); roofS.lineTo(rr + P.slopeR, top + 0.06); roofS.closePath();
  const roof = new THREE.ExtrudeGeometry(roofS, { depth: cw + 0.04, ...bev, bevelSegments: 1 }); roof.translate(0, 0, -(cw + 0.04) / 2); roof.rotateY(-Math.PI / 2);
  const parts = [roof];
  const pil = (x0, x1, side) => { // pillar from belt point x0 to roof point x1
    const len = Math.hypot(x1 - x0, top - belt), ang = Math.atan2(x1 - x0, top - belt);
    parts.push(at(new THREE.BoxGeometry(0.07, len, 0.1), side * (cw / 2 + 0.005), (belt + top) / 2, (x0 + x1) / 2, ang, 0, 0));
  };
  for (const sd of [-1, 1]) { pil(f, f - P.slopeF, sd); pil(rr, rr + P.slopeR, sd); pil((f + rr) / 2, (f - P.slopeF + rr + P.slopeR) / 2, sd); }
  const roofG = merge(parts.map((g) => g.index ? g.toNonIndexed() : g).map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; }));
  // trim: bumpers, grille, mirrors, door seams, plate (vertex coloured)
  const trim = [
    paint(at(new THREE.BoxGeometry(W - 0.05, 0.22, 0.16), 0, base + 0.08, L / 2 + 0.02), '#1d1f23'),
    paint(at(new THREE.BoxGeometry(W - 0.05, 0.22, 0.16), 0, base + 0.08, -L / 2 - 0.02), '#1d1f23'),
    paint(at(new THREE.BoxGeometry(W * 0.5, 0.14, 0.04), 0, belt - 0.22, L / 2 + 0.04), '#0e0f12'),
    paint(at(new THREE.BoxGeometry(0.42, 0.12, 0.03), 0, base + 0.25, -L / 2 - 0.06), '#f3f4f6'),
    paint(at(new THREE.BoxGeometry(0.22, 0.12, 0.1), W / 2 + 0.06, belt + 0.05, f - 0.15), '#1d1f23'),
    paint(at(new THREE.BoxGeometry(0.22, 0.12, 0.1), -W / 2 - 0.06, belt + 0.05, f - 0.15), '#1d1f23'),
  ];
  for (const sd of [-1, 1]) trim.push(paint(at(new THREE.BoxGeometry(0.01, belt - base - 0.12, 0.025), sd * (W / 2 + 0.003), (base + belt) / 2 + 0.03, (f + rr) / 2 + 0.1), '#26282c'));
  if (kind === 'sedan') trim.push(paint(at(new THREE.BoxGeometry(0.55, 0.16, 0.22), 0, top + 0.14, -0.1), '#fde68a')); // may be shown as taxi sign via colour
  const lights = [];
  for (const sd of [-1, 1]) {
    lights.push(paint(at(new THREE.BoxGeometry(0.36, 0.12, 0.05), sd * (W / 2 - 0.28), belt - 0.16, L / 2 + 0.03), '#fffbe8'));
    lights.push(paint(at(new THREE.BoxGeometry(0.32, 0.12, 0.05), sd * (W / 2 - 0.26), belt - 0.16, -L / 2 - 0.03), '#e11d1d'));
  }
  const wheels = [[-W / 2 + 0.2, -wb], [W / 2 - 0.2, -wb], [-W / 2 + 0.2, wb], [W / 2 - 0.2, wb]].map(([x, z]) => [x, tr, z]);
  return { body, glass, roof: roofG, trim: merge(trim), lights: merge(lights), wheels, tr, P, taxiSign: kind === 'sedan' };
}

// ---------- world ----------
export class World {
  constructor(scene, opts) {
    this.scene = scene; this.opts = opts; this.r = rnd(opts.seed || 7);
    this.root = new THREE.Group(); scene.add(this.root);
    this.night = opts.time === 'night';
    this.windowMats = []; this.tintInst = [];
    this.buildGround();
    if (opts.scene === 'beach') this.buildBeach(); else this.buildCity();
    this.buildTraffic(opts.cars || (opts.scene === 'beach' ? 44 : 76));
    this.buildPeds(opts.peds || 110);
  }

  add(m, shadow = true, recv = true) { m.castShadow = shadow; m.receiveShadow = recv; this.root.add(m); return m; }

  buildGround() {
    const r = this.r, beach = this.opts.scene === 'beach';
    const road = new THREE.Mesh(new THREE.PlaneGeometry(16, 480), matte(0xffffff, { map: roadTex(r), roughness: 0.92 }));
    road.rotation.x = -Math.PI / 2; road.position.set(0, 0, -150); this.add(road, false);
    for (const s of [-1, 1]) {
      if (beach && s < 0) continue;
      const walk = new THREE.Mesh(new THREE.BoxGeometry(6, 0.15, 480), matte(0xffffff, { map: walkTex(r) }));
      walk.position.set(s * 11, 0.075, -150); this.add(walk, false);
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.17, 480), matte('#9a968e')); curb.position.set(s * 8.1, 0.085, -150); this.add(curb, false);
    }
    const g = new THREE.Mesh(new THREE.PlaneGeometry(beach ? 331 : 600, 600), beach ? matte(0xffffff, { map: sandTex(r), roughness: 1 }) : matte('#55534f'));
    g.rotation.x = -Math.PI / 2; g.position.set(beach ? 134.5 : 0, -0.02, -150); this.add(g, false);
    // crosswalks with stop lines
    const cw = canvasTex(128, 256, (gg, w, h) => { gg.fillStyle = '#efefef'; for (let x = 4; x < w; x += 22) gg.fillRect(x, 0, 12, h); });
    for (let z = -40; z > -300; z -= 90) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(15.5, 4), matte(0xffffff, { map: cw, transparent: true, alphaTest: 0.5, roughness: 0.8 }));
      // build the stripes as alpha: draw on transparent canvas
      m.rotation.x = -Math.PI / 2; m.position.set(0, 0.01, z); this.root.add(m);
    }
  }

  // ---- static batching: many small meshes -> one draw call per material ----
  batch(key, material, geo) {
    geo = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    (this.batches[key] ||= { material, geos: [] }).geos.push(geo);
  }
  vc(geo, color) { this.batch('vc', this.vcMat, paint(geo, color)); }
  flush(cast = true) {
    for (const [k, b] of Object.entries(this.batches)) { const m = new THREE.Mesh(merge(b.geos), b.material); m.castShadow = cast && !k.startsWith('nocast'); m.receiveShadow = true; this.root.add(m); }
    this.batches = {};
  }
  facade(style, base) { // shared facade material per style+colour (so buildings batch together)
    const key = style + base; this.facades ||= {};
    if (!this.facades[key]) { const mat = matte(0xffffff, { map: facadeTex(style, base, this.night, rnd(style * 13 + base.length)) }); this.facades[key] = mat; this.windowMats.push({ mat, base, style }); }
    return [key, this.facades[key]];
  }

  buildCity() {
    const r = this.r;
    this.batches = {}; this.vcMat = matte(0xffffff, { vertexColors: true });
    const bases = ['#8d96a3', '#a8988a', '#7a8090', '#b5aa9c', '#9c7f6c', '#6f7b88', '#c2b8a8', '#7f6a5e'];
    const shopMats = [...Array(8)].map((_, i) => matte(0xffffff, { map: shopTex(r, i) }));
    let bill = 0, shop = 0;
    const tanks = [], acs = [];
    for (const s of [-1, 1]) {
      let z = 42;
      while (z > -330) {
        const w = 15 + r() * 14, d = 20 + r() * 12, h = 22 + Math.pow(r(), 1.6) * 95;
        const base = bases[Math.floor(r() * bases.length)], style = Math.floor(r() * 3);
        const x = s * (14 + d / 2), zc = z - w / 2;
        // podium (5 m) with a shopfront facing the street
        this.vc(at(new THREE.BoxGeometry(d, 5, w), x, 2.5, zc), base);
        const si = shop++ % 8, front = new THREE.PlaneGeometry(w, 5); const fu = front.attributes.uv; for (let i = 0; i < fu.count; i++) fu.setX(i, fu.getX(i) * Math.max(1, Math.round(w / 8)));
        this.batch('shop' + si, shopMats[si], at(front, s * 13.98, 2.5, zc, 0, -s * Math.PI / 2, 0));
        this.vc(at(new THREE.BoxGeometry(1.6, 0.12, w - 1), s * 13.3, 4.3, zc, 0, 0, s * 0.25), ['#b91c1c', '#065f46', '#1e3a8a', '#7c2d12', '#334155'][shop % 5]);
        // main tower with tiled windows (UVs carry the tiling so towers can share one material)
        const [fk, fm] = this.facade(style, base);
        const tg = boxUV(new THREE.BoxGeometry(d, h - 5, w), d, h - 5, w); this.batch('f' + fk, fm, at(tg, x, 5 + (h - 5) / 2, zc));
        this.vc(at(new THREE.BoxGeometry(d + 0.8, 0.7, w + 0.8), x, h + 0.35, zc), style === 2 ? '#e2dccf' : '#55595f');
        this.vc(at(new THREE.BoxGeometry(d + 0.5, 0.5, w + 0.5), x, 5.1, zc), '#4b4f55');
        if (h > 70 && r() < 0.7) {
          const h2 = 10 + r() * 25, d2 = d * 0.6, w2 = w * 0.6;
          this.batch('f' + fk, fm, at(boxUV(new THREE.BoxGeometry(d2, h2, w2), d2, h2, w2), x, h + 0.7 + h2 / 2, zc));
          if (r() < 0.5) this.vc(at(new THREE.CylinderGeometry(0.15, 0.3, 12, 6), x, h + h2 + 6.7, zc), '#cfd4da');
        } else {
          if (r() < 0.6) tanks.push([x + (r() - 0.5) * d * 0.4, h + 0.7, zc + (r() - 0.5) * w * 0.4]);
          for (let k = 0; k < 3; k++) acs.push([x + (r() - 0.5) * d * 0.6, h + 0.7, zc + (r() - 0.5) * w * 0.6]);
        }
        // billboards on the first blocks (Times Square feel)
        if (z > -190 && r() < 0.75) {
          const bw = Math.min(w - 3, 9), bh = bw * 1.5, by = 9 + bh / 2 + r() * 8;
          const bb = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshBasicMaterial({ map: billboardTex(bill++), toneMapped: false }));
          bb.position.set(s * 13.7, by, zc); bb.rotation.y = -s * Math.PI / 2; this.root.add(bb); (this.billboards ||= []).push(bb);
          this.vc(at(new THREE.BoxGeometry(0.3, bh + 0.4, bw + 0.4), s * 13.92, by, zc), '#1c1d20');
        }
        z -= w + 0.3;
      }
    }
    // rooftop water tanks + AC units
    for (const [x, y, z] of tanks) {
      this.vc(at(new THREE.CylinderGeometry(1.6, 1.6, 3, 10), x, y + 3.6, z), '#7a5534'); this.vc(at(new THREE.ConeGeometry(1.75, 1.2, 10), x, y + 5.7, z), '#6b4a2e');
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.vc(at(new THREE.BoxGeometry(0.2, 2.1, 0.2), x + a, y + 1.05, z + b), '#3d3d3d');
    }
    for (const [x, y, z] of acs) this.vc(at(new THREE.BoxGeometry(2.2, 1.3, 1.6), x, y + 0.65, z), '#b7bcc3');
    this.buildStreetFurniture(true);
    this.flush();
  }

  buildStreetFurniture(city) {
    const r = this.r;
    // street lamps (curved arm), instanced
    const poleG = merge([at(new THREE.CylinderGeometry(0.09, 0.13, 8, 8), 0, 4, 0), at(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), 0, 8, -1.0, Math.PI / 2 - 0.25, 0, 0),
      at(new THREE.CylinderGeometry(0.22, 0.28, 0.5, 8), 0, 0.25, 0)]);
    const headG = at(new THREE.BoxGeometry(0.42, 0.16, 0.9), 0, 8.15, -2.0);
    const lamps = [];
    for (let z = 24; z > -300; z -= 30) for (const s of [-1, 1]) { if (!city && s < 0) continue; lamps.push([s * 8.6, z, s]); }
    const pm = new THREE.InstancedMesh(poleG, matte('#2b2e33'), lamps.length); this.lampPoles = pm;
    const hm = this.lampHeads = new THREE.InstancedMesh(headG, new THREE.MeshLambertMaterial({ color: '#fff4d6', emissive: '#ffd27a', emissiveIntensity: this.night ? 3 : 0.2 }), lamps.length);
    lamps.forEach(([x, z, s], i) => { const m = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0)), new THREE.Vector3(1, 1, 1)); pm.setMatrixAt(i, m); hm.setMatrixAt(i, m); });
    this.add(pm); this.add(hm, false);
    if (!city) return;
    const trees = [];
    for (let z = 10; z > -300; z -= 15) for (const s of [-1, 1]) if (r() < 0.85) trees.push([s * 9.3, z + (r() - 0.5) * 3, 0.8 + r() * 0.4]);
    const trunkG = merge([at(new THREE.CylinderGeometry(0.12, 0.18, 3.2, 6), 0, 1.6, 0), at(new THREE.BoxGeometry(1.3, 0.45, 1.3), 0, 0.22, 0)]);
    const leafG = merge([at(new THREE.IcosahedronGeometry(1.5, 1), 0, 4.0, 0), at(new THREE.IcosahedronGeometry(1.1, 1), 0.7, 4.8, 0.3), at(new THREE.IcosahedronGeometry(1.0, 1), -0.6, 4.6, -0.4)]);
    const trk = new THREE.InstancedMesh(trunkG, matte('#5b4532'), trees.length), lf = new THREE.InstancedMesh(leafG, matte(0xffffff, { flatShading: true }), trees.length);
    trees.forEach(([x, z, k], i) => { const m = new THREE.Matrix4().compose(new THREE.Vector3(x, 0.15, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 6, 0)), new THREE.Vector3(k, k, k)); trk.setMatrixAt(i, m); lf.setMatrixAt(i, m); lf.setColorAt(i, new THREE.Color().setHSL(0.26 + r() * 0.07, 0.55, 0.18 + r() * 0.08)); });
    this.add(trk); this.add(lf); this.trees = trees; this.treeMeshes = [trk, lf]; this.treeMats = trees.map((_, i) => { const m = new THREE.Matrix4(); trk.getMatrixAt(i, m); return m; });
    // traffic lights at crosswalks (batched)
    for (let z = -40; z > -300; z -= 90) for (const s of [-1, 1]) {
      const px = s * 8.5, pz = z + s * 2.6, hx = px - s * 4.4;
      this.vc(at(new THREE.CylinderGeometry(0.1, 0.1, 6, 8), px, 3, pz), '#2b2e33');
      this.vc(at(new THREE.CylinderGeometry(0.07, 0.07, 5, 6), px - s * 2.5, 5.9, pz, 0, 0, Math.PI / 2), '#2b2e33');
      this.vc(at(new THREE.BoxGeometry(0.4, 1.1, 0.35), hx, 5.4, pz), '#1a1b1e');
      for (const [k, c] of [[0, '#3a1010'], [1, '#3a2a08'], [2, '#3dff7a']]) this.batch('nocastlights', this.glowMat ||= new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), paint(at(new THREE.CircleGeometry(0.11, 10), hx, 5.75 - k * 0.33, pz + (s < 0 ? 0.18 : -0.18), 0, s < 0 ? 0 : Math.PI, 0), c));
    }
    // hydrants
    for (let z = 0; z > -300; z -= 45) {
      this.vc(at(new THREE.CylinderGeometry(0.16, 0.2, 0.7, 8), 8.7, 0.5 + 0.15, z), '#c0262d'); this.vc(at(new THREE.SphereGeometry(0.16, 8, 5), 8.7, 1.0, z), '#c0262d');
    }
  }

  buildBeach() {
    const r = this.r;
    this.batches = {}; this.vcMat = matte(0xffffff, { vertexColors: true });
    // sea: glossy, reflects the sky environment
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 600, 60, 60), std('#1f6fa8', { roughness: 0.1, metalness: 0.1, envMapIntensity: 3 }));
    this.sea.rotation.x = -Math.PI / 2; this.sea.position.set(-230, 0.3, -150); this.root.add(this.sea);
    this.seaBase = this.sea.geometry.attributes.position.array.slice();
    const shallow = new THREE.Mesh(new THREE.PlaneGeometry(14, 600), std('#3fb8c4', { roughness: 0.15, transparent: true, opacity: 0.75 }));
    shallow.rotation.x = -Math.PI / 2; shallow.position.set(-38, 0.36, -150); this.root.add(shallow); this.shallow = shallow;
    // the sea floor, only seen when the water is gone: a deep basin with rocks, kelp and stranded fish
    const bed = new THREE.Group(); bed.visible = false; this.root.add(bed); this.seabed = bed;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 600, 60, 60), matte(0xffffff, { vertexColors: true }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(-232, -0.4, -150);
    const fp = floor.geometry.attributes.position, fc = new Float32Array(fp.count * 3), c1 = new THREE.Color('#6b5a40'), c2 = new THREE.Color('#2f3a3a');
    for (let i = 0; i < fp.count; i++) {
      const x = 200 - fp.getX(i), depth = Math.min(45, 6 + x * 0.6), bump = Math.sin(fp.getX(i) * 0.3) * Math.cos(fp.getY(i) * 0.21) * 1.2 + Math.sin(i * 1.7) * 0.5;
      fp.setZ(i, -depth + bump); const c = c1.clone().lerp(c2, Math.min(1, depth / 45)); fc.set([c.r, c.g, c.b], i * 3);
    }
    floor.geometry.setAttribute('color', new THREE.BufferAttribute(fc, 3)); floor.geometry.computeVertexNormals(); bed.add(floor);
    const cliff = new THREE.Mesh(new THREE.PlaneGeometry(600, 8, 60, 4), matte('#b8955f', { side: THREE.DoubleSide }));
    cliff.rotation.y = Math.PI / 2; cliff.position.set(-31, -3.6, -150); bed.add(cliff);
    const rockG = new THREE.DodecahedronGeometry(1, 0), kelpG = new THREE.ConeGeometry(0.25, 3, 5).translate(0, 1.5, 0), fishG = merge([new THREE.SphereGeometry(0.4, 8, 6).scale(1.6, 0.6, 0.35), at(new THREE.ConeGeometry(0.3, 0.5, 4), -0.75, 0, 0, 0, 0, Math.PI / 2)]);
    const add = (geo, mat, n, place) => { const m = new THREE.InstancedMesh(geo, mat, n); for (let i = 0; i < n; i++) m.setMatrixAt(i, place(i)); bed.add(m); return m; };
    const dAt = (x) => -Math.min(45, 6 + (-32 - x) * 0.6);
    const mx = (x, y, z, s, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)), new THREE.Vector3(s, s * (0.5 + r() * 0.5), s));
    add(rockG, matte('#5d5a52', { flatShading: true }), 120, () => { const x = -36 - r() * 110; return mx(x, dAt(x), 30 - r() * 320, 0.6 + r() * 2.5, r() * 6); });
    add(kelpG, matte('#2f6b3a'), 160, () => { const x = -36 - r() * 110; return mx(x, dAt(x) - 0.2, 30 - r() * 320, 0.6 + r(), r() * 6, (r() - 0.5) * 1.2); });
    add(fishG, matte('#ff8c2b'), 90, () => { const x = -36 - r() * 80; return mx(x, dAt(x) + 0.15, 30 - r() * 320, 0.7 + r() * 0.6, r() * 6, Math.PI / 2); });
    // foam line
    const foamTex = canvasTex(64, 256, (g, w, h) => { for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`; g.beginPath(); g.arc(r() * w, r() * h, 2 + r() * 5, 0, 7); g.fill(); } }, [1, 40]);
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(4, 600), matte(0xffffff, { map: foamTex, transparent: true })); foam.rotation.x = -Math.PI / 2; foam.position.set(-31.5, 0.38, -150); this.root.add(foam); this.foam = foam;
    // pier with railings (batched)
    for (let i = 0; i < 16; i++) for (const zz of [-63, -57]) this.vc(at(new THREE.CylinderGeometry(0.3, 0.3, 8, 7), -34 - i * 6, 0, zz), '#7a5634');
    this.vc(at(new THREE.BoxGeometry(96, 0.5, 7.5), -80, 4, -60), '#9a774d');
    for (const zz of [-63.6, -56.4]) this.vc(at(new THREE.BoxGeometry(96, 0.12, 0.12), -80, 5.2, zz), '#f1f1f1');
    // ferris wheel: rims + spokes in one mesh (it turns), gondolas stay upright
    const wheel = new THREE.Group(); wheel.position.set(-86, 19, -60); this.root.add(wheel); this.wheel = wheel;
    const wparts = [];
    for (const zz of [-0.6, 0.6]) wparts.push(at(new THREE.TorusGeometry(13, 0.22, 6, 40), 0, 0, zz));
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; wparts.push(at(new THREE.CylinderGeometry(0.06, 0.06, 13, 4), Math.cos(a) * 6.5, Math.sin(a) * 6.5, 0, 0, 0, a - Math.PI / 2)); }
    const wm = new THREE.Mesh(merge(wparts.map((g) => { g = g.toNonIndexed(); return g; })), std('#f4f4f5', { metalness: 0.3, roughness: 0.4 })); wm.castShadow = true; wheel.add(wm);
    this.gondolas = [];
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 10), matte(['#ef4444', '#f59e0b', '#3b82f6', '#10b981'][k % 4])); cab.rotation.x = Math.PI / 2; cab.position.set(Math.cos(a) * 13, Math.sin(a) * 13 - 1, 0); cab.castShadow = true; wheel.add(cab); this.gondolas.push(cab); }
    for (const sx of [-1, 1]) for (const zz of [-1.5, 1.5]) this.vc(at(new THREE.CylinderGeometry(0.25, 0.3, 17, 6), -86 + sx * 4, 11.5, -60 + zz, 0, 0, sx * 0.24), '#f4f4f5');
    // palms: curved segmented trunks + drooping fronds, batched per palm into two meshes (bark, leaves) so they can be hidden near the lens
    const frondG = (() => { const g = new THREE.PlaneGeometry(4.2, 0.9, 6, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 2.1; p.setY(i, p.getY(i) * (1 - x / 5)); p.setZ(i, -0.09 * x * x); } g.computeVertexNormals(); return g; })();
    const leafMat = matte('#3d8b3d', { side: THREE.DoubleSide }), barkMat = matte('#8a6a43');
    this.palms = [];
    for (let z = 34; z > -300; z -= 15) for (const px of [14.6, -9.5]) {
      if (px < 0 && r() < 0.6) continue;
      const h = 8 + r() * 4, lean = (r() - 0.5) * 0.25, palm = new THREE.Group(); palm.position.set(px, 0.15, z + (r() - 0.5) * 3); this.root.add(palm); this.palms.push(palm);
      const bark = [], leaves = [];
      let y = 0, x = 0; for (let k = 0; k < 6; k++) { x += lean * k * 0.14; bark.push(at(new THREE.CylinderGeometry(0.2 - k * 0.014, 0.25 - k * 0.014, h / 6 + 0.05, 6), x, y + h / 12, 0, 0, 0, -lean * k * 0.14)); y += h / 6; }
      for (let k = 0; k < 9; k++) { const o = new THREE.Object3D(); o.position.set(x, y, 0); o.rotation.set(0, k / 9 * Math.PI * 2 + r(), 0.2 + r() * 0.2, 'YXZ'); o.translateX(2.0); o.updateMatrix(); leaves.push(frondG.clone().applyMatrix4(o.matrix)); }
      for (const [list, m] of [[bark, barkMat], [leaves, leafMat]]) { const mesh = new THREE.Mesh(merge(list.map((g) => g.index ? g.toNonIndexed() : g)), m); mesh.castShadow = true; palm.add(mesh); }
    }
    // pastel shops with awnings on the land side
    let z = 40, i = 0;
    const awnMats = ['#ef4444', '#0ea5e9', '#f59e0b', '#10b981'].map((c) => matte(0xffffff, { map: umbrellaTex(c, '#ffffff') }));
    while (z > -320) {
      const w = 12 + r() * 10, h = 7 + r() * 12, d = 14;
      const base = ['#f3d9c4', '#cfe6e6', '#f7e3a1', '#e8c6d8', '#d9e8c6', '#f6efe6'][Math.floor(r() * 6)];
      const [fk, fm] = this.facade(2, base);
      this.batch('f' + fk, fm, at(boxUV(new THREE.BoxGeometry(d, h, w), d, h, w), 18 + d / 2, h / 2, z - w / 2));
      this.vc(at(new THREE.BoxGeometry(d + 0.6, 0.5, w + 0.6), 18 + d / 2, h + 0.25, z - w / 2), '#e6e0d6');
      const ag = new THREE.BoxGeometry(2, 0.1, w - 1); const au = ag.attributes.uv; for (let q = 0; q < au.count; q++) au.setX(q, au.getX(q) * w / 4);
      const k = i++ % 4; this.batch('awn' + k, awnMats[k], at(ag, 17.1, 3.4, z - w / 2, 0, 0, 0.3));
      z -= w + 2;
    }
    this.buildStreetFurniture(false);
    // lifeguard tower
    for (const [x, zz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) this.vc(at(new THREE.CylinderGeometry(0.12, 0.12, 5, 6), -19 + x, 2.5, -20 + zz), '#f1f1f1');
    this.vc(at(new THREE.BoxGeometry(5, 0.3, 5), -19, 5, -20), '#f1f1f1'); this.vc(at(new THREE.BoxGeometry(3.6, 2.6, 3.6), -19, 6.45, -20), '#3b9fdc');
    this.vc(at(new THREE.ConeGeometry(3, 1.2, 4), -19, 8.3, -20, 0, Math.PI / 4, 0), '#ef4444');
    // striped umbrellas + towels
    const umbMats = ['#ef4444', '#f59e0b', '#3b82f6', '#ec4899', '#10b981'].map((c) => matte(0xffffff, { map: umbrellaTex(c, '#ffffff'), side: THREE.DoubleSide }));
    for (let k = 0; k < 22; k++) {
      const x = -11 - r() * 18, zz = 14 - r() * 140;
      this.vc(at(new THREE.CylinderGeometry(0.035, 0.035, 2.4, 5), x, 1.2, zz), '#e5e5e5');
      this.batch('umb' + (k % 5), umbMats[k % 5], at(new THREE.ConeGeometry(1.4, 0.55, 14, 1, true), x, 2.45, zz));
      this.vc(at(new THREE.BoxGeometry(0.9, 0.02, 1.8), x + 1.2, 0.02, zz + 0.4, 0, r(), 0), ['#f472b6', '#60a5fa', '#facc15', '#34d399'][k % 4]);
    }
    this.flush();
  }

  // ---- traffic: several car types, each a set of instanced parts ----
  buildTraffic(n) {
    const r = this.r; this.cars = [];
    const paints = ['#f5f5f4', '#1c1f24', '#9ca3af', '#b91c1c', '#1d4ed8', '#4b5563', '#0f5132', '#e5e7eb', '#7c2d12', '#f2c230'];
    const kinds = ['sedan', 'sedan', 'suv', 'hatch', 'van', 'sedan', 'suv', 'hatch'];
    this.models = {}; this.carTypes = {};
    const counts = {};
    const plan = [];
    for (let i = 0; i < n; i++) { const k = kinds[Math.floor(r() * kinds.length)]; counts[k] = (counts[k] || 0) + 1; plan.push(k); }
    this.paint = std(0xffffff, { roughness: 0.25, metalness: 0.35, envMapIntensity: 2.6 });
    this.glassMat = std('#16202b', { roughness: 0.06, metalness: 0.2, envMapIntensity: 3.5 });
    const trimMat = matte(0xffffff, { vertexColors: true, roughness: 0.6 }), lightMat = this.carLightMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const tg = new THREE.CylinderGeometry(1, 1, 1, 14); tg.rotateZ(Math.PI / 2);
    const rg = merge([paint(new THREE.CylinderGeometry(0.62, 0.62, 1.0, 10), '#3a3d42'), paint(new THREE.CylinderGeometry(0.2, 0.2, 1.1, 6), '#e5e7eb'),
      ...[0, 1, 2].map((k) => paint(at(new THREE.BoxGeometry(1.16, 1.06, 0.1), 0, 0, 0, 0, k / 3 * Math.PI, 0), '#d1d5db'))]);
    rg.rotateZ(Math.PI / 2);
    for (const k of Object.keys(counts)) {
      const md = carModel(k), c = counts[k]; this.models[k] = md;
      const mk = (geo, mat, cnt = c) => { const m = new THREE.InstancedMesh(geo, mat, cnt); m.castShadow = true; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; this.root.add(m); return m; };
      this.carTypes[k] = { body: mk(md.body, this.paint), roof: mk(md.roof, this.paint), glass: mk(md.glass, this.glassMat), trim: mk(md.trim, trimMat), lights: mk(md.lights, lightMat),
        tires: mk(tg, matte('#141414', { roughness: 0.9 }), c * 4), rims: mk(rg, std(0xffffff, { vertexColors: true, metalness: 0.7, roughness: 0.3 }), c * 4), n: 0 };
      this.tintInst.push(this.carTypes[k].body, this.carTypes[k].roof);
    }
    for (let i = 0; i < n; i++) {
      const lane = LANES[i % 4], dir = lane < 0 ? 1 : -1; // left lanes drive toward the camera
      const kind = plan[i], T = this.carTypes[kind], j = T.n++;
      const taxi = kind === 'sedan' && r() < 0.35;
      const col = new THREE.Color(taxi ? '#f2c230' : paints[Math.floor(r() * paints.length)]);
      T.body.setColorAt(j, col); T.roof.setColorAt(j, col);
      T.trim.setColorAt(j, new THREE.Color(1, 1, 1)); T.lights.setColorAt(j, new THREE.Color(1, 1, 1));
      this.cars.push({ lane, dir, kind, j, taxi, z0: -300 + r() * 340, v: 8 + r() * 5, spin: (r() - 0.5) * 2, lift: 0.6 + r() * 0.8, seed: r() });
    }
    // non-taxi sedans: their roof-sign is painted with the same colour as the roof (reads as a roof rack)
    for (const c of this.cars) if (c.kind === 'sedan' && !c.taxi) this.carTypes.sedan.trim.setColorAt(c.j, new THREE.Color(0.25, 0.25, 0.27));
    this.sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.09, 1.3), new THREE.MeshBasicMaterial({ color: '#ffd27a', fog: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 900);
    this.sparks.count = 0; this.sparks.frustumCulled = false; this.root.add(this.sparks);
  }

  // place car i: base matrix (ground contact, heading), wheel rotation angle, tyres present?, hide?
  setCar(i, base, wheelAngle, tiresOn, hide, metal = true) {
    const c = this.cars[i], T = this.carTypes[c.kind], md = this.models[c.kind], j = c.j;
    const M = new THREE.Matrix4(), Z = new THREE.Matrix4().makeScale(0, 0, 0);
    const drop = tiresOn ? 0 : md.tr - md.tr * 0.62; // rims are 62% of the tyre radius
    M.copy(base).multiply(new THREE.Matrix4().makeTranslation(0, -drop, 0));
    for (const k of ['body', 'roof', 'glass', 'trim', 'lights']) T[k].setMatrixAt(j, hide || (!metal && k !== 'glass') ? Z : M);
    md.wheels.forEach(([x, y, z], k) => {
      const W = M.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)).multiply(new THREE.Matrix4().makeRotationX(wheelAngle));
      T.rims.setMatrixAt(j * 4 + k, hide || !metal ? Z : W.clone().multiply(new THREE.Matrix4().makeScale(0.25, md.tr, md.tr)));
      T.tires.setMatrixAt(j * 4 + k, hide || !tiresOn ? Z : W.multiply(new THREE.Matrix4().makeScale(0.24, md.tr, md.tr)));
    });
  }
  carsDone(glassVisible) {
    for (const T of Object.values(this.carTypes)) { for (const k of ['body', 'roof', 'glass', 'trim', 'lights', 'tires', 'rims']) T[k].instanceMatrix.needsUpdate = true; T.glass.visible = glassVisible; }
  }

  // ---- pedestrians: instanced rounded body parts ----
  buildPeds(n) {
    const r = this.r; this.peds = [];
    const skin = ['#f3c9a5', '#e0ac85', '#c68a5f', '#8d5a3b', '#5e3a25'];
    const shirts = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316', '#14b8a6', '#e5e7eb', '#111827', '#f472b6', '#0ea5e9'];
    const hairs = ['#1b1410', '#3b2416', '#6b4423', '#c9a36b', '#2a2a2a', '#8b8b8b'];
    const mk = (geo, mat, cnt = n) => { const m = new THREE.InstancedMesh(geo, mat, cnt); m.castShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; this.root.add(m); this.tintInst.push(m); return m; };
    const cloth = matte(0xffffff, { roughness: 0.9 }), skinM = matte(0xffffff, { roughness: 0.6 }), vc = matte(0xffffff, { vertexColors: true, roughness: 0.85 });
    // torso: tapered capsule (chest wider than waist), pivot at hips (y=0)
    const torsoG = new THREE.CapsuleGeometry(0.16, 0.36, 3, 8); { const p = torsoG.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 + (y + 0.34) * 0.35; p.setX(i, p.getX(i) * k * 1.12); p.setZ(i, p.getZ(i) * 0.72); } torsoG.translate(0, 0.33, 0); torsoG.computeVertexNormals(); }
    this.pTorso = mk(torsoG, cloth);
    this.pHead = mk(new THREE.SphereGeometry(0.115, 10, 7).scale(1, 1.12, 1.02), [skinM][0]);
    this.faceMat = matte(0xffffff, { map: faceTex(), roughness: 0.6 }); this.pHead.material = this.faceMat;
    const hairG = new THREE.SphereGeometry(0.123, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1, 1.12, 1.06); hairG.translate(0, 0.012, -0.012);
    this.pHair = mk(hairG, matte(0xffffff, { roughness: 0.95 }));
    // leg (pants) + shoe, pivot at hip; arm (sleeve + hand), pivot at shoulder
    const legG = merge([paint(at(new THREE.CylinderGeometry(0.075, 0.06, 0.82, 6), 0, -0.41, 0), '#ffffff'), paint(at(new THREE.BoxGeometry(0.11, 0.08, 0.25), 0, -0.85, 0.05), '#333333')]);
    this.pLeg = mk(legG, vc, n * 2);
    const armG = merge([paint(at(new THREE.CylinderGeometry(0.055, 0.045, 0.6, 5), 0, -0.3, 0), '#ffffff'), paint(at(new THREE.OctahedronGeometry(0.055, 0), 0, -0.62, 0), '#ffffff')]);
    this.pArm = mk(armG, vc, n * 2);
    this.pHand = null;
    const beach = this.opts.scene === 'beach';
    for (let i = 0; i < n; i++) {
      const sk = new THREE.Color(skin[Math.floor(r() * skin.length)]), sh = new THREE.Color(shirts[Math.floor(r() * shirts.length)]);
      const pants = new THREE.Color(beach && r() < 0.6 ? sk.getHex() : ['#1f2937', '#374151', '#1e3a8a', '#78350f', '#d6d3d1'][Math.floor(r() * 5)]);
      this.pHead.setColorAt(i, sk); this.pTorso.setColorAt(i, sh); this.pHair.setColorAt(i, new THREE.Color(hairs[Math.floor(r() * hairs.length)]));
      for (const k of [0, 1]) { this.pArm.setColorAt(i * 2 + k, beach && r() < 0.5 ? sk : sh); this.pLeg.setColorAt(i * 2 + k, pants); }
      let side = r() < 0.5 ? -1 : 1, x;
      if (beach) { side = r() < 0.45 ? 1 : -1; x = side > 0 ? 9.2 + r() * 3.6 : -10 - r() * 22; }
      else x = side * (9.2 + r() * 3.6);
      const h = 0.92 + r() * 0.16;
      this.peds.push({ x, dir: r() < 0.5 ? 1 : -1, z0: -260 + r() * 300, v: 1.1 + r() * 0.5, ph: r() * 6, seed: r(), h, lie: r() < 0.25 && beach && side < 0 });
    }
  }
  // place ped i: base matrix (feet on ground, heading), leg swing angle, hide?
  setPed(i, base, swing, hide, armUp = 0) {
    const p = this.peds[i], s = p.h, M = new THREE.Matrix4(), T = new THREE.Matrix4(), R = new THREE.Matrix4();
    const B = base.clone().multiply(new THREE.Matrix4().makeScale(s, s, s));
    if (hide) { M.makeScale(0, 0, 0); this.pTorso.setMatrixAt(i, M); this.pHead.setMatrixAt(i, M); this.pHair.setMatrixAt(i, M); for (const k of [0, 1]) { this.pLeg.setMatrixAt(i * 2 + k, M); this.pArm.setMatrixAt(i * 2 + k, M); } return; }
    const bob = Math.abs(Math.sin(swing * 2)) * 0.015;
    M.copy(B).multiply(T.makeTranslation(0, 0.9 + bob, 0)); this.pTorso.setMatrixAt(i, M);
    M.copy(B).multiply(T.makeTranslation(0, 1.68 + bob, 0)); this.pHead.setMatrixAt(i, M);
    M.copy(B).multiply(T.makeTranslation(0, 1.68 + bob, 0)); this.pHair.setMatrixAt(i, M);
    for (const [k, sd] of [[0, -1], [1, 1]]) {
      M.copy(B).multiply(T.makeTranslation(sd * 0.1, 0.9 + bob, 0)).multiply(R.makeRotationX(swing * sd)); this.pLeg.setMatrixAt(i * 2 + k, M);
      M.copy(B).multiply(T.makeTranslation(sd * 0.25, 1.4 + bob, 0)).multiply(R.makeRotationX(-swing * sd * 0.8 - armUp)).multiply(T.makeRotationZ(sd * 0.08)); this.pArm.setMatrixAt(i * 2 + k, M);
    }
  }
  pedsDone() { for (const m of [this.pTorso, this.pHead, this.pHair, this.pArm, this.pLeg]) m.instanceMatrix.needsUpdate = true; }

  updateTrees(cam) { // hide trees that would fill the lens of a low camera
    if (this.palms) for (const p of this.palms) p.visible = !(cam.y < 14 && Math.hypot(p.position.x - cam.x, p.position.z - cam.z) < 14);
    if (!this.trees) return; const Z = new THREE.Matrix4().makeScale(0, 0, 0);
    this.trees.forEach(([x, z], i) => { const near = cam.y < 6 && Math.hypot(x - cam.x, z - cam.z) < 13 && z < cam.z + 2; for (const m of this.treeMeshes) m.setMatrixAt(i, near ? Z : this.treeMats[i]); });
    for (const m of this.treeMeshes) m.instanceMatrix.needsUpdate = true;
  }
  setPower(on) { // city blackout: lamps, billboards, lit windows, car lights
    if (this._power === on) return; this._power = on;
    if (this.lampHeads) this.lampHeads.material.emissiveIntensity = on ? (this.night ? 3 : 0.2) : 0;
    this.carLightMat.color.set(on ? '#ffffff' : '#2a2a2a');
  }
  setScreens(on) { // billboards / screens
    if (this._screens === on) return; this._screens = on;
    for (const b of this.billboards || []) b.material.color.set(on ? '#ffffff' : '#0a0a0c');
  }
  setWindowsMode(mode) { // 'normal' | 'glassless' | 'frozen' | 'off'
    if (this._winMode === mode) return; this._winMode = mode;
    for (const w of this.windowMats) {
      const tex = facadeTex(w.style, w.base, this.night && mode !== 'frozen' && mode !== 'off', rnd(w.style * 13 + w.base.length), mode);
      w.mat.map.dispose(); w.mat.map = tex; w.mat.needsUpdate = true;
    }
  }
}
