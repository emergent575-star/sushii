// Small synthesized sound effects, no audio files.
let ctx = null;
let enabled = true;
export const setSound = (on) => { enabled = on; };
export const soundOn = () => enabled;

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(freq, dur, type = 'square', vol = 0.06, when = 0, slide = 0) {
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
  g.gain.linearRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
export const sfx = {
  tap: () => tone(700, 0.05, 'square', 0.035),
  jump: () => tone(420, 0.16, 'triangle', 0.09, 0, 1.9),
  flip: () => { tone(520, 0.12, 'triangle', 0.08, 0, 2.2); tone(900, 0.14, 'sine', 0.05, 0.06, 1.6); },
  land: () => tone(140, 0.07, 'sine', 0.08, 0, 0.6),
  coin: () => { tone(1320, 0.06, 'square', 0.04); tone(1760, 0.12, 'square', 0.04, 0.05); },
  hit: () => { tone(260, 0.22, 'sawtooth', 0.06, 0, 0.4); tone(180, 0.25, 'square', 0.04, 0.05, 0.5); },
  shield: () => { tone(880, 0.1, 'sine', 0.08, 0, 0.5); tone(660, 0.18, 'sine', 0.06, 0.06, 0.5); },
  go: () => { tone(660, 0.1, 'square', 0.05); tone(990, 0.18, 'square', 0.05, 0.1); },
  count: () => tone(520, 0.09, 'square', 0.04),
  win: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.2, 'square', 0.045, i * 0.09)); },
  buy: () => { tone(988, 0.08, 'square', 0.05); tone(1480, 0.2, 'square', 0.05, 0.07); },
  meow: () => { tone(700, 0.25, 'triangle', 0.07, 0, 1.4); tone(980, 0.2, 'triangle', 0.05, 0.12, 0.7); },
};
