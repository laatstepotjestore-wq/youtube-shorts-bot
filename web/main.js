// Story renderer: window.setup(plan) once, then window.renderAt(t) per frame -> JPEG data URL.
import * as THREE from 'three';
import { makeTextures } from './textures.js';
import { makeCharacter, pose, setExpr, SKINS, HAIR } from './characters.js';
import { buildSets, setNight, setWindows, makeProp } from './sets.js';

let renderer, scene, camera, sets, sun, hemi, plan;
const cast = {}; const crowd = [];
let curShot = -1, curTime = null;

const SKY = {
  day: { top: '#5fb4ff', bottom: '#cfeeff', sun: 2.6, hemi: 1.3, sunColor: '#fff4e0', fog: '#cfeeff' },
  sunset: { top: '#ff7e5f', bottom: '#ffd59e', sun: 2.0, hemi: 0.9, sunColor: '#ffb070', fog: '#ffcf9a' },
  night: { top: '#06102a', bottom: '#1d2b55', sun: 0.35, hemi: 0.35, sunColor: '#8fa8ff', fog: '#14213f' },
  indoor: { top: '#2a2018', bottom: '#3a2c20', sun: 1.4, hemi: 1.0, sunColor: '#ffe2b8', fog: '#2a2018' },
};

function gradientTex(top, bottom) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, top); gr.addColorStop(1, bottom); g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function rnd(seed) { let s = (seed * 2654435761) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

window.setup = (p) => {
  plan = p;
  const canvas = document.getElementById('c');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(p.width, p.height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, p.width / p.height, 0.1, 400);
  makeTextures();
  sets = buildSets(scene);
  hemi = new THREE.HemisphereLight('#ffffff', '#6b5a4a', 1.2); scene.add(hemi);
  sun = new THREE.DirectionalLight('#fff4e0', 2.5);
  sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
  const sc = sun.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 140;
  sun.shadow.bias = -0.0005;
  scene.add(sun); scene.add(sun.target);
  for (const [name, def] of Object.entries(p.cast)) { const c = makeCharacter(def); c.visible = false; scene.add(c); cast[name] = c; }
  const r = rnd(99);
  for (let i = 0; i < 12; i++) {
    const c = makeCharacter({
      skin: SKINS[Math.floor(r() * SKINS.length)], hairColor: HAIR[Math.floor(r() * HAIR.length)],
      hair: ['short', 'long', 'curly', 'bun', 'spiky', 'pony', 'bald'][Math.floor(r() * 7)],
      shirt: ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#e67e22', '#1abc9c', '#ecf0f1'][Math.floor(r() * 8)],
      pants: ['#2d3a55', '#3a3a3a', '#5b4636', '#22543d'][Math.floor(r() * 4)],
      pattern: ['', 'stripes', 'buttons', ''][Math.floor(r() * 4)],
    });
    c.visible = false; scene.add(c); crowd.push(c);
  }
  return true;
};

function applyTime(time, setKey) {
  const key = sets[setKey].sky === 'indoor' ? (time === 'night' ? 'night' : 'indoor') : time;
  const s = SKY[key] || SKY.day;
  if (curTime === key + setKey) return;
  curTime = key + setKey;
  scene.background = gradientTex(s.top, s.bottom);
  scene.fog = new THREE.Fog(s.fog, 60, 220);
  sun.intensity = s.sun; sun.color.set(s.sunColor); hemi.intensity = s.hemi;
  const night = time === 'night';
  setNight(night || sets[setKey].sky === 'indoor'); setWindows(sets, night);
}

function placeShot(i) {
  const sh = plan.shots[i];
  for (const k in sets) sets[k].group.visible = k === sh.set;
  for (const k in cast) { cast[k].visible = false; const h = cast[k].userData.hand; h.clear(); }
  crowd.forEach((c) => (c.visible = false));
  applyTime(sh.time || 'day', sh.set);
  const r = rnd(sh.seed || i + 1);
  const n = sh.actors.length;
  const slots = [[0, 0], [-3.4, -1.2], [3.4, -1.2], [-6.4, -2.6], [6.4, -2.6]];
  sh.actors.forEach((a, k) => {
    const c = cast[a.name]; if (!c) return;
    c.visible = true;
    const [x, z] = slots[k] || [k * 3, -3];
    c.position.set(x, 0, z); c.userData.baseY = 0; c.userData.baseX = x;
    c.rotation.y = n > 1 && k > 0 ? -Math.sign(x) * 0.45 : (r() - 0.5) * 0.3;
    if (n > 1 && k === 0) c.rotation.y = 0.2;
    setExpr(c, a.face || 'neutral');
    if (a.prop) { const pr = makeProp(a.prop); if (pr) c.userData.hand.add(pr); }
  });
  if (sh.crowd) {
    crowd.forEach((c, k) => {
      if (k >= 10) return;
      c.visible = true;
      const row = k % 2;
      c.position.set((k - 4.5) * 2.6 + (r() - 0.5), 0, -7 - row * 3 - r() * 2);
      c.rotation.y = (r() - 0.5) * 0.6;
      setExpr(c, sh.crowd === 'cheer' ? 'happy' : (['smile', 'neutral', 'surprised', 'happy'][Math.floor(r() * 4)]));
      c.userData.act = sh.crowd === 'cheer' ? 'cheer' : (r() < 0.3 ? 'talk' : 'idle');
    });
  }
  // shadows follow the action
  sun.position.set(25, 45, 30); sun.target.position.set(0, 0, -4);
}

function cameraFor(sh, lt, dur) {
  const focus = cast[sh.actors[0]?.name];
  const fx = focus ? focus.position.x : 0, fz = focus ? focus.position.z : 0;
  const u = dur > 0 ? lt / dur : 0;
  const push = 1 - 0.1 * u; // slow push-in
  const sway = Math.sin(lt * 0.6) * 0.15;
  let pos, look;
  const side = (sh.seed % 2 ? 1 : -1);
  switch (sh.cam) {
    case 'face': pos = [fx + 0.6 * side, 4.9, fz + 6.2 * push]; look = [fx, 4.3, fz]; break;
    case 'close': pos = [fx + 0.9 * side, 4.4, fz + 7.2 * push]; look = [fx, 3.7, fz]; break;
    case 'low': pos = [fx + 1.5 * side, 2.0, fz + 8.5 * push]; look = [fx, 4.4, fz]; break;
    case 'wide': pos = [fx + 6 * side + u * 3 * side, 9, fz + 24 * push]; look = [fx, 3.5, fz - 6]; break;
    case 'orbit': { const a = side * (0.6 - u * 1.0); pos = [fx + Math.sin(a) * 11, 5, fz + Math.cos(a) * 11]; look = [fx, 3.4, fz]; break; }
    case 'top': pos = [fx + 2, 18, fz + 9 * push]; look = [fx, 1, fz - 1]; break;
    default: pos = [fx + 2 * side, 4.8, fz + 12.5 * push]; look = [fx, 3.3, fz - 1];
  }
  camera.position.set(pos[0] + sway, pos[1] + Math.sin(lt * 0.9) * 0.05, pos[2]);
  camera.lookAt(look[0], look[1], look[2]);
}

window.renderAt = (t) => {
  let i = plan.shots.findIndex((s) => t >= s.start && t < s.end);
  if (i < 0) i = plan.shots.length - 1;
  if (i !== curShot) { placeShot(i); curShot = i; }
  const sh = plan.shots[i];
  const lt = t - sh.start, dur = sh.end - sh.start;
  sh.actors.forEach((a, k) => {
    const c = cast[a.name]; if (!c) return;
    pose(c, a.act || 'idle', lt, k + i);
    if (a.act === 'walk' || a.act === 'run') {
      const sp = a.act === 'run' ? 3.2 : 1.6;
      c.rotation.y = Math.PI / 2 * 0.85;
      c.position.x = c.userData.baseX - dur * sp / 2 + lt * sp;
    }
    // blink every few seconds
    const base = a.face || 'neutral';
    const blink = ((t + k * 1.3) % 3.7) < 0.12 && ['neutral', 'smile', 'happy', 'worried', 'sad', 'angry'].includes(base);
    setExpr(c, blink ? 'sleepy' : base);
  });
  if (sh.crowd) crowd.forEach((c, k) => { if (c.visible) pose(c, c.userData.act, lt + k * 0.37, k + 5); });
  cameraFor(sh, lt, dur);
  renderer.render(scene, camera);
  return renderer.domElement.toDataURL('image/jpeg', 0.9);
};
