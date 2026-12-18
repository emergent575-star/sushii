import * as THREE from 'three';
import './style.css';
import { loadCat, CatAnimator } from './cat.js';
import { Level, OBSTACLE_INFO, PAL } from './world.js';
import { sfx, setSound, soundOn } from './audio.js';
import { ICONS, COIN, STAR, hydrateIcons } from './icons.js';

const $ = (id) => document.getElementById(id);
const MAX_LEVEL = 24;
const CAT_URL = import.meta.env.VITE_CAT || 'cat.glb';

/* ---------------- save ---------------- */
const SAVE_KEY = 'kawaii.save.v1';
const save = Object.assign(
  { unlocked: 1, level: 1, coins: 0, stars: {}, shield: 1, magnet: 0, lucky: 0, sound: true, hintSeen: false },
  (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } })(),
);
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };
setSound(save.sound);
const totalStars = () => Object.values(save.stars).reduce((a, b) => a + b, 0);

/* ---------------- renderer / scene ---------------- */
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(PAL.sky);
scene.fog = new THREE.Fog(PAL.sky, 22, 46);
scene.add(new THREE.HemisphereLight('#ffffff', '#f3b9c9', 2.1));
const sun = new THREE.DirectionalLight('#fff4e6', 1.6);
sun.position.set(4, 9, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
scene.add(sun, sun.target);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 120);
const camPos = new THREE.Vector3(1, 1, 5), camLook = new THREE.Vector3(0, 0.5, 0);
const camPosT = camPos.clone(), camLookT = camLook.clone();

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// soft blob shadow under the cat so it reads clearly on the checker ground
const blob = new THREE.Mesh(
  new THREE.CircleGeometry(0.42, 32),
  new THREE.MeshBasicMaterial({ color: '#2a1f2d', transparent: true, opacity: 0.18, depthWrite: false }),
);
blob.rotation.x = -Math.PI / 2;
blob.scale.set(1.25, 0.55, 1);
scene.add(blob);

/* ---------------- game state ---------------- */
let cat = null, anim = null, level = null;
let mode = 'loading'; // loading | lobby | intro | run | dead | win | paused
const P = { x: 0, y: 0, vy: 0, onGround: true, coyote: 0, buffer: 0, jumps: 0, holding: false, invuln: 0, dist: 0, deadT: 0, winT: 0 };
const HW = 0.3, HH = 0.62; // collision half-width and height of the cat
const GRAV = 26, JUMP_V = 8.2, DJUMP_V = 7.4;
let runCoins = 0, shieldsLeft = 0, introT = 0, runSpeed = 0, clock = 0, lobbyWaveT = 0;

function buildLevel(n) {
  level?.dispose();
  level = new Level(n, scene);
  level.group.traverse((o) => { if (o.isMesh && o.geometry?.type !== 'PlaneGeometry') { o.castShadow = o.position.y > -1; o.receiveShadow = true; } else if (o.isMesh) o.receiveShadow = true; });
}

/* ---------------- UI helpers ---------------- */
const show = (id, on) => $(id).classList.toggle('hidden', !on);
function refreshLobby() {
  $('lobbyLevel').textContent = save.unlocked;
  $('lobbyStars').textContent = totalStars();
  $('lobbyCoins').textContent = save.coins;
  $('playSub').textContent = `Level ${save.level}`;
}
function bump(el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
function stamp(text) {
  const s = $('stamp');
  s.textContent = text;
  s.classList.remove('hidden');
  s.style.animation = 'none'; void s.offsetWidth; s.style.animation = '';
}

let modalOnClose = null;
function openModal(title, html, { tone = '', closable = true, onClose = null } = {}) {
  $('modalTitle').textContent = title;
  const head = document.querySelector('.panel-head');
  head.className = 'panel-head' + (tone ? ' ' + tone : '');
  $('modalBody').innerHTML = html;
  $('modalClose').classList.toggle('hidden', !closable);
  const panel = document.querySelector('.panel');
  panel.style.animation = 'none'; void panel.offsetWidth; panel.style.animation = '';
  hydrateIcons($('modalBody'));
  modalOnClose = onClose;
  show('modal', true);
}
function closeModal() { show('modal', false); const f = modalOnClose; modalOnClose = null; f?.(); }
$('modalClose').addEventListener('click', () => { sfx.tap(); closeModal(); });

/* ---------------- shop ---------------- */
const SHOP = [
  { id: 'shield', name: 'Bubble shield', ico: 'shield', tone: 'var(--lilac)', desc: 'Blocks one bump. Used up when hit.', price: () => 60, max: 9, consumable: true },
  { id: 'magnet', name: 'Coin magnet', ico: 'magnet', tone: 'var(--mint)', desc: 'Pulls nearby coins to you.', price: (l) => [80, 160, 320][l], max: 3 },
  { id: 'lucky', name: 'Lucky paws', ico: 'paw', tone: 'var(--butter)', desc: 'Every coin is worth more.', price: (l) => [100, 220, 450][l], max: 3 },
];
const magnetRadius = () => [0.55, 1.4, 2.1, 2.9][save.magnet];
const coinValue = () => 1 + save.lucky;

function openShop() {
  const rows = SHOP.map((it) => {
    const lv = save[it.id];
    const maxed = lv >= it.max;
    const price = maxed ? 0 : it.price(lv);
    const pips = it.consumable
      ? `<small>You have <b style="display:inline;font-family:var(--display)">${lv}</b></small>`
      : `<div class="pips">${Array.from({ length: it.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>`;
    return `<div class="shop-item">
      <div class="s-ico" style="background:${it.tone}"><i class="ico" data-ico="${it.ico}"></i></div>
      <div class="s-info"><b>${it.name}</b><small>${it.desc}</small>${pips}</div>
      <button class="btn ${maxed ? '' : 'butter'}" data-buy="${it.id}" ${maxed || save.coins < price ? 'disabled' : ''}>
        ${maxed ? 'Max' : `<span class="coin-ico" style="width:18px;height:18px"></span>${price}`}</button>
    </div>`;
  }).join('');
  openModal('Shop', `<div class="col"><div class="wallet"><span class="coin-ico"></span>${save.coins}</div>${rows}</div>`, { tone: 'butter' });
  $('modalBody').querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => {
    const it = SHOP.find((s) => s.id === b.dataset.buy);
    const price = it.price(save[it.id]);
    if (save.coins < price || save[it.id] >= it.max) return;
    save.coins -= price;
    save[it.id]++;
    persist();
    sfx.buy();
    refreshLobby();
    openShop();
  }));
}

/* ---------------- levels ---------------- */
function openLevels() {
  const cells = [];
  for (let n = 1; n <= MAX_LEVEL; n++) {
    const st = save.stars[n] || 0;
    const locked = n > save.unlocked;
    const cls = n === save.level ? 'cur' : st ? 'done' : '';
    cells.push(`<button class="btn lvbtn ${cls}" data-lv="${n}" ${locked ? 'disabled' : ''}>
      ${locked ? `<i class="ico" data-ico="lock"></i>` : n}
      <span class="mini-stars">${locked ? '' : [0, 1, 2].map((i) => STAR(i < st)).join('')}</span></button>`);
  }
  const next = OBSTACLE_INFO.find((o) => o.from > save.unlocked);
  const tip = next ? `<p class="credit" style="text-align:center">${next.name} show up from level ${next.from}.</p>` : '';
  openModal('Levels', `<div class="col"><div class="lvgrid">${cells.join('')}</div>${tip}</div>`, { tone: 'mint' });
  $('modalBody').querySelectorAll('[data-lv]').forEach((b) => b.addEventListener('click', () => {
    sfx.tap();
    save.level = +b.dataset.lv;
    persist();
    closeModal();
    enterLobby(true);
  }));
}

/* ---------------- settings ---------------- */
function openSettings() {
  openModal('Settings', `<div class="col">
    <button class="btn toggle" id="tSound"><span style="display:flex;gap:10px;align-items:center"><i class="ico" data-ico="sound"></i>Sound</span><span class="pill ${soundOn() ? '' : 'off'}">${soundOn() ? 'On' : 'Off'}</span></button>
    <button class="btn" id="tReset">Reset progress</button>
    <p class="credit"><b>Credits</b><br>Cat model: “Cute Cartoon Cat Low Poly Game Ready” by
      <a href="https://sketchfab.com/Hdjusj" target="_blank" rel="noopener">3Dima</a>, licensed
      <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>.
      Rigged and animated for Kawaii.<br>Fonts: Bungee and Outfit (SIL OFL).</p>
  </div>`, { tone: 'lilac' });
  $('tSound').addEventListener('click', () => { save.sound = !save.sound; setSound(save.sound); persist(); sfx.tap(); openSettings(); });
  $('tReset').addEventListener('click', (e) => {
    if (e.currentTarget.dataset.sure) {
      localStorage.removeItem(SAVE_KEY);
      Object.assign(save, { unlocked: 1, level: 1, coins: 0, stars: {}, shield: 1, magnet: 0, lucky: 0, hintSeen: false });
      persist(); refreshLobby(); closeModal(); enterLobby(true);
    } else { e.currentTarget.dataset.sure = '1'; e.currentTarget.textContent = 'Tap again to reset'; e.currentTarget.classList.add('pink'); }
  });
}

/* ---------------- flow ---------------- */
function placeCat(x, y) {
  P.x = x; P.y = y;
  anim.root.position.set(x, y, 0);
}
function enterLobby(rebuild) {
  mode = 'lobby';
  if (rebuild || !level || level.n !== save.level) buildLevel(save.level);
  P.vy = 0; P.onGround = true; P.invuln = 0; P.jumps = 0;
  placeCat(0, 0);
  anim.setState('idle');
  anim.vy = 0; anim.speed = 0;
  anim.cat.mesh.visible = true;
  show('hud', false); show('lobby', true); show('modal', false);
  $('lobby').classList.remove('enter-up'); void $('lobby').offsetWidth; $('lobby').classList.add('enter-up');
  refreshLobby();
}
function startRun() {
  sfx.go();
  mode = 'intro';
  introT = 0;
  runCoins = 0;
  shieldsLeft = save.shield;
  P.dist = 0;
  if (level.n !== save.level || level.coins.some((c) => c.taken)) buildLevel(save.level);
  placeCat(0, 0);
  show('lobby', false); show('hud', true);
  $('hudLevel').textContent = `LV ${level.n}`;
  $('hudCoins').textContent = '0';
  updateShieldBadge();
  if (!save.hintSeen) show('hint', true);
}
function updateShieldBadge() {
  show('shieldBadge', shieldsLeft > 0);
  $('shieldCount').textContent = shieldsLeft;
}

function starsFor() {
  const frac = level.totalCoins ? runCoins / level.totalCoins : 1;
  return 1 + (frac >= 0.5 ? 1 : 0) + (frac >= 0.85 ? 1 : 0);
}
function finishWin() {
  const st = starsFor();
  const prev = save.stars[level.n] || 0;
  const bonus = 10 + level.n * 5 + Math.max(0, st - prev) * 15;
  const earned = runCoins * coinValue() + bonus;
  save.stars[level.n] = Math.max(prev, st);
  save.coins += earned;
  save.shield = shieldsLeft;
  if (level.n === save.unlocked && save.unlocked < MAX_LEVEL) save.unlocked++;
  const hasNext = level.n < MAX_LEVEL;
  persist();
  sfx.win();
  openModal('Cleared!', `<div class="col">
    <div class="big-stars">${[0, 1, 2].map((i) => `<span>${STAR(i < st)}</span>`).join('')}</div>
    <div class="cells">
      <div class="cell"><b>${runCoins}/${level.totalCoins}</b><small>Coins grabbed</small></div>
      <div class="cell"><b>+${bonus}</b><small>Finish bonus</small></div>
    </div>
    <div class="result"><span class="coin-ico"></span>+${earned}</div>
    <div class="row2">
      <button class="btn" id="mHome"><i class="ico" data-ico="home"></i>Home</button>
      ${hasNext ? `<button class="btn pink" id="mNext">Next<i class="ico" data-ico="next"></i></button>` : `<button class="btn pink" id="mAgain"><i class="ico" data-ico="retry"></i>Again</button>`}
    </div></div>`, { tone: 'mint', closable: false });
  $('mHome').addEventListener('click', () => { sfx.tap(); enterLobby(true); });
  $('mNext')?.addEventListener('click', () => { sfx.tap(); save.level = level.n + 1; persist(); show('modal', false); buildLevel(save.level); startRun(); });
  $('mAgain')?.addEventListener('click', () => { sfx.tap(); show('modal', false); buildLevel(save.level); startRun(); });
}
function finishFail(reason) {
  save.shield = shieldsLeft;
  const keep = Math.floor(runCoins * coinValue() * 0.5);
  save.coins += keep;
  persist();
  const pct = Math.round(Math.min(1, P.x / level.finishX) * 100);
  openModal('Oops!', `<div class="col">
    <p style="text-align:center;font-weight:700">${reason}</p>
    <div class="cells">
      <div class="cell"><b>${pct}%</b><small>Of the way</small></div>
      <div class="cell"><b>+${keep}</b><small>Coins kept</small></div>
    </div>
    <div class="row2">
      <button class="btn" id="mHome"><i class="ico" data-ico="home"></i>Home</button>
      <button class="btn pink" id="mRetry"><i class="ico" data-ico="retry"></i>Retry</button>
    </div></div>`, { closable: false });
  $('mHome').addEventListener('click', () => { sfx.tap(); enterLobby(true); });
  $('mRetry').addEventListener('click', () => { sfx.tap(); show('modal', false); buildLevel(save.level); startRun(); });
}
function pause() {
  if (mode !== 'run' && mode !== 'intro') return;
  const resumeMode = mode;
  mode = 'paused';
  openModal('Paused', `<div class="col">
    <button class="btn pink" id="mResume"><i class="ico" data-ico="play"></i>Resume</button>
    <div class="row2">
      <button class="btn" id="mHome"><i class="ico" data-ico="home"></i>Home</button>
      <button class="btn" id="mRetry"><i class="ico" data-ico="retry"></i>Restart</button>
    </div></div>`, { onClose: () => { if (mode === 'paused') mode = resumeMode; } });
  $('mResume').addEventListener('click', () => { sfx.tap(); closeModal(); });
  $('mHome').addEventListener('click', () => { sfx.tap(); modalOnClose = null; enterLobby(true); });
  $('mRetry').addEventListener('click', () => { sfx.tap(); modalOnClose = null; show('modal', false); buildLevel(save.level); startRun(); });
}

/* ---------------- input ---------------- */
function press() {
  if (mode === 'run' || mode === 'intro') {
    P.holding = true;
    P.buffer = 0.13;
    if (!save.hintSeen && mode === 'run') { save.hintSeen = true; persist(); show('hint', false); }
  }
}
function release() { P.holding = false; }
canvas.addEventListener('pointerdown', (e) => {
  if (mode === 'lobby') {
    // tap the cat: little hop, meow, happy wiggle
    const r = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const hit = ray.ray.distanceToPoint(new THREE.Vector3(P.x, 0.45, 0)) < 0.75;
    if (hit && P.onGround) {
      sfx.meow();
      P.vy = 5.5; P.onGround = false;
      anim.takeoff(Math.random() < 0.5);
      anim.setState('air');
      lobbyWaveT = 2.2;
    }
    return;
  }
  press();
});
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); if (mode === 'lobby') startRun(); else press(); }
  if (e.code === 'Escape') pause();
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space' || e.code === 'ArrowUp') release(); });
$('btnPlay').addEventListener('click', () => { if (mode === 'lobby') startRun(); });
$('btnLevels').addEventListener('click', () => { sfx.tap(); openLevels(); });
$('btnShop').addEventListener('click', () => { sfx.tap(); openShop(); });
$('btnSettings').addEventListener('click', () => { sfx.tap(); openSettings(); });
$('btnPause').addEventListener('click', () => { sfx.tap(); pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

/* ---------------- physics ---------------- */
function supportAt(x, yPrev, y) {
  // highest surface under the cat that it crossed this frame (or is resting on)
  let best = -Infinity;
  if (level.groundAt(x, HW * 0.55) && yPrev >= -0.05) best = 0;
  for (const s of level.solids) {
    if (x + HW * 0.75 > s.x0 && x - HW * 0.75 < s.x1 && yPrev >= s.top - 0.06 && y <= s.top + 0.001) best = Math.max(best, s.top);
  }
  return best;
}
function hurt(reason, knock = true) {
  if (P.invuln > 0) return false;
  if (shieldsLeft > 0) {
    shieldsLeft--;
    updateShieldBadge();
    sfx.shield();
    P.invuln = 1.1;
    P.vy = Math.max(P.vy, 7.5);
    P.onGround = false;
    anim.takeoff(true);
    anim.setState('air');
    stamp('Saved!');
    return false;
  }
  sfx.hit();
  mode = 'dead';
  P.deadT = 0;
  P.deadReason = reason;
  P.vy = knock ? 6 : P.vy;
  anim.setState('hurt');
  return true;
}
function doJump(double) {
  P.vy = double ? DJUMP_V : JUMP_V;
  P.onGround = false;
  P.coyote = 0;
  P.buffer = 0;
  P.jumps = double ? 2 : 1;
  anim.takeoff(double);
  anim.setState('air');
  double ? sfx.flip() : sfx.jump();
}
function stepRun(dt) {
  runSpeed += (level.speed - runSpeed) * Math.min(1, dt * 3);
  const xPrev = P.x; let yPrev = P.y;
  P.x += runSpeed * dt;
  P.invuln = Math.max(0, P.invuln - dt);

  // jump input: buffered, with coyote time, second jump flips
  P.buffer = Math.max(0, P.buffer - dt);
  P.coyote = P.onGround ? 0.1 : Math.max(0, P.coyote - dt);
  if (P.buffer > 0) {
    if (P.onGround || P.coyote > 0) doJump(false);
    else if (P.jumps < 2) doJump(true);
  }
  // short hop when released early
  if (!P.holding && P.vy > 3 && P.jumps === 1) P.vy -= GRAV * 0.9 * dt;

  // side bumps into solids
  for (const s of level.solids) {
    if (xPrev + HW <= s.x0 + 0.02 && P.x + HW > s.x0 && P.y < s.top - 0.001 && P.y + HH > s.bottom) {
      // ledge assist: if the paws are nearly over the top, hop up onto it instead of bonking
      if (P.y > s.top - 0.3 && !level.solids.some((o) => o !== s && o.bottom >= s.top - 0.01 && o.x0 < s.x0 + 0.1 && o.x1 > s.x0)) {
        P.y = yPrev = s.top; P.vy = Math.max(0, P.vy); continue;
      }
      if (hurt('Bonk! You ran into a crate.')) { P.x = s.x0 - HW; return; }
    }
  }

  // vertical
  const wasGround = P.onGround;
  P.vy -= GRAV * dt;
  P.y += P.vy * dt;
  const sup = supportAt(P.x, yPrev, P.y);
  if (P.vy <= 0 && sup > -Infinity && P.y <= sup) {
    if (!wasGround) {
      const impact = -P.vy;
      anim.land(impact * 0.6);
      sfx.land();
      anim.setState('run');
    }
    P.y = sup; P.vy = 0; P.onGround = true; P.jumps = 0;
  } else if (P.y > sup + 0.02 || sup === -Infinity) {
    if (wasGround) { P.onGround = false; P.jumps = 1; anim.setState('air'); }
  }
  if (P.y < -2.2) { if (hurt('You fell down a gap!', false)) { P.vy = Math.min(P.vy, -2); } else { P.y = 0.3; P.vy = 9; } return; }

  // hazards
  const shrink = 0.06;
  for (const h of level.hazards) {
    if (Math.abs(P.x - h.x) < HW + h.hw - shrink && P.y < h.y + h.hh - shrink && P.y + HH > h.y - h.hh + shrink) {
      const names = { hurdle: 'Tripped over a hurdle!', spikes: 'Ouch, spikes!', ball: 'Bowled over by a ball!', bee: 'A bee got you!' };
      if (hurt(names[h.kind] || 'Ouch!')) return;
    }
  }

  // coins with magnet
  const R = magnetRadius();
  for (const c of level.coins) {
    if (c.taken) continue;
    const dx = c.x - P.x, dy = c.y - (P.y + 0.35);
    const d = Math.hypot(dx, dy);
    if (d < R && save.magnet > 0) { const k = Math.min(1, dt * 9); c.x -= dx * k; c.y -= dy * k; }
    if (d < 0.5) {
      c.taken = true;
      c.obj.visible = false;
      runCoins++;
      $('hudCoins').textContent = runCoins;
      bump($('hudCoinChip'));
      sfx.coin();
    }
  }

  // finish
  if (P.x >= level.finishX) {
    mode = 'win';
    P.winT = 0;
    stamp('Yay!');
  }
}

/* ---------------- loop ---------------- */
const tmp = new THREE.Vector3();
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(1 / 30, (now - last) / 1000);
  last = now;
  clock += dt;
  if (!anim) return;

  const portrait = camera.aspect;
  if (mode === 'lobby') {
    // little hop physics for tapping the cat
    if (!P.onGround) {
      P.vy -= GRAV * dt; P.y += P.vy * dt;
      if (P.y <= 0) { P.y = 0; anim.land(-P.vy * 0.5); P.vy = 0; P.onGround = true; anim.setState('wave'); sfx.land(); }
    }
    lobbyWaveT -= dt;
    if (P.onGround && lobbyWaveT <= 0 && anim.state === 'wave') anim.setState('idle');
    anim.vy = P.vy;
    anim.root.position.set(P.x, P.y, 0);
    anim.root.rotation.y += (-Math.PI / 2 + 0.55 - anim.root.rotation.y) * Math.min(1, dt * 6);
    camPosT.set(P.x - 0.1, 1.2, 4.6 / Math.min(1, portrait * 1.9));
    camLookT.set(P.x - 0.05, 0.6, 0);
    camera.fov = 40;
  } else {
    if (mode === 'intro') {
      introT += dt;
      anim.root.rotation.y += (0 - anim.root.rotation.y) * Math.min(1, dt * 7);
      const n = 3 - Math.floor(introT / 0.55);
      if (introT === dt || Math.floor((introT - dt) / 0.55) !== Math.floor(introT / 0.55)) {
        if (n >= 1) { stamp(String(n)); sfx.count(); } else { stamp('Go!'); sfx.go(); }
      }
      if (introT > 3 * 0.55) { mode = 'run'; runSpeed = 0; anim.setState('run'); P.onGround = true; P.jumps = 0; }
      if (P.buffer > 0) P.buffer = 0;
    } else if (mode === 'run') {
      stepRun(dt);
    } else if (mode === 'dead') {
      P.deadT += dt;
      P.vy -= GRAV * dt;
      P.y += P.vy * dt;
      P.x -= dt * 1.2 * Math.max(0, 1 - P.deadT);
      if (P.y < 0 && level.groundAt(P.x, 0.2) && P.vy < 0 && P.y > -0.4) { P.y = 0; P.vy = 0; }
      if (P.deadT > 1.1 && P.deadT - dt <= 1.1) finishFail(P.deadReason);
    } else if (mode === 'win') {
      P.winT += dt;
      runSpeed *= Math.max(0, 1 - dt * 2.2);
      P.x += runSpeed * dt;
      P.vy -= GRAV * dt; P.y += P.vy * dt;
      if (P.y <= 0) { if (P.vy < -1) anim.land(-P.vy * 0.5); P.y = 0; P.vy = 0; }
      if (runSpeed < 1 && anim.state !== 'wave') { anim.setState('wave'); }
      anim.root.rotation.y += (-Math.PI / 2 + 0.55 - anim.root.rotation.y) * Math.min(1, dt * (runSpeed < 1 ? 4 : 0));
      if (P.winT > 2.0 && P.winT - dt <= 2.0) finishWin();
    }
    if (mode !== 'paused') {
      anim.vy = P.vy;
      anim.speed = runSpeed;
      anim.root.position.set(P.x, P.y, 0);
      // invulnerability blink
      anim.cat.mesh.visible = P.invuln <= 0 || Math.floor(clock * 14) % 2 === 0;
    }
    // side-on camera: keep enough ground ahead visible in portrait
    const viewW = 4.9;
    const fov = 40;
    const dist = viewW / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * camera.aspect);
    const ahead = viewW * 0.26;
    // ground sits a bit below the middle of the screen; the camera rises a touch when the cat climbs
    const camY = 2.0 + Math.max(0, P.y - 1.0) * 0.6;
    camPosT.set(P.x + ahead, camY + 1.1, Math.min(dist, 20));
    camLookT.set(P.x + ahead, camY, 0);
    camera.fov = fov;
    if (mode === 'win') { camPosT.set(P.x + 0.4, 1.4, 5.2 / Math.min(1, portrait * 1.9)); camLookT.set(P.x + 0.2, 0.65, 0); }
  }
  if (mode !== 'paused') {
    level.update(dt, clock, P.x);
    anim.update(dt);
  }
  const k = mode === 'intro' || mode === 'win' || mode === 'lobby' ? 3.2 : 9;
  camPos.lerp(camPosT, Math.min(1, dt * k));
  camLook.lerp(camLookT, Math.min(1, dt * k));
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  camera.updateProjectionMatrix();

  // shadow follows
  const groundY = level.groundAt(P.x, 0.1) ? 0 : -10;
  let surf = groundY;
  for (const s of level.solids) if (P.x > s.x0 && P.x < s.x1 && s.top <= P.y + 0.01) surf = Math.max(surf, s.top);
  blob.position.set(P.x, surf + 0.01, 0);
  const hgt = Math.max(0, P.y - surf);
  const sh = Math.max(0.35, 1 - hgt * 0.35);
  blob.scale.set(1.25 * sh, 0.55 * sh, 1);
  blob.visible = surf > -5;
  sun.position.set(P.x + 4, 9, 6);
  sun.target.position.set(P.x, 0, 0);

  renderer.render(scene, camera);
}

/* ---------------- boot ---------------- */
hydrateIcons();
(async () => {
  const fill = $('loadFill');
  cat = await loadCat(CAT_URL, (p) => { fill.style.width = `${Math.min(95, p * 95)}%`; });
  cat.mesh.castShadow = true;
  anim = new CatAnimator(cat);
  scene.add(anim.root);
  fill.style.width = '100%';
  enterLobby(true);
  camPos.copy(camPosT.set(-0.1, 1.2, 5)); camLook.copy(camLookT.set(-0.05, 0.6, 0));
  setTimeout(() => show('loading', false), 250);
  requestAnimationFrame((t) => { last = t; frame(t); });
})();

// expose a tiny hook for automated checks
window.__kawaii = { P, get mode() { return mode; }, get level() { return level; }, save, press, release, startRun };
