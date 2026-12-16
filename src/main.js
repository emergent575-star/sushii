import './style.css';
import * as THREE from 'three';
import { loadWorld, cloneCharacter, renderIcons, SEATS, SPOTS } from './world.js';
import { Rig, applyPose } from './rig.js';
import { DISHES, INGREDIENTS, UPGRADES, CUSTOMER_NAMES, xpForLevel, customersForShift } from './data.js';
import { ING_SVG, COIN_SVG, STAR_SVG, UI_SVG } from './icons.js';
import { sfx, setSound, soundOn } from './audio.js';

/* =========================================================
   Save data
   ========================================================= */
const SAVE_KEY = 'sushii.save.v1';
const DEFAULT_SAVE = { coins: 0, level: 1, xp: 0, day: 1, served: 0, upg: { speed: 0, patience: 0, tips: 0, chef2: 0 }, sound: true, seenHelp: false };
let save;
try {
  const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
  save = { ...DEFAULT_SAVE, ...raw, upg: { ...DEFAULT_SAVE.upg, ...(raw.upg || {}) } };
} catch {
  save = structuredClone(DEFAULT_SAVE);
}
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch {} };
setSound(save.sound);

const dishById = Object.fromEntries(DISHES.map((d) => [d.id, d]));
const ingById = Object.fromEntries(INGREDIENTS.map((i) => [i.id, i]));
const unlockedDishes = () => DISHES.filter((d) => d.unlock <= save.level);
const patienceMult = () => 1 + 0.2 * save.upg.patience;
const cookMult = () => 1 - 0.2 * save.upg.speed;
const tipMult = () => 1 + 0.25 * save.upg.tips;
const hintFree = () => save.level <= 2;
const HINT_COST = 20;

/* =========================================================
   DOM helpers
   ========================================================= */
const $ = (s) => document.querySelector(s);
const h = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};
const fillIcons = (root = document) => {
  root.querySelectorAll('[data-ico]').forEach((e) => { e.innerHTML = UI_SVG[e.dataset.ico] || ''; });
  root.querySelectorAll('.coin-ico').forEach((e) => { if (!e.innerHTML) e.innerHTML = COIN_SVG; });
};
fillIcons();
const ico = (name) => `<i class="ico">${UI_SVG[name]}</i>`;
const coinIco = () => `<span class="coin-ico">${COIN_SVG}</span>`;

/* =========================================================
   Renderer, scene, camera
   ========================================================= */
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#2a231d');
scene.add(new THREE.HemisphereLight(0xfff3e0, 0x6b5440, 2.3));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(26, 30, 14);
scene.add(sun);

// a dark street plane outside the shop so the edges don't float in a void
const street = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshLambertMaterial({ color: '#3b3029' }));
street.rotation.x = -Math.PI / 2;
street.position.set(16, -0.56, -4);
scene.add(street);

const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 400);
const camState = { mode: 'lobby', t: 0, blend: 1, from: null };
const viewport = { w: 1, h: 1 };

function resize() {
  const w = window.innerWidth, hgt = window.innerHeight;
  viewport.w = w; viewport.h = hgt;
  renderer.setSize(w, hgt, false);
  camera.aspect = w / hgt;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const GAME_TARGET = new THREE.Vector3(16, 0, -3.6);
function gameCamPose() {
  // fit the shop's width (about 21.6 units) into the screen width
  const vfov = 30;
  camera.fov = vfov;
  const tanH = Math.tan(THREE.MathUtils.degToRad(vfov / 2)) * camera.aspect;
  const halfW = 10.3;
  const D = halfW / tanH * 1.0;
  const elev = THREE.MathUtils.degToRad(64);
  const pos = new THREE.Vector3(GAME_TARGET.x, Math.sin(elev) * D, GAME_TARGET.z + Math.cos(elev) * D);
  // nudge the look target so the shop sits between the HUD and the action sheet
  const look = GAME_TARGET.clone();
  look.z += D * 0.035;
  return { pos, look };
}
function lobbyCamPose(t) {
  const a = Math.sin(t * 0.12) * 0.35;
  camera.fov = 30;
  const tanH = Math.tan(THREE.MathUtils.degToRad(15)) * camera.aspect;
  const r = 12.5 / tanH;
  const elev = THREE.MathUtils.degToRad(48);
  const c = new THREE.Vector3(16, 0, -3.0);
  const pos = new THREE.Vector3(c.x + Math.sin(a) * Math.cos(elev) * r, c.y + Math.sin(elev) * r, c.z + Math.cos(a) * Math.cos(elev) * r);
  const look = c.clone();
  look.z += r * 0.06;
  return { pos, look };
}
const _look = new THREE.Vector3();
function updateCamera(dt, time) {
  camera.updateProjectionMatrix();
  const target = camState.mode === 'game' ? gameCamPose() : lobbyCamPose(time);
  if (camState.blend < 1 && camState.from) {
    camState.blend = Math.min(1, camState.blend + dt / 1.1);
    const k = 1 - Math.pow(1 - camState.blend, 3);
    camera.position.lerpVectors(camState.from.pos, target.pos, k);
    _look.lerpVectors(camState.from.look, target.look, k);
  } else {
    camera.position.copy(target.pos);
    _look.copy(target.look);
  }
  camera.lookAt(_look);
  camState.lastLook = _look.clone();
}
function switchCam(mode) {
  camState.from = { pos: camera.position.clone(), look: (camState.lastLook || _look).clone() };
  camState.mode = mode;
  camState.blend = 0;
}

/* =========================================================
   World assets
   ========================================================= */
let W = null; // { envGroup, dishTemplates, templates }
let ICONS = {};

const shadowTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, 'rgba(0,0,0,0.42)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const shadowGeo = new THREE.PlaneGeometry(1.9, 1.9);
const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
const hitGeo = new THREE.BoxGeometry(2.0, 3.2, 2.0);
const hitMat = new THREE.MeshBasicMaterial({ visible: false });

// selection marker: a flat square frame
const marker = (() => {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: '#f5c33b', depthTest: false, transparent: true });
  const s = 1.15, t = 0.16;
  [[0, s, 2 * s + t, t], [0, -s, 2 * s + t, t], [s, 0, t, 2 * s + t], [-s, 0, t, 2 * s + t]].forEach(([x, z, w, d]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0, z);
    m.renderOrder = 2;
    g.add(m);
  });
  g.visible = false;
  scene.add(g);
  return g;
})();

/* =========================================================
   Agents
   ========================================================= */
let clock = 0;
const v3 = (p) => new THREE.Vector3(p[0], 0, p[1]);
const angLerp = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
};

class Agent {
  constructor(template) {
    this.obj = cloneCharacter(template);
    this.headY = template.userData.headY || 2.2;
    scene.add(this.obj);
    this.rig = new Rig(this.obj);
    this.yaw = 0;
    this.targetYaw = 0;
    this.path = [];
    this.steps = [];
    this.step = null;
    this.speed = 3.4;
    this.pose = 'idle';
    this.seed = Math.random() * 10;
    this.y = 0;
    this.yTarget = 0;
    this.hit = new THREE.Mesh(hitGeo, hitMat);
    this.hit.position.y = 1.6;
    this.hit.userData.agent = this;
    this.obj.add(this.hit);
    this.shadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 1;
    scene.add(this.shadow);
    this.bubble = h('div', 'bubble');
    this.bubble.style.display = 'none';
    $('#bubbles').appendChild(this.bubble);
    this.bubbleKey = '';
  }
  get pos() { return this.obj.position; }
  place(p, yaw = 0) {
    this.obj.position.set(p[0], 0, p[1]);
    this.yaw = this.targetYaw = yaw;
  }
  run(steps) { this.steps = steps; this.step = null; this.path = []; }
  then(steps) { this.steps.push(...steps); }
  moving() { return this.path.length > 0; }
  busyWithSteps() { return !!this.step || this.steps.length > 0; }
  nextStep() {
    this.step = this.steps.shift() || null;
    const s = this.step;
    if (!s) return;
    if (s.go) {
      this.path = s.go.map(v3);
    } else if (s.fn) {
      s.fn();
      this.step = null;
    } else if (s.wait != null) {
      s.t = 0;
      if (s.pose) this.pose = s.pose;
      if (s.yaw != null) this.targetYaw = s.yaw;
    }
  }
  updateSteps(dt) {
    if (!this.step && this.steps.length) this.nextStep();
    let guard = 0;
    while (this.step && guard++ < 6) {
      const s = this.step;
      if (s.go) {
        if (this.path.length === 0) { this.step = null; this.nextStep(); continue; }
        break;
      } else if (s.wait != null) {
        s.t += dt;
        s.onTick?.(s.t / s.wait);
        if (s.t >= s.wait) { this.step = null; this.nextStep(); continue; }
        break;
      } else break;
    }
  }
  update(dt) {
    this.updateSteps(dt);
    let walking = false;
    if (this.path.length) {
      const tgt = this.path[0];
      const p = this.obj.position;
      const dx = tgt.x - p.x, dz = tgt.z - p.z;
      const d = Math.hypot(dx, dz);
      const st = this.speed * dt;
      if (d <= st) {
        p.x = tgt.x; p.z = tgt.z;
        this.path.shift();
      } else {
        p.x += (dx / d) * st;
        p.z += (dz / d) * st;
        this.targetYaw = Math.atan2(dx, dz);
      }
      walking = true;
    }
    this.yaw = angLerp(this.yaw, this.targetYaw, Math.min(1, dt * 10));
    this.obj.rotation.y = this.yaw;
    this.y += (this.yTarget - this.y) * Math.min(1, dt * 12);
    const bounce = walking ? Math.abs(Math.sin(clock * 9)) * 0.1 : 0;
    this.obj.position.y = this.y + bounce;
    applyPose(this.rig, walking ? 'walk' : this.pose, clock + this.seed, { carry: !!this.carried, seed: this.seed });
    this.shadow.position.set(this.obj.position.x, 0.03, this.obj.position.z);
  }
  screenPos(extra = 1.15) {
    const v = new THREE.Vector3(this.obj.position.x, this.obj.position.y + this.headY + extra, this.obj.position.z);
    v.project(camera);
    return { x: (v.x * 0.5 + 0.5) * viewport.w, y: (-v.y * 0.5 + 0.5) * viewport.h, z: v.z };
  }
  setBubble(key, cls, html) {
    if (key === this.bubbleKey) return;
    this.bubbleKey = key;
    if (!key) { this.bubble.style.display = 'none'; return; }
    this.bubble.style.display = '';
    this.bubble.className = 'bubble ' + (cls || '');
    this.bubble.innerHTML = html;
    this.bubbleBar = this.bubble.querySelector('.b-bar i');
  }
  positionBubble() {
    if (this.bubble.style.display === 'none') return;
    const s = this.screenPos();
    this.bubble.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`;
  }
  dispose() {
    scene.remove(this.obj);
    scene.remove(this.shadow);
    this.bubble.remove();
  }
}

/* ---------------- Chef ---------------- */
const INTERIOR = { x0: 11.7, x1: 20.3 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function kitchenRoute(from, to) {
  const pts = [];
  const inside = (x) => x >= INTERIOR.x0 && x <= INTERIOR.x1;
  if (!inside(from.x)) pts.push([clamp(from.x, 11.9, 20.1), -9.2]);
  if (!inside(to[0])) pts.push([clamp(to[0], 11.9, 20.1), -9.2]);
  pts.push(to);
  return pts;
}
const STATION_ALT = {
  board: { p: [12.2, -3.3], yaw: -Math.PI / 2 },
  stove: { p: [17.0, -10.3], yaw: Math.PI },
  prep: { p: [12.9, -10.3], yaw: Math.PI },
  fridge: { p: [20.9, -10.2], yaw: Math.PI },
};

class Chef extends Agent {
  constructor(template, name, idx) {
    super(template);
    this.kind = 'chef';
    this.name = name;
    this.idx = idx;
    this.state = 'idle';
    this.holding = null;
    this.carried = null;
    this.progress = 0;
    this.ui = { ticket: null, picks: [], peek: false };
    this.speed = 4.6 * (1 + 0.1 * save.upg.speed);
    this.task = '';
  }
  stationSpot(kind) {
    const other = G.chefs.find((c) => c !== this && c.station === kind);
    return other ? STATION_ALT[kind] : SPOTS[kind];
  }
  cook(ticket, picks) {
    const dish = dishById[ticket.dish];
    this.state = 'busy';
    this.task = `Cooking ${dish.name} · seat ${ticket.seat.id}`;
    ticket.status = 'cooking';
    ticket.chef = this;
    this.ui = { ticket: null, picks: [], peek: false };
    const dur = dish.cook * cookMult();
    this.progress = 0;
    const steps = [];
    let from = this.pos.clone();
    // stove dishes start with a trip to the fridge next to it; fish is already on the board
    if (dish.station === 'stove') {
      const f = this.stationSpot('fridge');
      steps.push(
        { go: kitchenRoute(from, f.p) },
        { wait: 0.6, pose: 'idle', yaw: f.yaw, onTick: (k) => { this.progress = 0.1 * k; } },
      );
      from = v3(f.p);
    }
    const st = this.stationSpot(dish.station);
    this.station = dish.station;
    steps.push(
      { go: kitchenRoute(from, st.p) },
      { wait: dur, pose: dish.station === 'stove' ? 'stir' : 'chop', yaw: st.yaw, onTick: (k) => {
        this.progress = 0.1 + 0.9 * k;
        if (dish.station !== 'stove' && Math.random() < 0.15) sfx.chop();
      } },
      { fn: () => this.finishCooking(ticket, picks) },
    );
    this.run(steps);
    refreshUI();
  }
  finishCooking(ticket, picks) {
    this.station = null;
    this.state = 'holding';
    this.holding = { dish: ticket.dish, picks: [...picks], ticket: ticket.cancelled ? null : ticket };
    if (!ticket.cancelled) ticket.status = 'ready';
    this.carry(ticket.dish);
    this.pose = 'carry';
    sfx.bell();
    toast(`${dishById[ticket.dish].name} is ready — tap ${this.name} to serve`, 'good');
    refreshUI();
  }
  carry(dishId) {
    this.dropCarried();
    const d = W.dishTemplates[dishId].clone();
    const sz = W.dishTemplates[dishId].userData.size;
    const s = Math.min(1, 1.5 / Math.max(sz.x, sz.z));
    d.scale.setScalar(s);
    d.position.set(0, this.headY * 0.48, 0.95);
    this.obj.add(d);
    this.carried = d;
  }
  dropCarried() {
    if (this.carried) { this.obj.remove(this.carried); this.carried = null; }
  }
  serve(ticket) {
    const seat = ticket.seat;
    const held = this.holding;
    // if serving someone else's ticket, the original goes back to the queue
    if (held.ticket && held.ticket !== ticket && !held.ticket.cancelled) {
      held.ticket.status = 'new';
      held.ticket.chef = null;
    }
    ticket.status = 'serving';
    ticket.chef = this;
    this.state = 'busy';
    this.task = `Serving seat ${seat.id}`;
    this.progress = -1;
    this.run([
      { go: kitchenRoute(this.pos, seat.chef) },
      { wait: 0.35, pose: 'carry', yaw: seat.chefYaw },
      { fn: () => {
        this.dropCarried();
        this.holding = null;
        this.state = 'idle';
        this.pose = 'idle';
        this.task = '';
        const cust = ticket.customer;
        if (cust && !cust.gone && cust.state === 'ordered') {
          cust.receive(held.dish, held.picks);
        }
        removeTicket(ticket);
        refreshUI();
      } },
      { wait: 0.4, pose: 'idle' },
    ]);
    refreshUI();
  }
  trash() {
    if (this.holding?.ticket && !this.holding.ticket.cancelled) {
      this.holding.ticket.status = 'new';
      this.holding.ticket.chef = null;
    }
    this.holding = null;
    this.dropCarried();
    this.state = 'idle';
    this.pose = 'idle';
    sfx.clear();
    refreshUI();
  }
  update(dt) {
    super.update(dt);
    // bubble
    if (this.state === 'busy' && this.progress >= 0) {
      const t = this.steps.length || this.step ? (this.task.includes('Cooking') ? this.task : '') : '';
      const dish = t && G.tickets.find((k) => k.chef === this && k.status === 'cooking');
      const key = 'cook' + (dish ? dish.dish : '');
      this.setBubble(key, '', `<div class="b-box">${dish ? `<img src="${ICONS[dish.dish]}">` : ico('knife')}</div><div class="b-bar"><i></i></div>`);
      if (this.bubbleBar) this.bubbleBar.style.width = `${Math.round(this.progress * 100)}%`;
    } else if (this.state === 'holding') {
      this.setBubble('hold' + this.holding.dish, 'good', `<div class="b-box"><img src="${ICONS[this.holding.dish]}">READY</div><div class="b-tail"></div>`);
    } else {
      this.setBubble('', '', '');
    }
    if (G.selected === this) this.bubble.classList.add('sel'); else this.bubble.classList.remove('sel');
  }
}

/* ---------------- Customer ---------------- */
const PORTRAIT = ['#1c1a17', '#e0457b', '#7d8aa0', '#2bb3a3', '#e4a82a'];
class Customer extends Agent {
  constructor(tIdx, name) {
    super(W.templates[tIdx]);
    this.kind = 'customer';
    this.tIdx = tIdx;
    this.name = name;
    this.state = 'queue';
    this.patience = 1;
    this.patienceMax = 1;
    this.seat = null;
    this.queueSlot = -1;
    this.ticket = null;
    this.dish = null;
    this.speed = 3.0 + Math.random() * 0.6;
    this.dishObj = null;
    this.pay = 0;
    this.stars = 0;
    this.gone = false;
  }
  setPatience(sec) { this.patienceMax = sec * patienceMult(); this.patience = this.patienceMax; }
  frac() { return this.patience / this.patienceMax; }
  seatAt(seat) {
    if (this.queueSlot >= 0) G.queue[this.queueSlot] = null;
    this.queueSlot = -1;
    seat.occupant = this;
    this.seat = seat;
    this.state = 'toSeat';
    sfx.select();
    this.run([
      { go: [...seat.path, seat.sit] },
      { fn: () => {
        this.yTarget = seat.hop;
        this.targetYaw = seat.yaw;
        this.pose = 'sit';
        this.state = 'seated';
        this.setPatience(32);
        refreshUI();
      } },
    ]);
    refreshUI();
  }
  takeOrder() {
    const menu = unlockedDishes();
    // newer dishes show up a little more often
    const weights = menu.map((d) => (d.unlock === save.level ? 1.6 : 1));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    let pick = menu[0];
    for (let i = 0; i < menu.length; i++) { r -= weights[i]; if (r <= 0) { pick = menu[i]; break; } }
    this.dish = pick.id;
    this.state = 'ordered';
    this.setPatience(70 + pick.cook * 4);
    this.ticket = { id: Math.random().toString(36).slice(2), dish: pick.id, seat: this.seat, customer: this, status: 'new', chef: null };
    G.tickets.push(this.ticket);
    sfx.add();
    toast(`Seat ${this.seat.id} wants ${pick.name}`);
    refreshUI();
  }
  receive(dishId, picks) {
    const dish = dishById[this.dish];
    const correct = dishId === this.dish && sameSet(picks, dish.recipe);
    const fr = this.frac();
    this.ticket = null;
    // dish appears on the counter/table in front of them
    const d = W.dishTemplates[dishId].clone();
    const sz = W.dishTemplates[dishId].userData.size;
    d.scale.setScalar(Math.min(1, 1.7 / Math.max(sz.x, sz.z)));
    d.position.set(...this.seat.dish);
    scene.add(d);
    this.dishObj = d;
    this.state = 'eating';
    this.pose = 'eat';
    if (correct) {
      this.stars = fr > 0.6 ? 3 : fr > 0.3 ? 2 : 1;
      const tip = Math.round(50 * fr * tipMult());
      this.pay = 100 + tip;
      this.run([
        { wait: 4.2, pose: 'eat' },
        { fn: () => { this.state = 'paying'; this.pose = 'sitHappy'; this.payTimer = 7; sfx.good(); refreshUI(); } },
      ]);
    } else {
      this.run([
        { wait: 1.4, pose: 'eat' },
        { fn: () => {
          this.state = 'angry';
          this.pose = 'sitAngry';
          sfx.bad();
          toast(`Yuck! Wrong recipe for ${dish.name}`, 'bad');
          G.angry++;
          refreshUI();
        } },
        { wait: 1.8 },
        { fn: () => this.leave() },
      ]);
    }
    refreshUI();
  }
  collect() {
    if (this.state !== 'paying') return;
    const s = this.screenPos();
    floatText(`+${this.pay}`, s.x, s.y);
    addCoins(this.pay);
    G.earned += this.pay;
    G.happy++;
    G.starsTotal += this.stars;
    save.served++;
    sfx.coin();
    addXp(1);
    this.leave();
  }
  leave(angryReason) {
    if (this.gone) return;
    this.gone = true;
    if (angryReason) {
      toast(angryReason, 'bad');
      sfx.bad();
      G.angry++;
    }
    if (this.queueSlot >= 0) G.queue[this.queueSlot] = null;
    this.queueSlot = -1;
    if (this.ticket) { this.ticket.cancelled = true; removeTicket(this.ticket); this.ticket = null; }
    const seat = this.seat;
    this.state = angryReason ? 'storming' : 'leaving';
    this.pose = 'idle';
    this.yTarget = 0;
    const back = seat ? [...seat.path].reverse() : [];
    const freeSeat = () => {
      if (seat && seat.occupant === this) seat.occupant = null;
      if (this.dishObj) { scene.remove(this.dishObj); this.dishObj = null; }
    };
    if (seat) setTimeout(freeSeat, 1200); else freeSeat();
    this.run([
      { wait: 0.25 },
      { go: [...back, SPOTS.spawn] },
      { fn: () => { freeSeat(); this.remove = true; } },
    ]);
    if (G.selected === this) select(null);
    refreshUI();
  }
  update(dt) {
    super.update(dt);
    if (G.running && !G.paused) {
      if (this.state === 'queue' || this.state === 'seated' || this.state === 'ordered') {
        this.patience -= dt;
        if (this.patience <= 0) {
          const why = this.state === 'queue' ? 'A guest got tired of waiting at the door' : this.state === 'seated' ? `Seat ${this.seat.id} left — nobody took their order` : `Seat ${this.seat.id} left — the food took too long`;
          this.leave(why);
        }
      }
      if (this.state === 'paying') {
        this.payTimer -= dt;
        if (this.payTimer <= 0) this.collect();
      }
    }
    // bubble
    const fr = this.frac();
    const urg = fr < 0.25 ? 'crit' : fr < 0.5 ? 'warn' : '';
    const sel = G.selected === this ? ' sel' : '';
    switch (this.state) {
      case 'queue':
        this.setBubble('q' + urg + sel, urg + sel, `<div class="b-box">${ico('seat')}</div><div class="b-bar"><i></i></div>`);
        break;
      case 'seated':
        this.setBubble('s' + urg + sel, (urg || 'alert') + sel, `<div class="b-box">${ico('pad')}</div><div class="b-bar"><i></i></div>`);
        break;
      case 'ordered':
        this.setBubble('o' + this.dish + urg + sel, urg + sel, `<div class="b-box"><img src="${ICONS[this.dish]}"></div><div class="b-bar"><i></i></div>`);
        break;
      case 'eating':
        this.setBubble('e', '', `<div class="b-box">···</div><div class="b-tail"></div>`);
        break;
      case 'paying':
        this.setBubble('p', 'coin', `<div class="stars">${[1, 2, 3].map((i) => STAR_SVG(i <= this.stars)).join('')}</div><div class="b-box">${coinIco()}+${this.pay}</div><div class="b-tail"></div>`);
        break;
      case 'angry':
      case 'storming':
        this.setBubble('a', 'alert', `<div class="b-box">${UI_SVG.close.replace('<svg', '<svg width="20" height="20"')}</div><div class="b-tail"></div>`);
        break;
      default:
        this.setBubble('', '', '');
    }
    if (this.bubbleBar) this.bubbleBar.style.width = `${Math.max(0, Math.round(fr * 100))}%`;
  }
  dispose() {
    super.dispose();
    if (this.dishObj) scene.remove(this.dishObj);
  }
}

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/* =========================================================
   Game state
   ========================================================= */
const G = {
  running: false,
  paused: false,
  chefs: [],
  customers: [],
  tickets: [],
  seats: SEATS.map((s) => ({ ...s, occupant: null })),
  queue: [null, null, null, null],
  spawned: 0,
  total: 0,
  happy: 0,
  angry: 0,
  earned: 0,
  starsTotal: 0,
  spawnTimer: 0,
  selected: null,
  decor: [],
  ended: false,
  levelQueue: [],
};

function removeTicket(t) {
  const i = G.tickets.indexOf(t);
  if (i >= 0) G.tickets.splice(i, 1);
}

function ensureChefs() {
  const want = 1 + (save.upg.chef2 ? 1 : 0);
  while (G.chefs.length < want) {
    const i = G.chefs.length;
    const c = new Chef(W.templates[0], i === 0 ? 'Chef Panko' : 'Chef Mochi', i);
    c.place(i === 0 ? [16, -2.7] : [14.2, -2.7], 0);
    G.chefs.push(c);
  }
  G.chefs.forEach((c) => { c.speed = 4.6 * (1 + 0.1 * save.upg.speed); });
}

function spawnCustomer() {
  const slot = G.queue.findIndex((q) => q === null);
  if (slot < 0) return false;
  const tIdx = 1 + Math.floor(Math.random() * 4);
  const used = new Set(G.customers.map((c) => c.name));
  const free = CUSTOMER_NAMES.filter((n) => !used.has(n));
  const name = free[Math.floor(Math.random() * free.length)] || 'Guest';
  const c = new Customer(tIdx, name);
  c.place(SPOTS.spawn, Math.PI);
  c.queueSlot = slot;
  G.queue[slot] = c;
  c.state = 'queue';
  c.setPatience(30);
  c.run([{ go: [SPOTS.queue[slot]] }, { fn: () => { c.targetYaw = Math.PI; } }]);
  // patience at the door starts once they get there
  c.patience = c.patienceMax + 3;
  G.customers.push(c);
  G.spawned++;
  sfx.door();
  refreshUI();
  return true;
}

function startShift() {
  clearCustomers();
  ensureChefs();
  G.chefs.forEach((c, i) => {
    c.run([]);
    c.state = 'idle';
    c.holding = null;
    c.dropCarried();
    c.pose = 'idle';
    c.place(i === 0 ? [16, -2.7] : [14.2, -2.7], 0);
  });
  Object.assign(G, { running: true, paused: false, tickets: [], spawned: 0, total: customersForShift(save.level), happy: 0, angry: 0, earned: 0, starsTotal: 0, spawnTimer: 1.5, ended: false, selected: null });
  G.seats.forEach((s) => (s.occupant = null));
  G.queue = [null, null, null, null];
  $('#lobby').classList.add('hidden');
  $('#hud').classList.remove('hidden');
  switchCam('game');
  select(null);
  refreshUI();
  if (!save.seenHelp) {
    setTimeout(() => showHelp(true), 700);
  }
}

function clearCustomers() {
  [...G.customers, ...G.decor].forEach((c) => c.dispose());
  G.customers = [];
  G.decor = [];
  G.tickets = [];
  G.seats.forEach((s) => (s.occupant = null));
}

function endShift() {
  G.ended = true;
  G.running = false;
  save.day++;
  persist();
  const avg = G.happy ? (G.starsTotal / G.happy) : 0;
  openModal('Shift complete', `
    <div class="summary">
      <div class="sum-big">${coinIco()}+${G.earned}</div>
      <div class="sum-grid">
        <div class="sum-cell"><b>${G.happy}</b><small>Happy</small></div>
        <div class="sum-cell"><b>${G.angry}</b><small>Upset</small></div>
        <div class="sum-cell"><b>${avg.toFixed(1)}</b><small>Avg stars</small></div>
      </div>
      <button class="btn primary" id="sumBack" style="min-height:58px;font-size:18px">Back to lobby</button>
    </div>`, { noClose: true });
  $('#sumBack').onclick = () => { closeModal(); goLobby(); };
}

function goLobby() {
  G.running = false;
  select(null);
  clearCustomers();
  ensureChefs();
  G.chefs.forEach((c, i) => {
    c.run([]); c.state = 'idle'; c.holding = null; c.dropCarried();
    c.place(i === 0 ? [16, -2.7] : [14.2, -2.7], 0);
    c.pose = i === 0 ? 'wave' : 'idle';
  });
  // a couple of happy diners for atmosphere
  [[4, 1], [5, 2], [1, 3]].forEach(([si, t]) => {
    const seat = G.seats[si];
    const c = new Customer(t, '');
    c.place(seat.sit, seat.yaw);
    c.y = c.yTarget = seat.hop;
    c.pose = 'eat';
    c.state = 'decor';
    const dish = ['dumpling', 'ebi', 'maki'][G.decor.length];
    const d = W.dishTemplates[dish].clone();
    const sz = W.dishTemplates[dish].userData.size;
    d.scale.setScalar(Math.min(1, 1.7 / Math.max(sz.x, sz.z)));
    d.position.set(...seat.dish);
    scene.add(d);
    c.dishObj = d;
    G.decor.push(c);
  });
  $('#hud').classList.add('hidden');
  $('#lobby').classList.remove('hidden');
  switchCam('lobby');
  renderLobby();
}

/* =========================================================
   Economy
   ========================================================= */
function addCoins(n) {
  save.coins += n;
  persist();
  updateHUD();
}
function addXp(n) {
  save.xp += n;
  while (save.xp >= xpForLevel(save.level)) {
    save.xp -= xpForLevel(save.level);
    save.level++;
    G.levelQueue.push(save.level);
  }
  persist();
  updateHUD();
  if (G.levelQueue.length) setTimeout(showLevelUp, 600);
}
function showLevelUp() {
  if (!G.levelQueue.length || !$('#modal').classList.contains('hidden')) return;
  const lv = G.levelQueue.shift();
  const dish = DISHES.find((d) => d.unlock === lv);
  sfx.level();
  G.paused = true;
  openModal('Level up', `
    <div class="lvup">
      <div class="big-lv">${lv}</div>
      ${dish ? `<p>New dish on the menu</p><img src="${ICONS[dish.id]}"><b style="font-family:var(--display);font-weight:400;font-size:18px">${dish.name}</b>
      <div class="recipe" style="padding:0"><div class="r-ing">${dish.recipe.map((i) => `<span>${ING_SVG[i]}</span>`).join('')}</div></div>` : `<p>Busier nights ahead — more guests per shift.</p>`}
      ${lv === 3 ? `<p style="font-size:12px;color:var(--mute)">From now on, peeking at a recipe while cooking costs ${HINT_COST} coins. Learn them in the Recipes book.</p>` : ''}
      <button class="btn go" id="lvOk" style="width:100%;min-height:54px;font-size:17px">Nice</button>
    </div>`, { noClose: true });
  $('#lvOk').onclick = () => { closeModal(); G.paused = false; if (G.levelQueue.length) setTimeout(showLevelUp, 300); };
}

/* =========================================================
   UI: HUD, tickets, sheet, toasts, modals
   ========================================================= */
function updateHUD() {
  const need = xpForLevel(save.level);
  $('#hudCoins').textContent = save.coins.toLocaleString();
  $('#hudLevel').textContent = save.level;
  $('#hudXp').style.width = `${(save.xp / need) * 100}%`;
  $('#hudGuests').textContent = `${Math.min(G.spawned, G.total)}/${G.total}`;
}

function renderLobby() {
  const need = xpForLevel(save.level);
  $('#lobbyCoins').textContent = save.coins.toLocaleString();
  $('#lobbyLevel').textContent = save.level;
  $('#lobbyXp').style.width = `${(save.xp / need) * 100}%`;
  $('#lobbyXpLabel').textContent = `${save.xp} / ${need} XP`;
  $('#lobbyDay').textContent = `Day ${save.day}`;
  $('#shiftGuests').textContent = `${customersForShift(save.level)} guests`;
  $('#shiftMenu').textContent = `${unlockedDishes().length} of ${DISHES.length} dishes`;
  $('#shiftServed').textContent = save.served.toLocaleString();
  const s = $('#btnSound');
  s.querySelector('.ico').innerHTML = soundOn() ? UI_SVG.sound : UI_SVG.mute;
  s.querySelector('span').textContent = soundOn() ? 'Sound' : 'Muted';
}

let ticketEls = [];
function renderTickets() {
  const wrap = $('#tickets');
  wrap.innerHTML = '';
  ticketEls = G.tickets.map((t) => {
    const e = h('div', 'ticket ' + (t.status === 'cooking' ? 'cooking' : t.status === 'ready' || t.status === 'serving' ? 'ready' : ''));
    e.innerHTML = `<div class="t-top"><span>SEAT ${t.seat.id}</span></div><img src="${ICONS[t.dish]}"><div class="t-bar"><i></i></div>`;
    e.onclick = () => {
      sfx.tap();
      const idle = G.chefs.find((c) => c.state === 'idle');
      if (t.status === 'new' && idle) { idle.ui = { ticket: t, picks: [], peek: false }; select(idle); }
      else if (t.customer && !t.customer.gone) select(t.customer);
    };
    wrap.appendChild(e);
    return { e, t, bar: e.querySelector('.t-bar i') };
  });
}

function toast(msg, cls = '') {
  const e = h('div', 'toast-item ' + cls, msg);
  $('#toast').appendChild(e);
  while ($('#toast').children.length > 2) $('#toast').firstChild.remove();
  setTimeout(() => e.remove(), 2300);
}
function floatText(txt, x, y) {
  const e = h('div', 'float', txt);
  e.style.left = x + 'px';
  e.style.top = y + 'px';
  $('#app').appendChild(e);
  setTimeout(() => e.remove(), 1200);
}

function openModal(title, html, opts = {}) {
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = html;
  fillIcons($('#modalBody'));
  $('#modalClose').style.display = opts.noClose ? 'none' : '';
  $('#modal').classList.remove('hidden');
  $('#modal').dataset.onclose = '';
  modalOnClose = opts.onClose || null;
}
let modalOnClose = null;
function closeModal() {
  $('#modal').classList.add('hidden');
  const f = modalOnClose;
  modalOnClose = null;
  f?.();
}
$('#modalClose').onclick = () => { sfx.tap(); closeModal(); };

function recipesHtml() {
  return DISHES.map((d) => {
    const locked = d.unlock > save.level;
    return `<div class="recipe ${locked ? 'locked' : ''}">
      <img src="${ICONS[d.id]}">
      <div class="r-info"><b>${d.name}</b><small>${d.jp} · ${d.station === 'stove' ? 'Stove' : d.station === 'board' ? 'Cutting board' : 'Prep counter'}</small>
        <div class="r-ing">${locked ? '' : d.recipe.map((i) => `<span title="${ingById[i].name}">${ING_SVG[i]}</span>`).join('')}</div>
      </div>
      ${locked ? `<span class="lock">LV ${d.unlock}</span>` : ''}
    </div>`;
  }).join('');
}

function showRecipes() {
  sfx.tap();
  openModal('Recipes', recipesHtml());
}

function showUpgrades() {
  sfx.tap();
  const render = () => {
    $('#modalBody').innerHTML = `<div style="display:flex;align-items:center;gap:8px;justify-content:flex-end;font-family:var(--display);font-size:16px;margin-bottom:4px">${coinIco()}${save.coins.toLocaleString()}</div>` +
      UPGRADES.map((u) => {
        const lv = save.upg[u.id];
        const maxed = lv >= u.max;
        const cost = maxed ? 0 : u.cost[lv];
        return `<div class="upg"><div class="u-info"><b>${u.name}</b><small>${u.desc}</small>
          <div class="pips">${Array.from({ length: u.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div></div>
          <button class="btn ${maxed ? '' : 'gold'}" data-u="${u.id}" ${maxed || save.coins < cost ? 'disabled' : ''}>${maxed ? 'Max' : `${coinIco()}${cost}`}</button></div>`;
      }).join('');
    $('#modalBody').querySelectorAll('[data-u]').forEach((b) => {
      b.onclick = () => {
        const u = UPGRADES.find((x) => x.id === b.dataset.u);
        const lv = save.upg[u.id];
        if (lv >= u.max || save.coins < u.cost[lv]) return;
        save.coins -= u.cost[lv];
        save.upg[u.id]++;
        persist();
        sfx.coin();
        if (u.id === 'chef2') ensureChefs();
        render();
        renderLobby();
      };
    });
  };
  openModal('Upgrades', '');
  render();
}

function showHelp(first) {
  G.paused = true;
  openModal('How to run Sushii', `
    <ol class="help">
      <li><b>Tap a guest</b> at the door, then pick a seat for them.</li>
      <li>When they raise a notepad, tap them and <b>take the order</b>.</li>
      <li><b>Tap the chef</b>, pick the order and add the right ingredients. Wrong recipe = no coins.</li>
      <li>When the dish is ready, tap the chef again and <b>serve</b> it.</li>
      <li>Happy guests pay <b>100 coins</b> plus a tip for speed. Tap the coins to collect.</li>
    </ol>
    <button class="btn go" id="helpOk" style="width:100%;min-height:54px;font-size:17px;margin-top:6px">Open the doors</button>`, { noClose: !first ? false : true });
  $('#helpOk').onclick = () => { save.seenHelp = true; persist(); closeModal(); G.paused = false; };
}

function showPause() {
  sfx.tap();
  G.paused = true;
  openModal('Paused', `
    <div class="grid" style="gap:10px">
      <button class="btn go" id="pResume" style="min-height:56px;font-size:17px">Resume</button>
      <div class="grid c2">
        <button class="btn" id="pRecipes">${ico('book')}Recipes</button>
        <button class="btn" id="pHelp">${ico('hand')}Help</button>
      </div>
      <button class="btn" id="pSound">${ico(soundOn() ? 'sound' : 'mute')}${soundOn() ? 'Sound on' : 'Sound off'}</button>
      <button class="btn primary" id="pQuit">Close shop early</button>
    </div>`, { onClose: () => { G.paused = false; } });
  $('#pResume').onclick = () => { sfx.tap(); closeModal(); };
  $('#pRecipes').onclick = () => { openModal('Recipes', recipesHtml(), { onClose: () => { G.paused = false; } }); };
  $('#pHelp').onclick = () => { showHelp(false); };
  $('#pSound').onclick = () => { save.sound = !soundOn(); setSound(save.sound); persist(); showPause(); };
  $('#pQuit').onclick = () => {
    modalOnClose = null;
    closeModal();
    G.paused = false;
    // guests still inside leave, the shift ends
    G.customers.forEach((c) => { if (!c.gone) { c.gone = false; c.leave(); } });
    G.total = G.spawned;
    endShift();
  };
}

/* ---------------- Action sheet ---------------- */
let sheetKey = '';
function select(agent) {
  G.selected = agent;
  sheetKey = '';
  if (agent) sfx.select();
  renderSheet();
}

function sheetState() {
  const a = G.selected;
  if (!a) return 'none:' + G.queue.filter(Boolean).length + ':' + G.tickets.length + ':' + G.chefs.map((c) => c.state).join();
  if (a.kind === 'chef') return `chef:${a.idx}:${a.state}:${a.ui.ticket?.id || ''}:${a.ui.picks.join('.')}:${a.ui.peek}:${G.tickets.map((t) => t.id + t.status).join()}:${save.coins >= HINT_COST}`;
  return `cust:${a.name}:${a.state}:${G.seats.map((s) => (s.occupant ? 1 : 0)).join('')}:${G.chefs.map((c) => c.state + (c.holding?.dish || '')).join()}`;
}

function refreshUI() {
  updateHUD();
  renderTickets();
  renderSheet();
}

function renderSheet() {
  const key = sheetState();
  if (key === sheetKey) return;
  sheetKey = key;
  const sheet = $('#sheet');
  const body = $('#sheetBody');
  const name = $('#sheetName');
  const status = $('#sheetStatus');
  const a = G.selected;
  body.innerHTML = '';
  const head = sheet.querySelector('.sheet-head');
  head.querySelector('.portrait')?.remove();
  if (!a) {
    sheet.classList.add('idle');
    marker.visible = false;
    const waiting = G.queue.filter(Boolean).length;
    const seatedWaiting = G.customers.filter((c) => c.state === 'seated').length;
    const ready = G.chefs.find((c) => c.state === 'holding');
    const newT = G.tickets.filter((t) => t.status === 'new').length;
    name.textContent = ready ? `${ready.name} has food ready` : seatedWaiting ? 'A guest wants to order' : newT && G.chefs.some((c) => c.state === 'idle') ? 'An order needs cooking' : waiting ? 'Guest at the door' : 'Tap a guest or chef';
    status.textContent = ready ? 'Tap the chef to serve it' : seatedWaiting ? 'Tap the guest with the red notepad' : newT && G.chefs.some((c) => c.state === 'idle') ? 'Tap the chef, then build the recipe' : waiting ? 'Tap them to choose a seat' : 'Everyone takes their cue from you';
    return;
  }
  sheet.classList.remove('idle');
  marker.visible = true;
  const portrait = h('div', 'portrait', a.kind === 'chef' ? 'C' : a.name[0]);
  portrait.style.background = a.kind === 'chef' ? (a.idx ? '#627f1f' : '#1c1a17') : PORTRAIT[a.tIdx];
  head.prepend(portrait);
  name.textContent = a.name;

  if (a.kind === 'customer') {
    const st = {
      queue: 'Waiting at the door',
      toSeat: `Walking to seat ${a.seat?.id}`,
      seated: `Seat ${a.seat?.id} · ready to order`,
      ordered: `Seat ${a.seat?.id} · wants ${dishById[a.dish]?.name}`,
      eating: 'Eating…',
      paying: `Loved it! ${a.stars}★`,
      angry: 'Not happy',
      leaving: 'Heading home',
      storming: 'Leaving upset',
    }[a.state] || '';
    status.textContent = st;
    if (a.state === 'queue') {
      body.appendChild(h('div', 'hint', 'Choose a seat'));
      const g = h('div', 'grid c6');
      G.seats.forEach((s) => {
        const b = h('button', 'btn act', `${ico('seat')}${s.id}`);
        b.disabled = !!s.occupant;
        b.onclick = () => { a.seatAt(s); };
        g.appendChild(b);
      });
      body.appendChild(g);
      body.appendChild(h('div', 'empty', 'Seats 1–4 are at the counter. 5 and 6 are the side tables.'));
    } else if (a.state === 'seated') {
      const b = h('button', 'btn primary act wide', `${ico('pad')}Take order`);
      b.onclick = () => a.takeOrder();
      body.appendChild(b);
    } else if (a.state === 'ordered') {
      const d = dishById[a.dish];
      const card = h('div', 'slots');
      card.innerHTML = `<div class="target" style="margin-left:0"><img src="${ICONS[d.id]}"><small>Order<b>${d.name}</b>Seat ${a.seat.id}</small></div>`;
      body.appendChild(card);
      const holders = G.chefs.filter((c) => c.state === 'holding' && c.holding.dish === a.dish);
      const idle = G.chefs.find((c) => c.state === 'idle');
      if (holders.length && (a.ticket.status === 'new' || holders.some((c) => c.holding.ticket === a.ticket))) {
        const c = holders.find((x) => x.holding.ticket === a.ticket) || holders[0];
        const b = h('button', 'btn go act wide', `${ico('plate')}Serve with ${c.name}`);
        b.onclick = () => { c.serve(a.ticket); select(null); };
        body.appendChild(b);
      } else if (a.ticket.status === 'new' && idle) {
        const b = h('button', 'btn act wide', `${ico('knife')}Ask ${idle.name} to cook`);
        b.onclick = () => { idle.ui = { ticket: a.ticket, picks: [], peek: false }; select(idle); };
        body.appendChild(b);
      } else {
        body.appendChild(h('div', 'empty', a.ticket.status === 'cooking' ? 'The kitchen is on it.' : 'All chefs are busy — hang tight.'));
      }
    } else if (a.state === 'paying') {
      const b = h('button', 'btn gold act wide', `${coinIco()}Collect +${a.pay}`);
      b.onclick = () => a.collect();
      body.appendChild(b);
    } else {
      body.appendChild(h('div', 'empty', a.state === 'eating' ? 'Let them enjoy it.' : a.state === 'toSeat' ? 'They are on their way.' : 'Bye for now.'));
    }
    return;
  }

  // ---- chef
  if (a.state === 'busy') {
    status.textContent = a.task;
    body.appendChild(h('div', 'empty', 'Busy. Tap again when the bubble says READY.'));
    return;
  }
  if (a.state === 'holding') {
    const d = dishById[a.holding.dish];
    status.textContent = `${d.name} is ready`;
    const targets = G.tickets.filter((t) => t.dish === a.holding.dish && (t === a.holding.ticket || t.status === 'new'));
    if (targets.length) {
      body.appendChild(h('div', 'hint', 'Serve to'));
      const g = h('div', 'grid c2');
      targets.forEach((t) => {
        const b = h('button', 'btn go act wide', `${ico('plate')}Seat ${t.seat.id}`);
        b.onclick = () => { a.serve(t); select(null); };
        g.appendChild(b);
      });
      body.appendChild(g);
    } else {
      body.appendChild(h('div', 'empty', 'Nobody is waiting for this dish any more.'));
    }
    const row = h('div', 'row');
    const tr = h('button', 'btn small', `${ico('trash')}Throw away`);
    tr.onclick = () => a.trash();
    row.appendChild(tr);
    body.appendChild(row);
    return;
  }
  // idle chef
  const t = a.ui.ticket && G.tickets.includes(a.ui.ticket) && a.ui.ticket.status === 'new' ? a.ui.ticket : null;
  if (!t) {
    a.ui = { ticket: null, picks: [], peek: false };
    const open = G.tickets.filter((k) => k.status === 'new');
    status.textContent = open.length ? 'Which order should I cook?' : 'Waiting for orders';
    if (!open.length) {
      body.appendChild(h('div', 'empty', 'No orders yet. Seat a guest and take their order first.'));
      return;
    }
    const g = h('div', 'grid c4');
    open.forEach((k) => {
      const b = h('button', 'btn act', `<span class="tag">#${k.seat.id}</span><img src="${ICONS[k.dish]}"><span class="lbl">${dishById[k.dish].name}</span>`);
      b.onclick = () => { sfx.tap(); a.ui = { ticket: k, picks: [], peek: false }; renderSheet(); };
      g.appendChild(b);
    });
    body.appendChild(g);
    return;
  }
  const d = dishById[t.dish];
  status.textContent = `Build the ${d.name} for seat ${t.seat.id}`;
  const slots = h('div', 'slots');
  for (let i = 0; i < 3; i++) {
    const p = a.ui.picks[i];
    const s = h('div', 'slot' + (p ? ' full' : ''), p ? ING_SVG[p] : '');
    if (p) s.onclick = () => { a.ui.picks.splice(i, 1); sfx.clear(); renderSheet(); };
    slots.appendChild(s);
  }
  const tg = h('div', 'target', `<small>Order<b>${d.name}</b>#${t.seat.id}</small><img src="${ICONS[d.id]}">`);
  slots.appendChild(tg);
  body.appendChild(slots);
  // recipe hint
  const hint = h('div', 'hint');
  if (hintFree() || a.ui.peek) {
    hint.innerHTML = `Recipe <div class="mini">${d.recipe.map((i) => `<span>${ING_SVG[i]}</span>`).join('')}</div>`;
  } else {
    const pb = h('button', 'btn small', `Peek recipe ${coinIco()}${HINT_COST}`);
    pb.style.fontSize = '12px';
    pb.disabled = save.coins < HINT_COST;
    pb.onclick = () => { if (save.coins < HINT_COST) return; addCoins(-HINT_COST); a.ui.peek = true; sfx.tap(); renderSheet(); };
    hint.appendChild(pb);
  }
  body.appendChild(hint);
  const g = h('div', 'grid c6');
  INGREDIENTS.forEach((ing) => {
    const on = a.ui.picks.includes(ing.id);
    const b = h('button', 'btn ing' + (on ? ' on' : ''), `${ING_SVG[ing.id]}<span>${ing.name}</span>`);
    b.onclick = () => {
      if (on) { a.ui.picks = a.ui.picks.filter((x) => x !== ing.id); sfx.clear(); }
      else if (a.ui.picks.length < 3) { a.ui.picks.push(ing.id); sfx.add(); }
      renderSheet();
    };
    g.appendChild(b);
  });
  body.appendChild(g);
  const row = h('div', 'row');
  const back = h('button', 'btn small', 'Back');
  back.style.flex = '0 0 80px';
  back.onclick = () => { sfx.tap(); a.ui = { ticket: null, picks: [], peek: false }; renderSheet(); };
  const clear = h('button', 'btn small', 'Clear');
  clear.style.flex = '0 0 84px';
  clear.disabled = !a.ui.picks.length;
  clear.onclick = () => { a.ui.picks = []; sfx.clear(); renderSheet(); };
  const go = h('button', 'btn primary small', `${ico('knife')}Cook it`);
  go.disabled = !a.ui.picks.length;
  go.onclick = () => { sfx.select(); a.cook(t, a.ui.picks); select(null); };
  row.append(back, clear, go);
  body.appendChild(row);
}
$('#sheetClose').onclick = () => { sfx.tap(); select(null); };

/* ---------------- Picking ---------------- */
const raycaster = new THREE.Raycaster();
let down = null;
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  down = null;
  if (moved > 14 || !G.running || G.paused) return;
  pick(e.clientX, e.clientY);
});
function pickable() {
  return [...G.chefs, ...G.customers.filter((c) => !c.gone)];
}
function pick(x, y) {
  const list = pickable();
  const ndc = new THREE.Vector2((x / viewport.w) * 2 - 1, -(y / viewport.h) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(list.map((a) => a.hit), false);
  let agent = hits[0]?.object.userData.agent;
  if (!agent) {
    // forgiving fallback: nearest character to the tap on screen
    let best = 48, bestA = null;
    for (const a of list) {
      const s = a.screenPos(-a.headY * 0.45);
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < best) { best = d; bestA = a; }
    }
    agent = bestA;
  }
  if (agent) {
    if (agent.kind === 'customer' && agent.state === 'paying') { agent.collect(); return; }
    select(agent);
  } else select(null);
}
$('#bubbles').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.bubble.coin');
  if (!b) return;
  const c = G.customers.find((x) => x.bubble === b);
  c?.collect();
});

/* ---------------- Buttons ---------------- */
$('#btnEnter').onclick = () => { sfx.select(); startShift(); };
$('#btnRecipes').onclick = showRecipes;
$('#btnUpgrades').onclick = showUpgrades;
$('#btnSound').onclick = () => { save.sound = !soundOn(); setSound(save.sound); persist(); sfx.tap(); renderLobby(); };
$('#btnPause').onclick = showPause;
document.addEventListener('visibilitychange', () => {
  if (document.hidden && G.running && !G.paused && $('#modal').classList.contains('hidden')) showPause();
});
document.addEventListener('gesturestart', (e) => e.preventDefault());

/* =========================================================
   Main loop
   ========================================================= */
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!W) return;
  const paused = G.paused;
  if (!paused) clock += dt;

  if (G.running && !paused) {
    G.spawnTimer -= dt;
    if (G.spawnTimer <= 0 && G.spawned < G.total) {
      if (spawnCustomer()) G.spawnTimer = Math.max(5, 12.5 - save.level * 0.7) + Math.random() * 4;
      else G.spawnTimer = 1;
    }
  }
  if (!paused) {
    for (const c of G.chefs) c.update(dt);
    for (const c of G.customers) c.update(dt);
    for (const c of G.decor) { c.update(dt); c.setBubble('', '', ''); }
    for (let i = G.customers.length - 1; i >= 0; i--) {
      if (G.customers[i].remove) { G.customers[i].dispose(); G.customers.splice(i, 1); updateHUD(); }
    }
    if (G.running && !G.ended && G.spawned >= G.total && G.customers.length === 0) endShift();
  }
  // selection marker
  if (G.selected) {
    const p = G.selected.obj.position;
    marker.position.set(p.x, 0.05, p.z);
    marker.scale.setScalar(1 + Math.sin(clock * 6) * 0.05);
    marker.visible = true;
  }
  updateCamera(dt, clock);
  for (const a of [...G.chefs, ...G.customers]) a.positionBubble();
  for (const te of ticketEls) {
    const c = te.t.customer;
    if (c && te.bar) te.bar.style.width = `${Math.max(0, c.frac() * 100)}%`;
  }
  if (G.running) renderSheet();
  renderer.render(scene, camera);
}

/* =========================================================
   Boot
   ========================================================= */
const loadLines = ['Sharpening knives', 'Steaming rice', 'Slicing salmon', 'Hanging lanterns', 'Wiping the counter'];
let li = 0;
const lineTimer = setInterval(() => { $('#loadLabel').textContent = loadLines[++li % loadLines.length]; }, 900);

(async function boot() {
  try {
    const kit = import.meta.env.VITE_KIT || 'kit.glb';
    W = await loadWorld(`${import.meta.env.BASE_URL}${kit}`, (p) => { $('#loadFill').style.width = `${Math.round(Math.min(1, p) * 90)}%`; });
    scene.add(W.envGroup);
    ICONS = renderIcons(W.dishTemplates);
    $('#loadFill').style.width = '100%';
    ensureChefs();
    goLobby();
    camState.blend = 1;
    requestAnimationFrame(frame);
    setTimeout(() => {
      clearInterval(lineTimer);
      $('#loading').classList.add('hidden');
    }, 250);
  } catch (err) {
    console.error(err);
    $('#loadLabel').textContent = 'Could not load the shop. Restart the app.';
  }
})();

// expose for debugging / automated checks
window.__sushii = { G, save, select, startShift, spawnCustomer, addXp, endShift };
