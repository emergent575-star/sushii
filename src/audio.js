// Tiny synthesized sound effects (no files needed).
let ctx = null;
let enabled = true;

export function setSound(on) { enabled = on; }
export function soundOn() { return enabled; }

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'square', vol = 0.08, when = 0, slide = 0) {
  if (!enabled) return;
  const a = ac();
  if (!a) return;
  const t = a.currentTime + when;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sfx = {
  tap: () => tone(660, 0.06, 'square', 0.04),
  select: () => { tone(520, 0.05, 'triangle', 0.08); tone(780, 0.07, 'triangle', 0.07, 0.04); },
  add: () => tone(880, 0.06, 'triangle', 0.08),
  clear: () => tone(300, 0.08, 'square', 0.04, 0, 0.6),
  coin: () => { tone(988, 0.08, 'square', 0.05); tone(1319, 0.22, 'square', 0.05, 0.07); },
  good: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'triangle', 0.08, i * 0.07)); },
  bad: () => { tone(220, 0.25, 'sawtooth', 0.05, 0, 0.7); tone(165, 0.3, 'sawtooth', 0.04, 0.12, 0.7); },
  bell: () => { tone(1568, 0.5, 'sine', 0.08); tone(2093, 0.4, 'sine', 0.04, 0.02); },
  chop: () => tone(180 + Math.random() * 60, 0.04, 'square', 0.03, 0, 0.5),
  level: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.22, 'square', 0.05, i * 0.09)); },
  door: () => { tone(1175, 0.18, 'sine', 0.07); tone(880, 0.3, 'sine', 0.07, 0.14); },
};
