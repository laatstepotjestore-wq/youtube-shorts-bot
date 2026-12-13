// What-if renderer: setup(plan) once, renderAt(t) per frame -> JPEG data URL (3D + 2D overlay).
import * as THREE from 'three';
import { World, rnd } from './world.js';
import { drawOverlay, loadFonts } from './overlay.js';

let plan, renderer, scene, camera, world, sun, hemi, gl, out, octx, hand, phoneScreen, stars, snow;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
const P = new THREE.Matrix4();

const SKIES = {
  day: { top: '#4aa6f0', bottom: '#d8eeff', sun: 2.6, hemi: 1.25, fog: '#cfe5f5' },
  sunset: { top: '#ff7e5f', bottom: '#ffd59e', sun: 1.9, hemi: 0.9, fog: '#f6c59a' },
  night: { top: '#050b1f', bottom: '#1b2850', sun: 0.25, hemi: 0.35, fog: '#141c33' },
  dark: { top: '#000000', bottom: '#05070d', sun: 0.0, hemi: 0.06, fog: '#020306' },
  frozen: { top: '#9ec9e6', bottom: '#eef8ff', sun: 2.2, hemi: 1.4, fog: '#e6f4ff' },
};
function grad(top, bottom) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, top); gr.addColorStop(1, bottom); g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let skyKey = null;
function setSky(k) {
  if (skyKey === k) return; skyKey = k; const s = SKIES[k];
  scene.background = grad(s.top, s.bottom); scene.fog = new THREE.Fog(s.fog, 80, 330);
  sun.intensity = s.sun; hemi.intensity = s.hemi;
  if (stars) stars.visible = k === 'dark' || k === 'night';
}

window.setup = async (p) => {
  plan = p;
  await loadFonts();
  gl = document.createElement('canvas');
  renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(p.width, p.height, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  out = document.getElementById('c'); out.width = p.width; out.height = p.height; octx = out.getContext('2d');
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(50, p.width / p.height, 0.1, 700); scene.add(camera);
  hemi = new THREE.HemisphereLight('#ffffff', '#6b6056', 1.2); scene.add(hemi);
  sun = new THREE.DirectionalLight('#fff3e0', 2.5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 }); sun.shadow.bias = -0.0006;
  scene.add(sun); scene.add(sun.target);
  world = new World(scene, { scene: p.scene, time: p.time, seed: p.seed || 7 });
  // stars
  const sg = new THREE.BufferGeometry(); const sp = []; const r = rnd(3);
  for (let i = 0; i < 900; i++) { const a = r() * Math.PI * 2, e = 0.15 + r() * 1.3; sp.push(Math.cos(a) * Math.cos(e) * 600, Math.sin(e) * 600, Math.sin(a) * Math.cos(e) * 600); }
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, fog: false })); scene.add(stars);
  // falling "air snow" for the freeze effect
  const ng = new THREE.BufferGeometry(); const np = [];
  for (let i = 0; i < 2500; i++) np.push((r() - 0.5) * 80, r() * 60, -r() * 120 + 20);
  ng.setAttribute('position', new THREE.Float32BufferAttribute(np, 3)); snow = new THREE.Points(ng, new THREE.PointsMaterial({ color: '#e8f6ff', size: 3, sizeAttenuation: false }));
  snow.visible = false; scene.add(snow); snow.userData.base = np.slice();
  // first-person hand holding a phone (attached to the camera)
  hand = new THREE.Group(); camera.add(hand);
  const skin = new THREE.MeshLambertMaterial({ color: '#e0ac85' });
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 1.4), skin); arm.position.set(0.05, -0.35, 0.55); hand.add(arm);
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.22), skin); palm.position.set(0, -0.05, -0.05); hand.add(palm);
  const phone = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.82, 0.05), new THREE.MeshLambertMaterial({ color: '#111' })); phone.position.set(-0.02, 0.18, 0.06); hand.add(phone);
  const sc = document.createElement('canvas'); sc.width = 128; sc.height = 256; phoneScreen = { canvas: sc, tex: new THREE.CanvasTexture(sc) };
  phoneScreen.tex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.76), new THREE.MeshBasicMaterial({ map: phoneScreen.tex })); screen.position.set(-0.02, 0.18, 0.09); hand.add(screen);
  phoneScreen.mesh = screen;
  for (let k = 0; k < 3; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.14), skin); f.position.set(0.26, 0.1 - k * 0.16, 0.05); hand.add(f); }
  const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.3, 0.14), skin); thumb.position.set(-0.27, -0.05, 0.08); thumb.rotation.z = -0.4; hand.add(thumb);
  hand.position.set(0.42, -0.98, -2.6); hand.rotation.set(0.12, -0.2, 0.05);
  hand.traverse((o) => { if (o.isMesh) o.material.fog = false; });
  return true;
};

// ---------- time mapping ----------
// before the event: real time; during: the 5 simulated seconds are stretched over the narration; after: real time again.
function simTime(t) {
  const s = plan.eventStart, d = plan.eventDur, len = plan.eventLen || 5;
  if (t < s) return { sim: t, e: t - s };
  if (t < s + d) { const e = (t - s) * len / d; return { sim: s + e, e }; }
  return { sim: s + len + (t - s - d), e: len + (t - s - d) };
}

// ---------- per-frame world update ----------
// height gained with gravity off for 5 s (a = 0.068 u/s^2 from Earth's spin, plus any upward speed v0), then a normal fall back
function drift(e, v0) {
  const a = 0.068, G = 19.6, T = Math.min(e, 5);
  const h5 = v0 * 5 + 0.5 * a * 25, vel5 = v0 + a * 5;
  if (e <= 5) return v0 * T + 0.5 * a * T * T;
  const k = e - 5; return Math.max(0, h5 + vel5 * k - 0.5 * G * k * k);
}
const wrap = (z) => { const lo = -300, hi = 50, L = hi - lo; return ((((z - lo) % L) + L) % L) + lo; };
function updateCars(sim, e, fx) {
  const w = world, n = w.cars.length; let sparkN = 0;
  const frozenAt = plan.eventStart;
  for (let i = 0; i < n; i++) {
    const c = w.cars[i];
    let tEff = sim;
    if (fx === 'freeze' && e > 0) tEff = frozenAt; // nothing moves anymore
    let z = wrap(c.z0 + c.dir * c.v * tEff), x = c.lane, y = 0.48, rotY = c.dir > 0 ? 0 : Math.PI, rotX = 0, rotZ = 0;
    let tiresOn = true;
    if (e > 0 && fx === 'rubber') {
      const zs = wrap(c.z0 + c.dir * c.v * frozenAt), k = 0.9, ee = Math.min(e, 30);
      z = zs + c.dir * c.v * (1 - Math.exp(-k * ee)) / k;
      if (e < 5) { tiresOn = false; y = 0.28; rotZ = Math.sin(e * 30 + i) * 0.03; rotX = -0.06 * Math.exp(-k * ee) * c.dir; }
      const sp = c.v * Math.exp(-k * ee);
      if (e < 5 && sp > 1.5 && sparkN < 392) for (let s = 0; s < 8; s++) {
        const a = c.seed * 50 + s * 2.1 + Math.floor(e * 24) * 0.37, f = (Math.sin(a * 12.9898) * 43758.5453) % 1, fr = Math.abs(f);
        const side = s % 2 ? 1.05 : -1.05, fb = s < 4 ? 1.5 : -1.5;
        V.set(x + side + (fr - 0.5) * 0.3, 0.06 + fr * 0.35 * Math.min(1, sp / 6), z + c.dir * fb - c.dir * (0.6 + fr * 1.4));
        M.compose(V, Q.setFromEuler(E.set(-0.25 * c.dir - fr * 0.3 * c.dir, (fr - 0.5) * 0.8, 0)), V.clone().set(1, 1, 0.4 + sp / 8)); w.sparks.setMatrixAt(sparkN++, M);
      }
    }
    if (e > 0 && fx === 'nogravity') { // real physics: the ground curves away at 0.034 m/s^2 (≈0.068 units/s^2)
      y += drift(e, 0);
    }
    if (e > 0 && fx === 'friction') {
      const zs = wrap(c.z0 + c.dir * c.v * frozenAt), ee = Math.min(e, 12);
      z = zs + c.dir * c.v * ee; rotY += c.spin * ee * 0.8; x += Math.sin(c.seed * 9) * ee * 0.9;
    }
    if (Math.hypot(x - camera.position.x, z - camera.position.z) < 8.5 && camera.position.y < 8) y = -50; // never park a car in the lens
    E.set(rotX, rotY, rotZ); Q.setFromEuler(E);
    V.set(x, y + 0.5, z); M.compose(V, Q, S); w.carBody.setMatrixAt(i, M);
    P.makeTranslation(0, 0.95, 0.2); M.compose(V, Q, S).multiply(P); w.carCab.setMatrixAt(i, M);
    P.makeTranslation(0, 1.0, 0.2); M.compose(V, Q, S).multiply(P); w.carGlass.setMatrixAt(i, M);
    let k = 0;
    for (const [dx, dz] of [[-1.05, 1.5], [1.05, 1.5], [-1.05, -1.5], [1.05, -1.5]]) {
      P.makeTranslation(dx, -0.52 + (tiresOn ? 0 : 0.2), dz); M.compose(V, Q, S).multiply(P);
      const spin = new THREE.Matrix4().makeRotationX(tEff * c.v * 2); M.multiply(spin);
      w.rims.setMatrixAt(i * 4 + k, M);
      if (!tiresOn) M.scale(V.set(0, 0, 0)); w.tires.setMatrixAt(i * 4 + k, M);
      V.set(x, y + 0.5, z); k++;
    }
  }
  w.sparks.count = sparkN; w.sparks.instanceMatrix.needsUpdate = true;
  for (const m of [w.carBody, w.carCab, w.carGlass, w.tires, w.rims]) m.instanceMatrix.needsUpdate = true;
  w.carGlass.visible = fx !== 'glass' || e < 0 || e > 5;
}

function updatePeds(sim, e, fx) {
  const w = world, n = w.peds.length;
  for (let i = 0; i < n; i++) {
    const p = w.peds[i];
    let tEff = sim; if (fx === 'freeze' && e > 0) tEff = plan.eventStart;
    let z = p.lie ? p.z0 : wrap(p.z0 + p.dir * p.v * tEff), y = 0, rx = 0, ry = p.dir > 0 ? 0 : Math.PI;
    let swing = p.lie ? 0 : Math.sin(tEff * 5 + p.ph) * 0.55;
    if (p.lie) { rx = -Math.PI / 2; y = 0.3; }
    if (e > 0 && fx === 'nogravity') { const jump = !p.lie && p.seed > 0.86 ? 3.2 : 0; y += drift(e, jump); if (jump) { rx += Math.min(e, 5) * (p.seed - 0.9) * 2; swing = Math.sin(e * 3 + p.ph) * 1.0; } }
    if (e > 0 && fx === 'friction' && !p.lie) { const f = Math.min(1, e * 2); rx = -f * Math.PI / 2 * (p.seed < 0.5 ? 1 : -1); y = f * 0.3; swing = 0.8 * Math.sin(e * 12 + p.ph) * (1 - f); }
    if (e > 0 && e < 5 && fx === 'rubber' && !p.lie) swing *= 0.4; // soles gone: careful steps
    E.set(rx, ry, 0); Q.setFromEuler(E); V.set(p.x, y, z);
    const near = hand.visible ? (Math.abs(p.x - camera.position.x) < 4.5 && z > camera.position.z - 10 && z < camera.position.z + 4) : Math.hypot(p.x - camera.position.x, z - camera.position.z) < (camera.position.y < 5 ? 10 : 7);
    const base = new THREE.Matrix4().compose(V, Q, S);
    M.copy(base).multiply(P.makeTranslation(0, 2.6, 0)); w.pTorso.setMatrixAt(i, M);
    M.copy(base).multiply(P.makeTranslation(0, 3.42, 0)); w.pHead.setMatrixAt(i, M);
    for (const [k, s] of [[0, -1], [1, 1]]) {
      M.copy(base).multiply(P.makeTranslation(s * 0.24, 2.1, 0)).multiply(new THREE.Matrix4().makeRotationX(swing * s)).multiply(P.makeTranslation(0, -0.5, 0)); w.pLeg.setMatrixAt(i * 2 + k, M);
      M.copy(base).multiply(P.makeTranslation(s * 0.72, 3.05, 0)).multiply(new THREE.Matrix4().makeRotationX(-swing * s * 0.8)).multiply(P.makeTranslation(0, -0.45, 0)); w.pArm.setMatrixAt(i * 2 + k, M);
    }
    if (near) { M.makeScale(0, 0, 0); w.pTorso.setMatrixAt(i, M); w.pHead.setMatrixAt(i, M); for (const k of [0, 1]) { w.pLeg.setMatrixAt(i * 2 + k, M); w.pArm.setMatrixAt(i * 2 + k, M); } }
  }
  for (const m of [w.pTorso, w.pHead, w.pArm, w.pLeg]) m.instanceMatrix.needsUpdate = true;
}

// ---------- effect visuals ----------
let tintOn = false;
function applyLook(e, fx, sim) {
  const during = e >= 0 && e < (plan.eventLen || 5);
  let sky = plan.time;
  if (fx === 'freeze' && e >= 0) sky = 'frozen';
  if (fx === 'darkness' && during) sky = 'dark';
  setSky(sky);
  world.setWindowsMode(fx === 'glass' && during ? 'glassless' : (fx === 'freeze' && e >= 0 ? 'frozen' : 'normal'));
  // freeze: everything turns icy
  const wantTint = fx === 'freeze' && e >= 0;
  if (wantTint !== tintOn) {
    tintOn = wantTint;
    scene.traverse((o) => {
      if (!o.isMesh || o.parent === hand || o === phoneScreen.mesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { if (!m.color) continue; if (wantTint) { m.userData.c0 = m.color.clone(); m.color.lerp(new THREE.Color('#dff1ff'), 0.65); } else if (m.userData.c0) m.color.copy(m.userData.c0); }
    });
    for (const m of [world.carBody, world.carCab, world.pTorso, world.pHead, world.pArm, world.pLeg]) {
      if (!m.instanceColor) continue; const a = m.instanceColor.array;
      if (wantTint) { m.userData.c0 = a.slice(); for (let i = 0; i < a.length; i++) a[i] = a[i] * 0.35 + 0.62; } else if (m.userData.c0) a.set(m.userData.c0);
      m.instanceColor.needsUpdate = true;
    }
  }
  snow.visible = fx === 'freeze' && e > 0.3;
  if (snow.visible) {
    const pos = snow.geometry.attributes.position.array, b = snow.userData.base;
    for (let i = 0; i < pos.length; i += 3) { pos[i + 1] = ((b[i + 1] - (e - 0.3) * 9) % 60 + 60) % 60; }
    snow.geometry.attributes.position.needsUpdate = true;
  }
  if (world.sea) {
    const frozen = fx === 'freeze' && e >= 0, gone = fx === 'nowater' && during;
    world.sea.visible = !gone; world.foam.visible = !gone; world.seabed.visible = gone;
    const pos = world.sea.geometry.attributes.position.array, b = world.seaBase, tt = frozen ? plan.eventStart : sim;
    for (let i = 0; i < pos.length; i += 3) pos[i + 2] = Math.sin(b[i] * 0.08 + tt * 1.6) * 0.5 + Math.cos(b[i + 1] * 0.05 + tt) * 0.4;
    world.sea.geometry.attributes.position.needsUpdate = true;
    if (world.wheel && !(fx === 'freeze' && e >= 0)) world.wheel.rotation.z = sim * 0.08;
  }
}

function drawPhone(t, e, fx) {
  const g = phoneScreen.canvas.getContext('2d'), w = 128, h = 256;
  const glassGone = fx === 'glass' && e >= 0 && e < 5;
  phoneScreen.mesh.visible = !glassGone;
  g.fillStyle = '#0b0f19'; g.fillRect(0, 0, w, h);
  const cols = ['#f43f5e', '#22c55e', '#3b82f6', '#eab308', '#a855f7', '#14b8a6'];
  for (let i = 0; i < 12; i++) { g.fillStyle = cols[i % 6]; g.fillRect(14 + (i % 3) * 36, 40 + Math.floor(i / 3) * 40, 26, 26); }
  g.fillStyle = Math.floor(t * 2) % 2 ? '#ef4444' : '#7f1d1d'; g.beginPath(); g.arc(20, 18, 6, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 14px Inter'; g.fillText('REC', 32, 23);
  phoneScreen.tex.needsUpdate = true;
}

// ---------- camera ----------
function cameraFor(shot, lt, t) {
  const u = (shot.end - shot.start) > 0 ? lt / (shot.end - shot.start) : 0;
  const shake = plan.shake && t > plan.eventStart && t < plan.eventStart + 1.2 ? Math.sin(t * 60) * 0.06 : 0;
  hand.visible = shot.cam === 'pov';
  const beach = plan.scene === 'beach';
  switch (shot.cam) {
    case 'pov': camera.position.set(10.5 + Math.sin(lt * 0.9) * 0.05, 5.3 + Math.sin(lt * 1.7) * 0.04 + shake, 10 - u * 2); camera.lookAt(beach ? -10 : 0, 3.2, -40); break;
    case 'aerial': camera.position.set(-3 + u * 4, 62 - u * 10, 38 - u * 6); camera.lookAt(0, 0, -25); break;
    case 'street': camera.position.set(-12.6, 2.0 + shake, 6 - u * 4); camera.lookAt(-2, 1.0, -30); break;
    case 'car': camera.position.set(6.6, 1.5 + shake, -4 - u * 3); camera.lookAt(1, 0.9, -15); break;
    case 'crowd': camera.position.set(7.4, 4.4 + shake, 4 - u * 3); camera.lookAt(11, 1.6, -22); break;
    case 'beachwide': camera.position.set(-6 + u * 3, 9, 26); camera.lookAt(-30, 2, -50); break;
    case 'seaview': camera.position.set(-27 - u * 3, 10 + shake, 14 - u * 3); camera.lookAt(-80, -10, -25); break;
    case 'top': camera.position.set(0, 90 - u * 15, -30); camera.lookAt(0, 0, -31); break;
    default: camera.position.set(10, 6, 14 - u * 3); camera.lookAt(0, 3, -40);
  }
  sun.position.set(camera.position.x + 30, 60, camera.position.z + 25); sun.target.position.set(camera.position.x, 0, camera.position.z - 30);
}

window.renderAt = (t) => {
  const { sim, e } = simTime(t);
  const fx = plan.effect;
  const shot = plan.shots.find((s) => t >= s.start && t < s.end) || plan.shots[plan.shots.length - 1];
  applyLook(e, fx, sim);
  cameraFor(shot, t - shot.start, t);
  updateCars(sim, e, fx); updatePeds(sim, e, fx);
  if (hand.visible) drawPhone(t, e, fx);
  renderer.render(scene, camera);
  octx.drawImage(gl, 0, 0);
  drawOverlay(octx, plan, t, { e, sim });
  return out.toDataURL('image/jpeg', 0.9);
};
