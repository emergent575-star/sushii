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
  for (const k of ['fl', 'fr', 'hl', 'hr']) {
    const a = J[k + '2'], b = J[k + 'P'];
    bones[k + '2'].userData.toe = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    bones[k + '1'].userData.home = new THREE.Vector3(b[0], b[1] + OFF_Y, b[2]);
  }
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
   Animator. Every leg is a two-bone chain solved with IK, so paws stay
   planted on the ground while the body bobs and rocks, and the gallop
   paws trace real arcs (stance on the ground, lift, reach) without sliding.
   On top of that, weighted pose layers (smoothed so nothing pops) and
   springs for squash/stretch, ears and tail.
   Rotations are about z (pitch, since +x is forward), y (yaw) and x (roll).
   ------------------------------------------------------------------ */
const TAU = Math.PI * 2;
const LEGS = ['hl', 'hr', 'fl', 'fr'];
// gallop timing: phase each paw touches down, fraction of the stride it stays down
const GAIT = { hl: 0.0, hr: 0.09, fl: 0.47, fr: 0.56 };
const DUTY = 0.36;
const STRIDE = 1.05; // world units per stride, so stance paws do not slide
class Spring {
  constructor(k, d) { this.k = k; this.d = d; this.x = 0; this.v = 0; this.target = 0; }
  step(dt) { this.v += (this.k * (this.target - this.x) - this.d * this.v) * dt; this.x += this.v * dt; return this.x; }
}
const smooth = (t) => t * t * (3 - 2 * t);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const _w = new THREE.Vector3(), _t = new THREE.Vector3(), _e = new THREE.Euler();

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
    this.belly = 0.3; // squash and flips turn around the middle of the body
    this.body.position.y = this.belly;
    this.pivot.position.y = -this.belly;
    this.phase = 0;
    this.t = 0;
    this.w = { idle: 1, run: 0, air: 0, hurt: 0, wave: 0 };
    this.target = { ...this.w };
    this.squash = new Spring(300, 16);
    this.ear = new Spring(160, 9);
    this.tailS = new Spring(60, 6);
    this.headS = new Spring(120, 10);
    this.flip = 0;
    this.flipping = false;
    this.tuck = 0;
    this.vy = 0;
    this.lastVy = 0;
    this.speed = 0;
    this.blinkT = 0;
    // leg lengths for IK
    this.leg = {};
    for (const k of LEGS) {
      const b1 = this.b[k + '1'], b2 = this.b[k + '2'];
      const u0 = b2.position.clone(), l0 = b2.userData.toe.clone();
      this.leg[k] = { b1, b2, u0, l0, a: Math.hypot(u0.x, u0.y), c: Math.hypot(l0.x, l0.y), home: b1.userData.home, a0: Math.atan2(u0.y, u0.x), l0a: Math.atan2(l0.y, l0.x), bend: -1 };
    }
  }
  setState(s) { for (const k in this.target) this.target[k] = 0; this.target[s] = 1; this.state = s; }
  takeoff(double) {
    this.squash.v += double ? 3 : 7;
    this.headS.v -= 2;
    if (double) { this.flipping = true; this.flip = 0; }
  }
  land(impact) {
    this.squash.v -= Math.min(9, 3 + impact * 0.55);
    this.ear.v -= impact * 0.9;
    this.headS.v += impact * 0.5;
    this.flipping = false;
    this.body.rotation.z = 0;
  }

  // paw target in root space for the gallop
  gallopPaw(k, out) {
    const L = this.leg[k];
    const p = (this.phase - GAIT[k] + 1) % 1;
    const front = k[0] === 'f';
    const r = 0.17; // half the stance sweep
    if (p < DUTY) {
      const s = p / DUTY; // planted, sweeping back under the body
      out.set(L.home.x + r - 2 * r * s, 0, L.home.z);
    } else {
      const s = (p - DUTY) / (1 - DUTY); // lifted, swinging forward
      const e = smooth(s);
      const lift = Math.sin(Math.PI * Math.pow(s, front ? 0.8 : 1.15)) * (front ? 0.13 : 0.16);
      out.set(L.home.x - r + 2 * r * e + Math.sin(Math.PI * e) * (front ? 0.06 : -0.02), lift, L.home.z);
    }
    return out;
  }

  // two-bone IK in the parent bone's xy plane; returns [upper, lower] z angles
  solve(k, rootTarget) {
    const L = this.leg[k];
    _w.copy(rootTarget);
    this.root.localToWorld(_w);
    L.b1.parent.worldToLocal(_w);
    const dx = _w.x - L.b1.position.x, dy = _w.y - L.b1.position.y;
    let d = Math.hypot(dx, dy);
    const { a, c } = L;
    d = clamp(d, Math.abs(a - c) + 1e-3, (a + c) * 0.999);
    const base = Math.atan2(dy, dx);
    const cosA = clamp((a * a + d * d - c * c) / (2 * a * d), -1, 1);
    const up = base + L.bend * Math.acos(cosA);
    const th1 = up - L.a0;
    // lower bone: from the moved knee to the target
    const kx = Math.cos(up) * a, ky = Math.sin(up) * a;
    const low = Math.atan2(dy - ky, dx - kx);
    const th2 = low - L.l0a - th1;
    return [th1, th2];
  }

  update(dt) {
    this.t += dt;
    const W = this.w;
    for (const k in W) W[k] += (this.target[k] - W[k]) * Math.min(1, dt * 10);
    const freq = Math.max(1.4, this.speed / STRIDE);
    this.phase = (this.phase + dt * freq) % 1;
    const ph = this.phase * TAU;
    const P = {};
    const add = (n, x = 0, y = 0, z = 0, w = 1) => { const e = P[n] || (P[n] = [0, 0, 0]); e[0] += x * w; e[1] += y * w; e[2] += z * w; };
    let bodyY = 0, bodyPitch = 0;
    const t = this.t;
    const fk = {}; // extra leg angles on top of IK, per bone: [z]
    const addLeg = (n, z, w = 1) => { fk[n] = (fk[n] || 0) + z * w; };
    let waveLeg = 0; // how much the front left paw is lifted for a wave

    if (W.idle > 0.001) {
      const br = Math.sin(t * 2.2);
      const look = Math.sin(t * 0.45) * 0.45 + Math.sin(t * 1.27) * 0.1;
      bodyY += (br * 0.006 - 0.008) * W.idle;
      add('spine', 0, 0, br * 0.012, W.idle);
      add('chest', 0, 0, -br * 0.018, W.idle);
      add('head', Math.sin(t * 0.8) * 0.06, look * 0.55, Math.sin(t * 0.63) * 0.05 + 0.03, W.idle);
      const sw = t * 1.4;
      add('tail0', 0, Math.sin(sw) * 0.2, 0.05, W.idle);
      add('tail1', 0, Math.sin(sw - 0.7) * 0.22, Math.sin(sw - 0.7) * 0.03, W.idle);
      add('tail2', 0, Math.sin(sw - 1.4) * 0.24, -0.05 + Math.sin(sw - 1.4) * 0.05, W.idle);
      add('tail3', 0, Math.sin(sw - 2.1) * 0.28, -0.16 + Math.sin(sw - 2.1) * 0.07, W.idle);
      // ear flicks now and then
      const twL = Math.max(0, Math.sin(t * 0.9) - 0.95) * 14;
      const twR = Math.max(0, Math.sin(t * 0.7 + 2) - 0.95) * 14;
      add('earL', twL * 0.25, 0, twL * 0.1, W.idle);
      add('earR', -twR * 0.25, 0, twR * 0.1, W.idle);
    }
    if (W.wave > 0.001) {
      // happy: lifts a front paw and waves it, head tilted, tail wagging fast
      const hv = Math.sin(t * 7);
      waveLeg = W.wave;
      addLeg('fl1', 1.05 + hv * 0.18, W.wave);
      addLeg('fl2', -0.9 + Math.sin(t * 7 - 0.8) * 0.45, W.wave);
      add('hips', 0, 0, -0.05, W.wave);
      bodyPitch += 0.06 * W.wave;
      bodyY += (0.01 + Math.abs(Math.sin(t * 3.5)) * 0.012) * W.wave;
      add('head', 0.22 + hv * 0.04, 0.3, 0.06, W.wave);
      add('earL', 0.1, 0, -0.1, W.wave);
      add('earR', -0.1, 0, -0.1, W.wave);
      add('tail0', 0, Math.sin(t * 10) * 0.3, 0.04, W.wave);
      add('tail1', 0, Math.sin(t * 10 - 0.8) * 0.34, 0, W.wave);
      add('tail2', 0, Math.sin(t * 10 - 1.6) * 0.36, -0.04, W.wave);
      add('tail3', 0, Math.sin(t * 10 - 2.4) * 0.4, -0.12, W.wave);
    }
    if (W.run > 0.001) {
      // body rides low and dips twice per stride, as each pair of legs takes the weight
      const dips = 0.5 - 0.5 * Math.cos(TAU * 2 * (this.phase - (DUTY / 2)));
      bodyY += (-0.035 + dips * 0.05) * W.run;
      // rocking: nose dips as the front paws land, rises as the hind legs push
      const rock = Math.sin(ph - TAU * 0.55);
      bodyPitch += rock * 0.07 * W.run;
      // spine gathers (arches) as the hind legs come under, stretches as the front reach
      const f = Math.cos(ph - TAU * 0.1) * 0.13;
      add('hips', 0, 0, f * 0.7, W.run);
      add('spine', 0, 0, -f * 0.6, W.run);
      add('chest', 0, 0, -f * 0.5, W.run);
      // head stays level and looks ahead
      add('head', 0, Math.sin(ph) * 0.03, -(rock * 0.07) + f * 0.35 - 0.06, W.run);
      add('earL', 0, 0, 0.22, W.run);
      add('earR', 0, 0, 0.22, W.run);
      // tail counters the body rock so it stays up, with a lagging wave down its length
      add('tail0', 0, Math.sin(ph) * 0.05, -rock * 0.07 + Math.sin(ph - 0.6) * 0.03, W.run);
      add('tail1', 0, Math.sin(ph - 0.9) * 0.07, Math.sin(ph - 1.2) * 0.06, W.run);
      add('tail2', 0, Math.sin(ph - 1.8) * 0.09, -0.04 + Math.sin(ph - 1.8) * 0.08, W.run);
      add('tail3', 0, Math.sin(ph - 2.7) * 0.1, -0.14 + Math.sin(ph - 2.7) * 0.1, W.run);
    }
    if (W.air > 0.001) {
      const r = clamp(this.vy / 7, -1, 1); // +1 rising, -1 falling
      const rise = Math.max(0, r), fall = Math.max(0, -r);
      // rising: front paws tucked to the chest, hind legs stretched back from the push
      // falling: front paws reach down for the landing, hind legs come forward under
      addLeg('fl1', 0.95 * rise + 0.4 * fall + 0.3, W.air);
      addLeg('fr1', 0.85 * rise + 0.3 * fall + 0.3, W.air);
      addLeg('fl2', -1.3 * rise - 0.15 * fall - 0.4, W.air);
      addLeg('fr2', -1.2 * rise - 0.1 * fall - 0.4, W.air);
      addLeg('hl1', -0.75 * rise + 0.45 * fall - 0.1, W.air);
      addLeg('hr1', -0.65 * rise + 0.4 * fall - 0.1, W.air);
      addLeg('hl2', 0.35 * rise - 0.5 * fall, W.air);
      addLeg('hr2', 0.3 * rise - 0.45 * fall, W.air);
      add('hips', 0, 0, -0.08 * rise + 0.06 * fall, W.air);
      add('spine', 0, 0, 0.05 * rise - 0.05 * fall, W.air);
      add('head', 0, 0, -0.12 * rise + 0.08 * fall, W.air);
      add('earL', 0, 0, 0.3 * rise, W.air);
      add('earR', 0, 0, 0.3 * rise, W.air);
      add('tail0', 0, 0, -0.14 * r, W.air);
      add('tail1', 0, 0, 0.04 * rise, W.air);
      add('tail2', 0, 0, -0.06 * rise, W.air);
      bodyPitch += (r * 0.22) * W.air;
    }
    // during a flip the cat curls into a ball
    this.tuck += ((this.flipping ? 1 : 0) - this.tuck) * Math.min(1, dt * 14);
    if (this.tuck > 0.001) {
      const k = this.tuck;
      addLeg('fl1', 0.6, k); addLeg('fr1', 0.6, k);
      addLeg('fl2', -0.9, k); addLeg('fr2', -0.9, k);
      addLeg('hl1', 0.8, k); addLeg('hr1', 0.8, k);
      addLeg('hl2', -0.6, k); addLeg('hr2', -0.6, k);
      add('hips', 0, 0, 0.12, k);
      add('chest', 0, 0, -0.1, k);
      add('head', 0, 0, -0.22, k);
      add('tail0', 0, 0, -0.12, k);
      add('tail1', 0, 0, -0.14, k);
      add('tail2', 0, 0, -0.16, k);
    }
    if (W.hurt > 0.001) {
      // knocked back: nose up, paws splayed, ears flat, tail puffed up and shaking
      const f = Math.sin(t * 22);
      addLeg('fl1', 0.9 + f * 0.25, W.hurt); addLeg('fr1', 0.7 - f * 0.25, W.hurt);
      addLeg('fl2', -0.3, W.hurt); addLeg('fr2', -0.4, W.hurt);
      addLeg('hl1', 0.55 - f * 0.2, W.hurt); addLeg('hr1', 0.4 + f * 0.2, W.hurt);
      addLeg('hl2', -0.4, W.hurt); addLeg('hr2', -0.3, W.hurt);
      add('head', f * 0.08, 0, 0.18, W.hurt);
      add('earL', -0.5, 0, 0.5, W.hurt);
      add('earR', 0.5, 0, 0.5, W.hurt);
      add('tail0', 0, f * 0.15, 0.08, W.hurt);
      add('tail1', 0, f * 0.15, 0.04, W.hurt);
      bodyPitch += 0.35 * W.hurt;
    }

    // secondary motion from vertical acceleration
    const acc = (this.vy - this.lastVy) / Math.max(dt, 1e-4);
    this.lastVy = this.vy;
    this.ear.target = clamp(-acc * 0.004, -0.35, 0.35);
    const e = this.ear.step(dt);
    add('earL', -e * 0.5, 0, -e * 0.4);
    add('earR', e * 0.5, 0, -e * 0.4);
    this.tailS.target = clamp(-this.vy * 0.025, -0.2, 0.2);
    const ts = this.tailS.step(dt);
    add('tail1', 0, 0, ts * 0.4);
    add('tail2', 0, 0, ts * 0.6);
    add('tail3', 0, 0, ts * 0.8);
    this.headS.target = 0;
    add('head', 0, 0, clamp(this.headS.step(dt), -0.3, 0.3) * 0.25);

    // body transforms first, so IK sees where the shoulders and hips really are
    for (const n in this.b) {
      const v = P[n];
      if (v) this.b[n].quaternion.setFromEuler(_e.set(v[0], v[1], v[2], 'XYZ'));
      else this.b[n].quaternion.identity();
    }
    this.pivot.position.y = -this.belly + bodyY;
    this.pivot.rotation.z = bodyPitch;
    this.squash.target = 0;
    const q = clamp(this.squash.step(dt) * 0.1, -0.22, 0.22);
    const sy = 1 + q, sx = 1 / Math.sqrt(sy);
    this.body.scale.set(sx, sy, sx);
    if (this.flipping) {
      this.flip = Math.min(1, this.flip + dt * 2.3);
      const k = this.flip;
      const eased = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.body.rotation.z = -eased * TAU; // nose over tail, forward
      if (k >= 1) { this.flipping = false; this.body.rotation.z = 0; }
    } else {
      this.body.rotation.z *= Math.max(0, 1 - dt * 18);
    }
    this.root.updateMatrixWorld(true);

    // legs: IK keeps paws on the ground (gallop arcs when running), FK layers on top
    const grounded = clamp(1 - W.air - W.hurt - this.tuck, 0, 1);
    for (const k of LEGS) {
      const L = this.leg[k];
      let th1 = 0, th2 = 0;
      let ikW = grounded;
      if (k === 'fl') ikW *= 1 - waveLeg;
      if (ikW > 0.001) {
        _t.set(L.home.x, 0, L.home.z);
        if (W.run > 0.001) {
          const g = this.gallopPaw(k, new THREE.Vector3());
          const rw = W.run / Math.max(1e-3, W.run + W.idle + W.wave);
          _t.lerp(g, rw);
        }
        [th1, th2] = this.solve(k, _t);
        th1 *= ikW; th2 *= ikW;
      }
      L.b1.quaternion.setFromEuler(_e.set(0, 0, th1 + (fk[k + '1'] || 0)));
      L.b2.quaternion.setFromEuler(_e.set(0, 0, th2 + (fk[k + '2'] || 0)));
    }
  }
}
