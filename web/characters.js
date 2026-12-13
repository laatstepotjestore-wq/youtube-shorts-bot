// Blocky characters: box body parts with pivots, a face sheet, hair styles and simple poses.
import * as THREE from 'three';
import { faceTexture, shirtTexture, FACES } from './textures.js';

const box = (w, h, d, mat) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
};
const lam = (color, map) => new THREE.MeshLambertMaterial({ color: map ? 0xffffff : color, map: map || null });

export const SKINS = ['#f3c9a5', '#e0ac85', '#c68a5f', '#8d5a3b', '#5e3a25', '#f6d8b8'];
export const HAIR = ['#2b1d14', '#5a3a1e', '#b5652a', '#e2c26a', '#1a1a1a', '#8b8b8b', '#e6e6e6'];

export function makeCharacter(def) {
  const skin = def.skin || SKINS[0];
  const root = new THREE.Group();
  root.userData.def = def;

  // legs (pivot at hip)
  const pantsMat = lam(def.pants || '#2d3a55');
  const shoeMat = lam('#222');
  const legL = new THREE.Group(), legR = new THREE.Group();
  for (const [g, x] of [[legL, -0.5], [legR, 0.5]]) {
    g.position.set(x, 2, 0);
    const leg = box(0.98, 1.75, 0.98, pantsMat); leg.position.y = -0.875 - 0.12; g.add(leg);
    const shoe = box(1.0, 0.25, 1.05, shoeMat); shoe.position.set(0, -1.88, 0.02); g.add(shoe);
    root.add(g);
  }
  // torso
  const torsoGroup = new THREE.Group(); torsoGroup.position.y = 2; root.add(torsoGroup);
  const shirtFront = lam(0xffffff, shirtTexture(def.shirt || '#3a7bd5', def.pattern, def.accent));
  const shirtPlain = lam(def.shirt || '#3a7bd5');
  const torso = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 1),
    [shirtPlain, shirtPlain, shirtPlain, shirtPlain, shirtFront, shirtFront]);
  torso.castShadow = torso.receiveShadow = true;
  torso.position.y = 1; torsoGroup.add(torso);

  // arms (pivot at shoulder)
  const sleeve = def.sleeves === 'short' ? lam(skin) : shirtPlain;
  const armL = new THREE.Group(), armR = new THREE.Group();
  for (const [g, x] of [[armL, -1.5], [armR, 1.5]]) {
    g.position.set(x, 1.85, 0);
    const a = box(0.98, 1.95, 0.98, sleeve); a.position.y = -0.85; g.add(a);
    const hand = box(0.99, 0.35, 0.99, lam(skin)); hand.position.y = -1.72; g.add(hand);
    torsoGroup.add(g);
  }
  // head
  const headGroup = new THREE.Group(); headGroup.position.y = 2.0; torsoGroup.add(headGroup);
  const skinMat = lam(skin);
  const faceMats = {};
  for (const f of FACES) faceMats[f] = lam(0xffffff, faceTexture(skin, f));
  const head = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.25, 1.25),
    [skinMat, skinMat, skinMat, skinMat, faceMats.neutral, skinMat]);
  head.castShadow = true; head.position.y = 0.62; headGroup.add(head);
  const neck = box(0.6, 0.12, 0.6, skinMat); neck.position.y = 0.0; headGroup.add(neck);
  addHair(headGroup, def.hair || 'short', def.hairColor || HAIR[0], def.hat);

  root.userData.parts = { legL, legR, armL, armR, torsoGroup, headGroup, head, faceMats };
  root.userData.expr = 'neutral';
  root.userData.hand = new THREE.Group(); root.userData.hand.position.set(0, -1.9, 0.55); armR.add(root.userData.hand);
  return root;
}

function addHair(headGroup, style, color, hat) {
  const m = lam(color);
  const add = (w, h, d, x, y, z) => { const b = box(w, h, d, m); b.position.set(x, y, z); headGroup.add(b); return b; };
  const top = 1.25;
  if (style === 'bald') { /* nothing */ }
  else if (style === 'long') { add(1.35, 0.3, 1.35, 0, top + 0.08, 0); add(1.35, 1.3, 0.3, 0, 0.75, -0.55); add(0.25, 1.0, 1.1, -0.66, 0.85, -0.05); add(0.25, 1.0, 1.1, 0.66, 0.85, -0.05); }
  else if (style === 'bun') { add(1.32, 0.3, 1.32, 0, top + 0.05, 0); add(0.6, 0.5, 0.6, 0, top + 0.45, -0.2); add(1.32, 0.6, 0.25, 0, 1.0, -0.55); }
  else if (style === 'curly') { for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.3], [0.4, 0.3], [0, 0]]) add(0.6, 0.45, 0.6, x, top + 0.15, z); add(1.35, 0.7, 0.3, 0, 0.95, -0.55); }
  else if (style === 'spiky') { for (const x of [-0.45, 0, 0.45]) { const s = add(0.4, 0.55, 0.9, x, top + 0.2, 0); s.rotation.z = x * 0.6; } }
  else if (style === 'pony') { add(1.32, 0.28, 1.32, 0, top + 0.05, 0); add(0.45, 1.0, 0.4, 0, 0.8, -0.85); }
  else { add(1.32, 0.3, 1.32, 0, top + 0.07, 0); add(1.32, 0.5, 0.25, 0, 1.05, -0.55); add(1.32, 0.18, 0.2, 0, 1.2, 0.58); }
  if (hat === 'cap') { const c = lam('#c0392b'); const h1 = box(1.4, 0.35, 1.4, c); h1.position.y = top + 0.2; headGroup.add(h1); const v = box(1.3, 0.12, 0.7, c); v.position.set(0, top + 0.05, 0.9); headGroup.add(v); }
  if (hat === 'beret') { const c = lam('#b3242c'); const h1 = box(1.6, 0.3, 1.5, c); h1.position.set(0.1, top + 0.2, 0); h1.rotation.z = -0.12; headGroup.add(h1); }
  if (hat === 'crown') { const c = new THREE.MeshLambertMaterial({ color: '#f2c230', emissive: '#4a3500' }); for (const [x, z] of [[-0.5, 0], [0.5, 0], [0, 0.5], [0, -0.5]]) { const p = box(0.25, 0.5, 0.25, c); p.position.set(x, top + 0.35, z); headGroup.add(p); } const b = box(1.35, 0.25, 1.35, c); b.position.y = top + 0.12; headGroup.add(b); }
  if (hat === 'chef') { const c = lam('#f5f5f5'); const h1 = box(1.3, 0.9, 1.3, c); h1.position.y = top + 0.5; headGroup.add(h1); }
  if (hat === 'wizard') { const c = lam('#4b3b8f'); const b = box(1.7, 0.15, 1.7, c); b.position.y = top + 0.08; headGroup.add(b); const h1 = box(1.0, 0.7, 1.0, c); h1.position.y = top + 0.5; headGroup.add(h1); const h2 = box(0.5, 0.6, 0.5, c); h2.position.set(0.15, top + 1.1, 0); headGroup.add(h2); }
}

export function setExpr(ch, expr) {
  const p = ch.userData.parts;
  if (!p.faceMats[expr]) expr = 'neutral';
  if (ch.userData.expr === expr) return;
  p.head.material[4] = p.faceMats[expr];
  ch.userData.expr = expr;
}

const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));

// Pose a character for action `act` at local time t (seconds into the shot).
export function pose(ch, act, t, seed = 0) {
  const p = ch.userData.parts;
  const ph = seed * 1.7;
  const breath = Math.sin(t * 2.2 + ph) * 0.03;
  // reset
  p.legL.rotation.set(0, 0, 0); p.legR.rotation.set(0, 0, 0);
  p.armL.rotation.set(0, 0, 0.06); p.armR.rotation.set(0, 0, -0.06);
  p.torsoGroup.rotation.set(0, 0, 0); p.torsoGroup.position.y = 2 + breath * 0.5;
  p.headGroup.rotation.set(0, Math.sin(t * 0.7 + ph) * 0.08, 0);
  ch.position.y = ch.userData.baseY || 0;
  const k = ease(t / 0.4); // blend-in
  switch (act) {
    case 'wave':
      p.armR.rotation.z = -2.6 * k + Math.sin(t * 9) * 0.35 * k; break;
    case 'cheer':
      p.armL.rotation.z = 2.6 * k + Math.sin(t * 8) * 0.15; p.armR.rotation.z = -2.6 * k - Math.sin(t * 8) * 0.15;
      ch.position.y += Math.abs(Math.sin(t * 6)) * 0.4 * k; break;
    case 'shrug':
      p.armL.rotation.z = 0.75 * k; p.armR.rotation.z = -0.75 * k; p.armL.rotation.x = -0.25 * k; p.armR.rotation.x = -0.25 * k;
      p.headGroup.rotation.z = 0.15 * Math.sin(t * 2); p.torsoGroup.position.y += 0.08 * k; break;
    case 'point':
      p.armR.rotation.x = -1.5 * k; p.armR.rotation.z = 0.1; break;
    case 'hold':
      p.armR.rotation.x = -1.1 * k; p.armL.rotation.x = -1.1 * k; p.armL.rotation.z = -0.25 * k; p.armR.rotation.z = 0.25 * k; break;
    case 'think':
      p.armR.rotation.x = -2.2 * k; p.armR.rotation.z = 0.55 * k; p.headGroup.rotation.z = 0.12; p.headGroup.rotation.x = -0.1; break;
    case 'nod':
      p.headGroup.rotation.x = Math.max(0, Math.sin(t * 7)) * 0.3; break;
    case 'talk':
      p.headGroup.rotation.x = Math.sin(t * 6) * 0.06; p.armR.rotation.x = -0.4 - Math.sin(t * 3) * 0.3; p.armR.rotation.z = 0.2; break;
    case 'sad':
      p.headGroup.rotation.x = 0.35 * k; p.armL.rotation.z = 0.02; p.armR.rotation.z = -0.02; p.torsoGroup.rotation.x = 0.1 * k; break;
    case 'scared':
      p.armL.rotation.x = -1.6 * k; p.armR.rotation.x = -1.6 * k; p.armL.rotation.z = -0.4; p.armR.rotation.z = 0.4;
      ch.position.x += Math.sin(t * 40) * 0.04; p.torsoGroup.rotation.x = -0.12 * k; break;
    case 'jump': {
      const j = Math.abs(Math.sin(t * 4.2));
      ch.position.y += j * 1.6; p.armL.rotation.z = 2.2 * j; p.armR.rotation.z = -2.2 * j; p.legL.rotation.x = -0.4 * j; p.legR.rotation.x = 0.4 * j; break;
    }
    case 'walk': case 'run': {
      const sp = act === 'run' ? 11 : 6, amp = act === 'run' ? 1.0 : 0.6;
      const s = Math.sin(t * sp);
      p.legL.rotation.x = s * amp; p.legR.rotation.x = -s * amp; p.armL.rotation.x = -s * amp; p.armR.rotation.x = s * amp;
      ch.position.y += Math.abs(Math.cos(t * sp)) * 0.12; break;
    }
    case 'dance':
      p.armL.rotation.z = 1.4 + Math.sin(t * 8) * 0.8; p.armR.rotation.z = -1.4 + Math.sin(t * 8) * 0.8;
      p.torsoGroup.rotation.y = Math.sin(t * 4) * 0.4; ch.position.y += Math.abs(Math.sin(t * 8)) * 0.25; break;
    case 'sleep':
      p.headGroup.rotation.x = 0.4; p.headGroup.rotation.z = 0.2; p.torsoGroup.rotation.x = 0.1; break;
    case 'bow':
      p.torsoGroup.rotation.x = 0.6 * Math.max(0, Math.sin(Math.min(t, 1.5) * 2.1)); break;
    case 'look':
      p.headGroup.rotation.y = Math.sin(t * 1.5) * 0.7; break;
    default: // idle
      p.armL.rotation.z = 0.06 + Math.sin(t * 1.3 + ph) * 0.03; p.armR.rotation.z = -0.06 - Math.sin(t * 1.3 + ph) * 0.03;
  }
}
