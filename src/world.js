import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const PAL = {
  sky: '#ffe4ec',
  hillFar: '#ffcadb',
  hillNear: '#ffb0c9',
  cloud: '#ffffff',
  leaf: '#7fd8be',
  leaf2: '#5cc7a6',
  trunk: '#c98b6b',
  topA: '#fff1d0',
  topB: '#ffe2a8',
  dirt: '#f59ab4',
  dirtDark: '#e07a9a',
  crate: '#ffc94d',
  crateEdge: '#e8a92a',
  spike: '#ff6b7f',
  ball: '#6ec6ff',
  ball2: '#ffffff',
  bee: '#ffd23f',
  ink: '#2a1f2d',
  coin: '#ffd23f',
  flag: '#ff7aa8',
};

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...extra });
const M = {
  crate: std(PAL.crate),
  crateEdge: std(PAL.crateEdge),
  spike: std(PAL.spike),
  ball: std(PAL.ball),
  ball2: std(PAL.ball2),
  bee: std(PAL.bee),
  ink: std(PAL.ink),
  wing: new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, roughness: 0.4 }),
  coin: std(PAL.coin, { emissive: '#ffb000', emissiveIntensity: 0.25, roughness: 0.35 }),
  dirt: std(PAL.dirt),
  dirtDark: std(PAL.dirtDark),
  hillFar: std(PAL.hillFar),
  hillNear: std(PAL.hillNear),
  cloud: std(PAL.cloud, { roughness: 1 }),
  leaf: std(PAL.leaf),
  leaf2: std(PAL.leaf2),
  trunk: std(PAL.trunk),
  flag: std(PAL.flag),
  white: std('#ffffff'),
  plat: std('#b9a6ff'),
};

const checker = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = PAL.topA; g.fillRect(0, 0, 64, 64);
  g.fillStyle = PAL.topB; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const flagTex = (() => {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 32;
  const g = c.getContext('2d');
  for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? PAL.ink : '#ffffff'; g.fillRect(x * 8, y * 8, 8, 8); }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const G = {
  crate: new RoundedBoxGeometry(1, 1, 1, 3, 0.08),
  coin: new RoundedBoxGeometry(0.34, 0.34, 0.12, 2, 0.05),
  cone: new THREE.ConeGeometry(0.2, 0.46, 12),
  ball: new THREE.SphereGeometry(0.38, 20, 14),
  sphere: new THREE.SphereGeometry(1, 16, 12),
  post: new RoundedBoxGeometry(0.14, 1, 0.14, 2, 0.04),
  bar: new RoundedBoxGeometry(1, 0.14, 0.14, 2, 0.05),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
};

// deterministic random per level
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const levelLength = (n) => 110 + n * 30;
export const levelSpeed = (n) => Math.min(7.6, 4.6 + n * 0.28);

export const OBSTACLE_INFO = [
  { id: 'crate', name: 'Crates', from: 1 },
  { id: 'hurdle', name: 'Hurdles', from: 1 },
  { id: 'gap', name: 'Gaps', from: 2 },
  { id: 'stack', name: 'Crate towers', from: 2 },
  { id: 'spikes', name: 'Spikes', from: 3 },
  { id: 'ball', name: 'Rolling balls', from: 3 },
  { id: 'platform', name: 'Floating blocks', from: 4 },
  { id: 'bee', name: 'Buzzy bees', from: 5 },
];

export class Level {
  constructor(n, scene) {
    this.n = n;
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.ground = []; // [x0, x1]
    this.solids = []; // {x0, x1, top, bottom}  you can stand on these, bumping a side hurts
    this.hazards = []; // {x, y, hw, hh, obj, update?}
    this.coins = [];
    this.movers = [];
    this.length = levelLength(n);
    this.speed = levelSpeed(n);
    this.build();
  }
  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { if (o.geometry && o.userData.own) o.geometry.dispose(); });
  }
  addCoin(x, y) {
    const m = new THREE.Mesh(G.coin, M.coin);
    m.position.set(x, y, 0);
    this.group.add(m);
    this.coins.push({ x, y, obj: m, taken: false, t: Math.random() * 6 });
  }
  arc(x0, x1, base, h, n) {
    for (let i = 0; i < n; i++) {
      const k = n === 1 ? 0.5 : i / (n - 1);
      this.addCoin(x0 + (x1 - x0) * k, base + Math.sin(k * Math.PI) * h);
    }
  }
  crate(x, y, w = 0.62, h = 0.62) {
    const m = new THREE.Mesh(G.crate, M.crate);
    m.scale.set(w, h, 0.9);
    m.position.set(x, y + h / 2, 0);
    this.group.add(m);
    // a darker inset face so it reads as a box
    const f = new THREE.Mesh(G.crate, M.crateEdge);
    f.scale.set(w * 0.62, h * 0.62, 0.05);
    f.position.set(x, y + h / 2, 0.45);
    this.group.add(f);
    this.solids.push({ x0: x - w / 2, x1: x + w / 2, top: y + h, bottom: y });
  }
  build() {
    const R = rng(1000 + this.n * 7919);
    const n = this.n;
    const L = this.length;
    const types = OBSTACLE_INFO.filter((o) => o.from <= n).map((o) => o.id);
    const gapMin = 1.3, gapMax = Math.min(2.5, 1.6 + n * 0.12);
    let x = 9; // safe runway
    let groundStart = -12;
    const closeGround = (x1) => { this.ground.push([groundStart, x1]); };
    let last = '';
    while (x < L - 10) {
      let t = types[Math.floor(R() * types.length)];
      if (t === last && R() < 0.6) t = types[Math.floor(R() * types.length)];
      last = t;
      const spacing = Math.max(3.2, 6.2 - n * 0.22) + R() * 2.4;
      switch (t) {
        case 'crate': {
          const w = 0.6 + R() * 0.25;
          this.crate(x, 0, w, 0.55 + R() * 0.1);
          this.arc(x - 1.1, x + 1.1, 1.0, 0.8, 5);
          x += w + spacing;
          break;
        }
        case 'stack': {
          this.crate(x, 0, 0.7, 0.55);
          this.crate(x, 0.55, 0.7, 0.55);
          this.addCoin(x, 1.5);
          this.addCoin(x + 0.5, 1.5);
          x += 0.7 + spacing;
          break;
        }
        case 'hurdle': {
          const h = 0.6;
          const g = new THREE.Group();
          [-0.32, 0.32].forEach((z) => {
            const p = new THREE.Mesh(G.post, M.white);
            p.scale.y = h;
            p.position.set(0, h / 2, z);
            g.add(p);
          });
          for (let i = 0; i < 2; i++) {
            const b = new THREE.Mesh(G.bar, i ? M.white : M.flag);
            b.scale.x = 0.8;
            b.rotation.y = Math.PI / 2;
            b.position.set(0, h - 0.06 - i * 0.24, 0);
            g.add(b);
          }
          g.position.x = x;
          this.group.add(g);
          this.hazards.push({ x, y: h / 2, hw: 0.09, hh: h / 2, kind: 'hurdle' });
          this.arc(x - 1.1, x + 1.1, 0.95, 0.75, 5);
          x += spacing;
          break;
        }
        case 'gap': {
          const w = gapMin + R() * (gapMax - gapMin);
          closeGround(x);
          groundStart = x + w;
          this.arc(x - 0.4, x + w + 0.4, 0.8, 0.9, 5);
          x += w + spacing;
          break;
        }
        case 'spikes': {
          const count = 2 + Math.floor(R() * Math.min(4, 1 + n * 0.5));
          const w = count * 0.4;
          for (let i = 0; i < count; i++) {
            const c = new THREE.Mesh(G.cone, M.spike);
            c.position.set(x + i * 0.4 + 0.2, 0.23, 0);
            this.group.add(c);
          }
          this.hazards.push({ x: x + w / 2, y: 0.18, hw: w / 2 - 0.05, hh: 0.18, kind: 'spikes' });
          this.arc(x - 0.9, x + w + 0.9, 1.0, 0.8, Math.max(4, count + 2));
          x += w + spacing;
          break;
        }
        case 'ball': {
          const g = new THREE.Group();
          const b = new THREE.Mesh(G.ball, M.ball);
          g.add(b);
          const band = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.06, 8, 24), M.ball2);
          band.userData.own = true;
          g.add(band);
          const startX = x + 6;
          g.position.set(startX, 0.38, 0);
          this.group.add(g);
          const hz = { x: startX, y: 0.38, hw: 0.3, hh: 0.3, kind: 'ball' };
          this.hazards.push(hz);
          this.movers.push({ type: 'ball', obj: g, hz, x: startX, active: false, speed: 2.4 + R() * 0.8 });
          x += spacing + 1.5;
          break;
        }
        case 'platform': {
          const w = 2.6 + R() * 0.8;
          closeGround(x);
          const pw = 1.5;
          const px = x + w / 2;
          const top = 0.75;
          const p = new THREE.Mesh(G.crate, M.plat);
          p.scale.set(pw, 0.3, 0.9);
          p.position.set(px, top - 0.15, 0);
          this.group.add(p);
          this.solids.push({ x0: px - pw / 2, x1: px + pw / 2, top, bottom: top - 0.3 });
          groundStart = x + w;
          this.arc(px - 0.5, px + 0.5, top + 0.45, 0.25, 3);
          x += w + spacing;
          break;
        }
        case 'bee': {
          const g = this.makeBee();
          const baseY = 1.38;
          g.position.set(x, baseY, 0);
          this.group.add(g);
          const hz = { x, y: baseY, hw: 0.22, hh: 0.2, kind: 'bee' };
          this.hazards.push(hz);
          this.movers.push({ type: 'bee', obj: g, hz, baseY, phase: R() * 6 });
          this.arc(x - 1.0, x + 1.0, 0.35, 0.05, 4);
          x += spacing + 0.5;
          break;
        }
      }
      // breathing room: a few loose coins now and then
      if (R() < 0.25) { for (let i = 0; i < 3; i++) this.addCoin(x - spacing * 0.6 + i * 0.45, 0.45); }
    }
    closeGround(L + 30);
    this.finishX = L;
    this.buildGround();
    this.buildFinish();
    this.buildScenery(R);
    this.totalCoins = this.coins.length;
  }
  buildGround() {
    for (const [x0, x1] of this.ground) {
      const w = x1 - x0;
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, 8, 2.4, 2, 0.12), M.dirt);
      body.userData.own = true;
      body.position.set((x0 + x1) / 2, -4 - 0.12, 0);
      this.group.add(body);
      // a darker band under the top for depth
      const band = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, 0.18, 2.42), M.dirtDark);
      band.userData.own = true;
      band.position.set((x0 + x1) / 2, -0.42, 0);
      this.group.add(band);
      const topGeo = new THREE.PlaneGeometry(w, 2.4);
      topGeo.userData = {};
      const uv = topGeo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 1.25, uv.getY(i) * 2.4 * 1.25);
      const top = new THREE.Mesh(topGeo, new THREE.MeshStandardMaterial({ map: checker, roughness: 0.9 }));
      top.userData.own = true;
      top.rotation.x = -Math.PI / 2;
      top.position.set((x0 + x1) / 2, 0.001, 0);
      this.group.add(top);
      // little dots in the dirt
      for (let d = x0 + 0.6; d < x1 - 0.4; d += 1.3) {
        const s = new THREE.Mesh(G.sphere, M.dirtDark);
        s.scale.set(0.07, 0.07, 0.02);
        s.position.set(d + ((d * 7.3) % 0.5), -0.9 - ((d * 3.1) % 1.2), 1.2);
        this.group.add(s);
      }
    }
  }
  buildFinish() {
    const x = this.finishX;
    const g = new THREE.Group();
    [-0.9, 0.9].forEach((z) => {
      const p = new THREE.Mesh(G.post, M.white);
      p.scale.set(1.3, 2.4, 1.3);
      p.position.set(0, 1.2, z);
      g.add(p);
    });
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.55), new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.9 }));
    banner.userData.own = true;
    banner.rotation.y = Math.PI / 2;
    banner.position.set(0, 2.15, 0);
    g.add(banner);
    // flip the banner to face the camera
    banner.rotation.y = 0;
    banner.position.z = 0.95;
    banner.scale.x = 0.9;
    g.position.x = x;
    this.group.add(g);
    this.finish = g;
  }
  makeBee() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(G.sphere, M.bee);
    body.scale.set(0.24, 0.19, 0.19);
    g.add(body);
    for (let i = 0; i < 2; i++) {
      const s = new THREE.Mesh(G.cyl, M.ink);
      s.scale.set(0.193, 0.045, 0.193);
      s.rotation.z = Math.PI / 2;
      s.position.x = -0.04 + i * 0.11;
      g.add(s);
    }
    const eye = new THREE.Mesh(G.sphere, M.ink);
    eye.scale.setScalar(0.035);
    eye.position.set(-0.19, 0.05, 0.1);
    g.add(eye);
    const wings = [];
    [-1, 1].forEach((sd) => {
      const w = new THREE.Mesh(G.sphere, M.wing);
      w.scale.set(0.12, 0.03, 0.08);
      w.position.set(0.02, 0.19, 0.06 * sd);
      g.add(w);
      wings.push(w);
    });
    g.userData.wings = wings;
    return g;
  }
  buildScenery(R) {
    const L = this.length + 40;
    // far hills
    for (let x = -20; x < L; x += 7 + R() * 6) {
      const h = new THREE.Mesh(G.sphere, M.hillFar);
      const s = 5 + R() * 5;
      h.scale.set(s, s * 0.7, 2);
      h.position.set(x, -1.5, -30);
      this.group.add(h);
    }
    for (let x = -14; x < L; x += 5 + R() * 5) {
      const h = new THREE.Mesh(G.sphere, M.hillNear);
      const s = 2.6 + R() * 2.5;
      h.scale.set(s, s * 0.75, 2);
      h.position.set(x, -1.2, -16);
      this.group.add(h);
    }
    // lollipop trees
    for (let x = -10; x < L; x += 3 + R() * 5) {
      const t = new THREE.Group();
      const hgt = 1.2 + R() * 1.0;
      const tr = new THREE.Mesh(G.cyl, M.trunk);
      tr.scale.set(0.09, hgt, 0.09);
      tr.position.y = hgt / 2;
      t.add(tr);
      const crown = new THREE.Mesh(G.sphere, R() < 0.5 ? M.leaf : M.leaf2);
      const cs = 0.55 + R() * 0.35;
      crown.scale.setScalar(cs);
      crown.position.y = hgt + cs * 0.6;
      t.add(crown);
      t.position.set(x, 0, -5 - R() * 4);
      this.group.add(t);
    }
    // clouds
    for (let x = -10; x < L; x += 8 + R() * 10) {
      const c = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const p = new THREE.Mesh(G.sphere, M.cloud);
        const s = 0.7 + R() * 0.5 - Math.abs(i - 1) * 0.2;
        p.scale.set(s * 1.3, s, s);
        p.position.set((i - 1) * 0.9, (i === 1 ? 0.25 : 0), 0);
        c.add(p);
      }
      c.position.set(x, 5 + R() * 4, -22 - R() * 6);
      c.userData.drift = 0.2 + R() * 0.3;
      this.group.add(c);
    }
  }
  groundAt(x, hw = 0.2) {
    // true if any ground segment supports a body spanning [x-hw, x+hw]
    for (const [a, b] of this.ground) if (x + hw > a && x - hw < b) return true;
    return false;
  }
  update(dt, t, catX) {
    for (const c of this.coins) {
      if (c.taken) continue;
      c.t += dt;
      c.obj.rotation.y = c.t * 2.6;
      c.obj.position.y = c.y + Math.sin(c.t * 3) * 0.04;
    }
    for (const m of this.movers) {
      if (m.type === 'ball') {
        if (!m.active && m.x - catX < 8.5) m.active = true;
        if (m.active) {
          m.x -= m.speed * dt;
          m.obj.position.x = m.x;
          m.obj.rotation.z += (m.speed * dt) / 0.38;
          m.hz.x = m.x;
          // fall into gaps
          if (!this.groundAt(m.x, 0.05)) { m.obj.position.y -= dt * 6; m.hz.y = m.obj.position.y; }
        }
      } else if (m.type === 'bee') {
        const y = m.baseY + Math.sin(t * 2.4 + m.phase) * 0.45;
        m.obj.position.y = y;
        m.hz.y = y;
        m.obj.rotation.z = Math.sin(t * 2.4 + m.phase + 1.5) * 0.15;
        const f = Math.sin(t * 60) * 0.6;
        m.obj.userData.wings.forEach((w, i) => { w.rotation.x = (i ? 1 : -1) * f; });
      }
    }
  }
}
