// Blocky sets ("worlds") and props. Actors stand around the origin facing +z; the camera looks from +z.
import * as THREE from 'three';
import { TEX } from './textures.js';

const lam = (c, map, extra = {}) => new THREE.MeshLambertMaterial({ color: map ? 0xffffff : c, map: map || null, ...extra });
function box(w, h, d, mat, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}
function ground(g, mat, size = 160) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true; g.add(m); return m;
}
function rnd(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const lights = []; // night lights to toggle
function lantern(g, x, y, z, warm = '#ffcf6b') {
  const post = box(0.35, y, 0.35, lam('#2b2b2b'), x, y / 2, z, g);
  const lamp = box(0.9, 0.9, 0.9, lam(warm, null, { emissive: new THREE.Color(warm), emissiveIntensity: 0.25 }), x, y + 0.45, z, g);
  const l = new THREE.PointLight(warm, 0, 18, 1.6); l.position.set(x, y + 0.5, z); g.add(l);
  lights.push({ light: l, mat: lamp.material });
  return post;
}

function house(g, x, z, w, h, color, r, rotY = 0) {
  const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = rotY; g.add(grp);
  const wallTex = TEX.brick([w / 4, h / 4], color);
  box(w, h, 8, lam(0, wallTex), 0, h / 2, 0, grp);
  const roofC = ['#7a3b2e', '#3d4a5c', '#5b4636', '#2f5d50'][Math.floor(r() * 4)];
  box(w + 1, 1, 9, lam(roofC), 0, h + 0.5, 0, grp);
  const rows = Math.floor(h / 5);
  for (let i = 0; i < rows; i++) for (let j = -1; j <= 1; j++) {
    if (i === 0 && j === 0) continue;
    const win = box(1.6, 2.4, 0.2, lam(0, TEX.window), j * (w / 3.2), 3 + i * 5, 4.05, grp);
    win.userData.window = true;
  }
  box(2.2, 3.6, 0.3, lam('#5b3a22'), 0, 1.8, 4.05, grp);
  return grp;
}

function tree(g, x, z, r) {
  const h = 3 + r() * 2;
  box(0.9, h, 0.9, lam('#6b4a2b'), x, h / 2, z, g);
  const c = ['#3f8f3a', '#4fa046', '#2f7a34'][Math.floor(r() * 3)];
  box(4, 3, 4, lam(c), x, h + 1.2, z, g);
  box(2.6, 1.6, 2.6, lam(c), x, h + 3.2, z, g);
}

export function buildSets(scene) {
  const sets = {};
  const r = rnd(42);

  // STREET
  {
    const g = new THREE.Group(); g.name = 'street';
    ground(g, lam(0, TEX.cobble([30, 30])));
    for (let i = -4; i <= 4; i++) house(g, i * 13, -16, 12, 10 + Math.floor(r() * 3) * 5, ['#8a4b3a', '#9a6a4a', '#7c5a4a', '#8f7a5f'][i & 3], r);
    for (let i = -4; i <= 4; i++) house(g, i * 13 + 6, 30, 12, 10, '#86553f', r, Math.PI);
    // market stall
    const st = new THREE.Group(); st.position.set(-8, 0, -6); g.add(st);
    box(6, 1.6, 2.4, lam('#8a5a32'), 0, 0.8, 0, st);
    for (const x of [-2.8, 2.8]) box(0.3, 4, 0.3, lam('#5b3a22'), x, 2, -1, st);
    for (let k = 0; k < 6; k++) box(1, 0.3, 2.6, lam(k % 2 ? '#d94141' : '#f4f1ea'), -2.5 + k, 4.1, -0.6, st);
    for (let k = 0; k < 5; k++) box(0.7, 0.5, 0.7, lam(['#e8b04a', '#d9534f', '#8bc34a'][k % 3]), -2 + k, 1.85, 0.2, st);
    lantern(g, 7, 5, -4); lantern(g, -16, 5, -4); lantern(g, 18, 5, 6);
    sets.street = { group: g, sky: 'day', stage: [0, 0, 0] };
  }
  // SQUARE with clock tower and fountain
  {
    const g = new THREE.Group(); g.name = 'square';
    ground(g, lam(0, TEX.cobble([30, 30])));
    const tw = new THREE.Group(); tw.position.set(6, 0, -22); g.add(tw);
    box(7, 26, 7, lam(0, TEX.stone([2, 6])), 0, 13, 0, tw);
    box(8, 1.5, 8, lam('#5b4636'), 0, 26.7, 0, tw);
    box(5, 4, 5, lam('#5b4636'), 0, 29.4, 0, tw);
    const clock = new THREE.Mesh(new THREE.CircleGeometry(2.4, 32), lam(0, TEX.clock)); clock.position.set(0, 20, 3.52); tw.add(clock);
    for (let i = -3; i <= 3; i++) if (i !== 0) house(g, i * 13 + 6, -24, 12, 10 + (i & 1) * 5, '#8f6a52', r);
    const f = new THREE.Group(); f.position.set(-7, 0, -8); g.add(f);
    box(7, 1.2, 7, lam(0, TEX.stone([2, 1])), 0, 0.6, 0, f);
    box(6, 0.2, 6, lam('#4a9be0', null, { emissive: new THREE.Color('#1d4b7a'), emissiveIntensity: 0.3 }), 0, 1.15, 0, f);
    box(1, 3, 1, lam(0, TEX.stone([1, 1])), 0, 2, 0, f);
    // red banners
    for (const x of [-20, 20]) { box(0.4, 9, 0.4, lam('#3a2a1e'), x, 4.5, -10, g); box(2.2, 4, 0.2, lam('#b3242c'), x + 1.3, 6.5, -10, g); }
    lantern(g, -14, 5, -2); lantern(g, 14, 5, -2);
    sets.square = { group: g, sky: 'day', stage: [0, 0, 0] };
  }
  // CASTLE hall
  {
    const g = new THREE.Group(); g.name = 'castle';
    ground(g, lam(0, TEX.stone([20, 20])));
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(6, 70), lam(0, TEX.carpet([1, 6])));
    carpet.rotation.x = -Math.PI / 2; carpet.position.set(0, 0.02, -10); carpet.receiveShadow = true; g.add(carpet);
    box(70, 24, 2, lam(0, TEX.stone([10, 4])), 0, 12, -30, g);
    for (const x of [-18, 18]) box(2, 24, 70, lam(0, TEX.stone([10, 4])), x, 12, -5, g);
    // gate
    box(9, 12, 1, lam('#4a3020'), 0, 6, -28.8, g);
    for (let i = -3; i <= 3; i++) box(0.3, 12, 0.3, lam('#2a2a2a'), i * 1.2, 6, -28.2, g);
    // banners + pillars
    for (const z of [-22, -12, -2]) for (const x of [-12, 12]) {
      box(2.2, 20, 2.2, lam(0, TEX.stone([1, 5])), x, 10, z, g);
      box(2.4, 6, 0.2, lam('#b3242c'), x, 14, z + 1.25, g);
      box(0.8, 0.8, 0.25, lam('#f2c230'), x, 15, z + 1.4, g);
    }
    // throne
    box(4, 1, 3, lam('#f2c230'), 0, 0.5, -25, g); box(4, 6, 1, lam('#b3242c'), 0, 4, -26.3, g);
    lantern(g, -8, 6, -18, '#ffb347'); lantern(g, 8, 6, -18, '#ffb347'); lantern(g, -8, 6, -4, '#ffb347'); lantern(g, 8, 6, -4, '#ffb347');
    sets.castle = { group: g, sky: 'indoor', stage: [0, 0, 0] };
  }
  // ROOM (bedroom/house)
  {
    const g = new THREE.Group(); g.name = 'room';
    ground(g, lam(0, TEX.wood([12, 12])));
    box(40, 14, 1, lam('#d8c7a8'), 0, 7, -10, g);
    for (const x of [-14, 14]) box(1, 14, 40, lam('#cdb998'), x, 7, 0, g);
    const w = box(5, 4, 0.2, lam(0, TEX.window), -5, 7, -9.4, g); w.userData.window = true;
    // bed
    box(5, 1.4, 8, lam('#7a5232'), 9, 0.7, -5, g); box(4.8, 0.6, 7.6, lam('#3a6fc4'), 9, 1.7, -4.8, g); box(4, 0.6, 1.6, lam('#f5f5f5'), 9, 2.2, -8, g);
    // table + lamp
    box(4, 0.3, 3, lam('#8a5a32'), -7, 2.6, -6, g); for (const [x, z] of [[-8.7, -7.2], [-5.3, -7.2], [-8.7, -4.8], [-5.3, -4.8]]) box(0.3, 2.6, 0.3, lam('#6b4a2b'), x, 1.3, z, g);
    // shelf with books
    box(6, 0.3, 1.5, lam('#6b4a2b'), 4, 7, -9.2, g);
    for (let k = 0; k < 6; k++) box(0.5, 1.2 + (k % 3) * 0.2, 1, lam(['#c0392b', '#2980b9', '#27ae60', '#f39c12'][k % 4]), 2 + k * 0.7, 7.8, -9.2, g);
    lantern(g, -7, 3, -6, '#ffd27a');
    sets.room = { group: g, sky: 'indoor', stage: [0, 0, 0] };
  }
  // SCHOOL classroom
  {
    const g = new THREE.Group(); g.name = 'school';
    ground(g, lam(0, TEX.wood([12, 12], '#b08560')));
    box(44, 14, 1, lam('#e6dcc3'), 0, 7, -12, g);
    for (const x of [-16, 16]) box(1, 14, 44, lam('#ded2b6'), x, 7, 0, g);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), lam(0, TEX.board)); b.position.set(0, 7, -11.4); g.add(b);
    for (const x of [-9, -3, 3, 9]) for (const z of [-2, 5]) { box(3.4, 0.3, 2.4, lam('#c49a6c'), x, 2.4, z, g); box(0.3, 2.4, 0.3, lam('#6b4a2b'), x, 1.2, z, g); }
    for (const x of [-12, 12]) { const w = box(0.2, 4, 5, lam(0, TEX.window), x * 1.32, 7, -2, g); w.userData.window = true; }
    sets.school = { group: g, sky: 'indoor', stage: [0, 0, 0] };
  }
  // PARK
  {
    const g = new THREE.Group(); g.name = 'park';
    ground(g, lam(0, TEX.grass([40, 40])));
    const path = new THREE.Mesh(new THREE.PlaneGeometry(5, 120), lam(0, TEX.sand([2, 40]))); path.rotation.x = -Math.PI / 2; path.position.y = 0.02; path.rotation.z = 0.3; path.receiveShadow = true; g.add(path);
    for (let i = 0; i < 26; i++) { const x = (r() - 0.5) * 90, z = -10 - r() * 50; if (Math.abs(x) < 6) continue; tree(g, x, z, r); }
    for (let i = 0; i < 6; i++) tree(g, (i % 2 ? 1 : -1) * (14 + r() * 10), 4 + r() * 10, r);
    box(5, 0.4, 1.6, lam('#8a5a32'), 8, 1.4, -6, g); for (const x of [6, 10]) box(0.3, 1.4, 1.2, lam('#3a3a3a'), x, 0.7, -6, g);
    for (let i = 0; i < 30; i++) box(0.4, 0.4, 0.4, lam(['#ff6b9a', '#ffd54a', '#ffffff', '#b38cff'][i % 4]), (r() - 0.5) * 30, 0.2, -3 - r() * 12, g);
    lantern(g, -6, 5, -6); lantern(g, 14, 5, -2);
    sets.park = { group: g, sky: 'day', stage: [0, 0, 0] };
  }
  // BEACH
  {
    const g = new THREE.Group(); g.name = 'beach';
    ground(g, lam(0, TEX.sand([40, 40])));
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 200), lam('#2f8fd8', null, { emissive: new THREE.Color('#0b3a66'), emissiveIntensity: 0.35 }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(0, 0.15, -112); g.add(sea);
    for (let i = 0; i < 4; i++) { const x = -20 + i * 13; box(0.7, 7, 0.7, lam('#8a6a3a'), x, 3.5, -10, g); box(4, 0.6, 4, lam('#3f8f3a'), x, 7.2, -10, g); }
    box(1.4, 6, 1.4, lam('#e8e8e8'), 22, 3, -14, g); box(2, 1.6, 2, lam('#d94141'), 22, 6.8, -14, g); // lighthouse-ish
    // umbrella
    box(0.3, 5, 0.3, lam('#ddd'), -9, 2.5, -4, g); box(5, 0.4, 5, lam('#ff6b6b'), -9, 5, -4, g);
    lantern(g, 9, 4, -4);
    sets.beach = { group: g, sky: 'day', stage: [0, 0, 0] };
  }
  for (const k in sets) { sets[k].group.visible = false; scene.add(sets[k].group); }
  return sets;
}

export function setNight(on) {
  for (const { light, mat } of lights) { light.intensity = on ? 40 : 0; mat.emissiveIntensity = on ? 1.4 : 0.25; }
}

export function setWindows(sets, night) {
  for (const k in sets) sets[k].group.traverse((o) => {
    if (o.userData && o.userData.window) o.material = lam(0, night ? TEX.windowNight : TEX.window, night ? { emissive: new THREE.Color('#ffb347'), emissiveIntensity: 0.6 } : {});
  });
}

// ---------- props ----------
export function makeProp(name) {
  const g = new THREE.Group();
  const gold = lam('#f2c230', null, { emissive: new THREE.Color('#5a4000'), emissiveIntensity: 0.5 });
  switch (name) {
    case 'key':
      box(0.25, 1.3, 0.2, gold, 0, -0.2, 0, g); const ring = box(0.8, 0.8, 0.2, gold, 0, 0.6, 0, g); box(0.5, 0.15, 0.2, gold, 0.3, -0.7, 0, g); box(0.4, 0.15, 0.2, gold, 0.25, -0.4, 0, g); break;
    case 'lantern': {
      box(0.9, 1.1, 0.9, lam('#ffcf6b', null, { emissive: new THREE.Color('#ffb347'), emissiveIntensity: 1.2 }), 0, 0, 0, g);
      box(1.0, 0.2, 1.0, lam('#2b2b2b'), 0, 0.65, 0, g);
      const l = new THREE.PointLight('#ffcf6b', 12, 10, 1.6); g.add(l); break;
    }
    case 'bread': box(1.4, 0.6, 0.8, lam('#c98a3d'), 0, 0, 0, g); box(1.2, 0.2, 0.6, lam('#e0a95a'), 0, 0.35, 0, g); break;
    case 'book': box(1.0, 1.3, 0.3, lam('#7b2cbf'), 0, 0, 0, g); box(0.9, 1.2, 0.32, lam('#f5f5f5'), 0.06, 0, 0, g); break;
    case 'coin': { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.15, 20), gold); c.rotation.x = Math.PI / 2; g.add(c); break; }
    case 'crown': for (const x of [-0.4, 0, 0.4]) box(0.22, 0.5, 0.22, gold, x, 0.3, 0, g); box(1.1, 0.3, 0.6, gold, 0, 0, 0, g); break;
    case 'star': { box(0.9, 0.9, 0.2, lam('#ffe066', null, { emissive: new THREE.Color('#ffcf33'), emissiveIntensity: 1 }), 0, 0, 0, g).rotation.z = Math.PI / 4; box(0.9, 0.9, 0.2, lam('#ffe066', null, { emissive: new THREE.Color('#ffcf33'), emissiveIntensity: 1 }), 0, 0, 0, g); break; }
    case 'flower': box(0.15, 1.0, 0.15, lam('#3f8f3a'), 0, -0.3, 0, g); box(0.6, 0.6, 0.3, lam('#ff6b9a'), 0, 0.35, 0, g); box(0.25, 0.25, 0.35, lam('#ffd54a'), 0, 0.35, 0, g); break;
    case 'cake': box(1.2, 0.6, 1.2, lam('#f7c6d9'), 0, 0, 0, g); box(1.2, 0.15, 1.2, lam('#ffffff'), 0, 0.35, 0, g); box(0.12, 0.4, 0.12, lam('#ffcf6b', null, { emissive: new THREE.Color('#ff9a00'), emissiveIntensity: 1 }), 0, 0.6, 0, g); break;
    case 'gift': box(1.1, 1.0, 1.1, lam('#2a9d8f'), 0, 0, 0, g); box(1.15, 0.2, 1.15, lam('#e63946'), 0, 0.05, 0, g); box(0.2, 1.05, 1.15, lam('#e63946'), 0, 0, 0, g); break;
    case 'letter': box(1.2, 0.8, 0.08, lam('#f5f0e1'), 0, 0, 0, g); box(0.3, 0.3, 0.1, lam('#c0392b'), 0, 0, 0.02, g); break;
    case 'umbrella': box(0.12, 1.6, 0.12, lam('#333'), 0, -0.3, 0, g); box(2.2, 0.3, 2.2, lam('#3a7bd5'), 0, 0.6, 0, g); break;
    case 'phone': box(0.6, 1.1, 0.12, lam('#222'), 0, 0, 0, g); box(0.5, 0.9, 0.13, lam('#6fc3ff', null, { emissive: new THREE.Color('#2a7bd5'), emissiveIntensity: 0.8 }), 0, 0, 0.01, g); break;
    default: return null;
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
