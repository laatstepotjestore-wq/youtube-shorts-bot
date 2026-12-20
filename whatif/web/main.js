// What-if renderer: setup(plan) once, renderAt(t) per frame -> JPEG data URL (3D + 2D overlay).
import * as THREE from 'three';
import { World, rnd, LANES } from './world.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
let post;
import { drawOverlay, loadFonts } from './overlay.js';

let gray = false, flood = null;
let plan, renderer, scene, camera, world, sun, hemi, gl, out, octx, hand, phoneScreen, stars, snow, pmrem, vignette;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
const P = new THREE.Matrix4();

const SKIES = {
  day: { top: '#2f7fd6', mid: '#8cc4f0', bottom: '#e4f1fb', sun: 3.4, hemi: 2.6, fog: '#cfe3f3', sunCol: '#fff1d6', clouds: 0.9, sunY: 0.62 },
  sunset: { top: '#3a4a8c', mid: '#f08a5d', bottom: '#ffd29a', sun: 2.8, hemi: 1.9, fog: '#f3bf94', sunCol: '#ffb56b', clouds: 0.8, sunY: 0.08 },
  night: { top: '#050b24', mid: '#14224a', bottom: '#2a3a6a', sun: 0.9, hemi: 1.6, fog: '#141c33', sunCol: '#9db4ff', clouds: 0.15, sunY: 0.5 },
  dark: { top: '#000000', mid: '#020308', bottom: '#05070d', sun: 0.0, hemi: 0.05, fog: '#020306', sunCol: '#000000', clouds: 0, sunY: 0.5 },
  space: { top: '#000000', mid: '#02030a', bottom: '#0a0d18', sun: 3.4, hemi: 0.35, fog: '#05070d', sunCol: '#ffffff', clouds: 0, sunY: 0.62 },
  frozen: { top: '#7fb3d9', mid: '#c4e2f5', bottom: '#f2faff', sun: 2.8, hemi: 2.8, fog: '#e3f2fc', sunCol: '#f4fbff', clouds: 0.5, sunY: 0.5 },
};
// equirectangular sky: gradient, sun glow and soft clouds; also used (blurred) as the reflection environment
function skyTex(s) {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, H / 2); gr.addColorStop(0, s.top); gr.addColorStop(0.65, s.mid); gr.addColorStop(1, s.bottom);
  g.fillStyle = gr; g.fillRect(0, 0, W, H / 2); g.fillStyle = s.fog; g.fillRect(0, H / 2, W, H / 2);
  const sx = W * 0.62, sy = H / 2 - s.sunY * H / 2;
  if (s.sun > 0.5) {
    const sg = g.createRadialGradient(sx, sy, 0, sx, sy, 220); sg.addColorStop(0, s.sunCol); sg.addColorStop(0.06, s.sunCol); sg.addColorStop(0.2, s.sunCol + '88'); sg.addColorStop(1, s.sunCol + '00');
    g.fillStyle = sg; g.fillRect(0, 0, W, H / 2 + 40);
  }
  const r = rnd(42);
  for (let k = 0; k < 26 * s.clouds; k++) {
    const cx = r() * W, cy = H * (0.18 + r() * 0.26), cw = 60 + r() * 140;
    for (let q = 0; q < 9; q++) {
      const x = cx + (r() - 0.5) * cw, y = cy + (r() - 0.5) * cw * 0.18, rad = cw * (0.15 + r() * 0.2);
      const cg = g.createRadialGradient(x, y, 0, x, y, rad); cg.addColorStop(0, 'rgba(255,255,255,0.55)'); cg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = cg; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; return t;
}
let skyKey = null; const skyCache = {};
function setSky(k) {
  if (skyKey === k) return; skyKey = k; const s = SKIES[k] || { ...SKIES[k.replace('clear', '')], clouds: 0 };
  if (!skyCache[k]) { const t = skyTex(s); skyCache[k] = { bg: t, env: pmrem.fromEquirectangular(t).texture }; }
  scene.background = skyCache[k].bg; scene.environment = skyCache[k].env; scene.environmentIntensity = 0.45;
  scene.fog = new THREE.Fog(s.fog, 120, 420);
  sun.intensity = s.sun; sun.color.set(s.sunCol === '#000000' ? '#ffffff' : s.sunCol); hemi.intensity = s.hemi;
  hemi.color.set(s.mid); hemi.groundColor.set(plan.scene === 'beach' ? '#c9b38a' : '#6a655e');
  sun.userData.elev = Math.max(0.12, s.sunY);
  if (stars) stars.visible = k === 'dark' || k === 'night' || k === 'space';
}

window.setup = async (p) => {
  plan = p;
  await loadFonts();
  gl = document.createElement('canvas');
  renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: (p.bench || '').includes('msaa'), preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  const RS = (p.bench || '').includes('half') ? 0.5 : (p.bench || '').includes('r75') ? 0.75 : (p.renderScale || 1); const RW = Math.round(p.width * RS), RH = Math.round(p.height * RS);
  renderer.setPixelRatio(1); renderer.setSize(p.width, p.height, false);
  const B = p.bench || ''; window.LAM = B.includes('lam');
  renderer.shadowMap.enabled = !B.includes('noshadow'); renderer.shadowMap.type = B.includes('pcf') ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
  pmrem = new THREE.PMREMGenerator(renderer);
  // anti-aliasing as one cheap FXAA pass (multisampling is too slow in software rendering)
  if (!B.includes('msaa') && !B.includes('nopost')) {
    const rt = new THREE.WebGLRenderTarget(RW, RH, { type: B.includes('ub') ? THREE.UnsignedByteType : THREE.HalfFloatType });
    const fs = FXAAShader.fragmentShader.replace(/}\s*$/, '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}');
    const m = new THREE.ShaderMaterial({ ...FXAAShader, fragmentShader: fs, uniforms: THREE.UniformsUtils.clone(FXAAShader.uniforms) });
    m.uniforms.tDiffuse.value = rt.texture; m.uniforms.resolution.value.set(1 / RW, 1 / RH); rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter;
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), qs = new THREE.Scene(); qs.add(q);
    post = { rt, qs, qc: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }
  out = document.getElementById('c'); out.width = p.width; out.height = p.height; octx = out.getContext('2d');
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(50, p.width / p.height, 0.05, 900); scene.add(camera);
  hemi = new THREE.HemisphereLight('#ffffff', '#6b6056', 1.2); scene.add(hemi);
  sun = new THREE.DirectionalLight('#fff3e0', 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 260 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
  vignette = document.createElement('canvas'); vignette.width = p.width; vignette.height = p.height;
  { const g = vignette.getContext('2d'), vg = g.createRadialGradient(p.width / 2, p.height * 0.46, p.height * 0.28, p.width / 2, p.height * 0.5, p.height * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.42)'); g.fillStyle = vg; g.fillRect(0, 0, p.width, p.height); }
  scene.add(sun); scene.add(sun.target);
  window.__tris = () => { const o = {}; scene.traverse((m) => { if (m.isMesh) { const g = m.geometry, t = (g.index ? g.index.count : g.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1); const k = m.isInstancedMesh ? 'inst:' + (m.material.color ? m.material.color.getHexString() : '') + ':' + Math.round(t / (m.count||1)) + 'x' + m.count : 'mesh'; o[k] = (o[k] || 0) + t; } }); return o; };
  if (p.effect === 'flood') { flood = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: '#1f6fa8', roughness: 0.12, transparent: true, opacity: 0.88, envMapIntensity: 3, side: THREE.DoubleSide })); flood.rotation.x = -Math.PI / 2; flood.position.set(0, -1, -150); flood.visible = false; scene.add(flood); }
  world = new World(scene, { scene: p.scene, time: p.time, seed: p.seed || 7 }); window.__world = world;
  // stars
  const sg = new THREE.BufferGeometry(); const sp = []; const r = rnd(3);
  for (let i = 0; i < 900; i++) { const a = r() * Math.PI * 2, e = 0.15 + r() * 1.3; sp.push(Math.cos(a) * Math.cos(e) * 600, Math.sin(e) * 600, Math.sin(a) * Math.cos(e) * 600); }
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, fog: false })); scene.add(stars);
  // falling "air snow" for the freeze effect
  const ng = new THREE.BufferGeometry(); const np = [];
  for (let i = 0; i < 2500; i++) np.push((r() - 0.5) * 80, r() * 60, -r() * 120 + 20);
  ng.setAttribute('position', new THREE.Float32BufferAttribute(np, 3)); snow = new THREE.Points(ng, new THREE.PointsMaterial({ color: '#e8f6ff', size: 0.12, sizeAttenuation: true, transparent: true, opacity: 0.9 }));
  snow.visible = false; scene.add(snow); snow.userData.base = np.slice();
  // first-person hand holding a phone (attached to the camera); the phone screen shows what it films
  hand = new THREE.Group(); camera.add(hand);
  const skin = new THREE.MeshStandardMaterial({ color: '#d9a07a', roughness: 0.5 });
  const sleeveM = new THREE.MeshStandardMaterial({ color: '#2b3442', roughness: 0.85 });
  const cap = (r, l, x, y, z, rx = 0, rz = 0, m = skin) => { const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 10), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); hand.add(o); return o; };
  cap(0.15, 0.9, 0.12, -0.72, 0.45, -1.1, 0.1, sleeveM);                 // sleeve
  cap(0.11, 0.3, 0.07, -0.33, 0.12, -0.5, 0.05);                          // wrist
  const palm = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.5, 0.17, 3, 0.07), skin); palm.position.set(0.02, -0.12, -0.04); hand.add(palm);
  const phone = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.88, 0.055, 3, 0.05), new THREE.MeshStandardMaterial({ color: '#1a1c20', metalness: 0.7, roughness: 0.25 }));
  phone.position.set(-0.02, 0.18, 0.05); hand.add(phone);
  for (let k = 0; k < 4; k++) cap(0.03, 0.06, 0.235, 0.12 - k * 0.075, 0.045, 0, 1.5);   // fingertips curling over the right edge
  cap(0.036, 0.12, -0.23, -0.12, 0.06, 0, -0.5);                                        // thumb on the left edge
  const PW = 270, PH = 540;
  const rt = new THREE.WebGLRenderTarget(PW, PH); rt.texture.colorSpace = THREE.SRGBColorSpace;
  const pcam = new THREE.PerspectiveCamera(44, PW / PH, 0.05, 900);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.8), new THREE.MeshBasicMaterial({ map: rt.texture, toneMapped: false })); screen.position.set(-0.02, 0.18, 0.08); hand.add(screen);
  const sc = document.createElement('canvas'); sc.width = 270; sc.height = 540;
  const ui = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, toneMapped: false })); ui.position.set(-0.02, 0.18, 0.081); hand.add(ui);
  ui.material.map.colorSpace = THREE.SRGBColorSpace;
  phoneScreen = { canvas: sc, tex: ui.material.map, mesh: screen, ui, rt, pcam };
  hand.position.set(0.3, -0.72, -2.2); hand.rotation.set(0.05, -0.12, 0.04);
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
// world clock for moving things: frozen, rewound or fast-forwarded during the event
function warp(sim, e, fx) {
  const s0 = plan.eventStart, L = plan.eventLen || 5;
  if (e <= 0) return sim;
  if (fx === 'freeze' || fx === 'stop') return e < L || fx === 'freeze' ? s0 : s0 + (e - L);
  if (fx === 'timeback') return e < L ? s0 - e * 2 : s0 - L * 2 + (e - L);
  if (fx === 'timefast') return e < L ? s0 + e * 40 : s0 + L * 40 + (e - L);
  return sim;
}
// height for reversed gravity: pulled up at g during the event, then a normal arc back down
function rise(e) { const L = plan.eventLen || 1, g = 9.8; if (e <= 0) return 0; if (e < L) return 0.5 * g * e * e; const k = e - L, h = 0.5 * g * L * L, v = g * L; return Math.max(0, h + v * k - 0.5 * g * k * k); }
// height gained with gravity off for 5 s (a = 0.068 u/s^2 from Earth's spin, plus any upward speed v0), then a normal fall back
function drift(e, v0) {
  const a = 0.034, G = 9.8, T = Math.min(e, 5);
  const h5 = v0 * 5 + 0.5 * a * 25, vel5 = v0 + a * 5;
  if (e <= 5) return v0 * T + 0.5 * a * T * T;
  const k = e - 5; return Math.max(0, h5 + vel5 * k - 0.5 * G * k * k);
}
const wrap = (z) => { const lo = -300, hi = 50, L = hi - lo; return ((((z - lo) % L) + L) % L) + lo; };
let chaseIdx = -1;
function updateCars(sim, e, fx, cam) {
  const w = world, n = w.cars.length; let sparkN = 0;
  if (chaseIdx < 0) { // a car in the near lane that is in view when the event starts: the 'car' shot follows it
    let best = 1e9; w.cars.forEach((c, i) => { if (c.lane !== LANES[3]) return; const z = wrap(c.z0 + c.dir * c.v * plan.eventStart), d = Math.abs(z + 30); if (d < best) { best = d; chaseIdx = i; } });
  }
  const frozenAt = plan.eventStart, base = new THREE.Matrix4(), pos = [];
  for (let i = 0; i < n; i++) {
    const c = w.cars[i], md = w.models[c.kind];
    const tEff = warp(sim, e, fx); // frozen / rewound / fast-forwarded
    let z = wrap(c.z0 + c.dir * c.v * tEff), x = c.lane, y = 0, rotY = c.dir > 0 ? 0 : Math.PI, rotX = 0, rotZ = 0, dist = c.v * tEff;
    let tiresOn = true;
    if (e > 0 && fx === 'rubber') {
      const zs = wrap(c.z0 + c.dir * c.v * frozenAt), k = 0.9, ee = Math.min(e, 30);
      z = zs + c.dir * c.v * (1 - Math.exp(-k * ee)) / k; dist = c.v * frozenAt + c.v * (1 - Math.exp(-k * ee)) / k;
      if (e < 5) { tiresOn = false; rotZ = Math.sin(e * 30 + i) * 0.012; rotX = 0.03 * Math.exp(-k * ee); }
      const sp = c.v * Math.exp(-k * ee);
      if (e < 5 && sp > 0.8 && sparkN < 880) for (const [wx, , wz] of md.wheels) for (let s = 0; s < 5; s++) {
        const a = c.seed * 50 + wx * 7 + wz * 3 + s * 2.1 + Math.floor(e * 24) * 0.37, fr = Math.abs((Math.sin(a * 12.9898) * 43758.5453) % 1);
        const lz = wz - 0.3 - fr * 1.8, lx = wx + Math.sign(wx) * (0.12 + fr * 0.45); // trailing behind and fanning out of the wheel arch (car frame)
        const cz = c.dir > 0 ? z + lz : z - lz, cx = c.dir > 0 ? x + lx : x - lx;
        V.set(cx, 0.03 + fr * 0.4 * Math.min(1, sp / 5), cz);
        M.compose(V, Q.setFromEuler(E.set(-(0.15 + fr * 0.4) * (c.dir > 0 ? -1 : 1), (fr - 0.5) * 0.9, 0)), V.clone().set(1, 1, 0.5 + sp / 6)); w.sparks.setMatrixAt(sparkN++, M);
      }
    }
    if (e > 0 && fx === 'nogravity') y += drift(e, 0); // real physics: the ground curves away at 0.034 m/s^2
    if (e > 0 && fx === 'friction') {
      const zs = wrap(c.z0 + c.dir * c.v * frozenAt), ee = Math.min(e, 12);
      z = zs + c.dir * c.v * ee; rotY += c.spin * ee * 0.6; x += Math.sin(c.seed * 9) * ee * 0.7; dist = c.v * frozenAt; // wheels lock: they slide, not roll
    }
    const L = plan.eventLen || 5, during = e >= 0 && e < L;
    let hideFx = false, metal = true;
    if (fx === 'nocars' && during) hideFx = true;
    if (fx === 'nometal' && during) { metal = false; z = wrap(c.z0 + c.dir * c.v * frozenAt); y -= Math.min(0.5 * 9.8 * e * e, 0.55); }
    if (fx === 'reverse') y += rise(e) * (0.9 + c.seed * 0.2);
    if (fx === 'heavy' && e > 0) { const f = during ? Math.min(1, e * 3) : Math.max(0, 1 - (e - L) * 2); y -= 0.12 * f; rotX += 0.02 * f; }
    if (fx === 'nohumans' && e > 0) x += Math.sin(c.seed * 9) * Math.min(e, L) * 0.25; // no one steering
    pos[i] = [x, y, z, rotX, rotY, rotZ, dist, tiresOn, hideFx, metal];
  }
  if (cam === 'car' && chaseIdx >= 0) { // chase camera: behind and above the followed car
    const [x, , z] = pos[chaseIdx], c = w.cars[chaseIdx], sh = plan.shake && e > 0 && e < 1.2 ? Math.sin(e * 60) * 0.03 : 0;
    camera.position.set(x + 0.9, 2.3 + sh, z - c.dir * 7.5); camera.lookAt(x - 0.2, 0.6, z + c.dir * 4);
  }
  for (let i = 0; i < n; i++) {
    const [x, y, z, rotX, rotY, rotZ, dist, tiresOn, hideFx, metal] = pos[i], md = w.models[w.cars[i].kind];
    const hide = hideFx || i !== chaseIdx && Math.hypot(x - camera.position.x, z - camera.position.z) < 7 && camera.position.y < 6; // never park a car in the lens
    E.set(rotX, rotY, rotZ); Q.setFromEuler(E); V.set(x, y, z); base.compose(V, Q, S);
    w.setCar(i, base, dist / md.tr, tiresOn, hide, metal);
  }
  w.sparks.count = sparkN; w.sparks.instanceMatrix.needsUpdate = true;
  w.carsDone(fx !== 'glass' || e < 0 || e > 5);
}

function updatePeds(sim, e, fx) {
  const w = world, n = w.peds.length, base = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const p = w.peds[i];
    const tEff = warp(sim, e, fx);
    let z = p.lie ? p.z0 : wrap(p.z0 + p.dir * p.v * tEff), y = 0, rx = 0, ry = p.dir > 0 ? 0 : Math.PI, armUp = 0;
    let swing = p.lie ? 0 : Math.sin(tEff * 4.2 * p.v + p.ph) * 0.42;
    if (p.lie) { rx = -Math.PI / 2; y = 0.12; }
    if (e > 0 && fx === 'nogravity') { const jump = !p.lie && p.seed > 0.86 ? 1.6 : 0; y += drift(e, jump); if (jump) { rx += Math.min(e, 5) * (p.seed - 0.9) * 0.8; swing = Math.sin(e * 3 + p.ph) * 0.8; armUp = 2.4; } }
    if (e > 0 && fx === 'friction' && !p.lie) { const f = Math.min(1, e * 2); rx = -f * Math.PI / 2 * (p.seed < 0.5 ? 1 : -1); y = f * 0.15; swing = 0.8 * Math.sin(e * 12 + p.ph) * (1 - f); armUp = f * 1.5; }
    if (e > 0 && e < 5 && fx === 'rubber' && !p.lie) swing *= 0.4; // soles gone: careful steps
    const L = plan.eventLen || 5, during = e >= 0 && e < L;
    let gone = false;
    if (fx === 'nohumans' && during) gone = true;
    if (fx === 'jump' && e > 0 && !p.lie) { const v0 = 2.4 + p.seed * 0.6, h = v0 * e - 4.9 * e * e; if (h > 0) { y += h; swing = 0.35; armUp = 2.2; } }
    if (fx === 'reverse') { const h = rise(e) * (0.9 + p.seed * 0.2); y += h; if (h > 0.05) { swing = Math.sin(e * 5 + p.ph) * 0.6; armUp = 2.6; rx += Math.min(h, 6) * (p.seed - 0.5) * 0.15; } }
    if (fx === 'heavy' && e > 0 && !p.lie) { const f = during ? Math.min(1, e * 1.5) : Math.max(0, 1 - (e - L) * 1.2); rx = -f * Math.PI / 2 * (p.seed < 0.5 ? 1 : -1) * 0.9; y = f * 0.1; swing *= 1 - f; }
    const near = hand.visible ? (Math.abs(p.x - camera.position.x) < 3 && z > camera.position.z - 7 && z < camera.position.z + 3) : Math.hypot(p.x - camera.position.x, z - camera.position.z) < (camera.position.y < 4 ? 5 : 3);
    E.set(rx, ry, 0); Q.setFromEuler(E); V.set(p.x, y, z); base.compose(V, Q, S);
    w.setPed(i, base, swing, near || gone, armUp);
  }
  w.pedsDone();
}

// ---------- effect visuals ----------
let tintOn = false;
function applyLook(e, fx, sim) {
  const during = e >= 0 && e < (plan.eventLen || 5);
  let sky = plan.time;
  if (fx === 'freeze' && e >= 0) sky = plan.time === 'night' ? 'night' : 'frozen';
  if (fx === 'darkness' && during) sky = 'dark';
  if (fx === 'noair' && during) sky = 'space';
  if (fx === 'noclouds' && during) sky = plan.time + 'clear';
  setSky(sky);
  if (fx === 'noair' && during) scene.fog = null;
  world.setPower(!(fx === 'blackout' && during));
  world.setScreens(!((fx === 'blackout' || fx === 'nonet') && during));
  gray = fx === 'grey' && during;
  if (flood) { const L = plan.eventLen || 5, h = e <= 0 ? -1 : e < L ? 70 * (e / L) ** 1.5 : Math.max(-1, 70 - (e - L) * 40); flood.visible = h > 0.2; flood.position.y = h; }
  world.setWindowsMode(fx === 'glass' && during ? 'glassless' : (fx === 'freeze' && e >= 0 ? 'frozen' : (fx === 'blackout' && during ? 'off' : 'normal')));
  // freeze: everything turns icy
  const wantTint = fx === 'freeze' && e >= 0;
  if (wantTint !== tintOn) {
    tintOn = wantTint;
    scene.traverse((o) => {
      if (!o.isMesh || o.parent === hand || o === phoneScreen.mesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { if (!m.color) continue; if (wantTint) { m.userData.c0 = m.color.clone(); m.color.lerp(new THREE.Color('#dff1ff'), 0.65); } else if (m.userData.c0) m.color.copy(m.userData.c0); }
    });
    for (const m of world.tintInst) {
      if (!m.instanceColor) continue; const a = m.instanceColor.array;
      if (wantTint) { m.userData.c0 = a.slice(); for (let i = 0; i < a.length; i++) a[i] = a[i] * 0.35 + 0.62; } else if (m.userData.c0) a.set(m.userData.c0);
      m.instanceColor.needsUpdate = true;
    }
  }
  snow.visible = fx === 'freeze' && e > 0.3;
  if (snow.visible) {
    const pos = snow.geometry.attributes.position.array, b = snow.userData.base;
    for (let i = 0; i < pos.length; i += 3) { pos[i + 1] = ((b[i + 1] - (e - 0.3) * 4) % 60 + 60) % 60; }
    snow.geometry.attributes.position.needsUpdate = true;
  }
  if (world.sea) {
    const frozen = fx === 'freeze' && e >= 0, gone = fx === 'nowater' && during;
    world.sea.visible = !gone; world.foam.visible = !gone; world.shallow.visible = !gone; world.seabed.visible = gone;
    const pos = world.sea.geometry.attributes.position.array, b = world.seaBase, tt = frozen ? plan.eventStart : sim;
    for (let i = 0; i < pos.length; i += 3) pos[i + 2] = Math.sin(b[i] * 0.09 + tt * 1.4) * 0.28 + Math.cos(b[i + 1] * 0.06 + tt * 0.9) * 0.22 + Math.sin((b[i] + b[i + 1]) * 0.3 + tt * 2.2) * 0.06;
    world.sea.geometry.computeVertexNormals();
    world.sea.geometry.attributes.position.needsUpdate = true;
    if (world.wheel && !(fx === 'freeze' && e >= 0)) { world.wheel.rotation.z = warp(sim, e, fx) * 0.06; for (const g of world.gondolas) g.rotation.y = -world.wheel.rotation.z; }
  }
}

function drawPhone(t, e, fx) {
  const glassGone = (fx === 'glass' || fx === 'blackout' || fx === 'nonet') && e >= 0 && e < (plan.eventLen || 5), ps = phoneScreen;
  ps.mesh.visible = ps.ui.visible = !glassGone;
  if (glassGone) return;
  // live camera view: the phone films the street ahead
  ps.pcam.position.copy(camera.position); ps.pcam.position.y -= 0.25; ps.pcam.quaternion.copy(camera.quaternion);
  hand.visible = false; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(ps.rt); renderer.render(scene, ps.pcam); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = true; hand.visible = true;
  const g = ps.canvas.getContext('2d'), w = 270, h = 540; g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, w, 54); g.fillRect(0, h - 90, w, 90);
  g.fillStyle = Math.floor(t * 2) % 2 ? '#ef4444' : '#7f1d1d'; g.beginPath(); g.arc(30, 28, 9, 0, 7); g.fill();
  const secs = Math.floor(t), tc = `00:${String(secs).padStart(2, '0')}`;
  g.fillStyle = '#fff'; g.font = '800 22px Inter'; g.fillText('REC ' + tc, 46, 36);
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 2;
  for (const [x, y, dx, dy] of [[20, 70, 1, 1], [w - 20, 70, -1, 1], [20, h - 110, 1, -1], [w - 20, h - 110, -1, -1]]) { g.beginPath(); g.moveTo(x, y + dy * 26); g.lineTo(x, y); g.lineTo(x + dx * 26, y); g.stroke(); }
  g.fillStyle = '#fff'; g.beginPath(); g.arc(w / 2, h - 45, 26, 0, 7); g.fill(); g.fillStyle = '#ef4444'; g.beginPath(); g.arc(w / 2, h - 45, 20, 0, 7); g.fill();
  ps.tex.needsUpdate = true;
}

// ---------- camera ----------
function cameraFor(shot, lt, t) {
  const u = (shot.end - shot.start) > 0 ? lt / (shot.end - shot.start) : 0;
  const shake = plan.shake && t > plan.eventStart && t < plan.eventStart + 1.2 ? Math.sin(t * 60) * 0.06 : 0;
  hand.visible = shot.cam === 'pov';
  const beach = plan.scene === 'beach';
  switch (shot.cam) {
    case 'pov': camera.position.set(10.4 + Math.sin(lt * 0.9) * 0.03, 1.72 + Math.sin(lt * 1.7) * 0.02 + shake * 0.5, 10 - u * 1.5); camera.lookAt(beach ? -12 : 0, 1.9, -40); break;
    case 'aerial': camera.position.set(-3 + u * 4, 58 - u * 10, 36 - u * 6); camera.lookAt(0, 0, -25); break;
    case 'street': camera.position.set(-11.4, 1.55 + shake, 6 - u * 4); camera.lookAt(-2, 1.2, -30); break;
    case 'car': camera.position.set(7.5, 1.0 + shake, -2 - u * 2.5); camera.lookAt(-1, 1.5, -12); break;
    case 'crowd': camera.position.set(7.2, 3.4 + shake, 4 - u * 3); camera.lookAt(10.8, 1.0, -18); break;
    case 'beachwide': camera.position.set(-6 + u * 3, 7, 26); camera.lookAt(-30, 1, -50); break;
    case 'seaview': camera.position.set(-27 - u * 3, 10 + shake, 14 - u * 3); camera.lookAt(-80, -10, -25); break;
    case 'top': camera.position.set(0, 80 - u * 15, -30); camera.lookAt(0, 0, -31); break;
    default: camera.position.set(10, 6, 14 - u * 3); camera.lookAt(0, 3, -40);
  }
  const el = sun.userData.elev || 0.6;
  sun.position.set(camera.position.x + 60 * (1 - el), 25 + 80 * el, camera.position.z - 40); sun.target.position.set(camera.position.x, 0, camera.position.z - 30);
}

window.renderAt = (t) => {
  const shot = plan.shots.find((s) => t >= s.start && t < s.end) || plan.shots[plan.shots.length - 1];
  const st = shot.simT != null ? shot.simT + (t - shot.start) : t; // cold-open teaser shows the climax
  const { sim, e } = simTime(st);
  const fx = plan.effect;
  applyLook(e, fx, sim);
  cameraFor(shot, t - shot.start, st);
  updateCars(sim, e, fx, shot.cam); updatePeds(sim, e, fx);
  world.updateTrees(camera.position);
  if (hand.visible) drawPhone(t, e, fx);
  if (post) {
    renderer.setRenderTarget(post.rt); renderer.render(scene, camera); window.__info = { ...renderer.info.render }; renderer.setRenderTarget(null);
    renderer.render(post.qs, post.qc);
  } else renderer.render(scene, camera);
  octx.filter = gray ? 'grayscale(1)' : 'none'; octx.drawImage(gl, 0, 0); octx.filter = 'none';
  if (flood && flood.visible && camera.position.y < flood.position.y) { octx.fillStyle = 'rgba(12,60,105,0.62)'; octx.fillRect(0, 0, plan.width, plan.height); } // underwater
  octx.drawImage(vignette, 0, 0);
  drawOverlay(octx, plan, t, { e, sim });
  return out.toDataURL('image/jpeg', 0.9);
};
