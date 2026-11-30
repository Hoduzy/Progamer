// 미니게임 실행기: 시작 연출(0.5초) → 플레이(3.3초 이내, 시간이 다 되면 무조건 판정) → 결과 표시(0.5초)
//   runMinigame({ host, id, me, champ, userState, rng, first }) → Promise<{ score, grade, ms, auto: false }>
//   autoScore(id, me, userState, rng)                          → { score, grade, auto: true }   (자동 모드: 기대값 - 10점)
// 점수 0~100 → 엔진의 성공 확률 보정: p + (점수 - 50) × CONFIG.minigame.pFactor
import { CONFIG } from '../config.js';
import { clamp } from '../core/util.js';
import { GAMES } from './games.js';
import { sfx } from '../fx/sfx.js';

const C = () => CONFIG.minigame;
export const gradeOf = score => (score >= C().grades.perfect ? 'PERFECT' : score >= C().grades.great ? 'GREAT' : score >= C().grades.good ? 'GOOD' : 'MISS');
export const pBonusOf = score => Math.round((score - 50) * C().pFactor * 10) / 10;

// ---------- 난이도: 관련 능력치·챔피언 숙련도·컨디션·피로·멘탈 ----------
export function skillOf(def, me, userState = {}) {
  const st = me.st || me.stats || {};
  const vals = def.stats.map(k => (st[k] != null ? st[k] : 60));
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const mastery = me.mastery != null ? me.mastery : 60;
  let s = clamp(((avg - 45) / 50) * 0.8 + ((mastery - 40) / 60) * 0.2, 0, 1);
  const cond = userState.condition != null ? userState.condition : 70, fat = userState.fatigue != null ? userState.fatigue : 30, men = userState.mental != null ? userState.mental : 60;
  s += clamp(((cond - 70) / 10) * 0.02 - (Math.max(0, fat - 30) / 10) * 0.015 + ((men - 60) / 10) * 0.01, -0.12, 0.12);
  return clamp(s, 0, 1);
}
export function difficultyOf(def, me, userState) {
  const skill = skillOf(def, me, userState), D = C().diff;
  return { skill, zone: D.zone[0] + (D.zone[1] - D.zone[0]) * skill, speed: D.speed[0] - (D.speed[0] - D.speed[1]) * skill };
}
export const expectedScore = skill => C().expect[0] + (C().expect[1] - C().expect[0]) * skill;
// 자동 모드: 능력치 기준 기대값에서 autoPenalty 만큼 낮게 (+ 작은 편차)
export function autoScore(id, me, userState, rng) {
  const def = GAMES[id], d = difficultyOf(def, me, userState);
  const noise = rng && rng.normal ? rng.normal(0, C().autoNoise) : 0;
  const score = Math.round(clamp(expectedScore(d.skill) - C().autoPenalty + noise, 0, 100));
  return { score, grade: gradeOf(score), auto: true, skill: d.skill };
}

// ---------- 실행 ----------
export function runMinigame({ host, id, me, champ, userState = {}, rng, first = false, level = 1 }) {
  const def = GAMES[id];
  const diff = difficultyOf(def, me, userState);
  const t0 = performance.now();
  const el = document.createElement('div');
  el.className = 'mgp start';
  el.style.setProperty('--mg', def.color);
  el.innerHTML = `<div class="mgp-dim"></div><div class="mgp-frame"><div class="mgp-head"><span class="mgp-ic">${def.icon}</span><b>${def.name}</b><span class="mgp-tm"><i></i></span></div>
    <div class="mgp-hint">${def.hint}</div><div class="mgp-stage" id="mgp-stage"></div></div><div class="mgp-res"></div>`;
  host.appendChild(el);
  const stage = el.querySelector('#mgp-stage'), bar = el.querySelector('.mgp-tm i'), resEl = el.querySelector('.mgp-res');
  const T = { start: C().startMs, play: C().playMs, result: C().resultMs, intro: first ? C().introMs : 0 };
  return new Promise(resolve => {
    let inst = null, playT = 0, raf = 0, ended = false, timers = [];
    const later = (fn, ms) => { const id2 = setTimeout(fn, ms); timers.push(id2); return id2; };
    const cleanup = () => { cancelAnimationFrame(raf); timers.forEach(clearTimeout); };
    const finish = score => {
      if (ended) return; ended = true;
      cancelAnimationFrame(raf);
      score = Math.round(clamp(score, 0, 100));
      const grade = gradeOf(score);
      sfx(grade === 'PERFECT' ? 'perfect' : grade === 'GREAT' ? 'great' : grade === 'GOOD' ? 'good' : 'miss');
      el.classList.add('done', 'g-' + grade.toLowerCase());
      resEl.innerHTML = `<b>${grade}</b><span>${score}점</span>`;
      if (inst && inst.freeze) inst.freeze();
      later(() => { cleanup(); el.classList.add('out'); setTimeout(() => el.remove(), 120); resolve({ score, grade, ms: Math.round(performance.now() - t0), auto: false }); }, T.result);
    };
    // 시작 연출: 화면이 어두워지고 테마 색 테두리가 번쩍이며 0.5초 안에 시작 (처음 한 번은 안내를 1초 더 보여 준다)
    sfx('start');
    later(() => {
      el.classList.remove('start'); el.classList.add('play');
      const tp = performance.now();
      const ctx = {
        stage, diff, rng, me, champ, level, def,
        t: () => performance.now() - tp,
        done: finish,
        raf: fn => { const loop = now => { if (ended) return; fn(now - tp); raf = requestAnimationFrame(loop); }; raf = requestAnimationFrame(loop); },
        size: () => { const r = stage.getBoundingClientRect(); return { w: r.width || 300, h: r.height || 200, left: r.left, top: r.top }; },
        // 터치·마우스 공통 포인터 (0~1 좌표)
        bind(target, { down, move, up }) {
          const norm = e => { const r = target.getBoundingClientRect(); return { x: (e.clientX - r.left) / (r.width || 1), y: (e.clientY - r.top) / (r.height || 1), px: e.clientX, py: e.clientY, e }; };
          if (down) target.addEventListener('pointerdown', e => { e.preventDefault(); try { target.setPointerCapture(e.pointerId); } catch { /* 무시 */ } sfx('tap'); down(norm(e)); });
          if (move) target.addEventListener('pointermove', e => { e.preventDefault(); move(norm(e)); });
          if (up) { target.addEventListener('pointerup', e => { e.preventDefault(); up(norm(e)); }); target.addEventListener('pointercancel', e => up(norm(e))); }
        },
      };
      bar.style.transition = `width ${T.play}ms linear`; void bar.offsetWidth; bar.style.width = '0%';
      inst = def.start(ctx);
      later(() => { if (!ended) finish(inst && inst.end ? inst.end() : 0); }, T.play);       // 시간이 다 되면 무조건 판정
    }, T.start + T.intro);
  });
}
