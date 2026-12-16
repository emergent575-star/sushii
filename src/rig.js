import * as THREE from 'three';

const _q = new THREE.Quaternion();
const _qx = new THREE.Quaternion();
const _qy = new THREE.Quaternion();
const _qz = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

// Put every bone (below the Root bone) back into the bind pose, keeping the character where it stands.
export function bindPose(skinned) {
  const sk = skinned.skeleton;
  const W = sk.boneInverses.map((m) => m.clone().invert());
  sk.bones.forEach((b, i) => {
    const pi = sk.bones.indexOf(b.parent);
    if (pi < 0 || /^Root/.test(b.name)) return;
    const l = W[pi].clone().invert().multiply(W[i]);
    l.decompose(b.position, b.quaternion, b.scale);
  });
}

const baseName = (n) => n.replace(/_\d+$/, '');

// A rig lets us rotate bones about axes in character space (+x = character's left, +y up, +z forward),
// whatever the bone's own axis convention is.
export class Rig {
  constructor(root) {
    this.root = root;
    this.bones = {};
    root.updateMatrixWorld(true);
    const rootQ = root.getWorldQuaternion(new THREE.Quaternion()).invert();
    root.traverse((o) => {
      if (o.isBone) {
        const n = baseName(o.name);
        if (this.bones[n]) return;
        const wq = o.getWorldQuaternion(new THREE.Quaternion());
        const Wb = rootQ.clone().multiply(wq);
        this.bones[n] = { bone: o, bindQ: o.quaternion.clone(), bindP: o.position.clone(), Wb, WbInv: Wb.clone().invert() };
      }
    });
  }
  reset() {
    for (const k in this.bones) {
      const b = this.bones[k];
      b.bone.quaternion.copy(b.bindQ);
      b.bone.position.copy(b.bindP);
    }
  }
  // rotate bone by euler (applied z, then y, then x) in character space, relative to bind
  rot(name, x = 0, y = 0, z = 0) {
    const b = this.bones[name];
    if (!b) return;
    _qx.setFromAxisAngle(X, x); _qy.setFromAxisAngle(Y, y); _qz.setFromAxisAngle(Z, z);
    _q.copy(_qx).multiply(_qy).multiply(_qz);
    b.bone.quaternion.copy(b.bindQ).multiply(b.WbInv).multiply(_q).multiply(b.Wb);
  }
  lift(name, dy) {
    const b = this.bones[name];
    if (!b) return;
    b.bone.position.copy(b.bindP);
    // move in character space -> bone parent space
    const v = new THREE.Vector3(0, dy, 0);
    const parent = b.bone.parent;
    const pq = parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    const rq = this.root.getWorldQuaternion(new THREE.Quaternion());
    v.applyQuaternion(rq).applyQuaternion(pq);
    const ps = parent.getWorldScale(new THREE.Vector3());
    v.divide(ps);
    b.bone.position.add(v);
  }
}

// Procedural poses. t = time in seconds, k = phase.
export function applyPose(rig, pose, t, opts = {}) {
  rig.reset();
  const s = Math.sin;
  const armDownL = -1.2, armDownR = 1.2;
  switch (pose) {
    case 'walk': {
      const w = t * 9;
      const a = s(w) * 0.55;
      rig.rot('UpperLegL', -a, 0, 0);
      rig.rot('UpperLegR', a, 0, 0);
      rig.rot('LowerLegL', Math.max(0, s(w)) * 0.5, 0, 0);
      rig.rot('LowerLegR', Math.max(0, -s(w)) * 0.5, 0, 0);
      if (opts.carry) {
        rig.rot('UpperArmL', -1.25, 0, armDownL);
        rig.rot('UpperArmR', -1.25, 0, armDownR);
      } else {
        rig.rot('UpperArmL', a * 0.6, 0, armDownL);
        rig.rot('UpperArmR', -a * 0.6, 0, armDownR);
      }
      rig.rot('Torso', 0, s(w) * 0.12, 0);
      break;
    }
    case 'carry':
      rig.rot('UpperArmL', -1.25, 0, armDownL);
      rig.rot('UpperArmR', -1.25, 0, armDownR);
      rig.rot('Head', s(t * 2) * 0.05, 0, 0);
      break;
    case 'sit':
    case 'eat':
    case 'sitHappy':
    case 'sitAngry': {
      rig.rot('UpperLegL', -1.45, 0, 0.08);
      rig.rot('UpperLegR', -1.45, 0, -0.08);
      rig.rot('LowerLegL', 1.25 + s(t * 3) * 0.12, 0, 0);
      rig.rot('LowerLegR', 1.25 + s(t * 3 + 1.5) * 0.12, 0, 0);
      if (pose === 'eat') {
        const c = (s(t * 7) + 1) * 0.5;
        rig.rot('UpperArmR', -1.0 - c * 0.7, 0, armDownR);
        rig.rot('LowerArmR', -0.6 - c * 0.9, 0, 0);
        rig.rot('UpperArmL', -0.9, 0, armDownL);
        rig.rot('Head', 0.18 + c * 0.1, 0, 0);
      } else if (pose === 'sitHappy') {
        const c = s(t * 10);
        rig.rot('UpperArmL', 0, 0, 0.9 + c * 0.3);
        rig.rot('UpperArmR', 0, 0, -0.9 - c * 0.3);
        rig.rot('Head', 0, 0, c * 0.12);
      } else if (pose === 'sitAngry') {
        rig.rot('UpperArmL', -0.4, 0, armDownL + 0.25);
        rig.rot('UpperArmR', -0.4, 0, armDownR - 0.25);
        rig.rot('Head', -0.1, s(t * 16) * 0.35, 0);
      } else {
        rig.rot('UpperArmL', -0.8, 0, armDownL);
        rig.rot('UpperArmR', -0.8, 0, armDownR);
        rig.rot('Head', 0, s(t * 0.8 + (opts.seed || 0)) * 0.3, 0);
      }
      break;
    }
    case 'chop': {
      const c = Math.abs(s(t * 9));
      rig.rot('UpperArmR', -0.7 - c * 0.9, 0, armDownR);
      rig.rot('LowerArmR', -0.5 - c * 0.4, 0, 0);
      rig.rot('UpperArmL', -1.0, 0, armDownL);
      rig.rot('LowerArmL', -0.5, 0, 0);
      rig.rot('Head', 0.35, 0, 0);
      rig.rot('Torso', 0.1, 0, 0);
      break;
    }
    case 'stir': {
      const c = t * 5;
      rig.rot('UpperArmR', -1.0 + s(c) * 0.25, s(c + 1.6) * 0.3, armDownR);
      rig.rot('LowerArmR', -0.7, 0, 0);
      rig.rot('UpperArmL', -0.6, 0, armDownL);
      rig.rot('Head', 0.3, 0, 0);
      break;
    }
    case 'wave': {
      const c = s(t * 8);
      rig.rot('UpperArmR', 0, 0, -1.2 + c * 0.25);
      rig.rot('LowerArmR', 0, 0, -0.4);
      rig.rot('UpperArmL', 0, 0, armDownL);
      rig.rot('Head', 0, 0, c * 0.08);
      break;
    }
    case 'angry': {
      rig.rot('UpperArmL', -0.4, 0, armDownL + 0.3);
      rig.rot('UpperArmR', -0.4, 0, armDownR - 0.3);
      rig.rot('Head', -0.1, s(t * 16) * 0.35, 0);
      break;
    }
    case 'happy': {
      const c = s(t * 10);
      rig.rot('UpperArmL', 0, 0, 1.0 + c * 0.3);
      rig.rot('UpperArmR', 0, 0, -1.0 - c * 0.3);
      break;
    }
    case 'idle':
    default: {
      const br = s(t * 2 + (opts.seed || 0));
      rig.rot('UpperArmL', 0, 0, armDownL + br * 0.04);
      rig.rot('UpperArmR', 0, 0, armDownR - br * 0.04);
      rig.rot('Torso', br * 0.03, 0, 0);
      rig.rot('Head', 0, s(t * 0.7 + (opts.seed || 0)) * 0.25, 0);
      break;
    }
  }
}
