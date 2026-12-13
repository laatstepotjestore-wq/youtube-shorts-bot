// "What if" simulation world: a city avenue or a beach road with instanced traffic and pedestrians.
import * as THREE from 'three';

export function rnd(seed) { let s = (seed * 2654435761) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });

function canvasTex(w, h, draw, rep = [1, 1], nearest = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]);
  if (nearest) t.magFilter = THREE.NearestFilter;
  t.anisotropy = 4; return t;
}

// ---------- textures ----------
function facadeTex(base, lit, r, glassless = false) {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let y = 4; y < h; y += 16) for (let x = 4; x < w; x += 16) {
      if (glassless) { g.fillStyle = '#141414'; }
      else if (lit) g.fillStyle = r() < 0.55 ? '#ffd98a' : '#2a3550';
      else g.fillStyle = r() < 0.5 ? '#8fb6d8' : '#6d93b8';
      g.fillRect(x, y, 9, 10);
      if (!glassless && !lit) { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x, y, 3, 10); }
    }
  }, [1, 1], true);
}
const BILL_COLORS = [['#ff2d6f', '#ffd400'], ['#00c2ff', '#ffffff'], ['#7c3aed', '#22d3ee'], ['#ff7a00', '#111111'], ['#10b981', '#f8fafc'], ['#f43f5e', '#1e293b']];
const BILL_WORDS = ['NEWS', 'SALE', 'LIVE', 'MUSIC', 'NOW', 'OPEN', 'DRINK', 'SHOW', 'GAME', '24/7'];
function billboardTex(i) {
  const [a, b] = BILL_COLORS[i % BILL_COLORS.length];
  return canvasTex(128, 192, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, a); gr.addColorStop(1, b);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    for (let k = 0; k < 6; k++) { g.beginPath(); g.arc((k * 37) % w, (k * 53) % h, 18 + k * 4, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#ffffff'; g.font = 'bold 34px Inter, sans-serif'; g.textAlign = 'center';
    g.fillText(BILL_WORDS[i % BILL_WORDS.length], w / 2, h / 2 + 12);
  });
}
const roadTex = () => canvasTex(64, 256, (g, w, h) => {
  g.fillStyle = '#3a3d42'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#f2c230'; g.fillRect(30, 0, 2, h); g.fillRect(34, 0, 2, h);
  g.fillStyle = '#e8e8e8'; for (let y = 0; y < h; y += 32) { g.fillRect(14, y, 2, 16); g.fillRect(48, y, 2, 16); }
}, [1, 30]);
const walkTex = () => canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = '#b9b4ab'; g.fillRect(0, 0, w, h); g.fillStyle = '#a7a29a';
  for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 1); for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 1, h);
}, [3, 80], true);
const sandTex = () => canvasTex(64, 64, (g, w, h) => {
  const r = rnd(3); g.fillStyle = '#e9d6a0'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 300; i++) { g.fillStyle = r() > 0.5 ? '#f2e2b5' : '#d8c38a'; g.fillRect(r() * w, r() * h, 2, 2); }
}, [40, 80]);
const faceTex = () => canvasTex(32, 32, (g, w, h) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b1b1b';
  g.fillRect(9, 11, 4, 5); g.fillRect(19, 11, 4, 5); g.fillRect(12, 22, 8, 2);
}, [1, 1], true);

// ---------- world ----------
export class World {
  constructor(scene, opts) {
    this.scene = scene; this.opts = opts; this.r = rnd(opts.seed || 7);
    this.root = new THREE.Group(); scene.add(this.root);
    this.night = opts.time === 'night';
    this.windowMats = []; this.glassMats = [];
    this.buildGround();
    if (opts.scene === 'beach') this.buildBeach(); else this.buildCity();
    this.buildTraffic(opts.cars || (opts.scene === 'beach' ? 40 : 70));
    this.buildPeds(opts.peds || 110);
  }

  buildGround() {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(16, 480), lam(0xffffff, { map: roadTex() }));
    road.rotation.x = -Math.PI / 2; road.position.set(0, 0, -150); road.receiveShadow = true; this.root.add(road);
    for (const s of [-1, 1]) {
      if (this.opts.scene === 'beach' && s < 0) continue;
      const walk = new THREE.Mesh(new THREE.BoxGeometry(6, 0.3, 480), lam(0xffffff, { map: walkTex() }));
      walk.position.set(s * 11, 0.15, -150); walk.receiveShadow = true; this.root.add(walk);
    }
    const beach = this.opts.scene === 'beach';
    const g = new THREE.Mesh(new THREE.PlaneGeometry(beach ? 331 : 600, 600), lam(this.opts.scene === 'beach' ? 0xffffff : '#5d5a55',
      this.opts.scene === 'beach' ? { map: sandTex() } : {}));
    g.rotation.x = -Math.PI / 2; g.position.set(beach ? 134.5 : 0, -0.02, -150); g.receiveShadow = true; this.root.add(g);
  }

  buildCity() {
    const r = this.r;
    const bases = ['#7d8796', '#9a8f84', '#6c7383', '#8a8f99', '#b0a49a', '#5f6b7a', '#a39b8f'];
    let bill = 0;
    for (const s of [-1, 1]) {
      let z = 40;
      while (z > -320) {
        const w = 14 + r() * 12, d = 18 + r() * 10, h = 25 + r() * 75;
        const base = bases[Math.floor(r() * bases.length)];
        const tex = facadeTex(base, this.night, r); tex.repeat.set(w / 6, h / 6);
        const mat = lam(0xffffff, { map: tex }); this.windowMats.push({ mat, base, w, h });
        const b = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), mat);
        b.position.set(s * (14 + d / 2), h / 2, z - w / 2); b.castShadow = true; b.receiveShadow = true; this.root.add(b);
        // roof top detail
        const top = new THREE.Mesh(new THREE.BoxGeometry(d * 0.6, 3, w * 0.5), lam('#4b5260')); top.position.set(b.position.x, h + 1.5, b.position.z); this.root.add(top);
        // billboards on the first blocks (Times Square feel)
        if (z > -180 && r() < 0.8) {
          const bw = Math.min(w - 2, 10), bh = bw * 1.4;
          const bb = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshBasicMaterial({ map: billboardTex(bill++) }));
          bb.position.set(s * 13.9, 8 + bh / 2 + r() * 6, z - w / 2); bb.rotation.y = -s * Math.PI / 2; this.root.add(bb);
        }
        z -= w + 0.6;
      }
    }
    // street lamps + traffic lights
    for (let z = 20; z > -300; z -= 28) for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9, 0.4), lam('#2a2d33')); p.position.set(s * 8.6, 4.5, z); this.root.add(p);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.3, 0.3), lam('#2a2d33')); arm.position.set(s * 7.5, 9, z); this.root.add(arm);
      const lampMat = lam('#fff2c4', { emissive: new THREE.Color('#ffd27a'), emissiveIntensity: this.night ? 1.4 : 0.1 });
      const l = new THREE.Mesh(new THREE.BoxGeometry(1, 0.35, 0.7), lampMat); l.position.set(s * 6.6, 8.8, z); this.root.add(l);
    }
  }

  buildBeach() {
    const r = this.r;
    // sea
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 600, 60, 60), lam('#2a8bd6', { emissive: new THREE.Color('#0b3a66'), emissiveIntensity: 0.3 }));
    this.sea.rotation.x = -Math.PI / 2; this.sea.position.set(-230, 0.3, -150); this.root.add(this.sea);
    this.seaBase = this.sea.geometry.attributes.position.array.slice();
    // the sea floor, only seen when the water is gone: a deep basin with rocks, kelp and stranded fish
    const bed = new THREE.Group(); bed.visible = false; this.root.add(bed); this.seabed = bed;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 600, 40, 40), lam('#4a3f2e'));
    floor.rotation.x = -Math.PI / 2; floor.position.set(-232, -0.4, -150);
    const fp = floor.geometry.attributes.position;
    for (let i = 0; i < fp.count; i++) { const x = 200 - fp.getX(i); fp.setZ(i, -Math.min(45, 6 + x * 0.6) + Math.sin(i * 1.7) * 0.6); }
    floor.geometry.computeVertexNormals(); bed.add(floor);
    const rockM = lam('#5d5a52'), kelpM = lam('#2f6b3a'), fishM = lam('#ff8c2b'), wet = lam('#c9a874');
    const slope = new THREE.Mesh(new THREE.PlaneGeometry(14, 600), wet); slope.rotation.set(0, Math.PI / 2, 0); slope.scale.set(1, 1, 1); slope.position.set(-31, -3, -150); slope.geometry = new THREE.PlaneGeometry(600, 6); bed.add(slope);
    for (let i = 0; i < 160; i++) {
      const x = -36 - r() * 90, z = 30 - r() * 320, d = -Math.min(45, 6 + (-32 - x) * 0.6);
      const k = r();
      const m = new THREE.Mesh(new THREE.BoxGeometry(k < 0.5 ? 1.5 + r() * 3 : 0.4, k < 0.5 ? 1 + r() * 2 : 2 + r() * 4, k < 0.5 ? 1.5 + r() * 3 : 0.4), k < 0.5 ? rockM : k < 0.8 ? kelpM : fishM);
      if (k >= 0.8) { m.scale.set(2, 0.25, 1); }
      m.position.set(x, d + (k >= 0.8 ? 0.2 : 0.5), z); bed.add(m);
    }
    // foam line
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(3, 600), lam('#f4fbff')); foam.rotation.x = -Math.PI / 2; foam.position.set(-31, 0.32, -150); this.root.add(foam); this.foam = foam;
    // pier
    for (let i = 0; i < 14; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6, 0.6), lam('#6b4a2b')); p.position.set(-36 - i * 6, 1, -60); this.root.add(p); }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(90, 0.6, 7), lam('#8a6a42')); deck.position.set(-75, 4, -60); deck.castShadow = true; this.root.add(deck);
    // ferris wheel on the pier
    const wheel = new THREE.Group(); wheel.position.set(-80, 18, -60); this.root.add(wheel); this.wheel = wheel;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(12, 0.4, 6, 32), lam('#e8e8e8')); wheel.add(ring);
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), lam(['#ef4444', '#f59e0b', '#3b82f6', '#10b981'][k % 4])); cab.position.set(Math.cos(a) * 12, Math.sin(a) * 12, 0); wheel.add(cab); }
    // palms + low shops on the land side
    for (let z = 30; z > -300; z -= 16) {
      const h = 9 + r() * 4;
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.7, h, 0.7), lam('#8a6a3a')); t.position.set(14.5, h / 2, z); t.castShadow = true; this.root.add(t);
      for (let k = 0; k < 4; k++) { const leaf = new THREE.Mesh(new THREE.BoxGeometry(5, 0.3, 1.2), lam('#3f8f3a')); leaf.position.set(14.5, h, z); leaf.rotation.y = k * Math.PI / 4; leaf.rotation.z = 0.25; leaf.castShadow = true; this.root.add(leaf); }
    }
    let z = 40;
    while (z > -320) {
      const w = 12 + r() * 10, h = 8 + r() * 14, d = 14;
      const base = ['#f3d9c4', '#cfe6e6', '#f7e3a1', '#e8c6d8', '#d9e8c6'][Math.floor(r() * 5)];
      const tex = facadeTex(base, this.night, r); tex.repeat.set(w / 6, h / 6);
      const mat = lam(0xffffff, { map: tex }); this.windowMats.push({ mat, base, w, h });
      const b = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), mat); b.position.set(18 + d / 2, h / 2, z - w / 2); b.castShadow = true; this.root.add(b);
      z -= w + 2;
    }
    // lifeguard tower + umbrellas on the sand
    const lt = new THREE.Group(); lt.position.set(-18, 0, -20); this.root.add(lt);
    for (const [x, zz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 5, 0.3), lam('#e8e8e8')); leg.position.set(x, 2.5, zz); lt.add(leg); }
    const hut = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3, 4.4), lam('#4aa3df')); hut.position.y = 6.5; lt.add(hut);
    for (let i = 0; i < 14; i++) {
      const x = -12 - r() * 16, zz = 10 - r() * 120;
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3.2, 0.15), lam('#ddd')); pole.position.set(x, 1.6, zz); this.root.add(pole);
      const top = new THREE.Mesh(new THREE.ConeGeometry(2.2, 0.9, 8), lam(['#ef4444', '#f59e0b', '#3b82f6', '#ec4899'][i % 4])); top.position.set(x, 3.3, zz); top.castShadow = true; this.root.add(top);
    }
  }

  // ---- traffic: instanced bodies, cabins, tires, rims ----
  buildTraffic(n) {
    const r = this.r; this.cars = [];
    const colors = ['#f2c230', '#f2c230', '#f2c230', '#e5e7eb', '#1f2937', '#b91c1c', '#2563eb', '#9ca3af', '#065f46'];
    this.carBody = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 1.0, 4.6), lam(0xffffff), n);
    this.carCab = new THREE.InstancedMesh(new THREE.BoxGeometry(2.0, 0.9, 2.4), lam(0xffffff), n);
    this.glassMat = lam('#22303f', { transparent: true, opacity: 0.85 });
    this.carGlass = new THREE.InstancedMesh(new THREE.BoxGeometry(2.04, 0.65, 2.2), this.glassMat, n);
    const tg = new THREE.CylinderGeometry(0.48, 0.48, 0.42, 14); tg.rotateZ(Math.PI / 2);
    const rg = new THREE.CylinderGeometry(0.28, 0.28, 0.46, 10); rg.rotateZ(Math.PI / 2);
    this.tires = new THREE.InstancedMesh(tg, lam('#141414'), n * 4);
    this.rims = new THREE.InstancedMesh(rg, lam('#c7ccd3', { emissive: new THREE.Color('#000000') }), n * 4);
    for (const m of [this.carBody, this.carCab, this.carGlass, this.tires, this.rims]) { m.castShadow = true; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.root.add(m); }
    const lanes = [-6, -2, 2, 6];
    for (let i = 0; i < n; i++) {
      const lane = lanes[i % 4], dir = lane < 0 ? 1 : -1; // left lanes drive toward camera
      const c = new THREE.Color(colors[Math.floor(r() * colors.length)]);
      this.carBody.setColorAt(i, c); this.carCab.setColorAt(i, c.clone().multiplyScalar(0.92));
      this.cars.push({ lane, dir, z0: -300 + r() * 340, v: 7 + r() * 5, spin: (r() - 0.5) * 2, lift: 0.6 + r() * 0.8, seed: r() });
    }
    this.sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.07, 1.3), new THREE.MeshBasicMaterial({ color: '#ffa630', fog: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 400);
    this.sparks.count = 0; this.sparks.frustumCulled = false; this.root.add(this.sparks);
  }

  // ---- pedestrians: instanced body parts ----
  buildPeds(n) {
    const r = this.r; this.peds = [];
    const skin = ['#f3c9a5', '#e0ac85', '#c68a5f', '#8d5a3b', '#5e3a25'];
    const shirts = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316', '#14b8a6', '#e5e7eb', '#111827'];
    const mk = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.root.add(m); return m; };
    const headMat = lam(0xffffff); const faceM = lam(0xffffff, { map: faceTex() });
    this.pHead = mk(new THREE.BoxGeometry(0.62, 0.62, 0.62), [headMat, headMat, headMat, headMat, faceM, headMat]);
    this.pTorso = mk(new THREE.BoxGeometry(1.0, 1.0, 0.5), lam(0xffffff));
    this.pArm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 1.0, 0.42), lam(0xffffff), n * 2); this.pArm.castShadow = true; this.root.add(this.pArm);
    this.pLeg = new THREE.InstancedMesh(new THREE.BoxGeometry(0.46, 1.0, 0.46), lam(0xffffff), n * 2); this.pLeg.castShadow = true; this.root.add(this.pLeg);
    for (const m of [this.pArm, this.pLeg]) m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const beach = this.opts.scene === 'beach';
    for (let i = 0; i < n; i++) {
      const sk = new THREE.Color(skin[Math.floor(r() * skin.length)]), sh = new THREE.Color(shirts[Math.floor(r() * shirts.length)]);
      const pants = new THREE.Color(['#1f2937', '#374151', '#1e3a8a', '#78350f'][Math.floor(r() * 4)]);
      this.pHead.setColorAt(i, sk); this.pTorso.setColorAt(i, sh);
      this.pArm.setColorAt(i * 2, sh); this.pArm.setColorAt(i * 2 + 1, sh);
      this.pLeg.setColorAt(i * 2, pants); this.pLeg.setColorAt(i * 2 + 1, pants);
      let side = r() < 0.5 ? -1 : 1, x;
      if (beach) { side = r() < 0.45 ? 1 : -1; x = side > 0 ? 9 + r() * 4 : -10 - r() * 22; }
      else x = side * (9 + r() * 4);
      this.peds.push({ x, dir: r() < 0.5 ? 1 : -1, z0: -260 + r() * 300, v: 1.1 + r() * 0.6, ph: r() * 6, seed: r(), lie: r() < 0.25 && beach && side < 0 });
    }
  }

  setWindowsMode(mode) { // 'normal' | 'glassless' | 'frozen'
    if (this._winMode === mode) return; this._winMode = mode;
    const r = rnd(5);
    for (const w of this.windowMats) {
      const tex = facadeTex(mode === 'frozen' ? '#d6ecf7' : w.base, this.night && mode !== 'frozen', r, mode === 'glassless');
      tex.repeat.set(w.w / 6, w.h / 6); w.mat.map = tex; w.mat.needsUpdate = true;
    }
  }
}
