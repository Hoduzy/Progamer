// 결과 재생 무대: playback.js 가 만든 대본(steps)을 화면에 그린다.
// 미니맵이 화면 가운데로 커지고 → 장면 위치로 3배 확대 → 대본 재생 → 줌아웃. 탭하면 건너뛴다.
//   playResult({ host, snap, script, bgHTML, icon, onDone }) → { skip() }
import { SIDE_COLOR } from './playback.js';

const ZOOM = 3;
const TIMES = { full: { ZIN: 500, ZOUT: 420, GROW: 380 }, quick: { ZIN: 200, ZOUT: 180, GROW: 100 } };
const pc = v => (v * 100).toFixed(2) + '%';

export function playResult({ host, snap, script, bgHTML, icon, onDone, quick = false }) {
  const { ZIN, ZOUT, GROW } = quick ? TIMES.quick : TIMES.full;
  const A = snap.actors, loc = snap.loc;
  const root = document.createElement('div');
  root.className = 'pb';
  root.innerHTML = `<div class="pb-dim"></div>
    <div class="pb-view"><div class="pb-cam"><div class="pb-map">${bgHTML}</div><svg class="pb-lines" viewBox="0 0 100 100" preserveAspectRatio="none"></svg><div class="pb-ents"></div><div class="pb-fx"></div></div><div class="pb-flash"></div></div>
    <div class="pb-label"></div><div class="pb-skip">탭하면 건너뛰기</div>`;
  host.appendChild(root);
  const view = root.querySelector('.pb-view'), cam = root.querySelector('.pb-cam'), ents = root.querySelector('.pb-ents'), fx = root.querySelector('.pb-fx'), lines = root.querySelector('.pb-lines');
  const labelEl = root.querySelector('.pb-label'), flash = root.querySelector('.pb-flash');
  const E = {};            // pid → { el, hpEl, hp, x, y }
  const live = new Set();  // 재생 중인 애니메이션 (슬로모션에서 속도를 바꾼다)
  let scale = 1, finished = false, raf = 0, last = 0, T = 0, idx = 0, phase = 'grow', phaseT = 0;
  const steps = script.steps;

  // ----- 카메라: 장면 위치가 가운데 오도록 (배율 z) -----
  const camAt = z => {
    const clampT = (v) => Math.min(0, Math.max(1 - z, v));
    const tx = clampT(0.5 - loc[0] * z), ty = clampT(0.5 - loc[1] * z);
    return `translate(${(tx * 100).toFixed(3)}%, ${(ty * 100).toFixed(3)}%) scale(${z})`;
  };
  cam.style.transform = camAt(1);

  // ----- 선수 아이콘 -----
  for (const a of Object.values(A)) {
    const el = document.createElement('div');
    el.className = 'pb-ent' + (a.me ? ' me' : '') + (a.side === 0 ? ' blue' : ' red');
    el.style.left = pc(a.x); el.style.top = pc(a.y);
    el.style.setProperty('--tc', SIDE_COLOR[a.side]);
    el.innerHTML = `<div class="pb-ic">${icon(a.champ, 40)}</div><div class="pb-hp"><i style="width:${Math.round(a.hp * 100)}%"></i></div>`;
    ents.appendChild(el);
    E[a.pid] = { el, hpEl: el.querySelector('.pb-hp i'), hp: a.hp, x: a.x, y: a.y };
  }
  const run = (el, kf, opt) => {
    const an = el.animate(kf, { fill: 'forwards', ...opt });
    an.playbackRate = scale; live.add(an);
    an.onfinish = () => live.delete(an);
    return an;
  };
  const spawn = (cls, at, css = '', html = '') => {
    const d = document.createElement('div'); d.className = 'pb-p ' + cls; d.style.left = pc(at[0]); d.style.top = pc(at[1]); if (css) d.style.cssText += css; d.innerHTML = html; fx.appendChild(d); return d;
  };
  const kill = (el, ms) => setTimeout(() => el.remove(), ms / Math.max(0.2, scale) + 50);
  const posOf = pid => (E[pid] ? [E[pid].x, E[pid].y] : loc);
  const setPos = (pid, p) => { const e = E[pid]; if (!e) return; e.x = p[0]; e.y = p[1]; e.el.style.left = pc(p[0]); e.el.style.top = pc(p[1]); };
  const slide = (pid, to, dur, ease = 'ease-in-out') => {
    const e = E[pid]; if (!e) return;
    const from = [e.x, e.y]; e.x = to[0]; e.y = to[1];
    run(e.el, [{ left: pc(from[0]), top: pc(from[1]) }, { left: pc(to[0]), top: pc(to[1]) }], { duration: dur, easing: ease });
  };
  const line = (from, to, color, dur, w = 0.5) => {
    const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l.setAttribute('x1', from[0] * 100); l.setAttribute('y1', from[1] * 100); l.setAttribute('x2', to[0] * 100); l.setAttribute('y2', to[1] * 100);
    l.setAttribute('stroke', color); l.setAttribute('stroke-width', w); l.setAttribute('stroke-linecap', 'round');
    lines.appendChild(l); run(l, [{ opacity: 1 }, { opacity: 0 }], { duration: dur }); kill(l, dur);
  };
  const floatText = (pid, text, cls = '') => {
    const e = E[pid]; if (!e) return;
    const d = spawn('pb-dmg ' + cls, [e.x, e.y - 0.025], '', text);
    run(d, [{ transform: 'translate(-50%,0) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-6px) scale(1.15)', opacity: 1, offset: .25 }, { transform: 'translate(-50%,-26px) scale(1)', opacity: 0 }], { duration: 800 }); kill(d, 800);
  };

  const STEP = {
    move(s) { slide(s.pid, s.to, s.dur); },
    retreat(s) { const e = E[s.pid]; if (e) e.el.classList.add('flee'); slide(s.pid, s.to, s.dur, 'ease-out'); },
    dash(s) {
      const e = E[s.pid]; if (!e) return;
      for (let i = 0; i < 3; i++) {
        const g = spawn('pb-ghost', [e.x + (s.to[0] - e.x) * i * 0.18, e.y + (s.to[1] - e.y) * i * 0.18], `--tc:${SIDE_COLOR[A[s.pid].side]}`, icon(A[s.pid].champ, 40));
        run(g, [{ opacity: 0.55 - i * 0.12 }, { opacity: 0 }], { duration: 380 + i * 60 }); kill(g, 460 + i * 60);
      }
      line([e.x, e.y], s.to, SIDE_COLOR[A[s.pid].side], 260, 0.7);
      slide(s.pid, s.to, s.dur, 'cubic-bezier(.2,.9,.3,1)');
    },
    blink(s) {
      const e = E[s.pid]; if (!e) return;
      const from = [e.x, e.y];
      const a = spawn('pb-spark', from); run(a, [{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1.6)', opacity: 0 }], { duration: 260 }); kill(a, 260);
      run(e.el, [{ opacity: 1 }, { opacity: 0 }, { opacity: 0 }, { opacity: 1 }], { duration: Math.max(160, s.dur + 120), times: [0, .25, .75, 1] });
      setTimeout(() => { setPos(s.pid, s.to); const b = spawn('pb-spark', s.to); run(b, [{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1.8)', opacity: 0 }], { duration: 340 }); kill(b, 340); }, 90 / scale);
    },
    recall(s) {
      const e = E[s.pid]; if (!e) return;
      const d = spawn('pb-recall', [e.x, e.y], `--d:${s.dur}ms`); kill(d, s.dur + 100);
    },
    alert(s) { const e = E[s.pid]; if (!e) return; const d = spawn('pb-bubble', [e.x, e.y - 0.03], '', '!'); run(d, [{ transform: 'translate(-50%,0) scale(.3)' }, { transform: 'translate(-50%,-4px) scale(1.2)', offset: .3 }, { transform: 'translate(-50%,-4px) scale(1)' }], { duration: 700 }); kill(d, 900); },
    giveup(s) { const e = E[s.pid]; if (!e) return; const d = spawn('pb-bubble dim', [e.x, e.y - 0.03], '', '…'); run(d, [{ opacity: 1 }, { opacity: 0 }], { duration: 900 }); kill(d, 900); },
    proj(s) {
      const from = s.pid && E[s.pid] ? [E[s.pid].x, E[s.pid].y] : s.from;
      const to = s.target && E[s.target] ? [E[s.target].x, E[s.target].y] : s.to;
      const d = spawn('pb-proj', from, `--pc:${s.color}`);
      run(d, [{ left: pc(from[0]), top: pc(from[1]) }, { left: pc(to[0]), top: pc(to[1]) }], { duration: s.dur, easing: 'linear' }); kill(d, s.dur);
    },
    aoe(s) { const d = spawn('pb-aoe', s.at, `--pc:${s.color};width:${(s.r * 200).toFixed(1)}%;height:${(s.r * 200).toFixed(1)}%`); run(d, [{ transform: 'translate(-50%,-50%) scale(.2)', opacity: .9 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 }], { duration: s.dur }); kill(d, s.dur); },
    hit(s) {
      const at = s.target && E[s.target] ? [E[s.target].x, E[s.target].y] : s.at;
      const d = spawn('pb-hit' + (s.big ? ' big' : ''), at); run(d, [{ transform: 'translate(-50%,-50%) scale(.3) rotate(0deg)', opacity: 1 }, { transform: `translate(-50%,-50%) scale(${s.big ? 1.9 : 1.2}) rotate(50deg)`, opacity: 0 }], { duration: s.big ? 420 : 280 }); kill(d, 450);
      const e = s.target && E[s.target]; if (e) run(e.el.firstElementChild, [{ transform: 'translateX(0)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(0)' }], { duration: 160 });
    },
    dmg(s) { floatText(s.pid, `-${s.amount}`); },
    hp(s) { const e = E[s.pid]; if (!e) return; e.hp = s.to; e.hpEl.style.transition = `width ${Math.max(60, s.dur / scale)}ms linear`; e.hpEl.style.width = Math.round(s.to * 100) + '%'; e.hpEl.parentElement.classList.toggle('low', s.to < 0.35); },
    die(s) {
      const e = E[s.pid]; if (!e) return;
      e.el.classList.add('dying');
      floatText(s.pid, '✕', 'ko');
      setTimeout(() => e.el.classList.add('gone'), 480 / scale);
    },
    smite(s) {
      const col = s.side === 0 ? '#7fb4ff' : '#ff7b88';
      const bolt = spawn('pb-bolt' + (s.miss ? ' miss' : ''), [s.at[0], s.at[1] - 0.2], `--pc:${s.miss ? col : '#ffe27a'};height:20%`);
      run(bolt, [{ opacity: 0, transform: 'translate(-50%,-100%) scaleY(.1)' }, { opacity: 1, transform: 'translate(-50%,0) scaleY(1)', offset: .25 }, { opacity: 0, transform: 'translate(-50%,0) scaleY(1)' }], { duration: 420 }); kill(bolt, 450);
      const g = spawn('pb-aoe', s.at, `--pc:${s.miss ? col : '#ffe27a'};width:14%;height:14%`); run(g, [{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 }], { duration: 480 }); kill(g, 480);
      if (!s.miss) { flash.style.background = 'rgba(255,226,122,.35)'; run(flash, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 }); }
    },
    tower(s) {
      const to = s.target && E[s.target] ? [E[s.target].x, E[s.target].y] : s.to;
      line(s.from, to, s.color, s.dur + 120, 0.9);
      const d = spawn('pb-hit', to); run(d, [{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1.3)', opacity: 0 }], { duration: 260 }); kill(d, 280);
    },
    towerHp(s) {
      let t = fx.querySelector('.pb-tw'); if (!t) { t = spawn('pb-tw', s.at, `--tc:${SIDE_COLOR[s.side]}`, '<b>▲</b><div class="pb-ohp"><i style="width:100%"></i></div>'); }
      setTimeout(() => { const i = t.querySelector('i'); i.style.transition = 'width .5s'; i.style.width = Math.round(s.to * 100) + '%'; }, 20);
    },
    objShow(s) {
      const NAME = { baron: '바론', dragon: '드래곤', elder: '장로', herald: '전령', grubs: '공허 유충' };
      spawn('pb-obj', s.at, '', `<b>${NAME[s.key] || s.key}</b><div class="pb-ohp"><i style="width:${Math.round(s.hp * 100)}%"></i></div>`);
    },
    objhp(s) { const i = fx.querySelector('.pb-obj .pb-ohp i'); if (i) { i.style.transition = `width ${s.dur / scale}ms linear`; i.style.width = Math.round(s.to * 100) + '%'; } },
    label(s) { labelEl.textContent = s.text; labelEl.className = 'pb-label on ' + (s.tone || ''); },
    slowmo(s) { setScale(0.3); setTimeout(() => setScale(1), s.dur / 0.3 * 0.9); },
    goldflash() { flash.style.background = 'radial-gradient(circle, rgba(255,226,122,.85), rgba(255,200,60,.25) 60%, transparent 80%)'; run(flash, [{ opacity: 1 }, { opacity: 0 }], { duration: 600 }); },
    shake(s) { run(view, [{ transform: 'translate(0,0)' }, { transform: 'translate(-9px,4px)' }, { transform: 'translate(8px,-5px)' }, { transform: 'translate(-6px,-3px)' }, { transform: 'translate(5px,4px)' }, { transform: 'translate(0,0)' }], { duration: s.dur, fill: 'none' }); },
  };
  function setScale(k) { scale = k; for (const a of live) { try { a.playbackRate = k; } catch (e) { /* 끝난 애니메이션 */ } } }

  // ----- 진행 -----
  const finish = () => {
    if (finished) return; finished = true;
    cancelAnimationFrame(raf);
    for (const a of live) { try { a.cancel(); } catch (e) { /* */ } }
    root.remove();
    onDone && onDone();
  };
  const outro = () => {
    phase = 'out'; phaseT = 0;
    run(cam, [{ transform: camAt(ZOOM) }, { transform: camAt(1) }], { duration: ZOUT, easing: 'ease-in-out' });
    root.classList.add('out');
  };
  function frame(now) {
    if (finished) return;
    if (!root.isConnected) { finished = true; return; }
    const dt = Math.min(60, now - (last || now)); last = now;
    phaseT += dt;
    if (phase === 'grow') {                 // 미니맵이 구석에서 화면 가운데로
      const k = Math.min(1, phaseT / GROW);
      view.style.setProperty('--k', k.toFixed(3));
      if (k >= 1) { phase = 'zoom'; phaseT = 0; run(cam, [{ transform: camAt(1) }, { transform: camAt(ZOOM) }], { duration: ZIN, easing: 'ease-in-out' }); }
    } else if (phase === 'zoom') {
      if (phaseT >= ZIN) { phase = 'play'; phaseT = 0; T = 0; }
    } else if (phase === 'play') {
      T += dt * scale;
      while (idx < steps.length && steps[idx].t <= T) { const s = steps[idx++]; try { STEP[s.type] && STEP[s.type](s); } catch (e) { console.error('[재생]', s.type, e); } }
      if (T >= script.duration + 150) outro();
    } else if (phase === 'out') {
      if (phaseT >= ZOUT) return finish();
    }
    raf = requestAnimationFrame(frame);
  }
  root.addEventListener('click', () => finish());
  root.style.setProperty('--k', 0);
  raf = requestAnimationFrame(frame);
  return { skip: finish, root };
}
