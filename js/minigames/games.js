// 미니게임 12종. 각 게임: { name, icon, color, hint(한 줄 안내), stats[관련 능력치], start(ctx) → { end(), freeze?() } }
// ctx: stage(그릴 곳) · diff{ zone(판정 구간 배율), speed(속도 배율), skill } · rng · champ · level · t()(플레이 시작 후 ms) · done(점수) · raf(fn) · bind(요소, {down,move,up}) · size()
// 모든 게임은 시간이 다 되면 end()가 불려 점수를 돌려준다 (입력이 없어도 무조건 판정).
import { skillIcon } from '../ui/assets.js';
import { clamp } from '../core/util.js';

const pct = v => (v * 100).toFixed(2) + '%';
const R = (ctx, a, b) => a + (ctx.rng && ctx.rng.next ? ctx.rng.next() : Math.random()) * (b - a);
const tapBtn = (stage, text, cls = '') => { const b = document.createElement('button'); b.className = 'mg-big ' + cls; b.textContent = text; stage.appendChild(b); return b; };
const SWIPE = 0.12;
function swipeDir(a, b) { const dx = b.x - a.x, dy = b.y - a.y; if (Math.hypot(dx, dy) < SWIPE) return null; return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'); }

export const GAMES = {
  // 1. 강타 스틸 — 오브젝트 체력이 강타 피해량 선 아래로 내려온 순간 탭
  smite: {
    name: '강타 스틸', icon: '⚡', color: '#ffd23c', stats: ['decision', 'mechanics'], hint: '체력바가 강타 선 아래로 내려오는 순간 탭!',
    start(ctx) {
      const D = 2300 / ctx.diff.speed, L = 0.14 + 0.07 * ctx.diff.zone, steal = 0.03;
      ctx.stage.innerHTML = `<div class="mg-obj"><div class="mg-name">내셔 남작</div><div class="mg-bar big"><i id="hp"></i><u style="left:${pct(L)}"><em>강타</em></u></div></div>`;
      const hpEl = ctx.stage.querySelector('#hp'), hp = t => clamp(1 - t / D, 0, 1);
      const btn = tapBtn(ctx.stage, '강타!');
      let stolen = false;
      ctx.raf(t => { hpEl.style.width = pct(hp(t)); if (hp(t) <= steal && !stolen) { stolen = true; hpEl.classList.add('stolen'); } });
      const score = t => { const h = hp(t); if (h <= steal) return 0; if (h > L) return Math.max(0, 14 - (h - L) * 45); return 100 - 70 * ((L - h) / (L - steal)); };
      ctx.bind(btn, { down: () => { const s = score(ctx.t()); btn.disabled = true; hpEl.classList.add(s > 40 ? 'hit' : 'miss'); ctx.done(s); } });
      return { end: () => 0 };
    },
  },
  // 2. 텔레포트 합류 — 원형 게이지를 도는 바늘이 초록 구간에 왔을 때 탭
  tp: {
    name: '텔레포트 합류', icon: '🌀', color: '#6fd0ff', stats: ['decision'], hint: '바늘이 초록 구간에 들어오면 탭! (중앙일수록 고득점)',
    start(ctx) {
      const period = 1100 / ctx.diff.speed, center = R(ctx, 50, 310), hw = 26 * ctx.diff.zone;
      const arc = (a, b, r) => { const p = d => [50 + r * Math.sin(d * Math.PI / 180), 50 - r * Math.cos(d * Math.PI / 180)]; const [x1, y1] = p(a), [x2, y2] = p(b); return `M${x1.toFixed(2)},${y1.toFixed(2)} A${r},${r} 0 ${b - a > 180 ? 1 : 0} 1 ${x2.toFixed(2)},${y2.toFixed(2)}`; };
      ctx.stage.innerHTML = `<svg class="mg-circ" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" class="ring"/><path d="${arc(center - hw, center + hw, 40)}" class="zone"/><line id="nd" x1="50" y1="50" x2="50" y2="12" class="needle"/><circle cx="50" cy="50" r="4" fill="#fff"/></svg>`;
      const nd = ctx.stage.querySelector('#nd'), ang = t => ((t / period) * 360) % 360;
      ctx.raf(t => nd.setAttribute('transform', `rotate(${ang(t)} 50 50)`));
      const btn = tapBtn(ctx.stage, '합류!');
      const score = t => { let d = Math.abs(ang(t) - center); if (d > 180) d = 360 - d; return d <= hw ? 70 + 30 * (1 - d / hw) : Math.max(0, 70 - (d - hw) * 1.3); };
      ctx.bind(btn, { down: () => { btn.disabled = true; ctx.done(score(ctx.t())); } });
      return { end: () => 0 };
    },
  },
  // 3. 쉴드·보호 — 큰 피해 직전 빨간 예고가 깜빡이는 순간 탭
  shield: {
    name: '쉴드·보호', icon: '🛡', color: '#7dff8a', stats: ['vision', 'decision'], hint: '빨간 경고가 깜빡이면 바로 탭해서 쉴드!',
    start(ctx) {
      const warnAt = R(ctx, 900, 1900), warnLen = 700 * ctx.diff.zone / Math.min(1.1, ctx.diff.speed), hitAt = warnAt + warnLen;
      ctx.stage.innerHTML = `<div class="mg-ally"><div class="mg-name">아군 원딜</div><div class="mg-bar big ok"><i id="hp"></i></div><div class="mg-warn" id="warn">!</div></div>`;
      const hpEl = ctx.stage.querySelector('#hp'), warn = ctx.stage.querySelector('#warn');
      let hp = 1;
      ctx.raf(t => { hp = clamp(1 - t / 9000 - (t >= hitAt ? 0.55 : 0), 0, 1); hpEl.style.width = pct(hp); warn.classList.toggle('on', t >= warnAt && t < hitAt && Math.floor(t / 110) % 2 === 0); });
      const btn = tapBtn(ctx.stage, '쉴드!');
      ctx.bind(btn, { down: () => { const t = ctx.t(); btn.disabled = true; ctx.done(t < warnAt ? 0 : t <= hitAt ? 100 - 55 * ((t - warnAt) / warnLen) : 20); } });
      return { end: () => 0 };
    },
  },
  // 4. 스킬샷 포킹·그랩 — 드래그로 방향을 정하고 손을 떼면 발사 (투사체 속도 고려, 1~2발)
  skillshot: {
    name: '스킬샷', icon: '🎯', color: '#c58cff', stats: ['mechanics', 'laning'], hint: '드래그로 방향을 정하고 놓으면 발사! 무빙을 예측해서 쏘세요.',
    start(ctx) {
      ctx.stage.innerHTML = '<div class="mg-ss"><div class="ss-en" id="en"></div><div class="ss-me" id="me"></div><svg class="ss-aim" viewBox="0 0 100 100" preserveAspectRatio="none"><line id="aim" x1="50" y1="88" x2="50" y2="88"/></svg><div class="ss-shots" id="shots"></div></div>';
      const en = ctx.stage.querySelector('#en'), me = ctx.stage.querySelector('#me'), aim = ctx.stage.querySelector('#aim'), box = ctx.stage.querySelector('.mg-ss'), shotsEl = ctx.stage.querySelector('#shots');
      const ph = R(ctx, 0, 6.28), w = (Math.PI * 2) / (1700 / ctx.diff.speed), amp = 0.32, ey = 0.25, rad = 0.07 * ctx.diff.zone;
      const ex = t => 0.5 + amp * Math.sin(t * w + ph);
      const P = { x: 0.5, y: 0.88 }, V = 0.00105;
      me.style.left = pct(P.x); me.style.top = pct(P.y); en.style.top = pct(ey); en.style.width = en.style.height = pct(rad * 1.1);
      let shots = 0, best = 0, aiming = null, proj = null, over = false, hit = false;
      ctx.raf(t => {
        en.style.left = pct(ex(t));
        if (proj) {
          const k = t - proj.t0, px = P.x + proj.dx * V * k, py = P.y + proj.dy * V * k;
          proj.el.style.left = pct(px); proj.el.style.top = pct(py);
          const dd = Math.hypot(px - ex(t), py - ey);
          proj.min = Math.min(proj.min, dd);
          if (dd <= rad) { hit = true; en.classList.add('hit'); proj.el.remove(); best = shots === 1 ? 100 : 70; proj = null; over = true; ctx.done(best); return; }
          if (py < 0.02 || px < -0.05 || px > 1.05) { best = Math.max(best, 35 * clamp(1 - proj.min / 0.3, 0, 1) * (shots === 1 ? 1 : 0.8)); proj.el.remove(); proj = null; if (shots >= 2) { over = true; ctx.done(best); } }
        }
      });
      ctx.bind(box, {
        down: p => { if (over || proj || shots >= 2) return; aiming = p; },
        move: p => { if (!aiming) return; aim.setAttribute('x2', (p.x * 100).toFixed(1)); aim.setAttribute('y2', (p.y * 100).toFixed(1)); aim.setAttribute('x1', P.x * 100); aim.setAttribute('y1', P.y * 100); },
        up: p => {
          if (!aiming || over || proj) { aiming = null; return; }
          aiming = null; aim.setAttribute('x2', P.x * 100); aim.setAttribute('y2', P.y * 100);
          let dx = p.x - P.x, dy = p.y - P.y; const L = Math.hypot(dx, dy);
          if (L < 0.05 || dy > -0.02) return;                       // 위쪽으로만 쏠 수 있음
          dx /= L; dy /= L; shots++;
          const el = document.createElement('div'); el.className = 'ss-pr'; shotsEl.appendChild(el);
          proj = { el, dx, dy, t0: ctx.t(), min: 9 };
        },
      });
      return { end: () => (hit ? best : Math.max(best, proj ? 35 * clamp(1 - proj.min / 0.3, 0, 1) : 0)) };
    },
  },
  // 5. 궁극기 진입 — 원형 범위를 드래그로 옮겨 놓으면 발동, 범위 안 적 수가 점수
  ult: {
    name: '궁극기 진입', icon: '💥', color: '#ff8a5a', stats: ['teamfight', 'decision'], hint: '원을 드래그해서 적이 많은 곳에 놓으면 궁극기 발동!',
    start(ctx) {
      const Rr = 0.15 * ctx.diff.zone, N = 5, foes = Array.from({ length: N }, () => ({ x: R(ctx, 0.15, 0.85), y: R(ctx, 0.15, 0.85), a: R(ctx, 0, 6.28) }));
      ctx.stage.innerHTML = '<div class="mg-arena" id="ar"><div class="ult-c" id="uc"></div></div>';
      const ar = ctx.stage.querySelector('#ar'), uc = ctx.stage.querySelector('#uc');
      foes.forEach((f, i) => { const d = document.createElement('div'); d.className = 'ult-f'; d.id = 'f' + i; ar.appendChild(d); f.el = d; });
      uc.style.width = uc.style.height = pct(Rr * 2);
      let c = { x: 0.5, y: 0.5 }, cast = false, last = 0;
      const place = () => { uc.style.left = pct(c.x); uc.style.top = pct(c.y); };
      place();
      const count = () => foes.filter(f => Math.hypot(f.x - c.x, f.y - c.y) <= Rr).length;
      ctx.raf(t => {
        const dt = Math.min(50, t - last); last = t;
        for (const f of foes) { f.a += (Math.random() - 0.5) * 0.35; f.x += Math.cos(f.a) * 0.00012 * dt * ctx.diff.speed * 1.3; f.y += Math.sin(f.a) * 0.00012 * dt * ctx.diff.speed * 1.3; if (f.x < 0.08 || f.x > 0.92) { f.a = Math.PI - f.a; f.x = clamp(f.x, 0.08, 0.92); } if (f.y < 0.08 || f.y > 0.92) { f.a = -f.a; f.y = clamp(f.y, 0.08, 0.92); } f.el.style.left = pct(f.x); f.el.style.top = pct(f.y); f.el.classList.toggle('in', Math.hypot(f.x - c.x, f.y - c.y) <= Rr); }
      });
      const fire = () => { if (cast) return; cast = true; uc.classList.add('cast'); ctx.done([0, 25, 50, 75, 90, 100][count()]); };
      ctx.bind(ar, { down: p => { c = { x: p.x, y: p.y }; place(); }, move: p => { if (cast) return; if (p.e.buttons || p.e.pointerType === 'touch') { c = { x: p.x, y: p.y }; place(); } }, up: p => { c = { x: p.x, y: p.y }; place(); fire(); } });
      return { end: () => [0, 25, 50, 75, 90, 100][count()] };
    },
  },
  // 6. 대치 눈치싸움 — 빨간색으로 바뀌면 탭 (먼저 누르면 실패)
  standoff: {
    name: '대치 눈치싸움', icon: '👁', color: '#ff6a76', stats: ['mental', 'mechanics'], hint: '빨간색으로 바뀌면 탭! 먼저 누르면 실패!',
    start(ctx) {
      const delay = R(ctx, 800, 2000);
      ctx.stage.innerHTML = '<div class="mg-stand" id="sd"><b id="st">…</b><span>숨죽이는 대치</span></div>';
      const sd = ctx.stage.querySelector('#sd'), st = ctx.stage.querySelector('#st');
      let red = false;
      ctx.raf(t => { if (!red && t >= delay) { red = true; sd.classList.add('red'); st.textContent = '지금!'; } });
      ctx.bind(sd, { down: () => { const t = ctx.t(); if (!red) { sd.classList.add('early'); st.textContent = '성급!'; ctx.done(0); return; } ctx.done(clamp(100 - ((t - delay) / ctx.diff.zone - 150) / 5.5, 8, 100)); } });
      return { end: () => 5 };
    },
  },
  // 7. 점멸 회피 — 위험하지 않은 방향으로 스와이프 (1~2회)
  dodge: {
    name: '점멸 회피', icon: '💨', color: '#5ad7c8', stats: ['mechanics'], hint: '빨간 경고가 없는 쪽으로 스와이프!',
    start(ctx) {
      const DIRS = ['up', 'right', 'down', 'left'], rounds = [0, 1].map(() => DIRS[Math.floor(R(ctx, 0, 4))]), lim = 1000 / ctx.diff.speed * ctx.diff.zone ** 0.5;
      ctx.stage.innerHTML = '<div class="mg-dodge" id="dg"><i class="s up"></i><i class="s right"></i><i class="s down"></i><i class="s left"></i><b id="dgt">스와이프!</b></div>';
      const dg = ctx.stage.querySelector('#dg'), tx = ctx.stage.querySelector('#dgt');
      let round = 0, rs = 0, scores = [], start = null;
      const begin = t => { rs = t; dg.querySelectorAll('.s').forEach(s => s.classList.toggle('danger', !s.classList.contains(rounds[round]))); tx.textContent = round === 0 ? '피하세요!' : '한 번 더!'; };
      const finishRound = (sc, t) => { scores.push(sc); dg.classList.add('flash'); setTimeout(() => dg.classList.remove('flash'), 120); round++; if (round >= 2) { ctx.done((scores[0] + scores[1]) / 2); return; } rs = t + 350; dg.querySelectorAll('.s').forEach(s => s.classList.remove('danger')); tx.textContent = '…'; setTimeout(() => begin(ctx.t()), 350); };
      begin(0);
      ctx.raf(t => { if (round < 2 && rs && t - rs > lim && dg.querySelector('.danger')) finishRound(0, t); });
      ctx.bind(dg, { down: p => { start = p; }, up: p => { if (!start || round >= 2 || !dg.querySelector('.danger')) { start = null; return; } const d = swipeDir(start, p); start = null; if (!d) return; const t = ctx.t(); finishRound(d === rounds[round] ? 100 - 30 * clamp((t - rs) / lim, 0, 1) : 0, t); } });
      return { end: () => (scores.length ? (scores.reduce((a, b) => a + b, 0)) / 2 : 0) };
    },
  },
  // 8. 스킬 콤보 — 내 챔피언의 실제 스킬 아이콘이 차례로 떠오르면 박자에 맞춰 탭
  combo: {
    name: '스킬 콤보', icon: '🎼', color: '#ffb84a', stats: ['mechanics', 'mastery'], hint: '아이콘 테두리가 모이는 순간, 그 스킬을 탭!',
    start(ctx) {
      const gap = 700 / ctx.diff.speed, n = 800 + gap * 3 <= 2700 ? 4 : 3, slots = ['Q', 'W', 'E', 'R'], seq = [];
      for (let i = 0; i < n; i++) seq.push(slots[Math.floor(R(ctx, 0, 4))]);
      const notes = seq.map((s, i) => ({ slot: s, t: 800 + gap * i, score: null }));
      ctx.stage.innerHTML = `<div class="mg-combo"><div class="cb-seq">${seq.map((s, i) => `<span class="cb-n" id="n${i}">${s}</span>`).join('')}</div><div class="cb-keys">${slots.map(s => `<button class="cb-k" data-s="${s}" id="k${s}">${skillIcon(ctx.champ, s, 54)}<em>${s}</em><i class="cb-ring"></i></button>`).join('')}</div></div>`;
      const ring = s => ctx.stage.querySelector(`#k${s} .cb-ring`);
      const cur = t => notes.find(nn => nn.score === null && t < nn.t + 380);
      ctx.raf(t => { slots.forEach(s => { const r = ring(s); r.style.opacity = 0; }); const nn = cur(t); if (nn) { const r = ring(nn.slot), left = nn.t - t; if (left < 620) { r.style.opacity = 1; r.style.transform = `scale(${1 + clamp(left, 0, 620) / 620 * 1.1})`; } } });
      ctx.stage.querySelectorAll('.cb-k').forEach(b => ctx.bind(b, { down: () => {
        const t = ctx.t(), nn = cur(t); if (!nn) return;
        const dt = Math.abs(t - nn.t) / ctx.diff.zone;
        nn.score = b.dataset.s !== nn.slot ? 0 : dt < 90 ? 100 : dt < 180 ? 75 : dt < 300 ? 45 : 0;
        ctx.stage.querySelector('#n' + notes.indexOf(nn)).classList.add(nn.score >= 75 ? 'ok' : nn.score ? 'mid' : 'bad');
        if (notes.every(x => x.score !== null)) ctx.done(notes.reduce((a, x) => a + x.score, 0) / notes.length);
      } }));
      return { end: () => notes.reduce((a, x) => a + (x.score || 0), 0) / notes.length };
    },
  },
  // 9. 포탑 다이브·백도어 — 연타로 킬 게이지를 채우되 포탑 어그로 게이지가 먼저 차면 실패
  dive: {
    name: '포탑 다이브', icon: '🏰', color: '#ff7b88', stats: ['mechanics', 'teamfight'], hint: '연타! 킬 게이지를 어그로 게이지보다 먼저 채우세요!',
    start(ctx) {
      ctx.stage.innerHTML = '<div class="mg-dive"><div class="dv-row"><span>킬</span><div class="mg-bar big ok"><i id="kg"></i></div></div><div class="dv-row"><span>어그로</span><div class="mg-bar big warn"><i id="ag"></i></div></div></div>';
      const kg = ctx.stage.querySelector('#kg'), ag = ctx.stage.querySelector('#ag');
      const Ta = 3000 / ctx.diff.speed, gain = 7 * ctx.diff.zone;
      let kill = 0, last = 0, over = false, aggro = 0, doneScore = null;
      const btn = tapBtn(ctx.stage, '연타!!');
      ctx.raf(t => {
        const dt = t - last; last = t;
        kill = Math.max(0, kill - 6 * dt / 1000); aggro = clamp(t / Ta * 100, 0, 100);
        kg.style.width = kill + '%'; ag.style.width = aggro + '%';
        if (!over && aggro >= 100) { over = true; ctx.done(Math.min(35, kill * 0.35)); }
      });
      ctx.bind(btn, { down: () => { if (over) return; kill += gain; if (kill >= 100) { over = true; kg.style.width = '100%'; ctx.done(100 - 60 * clamp(aggro / 100, 0, 1)); } } });
      return { end: () => Math.min(35, kill * 0.35) };
    },
  },
  // 10. 카이팅 — 공격 원이 차면 탭(공격), 적이 가까워지면 뒤로 스와이프(이동)
  kite: {
    name: '카이팅', icon: '🏹', color: '#9ad1ff', stats: ['mechanics', 'teamfight'], hint: '원이 차면 탭(공격), 적이 붙으면 뒤(왼쪽·아래)로 스와이프!',
    start(ctx) {
      const gap = 700 / ctx.diff.speed, notes = [{ type: 'atk', t: 700 }, { type: 'move', t: 700 + gap }, { type: 'atk', t: 700 + gap * 2 }, { type: 'move', t: 700 + gap * 3 }].filter(n => n.t < 2700).map(n => ({ ...n, score: null }));
      ctx.stage.innerHTML = '<div class="mg-kite"><div class="kt-en" id="ken"></div><div class="kt-me"><i class="kt-ring" id="kr"></i></div><b id="kp">준비!</b></div>';
      const ken = ctx.stage.querySelector('#ken'), kr = ctx.stage.querySelector('#kr'), kp = ctx.stage.querySelector('#kp'), box = ctx.stage.querySelector('.mg-kite');
      const cur = t => notes.find(n => n.score === null && t < n.t + 420);
      ctx.raf(t => { const n = cur(t); if (!n) { kp.textContent = '…'; return; } const left = n.t - t; kp.textContent = n.type === 'atk' ? (left < 150 ? '공격! (탭)' : '원이 차면 탭') : (left < 250 ? '뒤로! ←' : '적이 다가온다…'); kp.className = n.type; kr.style.transform = `scale(${n.type === 'atk' ? 0.4 + 0.6 * clamp(1 - left / 700, 0, 1) : 1})`; ken.style.left = pct(n.type === 'move' ? 0.9 - 0.45 * clamp(1 - left / 700, 0, 1) : 0.9); });
      const judge = (type, t) => {
        const n = cur(t); if (!n) return; const dt = Math.abs(t - n.t) / ctx.diff.zone;
        n.score = n.type !== type ? 0 : dt < 100 ? 100 : dt < 200 ? 75 : dt < 330 ? 45 : 0;
        if (notes.every(x => x.score !== null)) ctx.done(notes.reduce((a, x) => a + x.score, 0) / notes.length);
      };
      let st = null;
      ctx.bind(box, { down: p => { st = p; }, up: p => { if (!st) return; const d = swipeDir(st, p); st = null; if (!d) judge('atk', ctx.t()); else if (d === 'left' || d === 'down') judge('move', ctx.t()); } });
      return { end: () => notes.reduce((a, x) => a + (x.score || 0), 0) / notes.length };
    },
  },
  // 11. 추격·도주 — 좌우 스와이프로 날아오는 스킬과 벽을 피하며 달리기
  run: {
    name: '추격·도주', icon: '🏃', color: '#ffe27a', stats: ['mechanics', 'decision'], hint: '좌우 스와이프로 날아오는 스킬을 피하세요!',
    start(ctx) {
      const fall = 1100 / ctx.diff.speed, obs = [];
      let tt = 500;
      while (tt < 1900) { const lane = Math.floor(R(ctx, 0, 3)); obs.push({ t: tt, lanes: [lane], hit: false }); if (R(ctx, 0, 1) < 0.35) { const l2 = (lane + 1 + Math.floor(R(ctx, 0, 2))) % 3; obs[obs.length - 1].lanes.push(l2); } tt += R(ctx, 380, 520) / ctx.diff.speed * 1.1; }
      ctx.stage.innerHTML = '<div class="mg-run" id="rn"><i class="ln l0"></i><i class="ln l1"></i><i class="ln l2"></i><div class="rn-me" id="rm"></div></div>';
      const rn = ctx.stage.querySelector('#rn'), rm = ctx.stage.querySelector('#rm'), X = [0.2, 0.5, 0.8];
      obs.forEach(o => { o.els = o.lanes.map(l => { const d = document.createElement('div'); d.className = 'rn-ob'; d.style.left = pct(X[l]); rn.appendChild(d); return d; }); });
      let lane = 1, hits = 0, st = null; rm.style.left = pct(X[lane]);
      ctx.raf(t => {
        for (const o of obs) { const y = (t - o.t) / fall; o.els.forEach(e => { e.style.top = pct(clamp(y, -0.2, 1.1)); e.style.opacity = y < 0 || y > 1.05 ? 0 : 1; }); if (!o.hit && y >= 0.78 && y <= 0.96 && o.lanes.includes(lane)) { o.hit = true; hits++; rm.classList.add('hurt'); setTimeout(() => rm.classList.remove('hurt'), 200); } }
      });
      const move = d => { lane = clamp(lane + (d === 'right' ? 1 : -1), 0, 2); rm.style.left = pct(X[lane]); };
      ctx.bind(rn, { down: p => { st = p; }, up: p => { if (!st) return; const d = swipeDir(st, p); st = null; if (d === 'left' || d === 'right') move(d); } });
      return { end: () => Math.max(0, 100 - 22 * hits) };
    },
  },
  // 12. 갱킹·로밍 동선 — 상대 와드를 피해 출발점에서 목표까지 선 그리기
  route: {
    name: '갱킹 동선', icon: '🗺', color: '#a0e86a', stats: ['decision', 'vision'], hint: '출발점에서 손가락으로 선을 그어 와드를 피해 목표까지!',
    start(ctx) {
      const S = { x: 0.12, y: 0.86 }, G = { x: 0.88, y: 0.14 }, rw = 0.1 + 0.05 * (1.5 - ctx.diff.zone) / 0.75;
      const wards = [0.3, 0.5, 0.7].map((f, i) => { const bx = S.x + (G.x - S.x) * f, by = S.y + (G.y - S.y) * f, side = (i % 2 ? 1 : -1) * R(ctx, 0.04, 0.1); return { x: bx + side * 0.7, y: by + side * 0.7, hit: false }; });
      ctx.stage.innerHTML = `<div class="mg-route" id="rt"><svg viewBox="0 0 100 100" preserveAspectRatio="none" id="rsv"><polyline id="pl" fill="none"/></svg><div class="rt-s" style="left:${pct(S.x)};top:${pct(S.y)}">출발</div><div class="rt-g" style="left:${pct(G.x)};top:${pct(G.y)}">목표</div>${wards.map(w => `<div class="rt-w" style="left:${pct(w.x)};top:${pct(w.y)};width:${pct(rw * 2)};height:${pct(rw * 2)}"></div>`).join('')}</div>`;
      const rt = ctx.stage.querySelector('#rt'), pl = ctx.stage.querySelector('#pl'), wEls = rt.querySelectorAll('.rt-w');
      let pts = [], drawing = false, reached = false, best = 0; const total = Math.hypot(G.x - S.x, G.y - S.y);
      const sc = () => { const touched = wards.filter(w => w.hit).length; return reached ? Math.max(0, 100 - 18 * touched) : Math.max(0, 45 * clamp(best, 0, 1) - 18 * touched); };
      const add = p => {
        if (!drawing) return; pts.push(p); pl.setAttribute('points', pts.map(q => `${(q.x * 100).toFixed(1)},${(q.y * 100).toFixed(1)}`).join(' '));
        best = Math.max(best, 1 - Math.hypot(G.x - p.x, G.y - p.y) / total);
        wards.forEach((w, i) => { if (!w.hit && Math.hypot(w.x - p.x, w.y - p.y) <= rw) { w.hit = true; wEls[i].classList.add('hit'); } });
        if (Math.hypot(G.x - p.x, G.y - p.y) < 0.09) { reached = true; drawing = false; ctx.done(sc()); }
      };
      ctx.bind(rt, { down: p => { if (Math.hypot(S.x - p.x, S.y - p.y) < 0.16) { drawing = true; pts = [S]; add(p); } }, move: p => add(p), up: () => { drawing = false; } });
      return { end: () => sc() };
    },
  },
};
export const GAME_IDS = Object.keys(GAMES);
