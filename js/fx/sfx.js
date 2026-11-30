// 효과음: WebAudio 로 만든 짧은 소리 (파일 없음). 설정 "효과음"이 꺼져 있으면 아무 소리도 내지 않는다.
// BGM 이 생기면 window.__bgmGain(GainNode)을 넣어 두면 효과음이 날 때 잠깐 줄어든다 (덕킹). 지금은 BGM 이 없다.
import { App } from '../ui/app.js';

let ctx = null, master = null;
function ac() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination); } catch { ctx = null; }
  return ctx;
}
export function unlockAudio() { const c = ac(); if (c && c.state === 'suspended') c.resume().catch(() => { }); }
function tone(freq, dur, { type = 'sine', vol = 0.25, slide = 0, at = 0 } = {}) {
  const c = ac(); if (!c) return;
  const t0 = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.02);
}
export function duck(ms = 600) {
  const b = window.__bgmGain;
  if (!b || !b.gain || !ctx) return;
  const t = ctx.currentTime; b.gain.cancelScheduledValues(t); b.gain.setTargetAtTime(0.3, t, 0.03); b.gain.setTargetAtTime(1, t + ms / 1000, 0.15);
}
const SOUNDS = {
  start: () => { tone(220, 0.18, { type: 'sawtooth', vol: 0.12, slide: 300 }); tone(660, 0.1, { at: 0.12, vol: 0.12 }); },
  tap: () => tone(520, 0.05, { type: 'triangle', vol: 0.15 }),
  tick: () => tone(900, 0.03, { type: 'square', vol: 0.05 }),
  hit: () => { tone(160, 0.12, { type: 'sawtooth', vol: 0.2, slide: -80 }); },
  perfect: () => { [784, 988, 1319].forEach((f, i) => tone(f, 0.22, { at: i * 0.07, vol: 0.2 })); tone(2093, 0.4, { at: 0.2, vol: 0.1 }); },
  great: () => { [660, 880].forEach((f, i) => tone(f, 0.18, { at: i * 0.07, vol: 0.18 })); },
  good: () => tone(520, 0.16, { vol: 0.16 }),
  miss: () => { tone(220, 0.3, { type: 'sawtooth', vol: 0.16, slide: -120 }); },
  cut: () => { tone(300, 0.12, { type: 'sawtooth', vol: 0.1, slide: 500 }); },
};
export function sfx(name) {
  if (App.settings && App.settings.sfx === false) return;
  const f = SOUNDS[name]; if (!f) return;
  try { unlockAudio(); f(); if (['perfect', 'miss', 'start'].includes(name)) duck(); } catch { /* 소리가 안 나도 게임은 계속 */ }
}
