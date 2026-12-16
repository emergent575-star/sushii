import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/*
  The cat ships as one static mesh (no skeleton, no animation). We build a
  quadruped skeleton for it, paint skin weights by body region, and drive the
  bones procedurally: gallop, jump, flip, land, idle, happy, hurt.
  Model units: 1 long (+x is forward), feet at y = -0.5, tail tip at y = 0.5.
*/
export const CAT_H = 0.82; // shoulder-to-ear height in game units, used for camera/UI framing
const OFF_Y = 0.5; // lift so paws sit on y = 0

const J = {
  hips: [-0.2, -0.12, 0], spine: [-0.02, -0.11, 0], chest: [0.14, -0.09, 0], head: [0.2, -0.02, 0],
  earL: [0.27, 0.2, 0.1], earR: [0.27, 0.2, -0.1],
  // front legs: shoulder -> elbow/wrist -> paw
  fl1: [0.21, -0.17, 0.13], fl2: [0.18, -0.36, 0.1], flP: [0.21, -0.5, 0.09],
  fr1: [0.21, -0.17, -0.13], fr2: [0.18, -0.36, -0.1], frP: [0.21, -0.5, -0.09],
  // hind legs: hip -> hock -> paw
  hl1: [-0.23, -0.15, 0.12], hl2: [-0.19, -0.36, 0.1], hlP: [-0.16, -0.5, 0.1],
  hr1: [-0.23, -0.15, -0.12], hr2: [-0.19, -0.36, -0.1], hrP: [-0.16, -0.5, -0.1],
  tail0: [-0.29, -0.1, 0], tail1: [-0.33, 0.06, 0], tail2: [-0.36, 0.22, 0], tail3: [-0.42, 0.36, 0], tailEnd: [-0.42, 0.5, 0],
};
const BONES = [
  ['hips', null], ['spine', 'hips'], ['chest', 'spine'], ['head', 'chest'], ['earL', 'head'], ['earR', 'head'],
  ['fl1', 'chest'], ['fl2', 'fl1'], ['fr1', 'chest'], ['fr2', 'fr1'],
  ['hl1', 'hips'], ['hl2', 'hl1'], ['hr1', 'hips'], ['hr2', 'hr1'],
  ['tail0', 'hips'], ['tail1', 'tail0'], ['tail2', 'tail1'], ['tail3', 'tail2'],
];

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _ab = new THREE.Vector3(), _ap = new THREE.Vector3(), _c = new THREE.Vector3();
function polyParam(p, pts) {
  let best = Infinity, bu = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    _a.fromArray(pts[i]); _b.fromArray(pts[i + 1]);
    _ab.subVectors(_b, _a); _ap.subVectors(p, _a);
    const t = Math.min(1, Math.max(0, _ap.dot(_ab) / _ab.lengthSq()));
    _c.copy(_a).addScaledVector(_ab, t);
    const d = _c.distanceToSquared(p);
    if (d < best) { best = d; bu = i + t; }
  }
  return bu;
}
// plateau weights inside each segment, soft blends across joints
function chain(u, bones, out, scale = 1, plateau = 0.3, blend = 0.4) {
  const ws = bones.map((_, k) => Math.max(0, Math.min(1, 1 - (Math.abs(u - (k + 0.5)) - plateau) / blend)));
  const s = ws.reduce((x, y) => x + y, 0) || 1;
  bones.forEach((b, k) => { if (ws[k] > 0) out[b] = (out[b] || 0) + (ws[k] / s) * scale; });
}

function paintWeights(pos, idx) {
  const n = pos.count;
  const skinIndex = new Uint16Array(n * 4);
  const skinWeight = new Float32Array(n * 4);
  const p = new THREE.Vector3();
  for (let v = 0; v < n; v++) {
    p.fromBufferAttribute(pos, v);
    const { x, y, z } = p;
    const az = Math.abs(z);
    const S = z >= 0 ? 'l' : 'r';
    const w = {};
    // leg-ness: below the belly line, blending up into the body
    const legBlend = 1 - ss(-0.24, -0.13, y);
    const front = x > -0.01;
    const isTail = x < -0.27 && y > -0.13 && !(y < -0.06 && x > -0.33 && az > 0.09);
    if (isTail) {
      const u = polyParam(p, [[-0.24, -0.12, 0], J.tail0, J.tail1, J.tail2, J.tail3, J.tailEnd]);
      chain(u, ['hips', 'tail0', 'tail1', 'tail2', 'tail3'], w, 1, 0.05, 0.95);
    } else {
      // body chain along the spine, head blended in by position
      const head = ss(0.07, 0.17, x) * ss(-0.15, -0.04, y);
      const u = polyParam(p, [[-0.4, -0.12, 0], J.hips, J.spine, J.chest, [0.32, -0.08, 0]]);
      const body = {};
      chain(u, ['hips', 'hips', 'spine', 'chest'], body, 1, 0.15, 0.8);
      // only the leg columns follow the legs; the belly between them stays with the body
      const dx = front ? Math.abs(x - 0.17) : Math.abs(x + 0.19);
      const col = (1 - ss(0.08, 0.15, dx)) * (0.35 + 0.65 * ss(0.0, 0.06, az));
      const legW = Math.max(1 - ss(-0.4, -0.3, y), legBlend * col);
      if (legW > 0) {
        const leg = {};
        const k = front ? 'f' + S : 'h' + S;
        const pts = [[J[k + '1'][0], -0.06, J[k + '1'][2]], J[k + '1'], J[k + '2'], J[k + 'P']];
        chain(polyParam(p, pts), [front ? 'chest' : 'hips', k + '1', k + '2'], leg, 1, 0.28, 0.44);
        for (const b in leg) w[b] = (w[b] || 0) + leg[b] * legW;
      }
      const rest = 1 - legW;
      if (rest > 0) {
        for (const b in body) w[b] = (w[b] || 0) + body[b] * rest * (1 - head);
        if (head > 0) {
          const ear = ss(0.15, 0.22, y) * ss(0.04, 0.08, az);
          w.head = (w.head || 0) + rest * head * (1 - ear);
          if (ear > 0) w['ear' + (S === 'l' ? 'L' : 'R')] = rest * head * ear;
        }
      }
    }
    const e = Object.entries(w).filter(([, a]) => a > 0.002).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const tot = e.reduce((s, q) => s + q[1], 0) || 1;
    e.forEach(([b, a], i) => { skinIndex[v * 4 + i] = idx[b]; skinWeight[v * 4 + i] = a / tot; });
    if (!e.length) { skinIndex[v * 4] = idx.hips; skinWeight[v * 4] = 1; }
  }
  return { skinIndex, skinWeight };
}

export async function loadCat(url, onProgress) {
  const gltf = await new GLTFLoader().loadAsync(url, (e) => onProgress?.(e.loaded / (e.total || 1.9e6)));
  let src = null;
  gltf.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
  const geom = src.geometry.clone();
  const bones = {}, idx = {}, list = [];
  BONES.forEach(([name, parent], i) => {
    const b = new THREE.Bone();
    b.name = name;
    const pj = J[name];
    const pp = parent ? J[parent] : [0, -OFF_Y, 0];
    b.position.set(pj[0] - pp[0], pj[1] - pp[1], pj[2] - pp[2]);
    if (parent) bones[parent].add(b);
    bones[name] = b; idx[name] = i; list.push(b);
  });
  const { skinIndex, skinWeight } = paintWeights(geom.attributes.position, idx);
  geom.translate(0, OFF_Y, 0);
  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  const map = src.material.map;
  const mat = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });
  const mesh = new THREE.SkinnedMesh(geom, mat);
  mesh.frustumCulled = false;
  const rig = new THREE.Group();
  rig.add(bones.hips);
  rig.add(mesh);
  rig.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  return { rig, mesh, bones, material: mat };
}

/* ------------------------------------------------------------------
   Animator. Pose = sum of weighted layers; weights are smoothed so state
   changes never pop. Springs drive squash/stretch, ears and tail lag.
   Rotations are about z (pitch, since +x is forward), y (yaw) and x (roll).
   ------------------------------------------------------------------ */
const TAU = Math.PI * 2;
class Spring {
  constructor(k, d) { this.k = k; this.d = d; this.x = 0; this.v = 0; this.target = 0; }
  step(dt) { this.v += (this.k * (this.target - this.x) - this.d * this.v) * dt; this.x += this.v * dt; return this.x; }
}

export class CatAnimator {
  constructor(cat) {
    this.cat = cat;
    this.b = cat.bones;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.pivot = new THREE.Group();
    this.root.add(this.body);
    this.body.add(this.pivot);
    this.pivot.add(cat.rig);
    this.belly = 0.36; // flips turn around the middle of the body
    this.body.position.y = this.belly;
    this.pivot.position.y = -this.belly;
    this.phase = 0;
    this.t = 0;
    this.w = { idle: 1, run: 0, air: 0, hurt: 0, wave: 0 };
    this.target = { ...this.w };
    this.squash = new Spring(260, 15);
    this.ear = new Spring(140, 8);
    this.tailS = new Spring(70, 7);
    this.flip = 0;
    this.flipping = false;
    this.vy = 0;
    this.lastVy = 0;
    this.speed = 0;
  }
  setState(s) { for (const k in this.target) this.target[k] = 0; this.target[s] = 1; this.state = s; }
  takeoff(double) { this.squash.v += double ? 4 : 6; if (double) { this.flipping = true; this.flip = 0; } }
  land(impact) { this.squash.v -= Math.min(8, 2.5 + impact * 0.5); this.ear.v -= impact * 0.8; this.flipping = false; }
  update(dt) {
    this.t += dt;
    const W = this.w;
    for (const k in W) W[k] += (this.target[k] - W[k]) * Math.min(1, dt * 11);
    const freq = 1.6 + this.speed * 0.34; // strides per second
    this.phase = (this.phase + dt * freq) % 1;
    const ph = this.phase * TAU;
    const P = {};
    const add = (n, x = 0, y = 0, z = 0, w = 1) => { const e = P[n] || (P[n] = [0, 0, 0]); e[0] += x * w; e[1] += y * w; e[2] += z * w; };
    let bodyY = 0, bodyPitch = 0;
    const t = this.t;

    if (W.idle > 0.001) {
      const br = Math.sin(t * 2.3);
      const look = Math.sin(t * 0.5) * 0.5 + Math.sin(t * 1.3) * 0.12;
      add('spine', 0, 0, br * 0.015, W.idle);
      add('chest', 0, 0, br * 0.02, W.idle);
      add('head', Math.sin(t * 0.8) * 0.05, look * 0.6, Math.sin(t * 0.7) * 0.05, W.idle);
      add('tail0', 0, Math.sin(t * 1.5) * 0.25, 0, W.idle);
      add('tail1', 0, Math.sin(t * 1.5 - 0.7) * 0.3, 0, W.idle);
      add('tail2', 0, Math.sin(t * 1.5 - 1.4) * 0.3, Math.sin(t * 1.5 - 1.4) * 0.05, W.idle);
      add('tail3', 0, Math.sin(t * 1.5 - 2.1) * 0.35, -0.1 + Math.sin(t * 1.5 - 2.1) * 0.08, W.idle);
      // ear twitch every few seconds
      const tw = Math.max(0, Math.sin(t * 0.9) - 0.96) * 12;
      add('earL', tw * 0.3, 0, 0, W.idle);
    }
    if (W.wave > 0.001) {
      // happy: quick tail wag, head tilt, little bounce
      const hv = Math.sin(t * 5);
      add('head', hv * 0.12, 0.25, 0.08, W.wave);
      add('tail0', 0, Math.sin(t * 9) * 0.35, 0.05, W.wave);
      add('tail1', 0, Math.sin(t * 9 - 0.8) * 0.4, 0, W.wave);
      add('tail2', 0, Math.sin(t * 9 - 1.6) * 0.4, 0, W.wave);
      add('tail3', 0, Math.sin(t * 9 - 2.4) * 0.45, 0, W.wave);
      bodyY += Math.max(0, Math.sin(t * 5)) * 0.015 * W.wave;
    }
    if (W.run > 0.001) {
      // bounding gallop: hind pair, then front pair half a stride later, each pair slightly staggered
      const leg = (name, off, reachF, reachB, isFront) => {
        const a = Math.sin(ph + off * TAU);
        const swing = a > 0 ? a * reachF : a * reachB;
        add(name + '1', 0, 0, swing, W.run);
        // lower joint folds while the paw travels forward (recovery)
        const rec = Math.max(0, Math.cos(ph + off * TAU));
        add(name + '2', 0, 0, isFront ? -rec * 1.1 : rec * 0.9 - 0.1, W.run);
      };
      leg('hl', 0.0, 0.7, 0.45, false);
      leg('hr', 0.08, 0.7, 0.45, false);
      leg('fl', 0.5, 0.85, 0.55, true);
      leg('fr', 0.58, 0.85, 0.55, true);
      // spine flexes with the bound: arches when hind legs come under, stretches when front legs reach
      const flex = Math.sin(ph + 0.25 * TAU);
      add('spine', 0, 0, flex * 0.1, W.run);
      add('chest', 0, 0, flex * 0.08, W.run);
      add('hips', 0, 0, -flex * 0.06, W.run);
      // head stays steady (counter-rotates the body pitch)
      bodyPitch += Math.sin(ph) * 0.07 * W.run;
      add('head', 0, 0, -Math.sin(ph) * 0.07 - flex * 0.15 - 0.05, W.run);
      add('tail0', 0, Math.sin(ph) * 0.06, -0.12 + Math.sin(ph - 0.5) * 0.05, W.run);
      add('tail1', 0, Math.sin(ph - 1) * 0.08, -0.08 + Math.sin(ph - 1) * 0.07, W.run);
      add('tail2', 0, Math.sin(ph - 2) * 0.1, Math.sin(ph - 2) * 0.09, W.run);
      add('tail3', 0, Math.sin(ph - 3) * 0.1, Math.sin(ph - 3) * 0.12, W.run);
      bodyY += (Math.sin(ph * 2 - 0.6) * 0.5 + 0.5) * 0.045 * W.run;
    }
    if (W.air > 0.001) {
      const r = Math.max(-1, Math.min(1, this.vy / 6)); // +1 rising, -1 falling
      // rising: front legs tucked up, hind legs pushed back; falling: front legs reach down to land
      add('fl1', 0, 0, 0.55 + r * 0.35, W.air);
      add('fr1', 0, 0, 0.45 + r * 0.35, W.air);
      add('fl2', 0, 0, -0.5 - r * 0.6, W.air);
      add('fr2', 0, 0, -0.45 - r * 0.6, W.air);
      add('hl1', 0, 0, -0.45 - r * 0.25, W.air);
      add('hr1', 0, 0, -0.35 - r * 0.25, W.air);
      add('hl2', 0, 0, 0.35 + r * 0.25, W.air);
      add('hr2', 0, 0, 0.3 + r * 0.25, W.air);
      add('spine', 0, 0, -r * 0.08, W.air);
      add('head', 0, 0, -0.05 - r * 0.1, W.air);
      add('tail0', 0, 0, -0.06 - r * 0.1, W.air);
      add('tail1', 0, 0, -0.04 - r * 0.08, W.air);
      add('tail2', 0, 0, r * 0.06, W.air);
      bodyPitch += r * 0.18 * W.air;
    }
    if (W.hurt > 0.001) {
      const f = Math.sin(t * 24);
      ['fl', 'fr', 'hl', 'hr'].forEach((k, i) => add(k + '1', 0, 0, (i % 2 ? f : -f) * 0.5 + (k[0] === 'f' ? 0.5 : -0.5), W.hurt));
      add('head', f * 0.12, 0, 0.3, W.hurt);
      add('tail0', 0, f * 0.3, 0.1, W.hurt);
      add('tail1', 0, f * 0.3, 0.06, W.hurt);
    }

    // secondary motion from vertical acceleration
    const acc = (this.vy - this.lastVy) / Math.max(dt, 1e-4);
    this.lastVy = this.vy;
    this.ear.target = Math.max(-0.4, Math.min(0.4, -acc * 0.005));
    const e = this.ear.step(dt);
    add('earL', -e * 0.6, 0, -e * 0.3);
    add('earR', e * 0.6, 0, -e * 0.3);
    this.tailS.target = Math.max(-0.25, Math.min(0.25, -this.vy * 0.03));
    const ts = this.tailS.step(dt);
    add('tail2', 0, 0, ts * 0.5);
    add('tail3', 0, 0, ts * 0.8);

    const eu = new THREE.Euler();
    for (const n in this.b) {
      const v = P[n];
      if (v) this.b[n].quaternion.setFromEuler(eu.set(v[0], v[1], v[2], 'XYZ'));
      else this.b[n].quaternion.identity();
    }
    this.pivot.position.y = -this.belly + bodyY;
    this.pivot.rotation.z = bodyPitch;

    this.squash.target = 0;
    const q = Math.max(-0.3, Math.min(0.3, this.squash.step(dt) * 0.11));
    const sy = 1 + q, sx = 1 / Math.sqrt(sy);
    this.body.scale.set(sx, sy, sx);

    if (this.flipping) {
      this.flip = Math.min(1, this.flip + dt * 2.4);
      const k = this.flip;
      const eased = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.body.rotation.z = -eased * TAU; // nose over tail, forward
      if (k >= 1) { this.flipping = false; this.body.rotation.z = 0; }
    } else {
      this.body.rotation.z *= Math.max(0, 1 - dt * 18);
    }
  }
}
