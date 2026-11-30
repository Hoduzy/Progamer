// 매니저 한서아 연출 오버레이
//   - say(대사묶음)        : 어두운 막 + 매니저 + 말풍선 (스포트라이트 없음) — 브리핑·경기 반응·큰 이벤트
//   - runTutorial(이름)    : 스포트라이트(구멍·빛나는 테두리·손가락) + 클릭 제한 + 매니저 자동 배치
// 위치·크기는 모두 #stage 안쪽 좌표(px)로 계산한다. (태블릿·PC는 #stage 가 배율로 줄어들기 때문에 화면 좌표를 배율로 나눠 쓴다)
import { App } from './app.js';
import { CONFIG } from '../config.js';
import { MANAGER } from '../../data/characters/manager.js';
import { TUTORIALS } from '../../data/tutorial.js';
import { spriteSrc, preloadLook } from './manager-sprite.js';
import { ctxOf } from '../engine/manager.js';
import { fill, esc } from '../core/util.js';

const FX = () => CONFIG.manager.fx;
const LY = () => CONFIG.manager.layout;
const $ = (sel, el = root) => el.querySelector(sel);

let root = null;
let S = null;             // 진행 중인 세션
let chain = Promise.resolve();
let raf = 0;
let autoOn = false;

// ======================================================================
// 좌표 도우미
// ======================================================================
function stageEl() { return document.getElementById('stage'); }
export function metrics() {
  const st = stageEl(), r = st.getBoundingClientRect();
  const sc = r.width / (st.offsetWidth || r.width) || 1;
  return { W: st.offsetWidth, H: st.offsetHeight, sc, left: r.left, top: r.top };
}
// 화면 사각형 → #stage 안쪽 좌표
export function toLocal(rect, m = metrics()) {
  return { x: (rect.left - m.left) / m.sc, y: (rect.top - m.top) / m.sc, w: rect.width / m.sc, h: rect.height / m.sc };
}
const isPhone = () => document.documentElement.classList.contains('ph');
const isNarrow = () => document.documentElement.classList.contains('pt');
const overlap = (a, b) => {
  if (!a || !b) return 0;
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};
const inflate = (r, p) => ({ x: r.x - p, y: r.y - p, w: r.w + p * 2, h: r.h + p * 2 });

// 요소 보이기 (스크롤 영역 안이면 화면 안으로 스크롤)
function visibleRects(el) {
  if (!el || !el.isConnected) return null;
  const rs = el.getClientRects();
  if (!rs.length) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return null;
  const cs = getComputedStyle(el);
  if (cs.visibility === 'hidden' || cs.display === 'none') return null;
  return r;
}
export function revealInScroll(el) {
  const m = metrics();
  let a = el.parentElement;
  const er = el.getBoundingClientRect();
  while (a && a !== document.body && a.id !== 'stage') {
    const cs = getComputedStyle(a);
    const sy = /(auto|scroll)/.test(cs.overflowY) && a.scrollHeight > a.clientHeight + 1;
    const sx = /(auto|scroll)/.test(cs.overflowX) && a.scrollWidth > a.clientWidth + 1;
    if (sy || sx) {
      const ar = a.getBoundingClientRect(), r = el.getBoundingClientRect();
      if (sy) {
        const margin = 12 * m.sc;
        if (r.top < ar.top + margin || r.bottom > ar.bottom - margin) a.scrollTop += ((r.top + r.bottom) / 2 - (ar.top + ar.bottom) / 2) / m.sc;
      }
      if (sx) {
        const margin = 12 * m.sc;
        if (r.left < ar.left + margin || r.right > ar.right - margin) a.scrollLeft += ((r.left + r.right) / 2 - (ar.left + ar.right) / 2) / m.sc;
      }
    }
    a = a.parentElement;
  }
  void er;
}
const selList = t => (Array.isArray(t) ? t : t ? [t] : []);
// 단계 대상 요소들: 첫 번째로 보이는 선택자의 요소 전부
export function findTargets(step) {
  for (const sel of selList(step.target)) {
    let els;
    try { els = [...document.querySelectorAll(sel)]; } catch { els = []; }
    els = els.filter(e => visibleRects(e));
    if (els.length) return { sel, els };
  }
  return null;
}
// 대상 사각형(#stage 좌표). 여러 개면 합집합. 화면 밖으로 나간 부분은 잘라낸다.
export function targetRect(found, m = metrics()) {
  if (!found) return null;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, radius = 0;
  for (const el of found.els) {
    const r = toLocal(el.getBoundingClientRect(), m);
    x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h);
  }
  if (found.els.length === 1) {
    const rd = getComputedStyle(found.els[0]).borderTopLeftRadius || '0';
    radius = rd.endsWith('%') ? 1e3 : parseFloat(rd) || 0;
  }
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(m.W, x1); y1 = Math.min(m.H, y1);
  if (x1 - x0 < 1 || y1 - y0 < 1) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, radius };
}
// 구멍: 여백 spotPad, 둥근 사각형
export function holeOf(rect) {
  if (!rect) return null;
  const pad = FX().spotPad, m = metrics();
  let x = rect.x - pad, y = rect.y - pad, w = rect.w + pad * 2, h = rect.h + pad * 2;
  const x1 = Math.min(m.W, x + w), y1 = Math.min(m.H, y + h);
  x = Math.max(0, x); y = Math.max(0, y); w = x1 - x; h = y1 - y;
  const r = Math.min(Math.max(FX().spotRadius, (rect.radius || 0) + pad), Math.min(w, h) / 2);
  return { x, y, w, h, r };
}

// ======================================================================
// 마운트
// ======================================================================
function mount() {
  if (root) return;
  root = document.createElement('div');
  root.id = 'mgr-root';
  root.className = 'mo';
  root.innerHTML = `
    <svg class="mo-mask"><path fill-rule="evenodd"/></svg>
    <div class="mo-b" data-b="all"></div><div class="mo-b" data-b="t"></div><div class="mo-b" data-b="b"></div><div class="mo-b" data-b="l"></div><div class="mo-b" data-b="r"></div>
    <div class="mo-pulse"></div><div class="mo-ring"></div><div class="mo-orbit"></div><div class="mo-hit"></div>
    <div class="mo-finger"><svg viewBox="0 0 32 40"><path d="M12 3c-2 0-3 1.3-3 3v16l-2.6-2.2C5.200 18.800 3.500 19 2.800 20.200c-.8 1.300-.2 2.500.8 3.500L10 30c1.500 3.500 3.800 6 8 6h3c5 0 8-3 8-8v-9c0-1.700-1.200-2.800-2.700-2.800-.7 0-1.300.3-1.800.7-.3-1.300-1.400-2.200-2.700-2.200-.9 0-1.600.4-2.100 1-.4-1.200-1.400-1.900-2.700-1.900-.5 0-.9.1-1.300.3V6c0-1.700-1-3-3-3z" fill="#fff" stroke="#14204a" stroke-width="1.800" stroke-linejoin="round"/></svg></div>
    <div class="mo-spr"><div class="mo-slide away"><div class="mo-flip"><div class="mo-breath"><div class="mo-faces"><img class="a" alt="" draggable="false"><img class="b" alt="" draggable="false"></div></div></div></div></div>
    <div class="mo-bwrap"><div class="mo-bubble"><div class="mo-name"></div><div class="mo-text"></div><div class="mo-next"><span class="mo-nt">다음</span> <i>▼</i></div><div class="mo-tail"></div></div><div class="mo-choices"></div></div>
    <div class="mo-bwrap mo-meas"></div>
    <div class="mo-ctl"><button data-k="skip">건너뛰기</button><button data-k="auto">자동</button></div>
    <div class="mo-pv"><button data-k="prev">◀ 이전</button><span class="mo-pvt"></span><button data-k="next">다음 ▶</button><button data-k="close">✕</button></div>
    <div class="mo-confirm"><div class="mo-cbox"><div class="mo-cmsg"></div><div class="mo-cbtn"><button data-k="no">계속 보기</button><button data-k="yes" class="pri">건너뛰기</button></div></div></div>`;
  stageEl().appendChild(root);
  const fx = FX();
  root.style.setProperty('--mo-mask', fx.mask);
  root.style.setProperty('--mo-mask-ms', fx.maskMs + 'ms');
  root.style.setProperty('--mo-slide-ms', fx.slideMs + 'ms');
  root.style.setProperty('--mo-pop-ms', fx.popMs + 'ms');
  root.style.setProperty('--mo-face-ms', fx.faceMs + 'ms');
  root.style.setProperty('--mo-move-ms', fx.moveMs + 'ms');
  root.style.setProperty('--mo-orbit-ms', fx.orbitMs + 'ms');
  root.style.setProperty('--mo-pulse-ms', fx.pulseMs + 'ms');
  root.style.setProperty('--mo-bob-ms', fx.bobMs + 'ms');
  root.style.setProperty('--mo-breath', fx.breathPx + 'px');
  // 이벤트
  for (const b of root.querySelectorAll('.mo-b')) {
    const stop = e => { e.stopPropagation(); };
    b.addEventListener('pointerdown', stop);
    b.addEventListener('click', e => { e.stopPropagation(); onBlockerClick(b.dataset.b); });
  }
  $('.mo-hit').addEventListener('click', e => { e.stopPropagation(); onTap(); });
  $('.mo-bwrap .mo-bubble').addEventListener('click', e => { e.stopPropagation(); onTap(); });
  $('.mo-ctl').addEventListener('click', e => { const k = e.target.dataset && e.target.dataset.k; if (k === 'skip') askSkip(); else if (k === 'auto') toggleAuto(); });
  $('.mo-pv').addEventListener('click', e => { const k = e.target.dataset && e.target.dataset.k; if (k && S && S.nav) S.nav(k); });
  $('.mo-confirm').addEventListener('click', e => { const k = e.target.dataset && e.target.dataset.k; if (k === 'yes') confirmSkip(true); else if (k === 'no') confirmSkip(false); });
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', onResize);
}
function unmount() {
  if (!root) return;
  cancelAnimationFrame(raf); raf = 0;
  document.removeEventListener('keydown', onKey, true);
  window.removeEventListener('resize', onResize);
  root.remove(); root = null;
}
function onKey(e) {
  if (!S || S.confirming) return;
  if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); onTap(); }
}
function onResize() { if (S) S.dirty = true; }

// ======================================================================
// 마스크·구멍·테두리
// ======================================================================
const ease = t => 1 - Math.pow(1 - t, 3);
function rrPath(h) {
  const { x, y, w, h: hh } = h, r = Math.min(h.r, w / 2, hh / 2);
  return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + hh - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + hh}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + hh - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}
function paint() {
  const m = metrics(), h = S.hole;
  const svg = $('.mo-mask'), path = svg.firstElementChild;
  svg.setAttribute('width', m.W); svg.setAttribute('height', m.H); svg.setAttribute('viewBox', `0 0 ${m.W} ${m.H}`);
  const has = h && h.w > 1 && h.h > 1;
  path.setAttribute('d', `M0 0H${m.W}V${m.H}H0Z${has ? rrPath(h) : ''}`);
  // 클릭 막기: 구멍 둘레 4칸 (구멍 안은 열려 있음). 구멍이 없으면 전체
  const set = (k, x, y, w, hh) => { const e = $(`.mo-b[data-b=${k}]`); e.style.cssText = `left:${x}px;top:${y}px;width:${Math.max(0, w)}px;height:${Math.max(0, hh)}px;display:${w > 0 && hh > 0 ? 'block' : 'none'}`; };
  const blocking = S.blocking;
  if (!blocking) { for (const k of ['all', 't', 'b', 'l', 'r']) set(k, 0, 0, 0, 0); }
  else if (!has || S.mode === 'dialog') { set('all', 0, 0, m.W, m.H); for (const k of ['t', 'b', 'l', 'r']) set(k, 0, 0, 0, 0); }
  else {
    set('all', 0, 0, 0, 0);
    set('t', 0, 0, m.W, h.y); set('b', 0, h.y + h.h, m.W, m.H - h.y - h.h); set('l', 0, h.y, h.x, h.h); set('r', h.x + h.w, h.y, m.W - h.x - h.w, h.h);
  }
  const ring = ['.mo-ring', '.mo-orbit', '.mo-pulse', '.mo-hit'].map(s => $(s));
  for (const e of ring) {
    if (!has) { e.style.display = 'none'; continue; }
    e.style.cssText = `display:block;left:${h.x}px;top:${h.y}px;width:${h.w}px;height:${h.h}px;border-radius:${h.r}px`;
  }
  // 설명만 하는 구간(또는 마지막 줄 전)에는 구멍 위를 덮어 탭으로 처리, 눌러야 하는 마지막 줄에서는 열어 준다
  $('.mo-hit').style.pointerEvents = has && !S.holeOpen ? 'auto' : 'none';
  const f = $('.mo-finger');
  if (has && S.finger) {
    const below = h.y + h.h + 54 < m.H;
    f.style.cssText = `display:block;left:${Math.min(m.W - 40, Math.max(0, h.x + h.w * 0.62 - 14))}px;top:${below ? h.y + h.h - 10 : Math.max(0, h.y - 46)}px;`;
    f.classList.toggle('up', !below);
  } else f.style.display = 'none';
}
function setHoleTarget(to) {
  const now = performance.now();
  S.anim = { from: S.hole ? { ...S.hole } : null, to, t0: now };
}
// 매 프레임: 대상 위치를 다시 읽고(스크롤·화면 갱신 대응) 구멍을 부드럽게 옮긴다
function tick() {
  raf = requestAnimationFrame(tick);
  if (!S || !root) return;
  const m = metrics();
  let live = S.active && S.step && S.step.target ? S.liveHole || null : null;
  if (S.active && S.step && S.step.target) {
    const f = findTargets(S.step);
    if (f) { S.found = f; live = holeOf(targetRect(f, m)); S.liveHole = live; }
  } else S.liveHole = null;
  const to = S.active ? live : null;
  const near = (a, b) => (!a && !b) || (a && b && Math.abs(a.x - b.x) < 0.6 && Math.abs(a.y - b.y) < 0.6 && Math.abs(a.w - b.w) < 0.6 && Math.abs(a.h - b.h) < 0.6);
  if (!near(S.anim && S.anim.to, to)) {
    const now = performance.now();
    const settled = S.anim && now - S.anim.t0 >= FX().moveMs;
    const small = S.hole && to && Math.hypot(to.x - S.hole.x, to.y - S.hole.y) < 40 && Math.abs(to.w - S.hole.w) < 40 && Math.abs(to.h - S.hole.h) < 40;
    if (settled && small) { S.hole = { ...to }; S.anim = { from: null, to, t0: now - FX().moveMs - 1 }; }
    else setHoleTarget(to);
  }
  if (S.anim) {
    const t = Math.min(1, (performance.now() - S.anim.t0) / FX().moveMs), e = ease(t);
    const a = S.anim.from, b = S.anim.to;
    const center = o => ({ x: o.x + o.w / 2, y: o.y + o.h / 2, w: 0, h: 0, r: 0 });
    const A = a || (b ? center(b) : null), B = b || (a ? center(a) : null);
    if (A && B) {
      S.hole = { x: A.x + (B.x - A.x) * e, y: A.y + (B.y - A.y) * e, w: A.w + (B.w - A.w) * e, h: A.h + (B.h - A.h) * e, r: A.r + (B.r - A.r) * e };
      if (!b && t >= 1) S.hole = null;
    } else S.hole = null;
  }
  paint();
  // 배치는 구멍 위치가 바뀌었을 때만 다시 계산 (구멍 이동 중에는 최종 위치로)
  const layKey = (S.anim && S.anim.to ? [S.anim.to.x, S.anim.to.y, S.anim.to.w, S.anim.to.h].map(v => Math.round(v / 2)).join(',') : '-') + `|${m.W}x${m.H}|${S.layoutKey || ''}`;
  if (S.dirty || layKey !== S.lastLay) { S.dirty = false; S.lastLay = layKey; layout(); }
}

// ======================================================================
// 매니저·말풍선 자동 배치
// ======================================================================
// 후보: 왼쪽/오른쪽 아래 큰 크기 → 작은 크기(말풍선 위쪽) → 매니저 숨기고 말풍선만
function bubbleSizeFor(width) {
  const meas = $('.mo-meas');
  meas.innerHTML = $('.mo-bwrap').innerHTML;
  meas.style.width = width + 'px';
  return meas.offsetHeight;
}
export function computeLayout(hole, hint = 'auto', opts = {}) {
  const m = metrics(), L = LY();
  const phone = isPhone(), narrow = isNarrow();
  const W = m.W, H = m.H;
  const big = (narrow ? L.phone : L.big) * H, small = (narrow ? L.phone : L.small) * H;
  const guard = hole ? inflate(hole, 6) : null;
  const order = hint === 'right' ? ['R', 'L', 'RS', 'LS', 'NT', 'NB', 'NL', 'NR'] : ['L', 'R', 'LS', 'RS', 'NT', 'NB', 'NL', 'NR'];
  const ctlH = 44, gap = L.gap;
  const bwFor = free => (narrow ? Math.min(W - 16, L.bubbleWPhone * W) : Math.max(220, Math.min(L.bubbleW, free)));
  const cands = [];
  for (const id of order) {
    const side = id === 'L' || id === 'LS' ? 'L' : id === 'R' || id === 'RS' ? 'R' : null;
    const isSmall = id === 'LS' || id === 'RS';
    const S = side ? (isSmall ? small : big) : 0;
    const c = { id, side, small: isSmall, S };
    if (side) {
      const sx = side === 'L' ? -S * 0.04 : W - S + S * 0.04;
      const sy = H - S * (1 - L.crop);
      c.spr = { x: sx, y: sy, w: S, h: S };
      c.hit = { x: sx + S * L.hit, y: sy + S * 0.04, w: S * (1 - 2 * L.hit), h: H - sy - S * 0.04 };
      const faceX = sx + S * 0.5, faceY = sy + S * 0.3;
      if (isSmall) {
        // 작은 매니저: 말풍선은 위쪽
        const bw = Math.min(L.bubbleW, W - 24), bh = bubbleSizeFor(bw);
        c.bub = { x: Math.max(12, Math.min(W - bw - 12, faceX - bw / 2)), y: ctlH + 8, w: bw, h: bh };
        c.tail = { dir: 'd', x: Math.max(24, Math.min(bw - 24, faceX - c.bub.x)) };
        c.tail.far = c.bub.y + bh < sy - 6 ? false : false;
        c.tail.none = true;
      } else if (narrow) {
        // 폰 세로: 말풍선을 머리 위에 넓게
        const bw = bwFor(W), bh = bubbleSizeFor(bw);
        const bottom = Math.max(ctlH + bh + 8, sy + S * 0.16 - gap);
        c.bub = { x: (W - bw) / 2, y: bottom - bh, w: bw, h: bh };
        c.tail = { dir: 'd', x: Math.max(24, Math.min(bw - 24, faceX - c.bub.x)) };
      } else {
        const room = side === 'L' ? W - (c.hit.x + c.hit.w) - 14 : c.hit.x - 14;
        const bw = bwFor(room), bh = bubbleSizeFor(bw);
        const bx = side === 'L' ? c.hit.x + c.hit.w + 6 : c.hit.x - 6 - bw;
        let by = sy + S * 0.1;
        by = Math.max(ctlH + 4, Math.min(by, H - bh - 8));
        c.bub = { x: Math.max(8, bx), y: by, w: bw, h: bh };
        c.tail = { dir: side === 'L' ? 'l' : 'r', y: Math.max(16, Math.min(bh - 16, faceY - by)) };
      }
    } else {
      // 매니저는 숨기고 말풍선만: 위 / 아래 / 강조 요소 왼쪽 / 오른쪽 중 안 겹치는 곳
      let bw = Math.min(L.bubbleW, W - 24), x = (W - bw) / 2, y = 0, bh;
      if (id === 'NL' || id === 'NR') {
        const room = hole ? (id === 'NL' ? hole.x - 22 : W - (hole.x + hole.w) - 22) : 0;
        bw = Math.min(L.bubbleW, room);
        x = id === 'NL' ? 10 : W - bw - 10;
        bh = bw > 140 ? bubbleSizeFor(bw) : 1e5;
        y = Math.max(ctlH + 8, Math.min(H - bh - 8, (hole ? hole.y + hole.h / 2 : H / 2) - bh / 2));
      } else {
        bh = bubbleSizeFor(bw);
        y = id === 'NT' ? ctlH + 8 : Math.max(ctlH + 8, H - bh - 14);
      }
      c.bub = { x, y, w: bw, h: bh };
      c.tail = { dir: 'none' };
    }
    c.rects = [c.hit, c.bub].filter(Boolean);
    c.bad = c.rects.reduce((s, r) => s + overlap(r, guard), 0);
    if (c.bub.x < -1 || c.bub.x + c.bub.w > W + 1 || c.bub.y < 0 || c.bub.y + c.bub.h > H + 1) c.bad += 1e6;
    cands.push(c);
  }
  void phone; void opts;
  let pick = cands.find(c => c.bad === 0);
  if (!pick) pick = cands.slice().sort((a, b) => a.bad - b.bad)[0];
  // 조작 버튼 위치: 오른쪽 위 → 왼쪽 위 → 오른쪽 아래 → 왼쪽 아래 중 아무것과도 안 겹치는 곳
  const ctlW = 150, ctlh = 34, pad = 8;
  const spots = [{ x: W - ctlW - pad, y: pad }, { x: pad, y: pad }, { x: W - ctlW - pad, y: H - ctlh - pad }, { x: pad, y: H - ctlh - pad }];
  const ctl = spots.find(s => { const r = { x: s.x, y: s.y, w: ctlW, h: ctlh }; return !overlap(r, guard) && !overlap(r, pick.bub) && !overlap(r, pick.hit); }) || spots[0];
  return { pick, cands, ctl: { ...ctl, w: ctlW, h: ctlh } };
}
function layout() {
  if (!S || !root) return;
  const hole = S.active && S.anim && S.anim.to ? S.anim.to : null;
  const L = computeLayout(hole, S.hint);
  S.layout = L;
  const c = L.pick, spr = $('.mo-spr'), bw = $('.mo-bwrap'), tail = $('.mo-tail'), ctl = $('.mo-ctl');
  if (c.side) {
    spr.style.cssText = `left:${c.spr.x}px;top:${c.spr.y}px;width:${c.spr.w}px;height:${c.spr.h}px`;
    $('.mo-flip').style.transform = c.side === 'R' ? 'scaleX(-1)' : '';
  }
  $('.mo-slide').classList.toggle('away', !c.side || !S.showMgr);
  bw.style.left = c.bub.x + 'px'; bw.style.top = c.bub.y + 'px'; bw.style.width = c.bub.w + 'px';
  tail.className = 'mo-tail ' + (c.tail.dir === 'none' || c.tail.none ? 'none' : 't-' + c.tail.dir);
  if (c.tail.dir === 'l' || c.tail.dir === 'r') tail.style.top = c.tail.y + 'px', tail.style.left = '';
  else if (c.tail.dir === 'd') tail.style.left = c.tail.x + 'px', tail.style.top = '';
  ctl.style.left = L.ctl.x + 'px'; ctl.style.top = L.ctl.y + 'px';
  const pv = $('.mo-pv'); const hy = hole ? hole.y + hole.h / 2 : 0;
  pv.style.top = hole && hy < metrics().H / 2 ? 'auto' : '6px'; pv.style.bottom = hole && hy < metrics().H / 2 ? '6px' : 'auto';
  S.pickId = c.id;
  root.dataset.layout = c.id;
}

// ======================================================================
// 말풍선 글자 찍기
// ======================================================================
function charMs() { const k = App.settings.dialogSpeed || 'normal'; return CONFIG.manager.charMs[k] ?? CONFIG.manager.charMs.normal; }
function setFace(expr) {
  const faces = $('.mo-faces'), a = faces.querySelector('.a'), b = faces.querySelector('.b');
  const src = spriteSrc(expr);
  if (S.face === expr) return;
  const first = !S.face;
  S.face = expr;
  // 크로스페이드: 앞/뒤 이미지를 번갈아 쓴다
  const front = S.front === 'b' ? b : a, back = front === a ? b : a;
  back.src = src; back.classList.add('on'); front.classList.remove('on');
  S.front = back === a ? 'a' : 'b';
  if (!first) { faces.classList.remove('hop'); void faces.offsetWidth; faces.classList.add('hop'); }
}
function showLine(line) {
  setFace(line.f || 'neutral');
  const txt = $('.mo-text');
  const t = String(line.t);
  txt.innerHTML = [...t].map(c => `<span class="c">${esc(c)}</span>`).join('');
  S.line = { text: t, idx: 0, typed: false, spans: [...txt.children] };
  $('.mo-next').style.visibility = 'hidden';
  $('.mo-choices').classList.remove('on');
  clearInterval(S.typeTimer);
  const ms = charMs();
  if (!ms) return finishTyping();
  S.typeTimer = setInterval(() => {
    const ln = S.line;
    if (!ln || ln.typed) return clearInterval(S.typeTimer);
    ln.spans[ln.idx++].classList.add('on');
    if (ln.idx >= ln.spans.length) finishTyping();
  }, ms);
  S.dirty = true;
  const bwrap = $('.mo-bwrap'); void bwrap;
}
function finishTyping() {
  clearInterval(S.typeTimer);
  const ln = S.line; if (!ln) return;
  ln.spans.forEach(s => s.classList.add('on'));
  ln.typed = true;
  $('.mo-next').style.visibility = S.hideNext ? 'hidden' : 'visible';
  if (S.onTyped) S.onTyped();
}
// 탭: 아직 찍는 중이면 한 번에 전부, 다 찍혔으면 다음
function onTap() {
  if (!S || S.confirming || !S.line) return;
  if (!S.line.typed) { finishTyping(); return; }
  if (S.advance) { const a = S.advance; S.advance = null; a('tap'); }
}
function onBlockerClick() {
  if (!S || S.confirming) return;
  if (S.mode === 'dialog') { onTap(); return; }          // 대화 막: 아무 데나 눌러도 다음
  // 튜토리얼: 아무 반응 없이 강조 테두리만 한 번 크게 반짝
  flash();
}
function flash() {
  const ring = $('.mo-ring'); if (!ring || !S.hole) return;
  ring.classList.remove('flash'); void ring.offsetWidth; ring.classList.add('flash');
  const orb = $('.mo-orbit'); orb.classList.remove('flash'); void orb.offsetWidth; orb.classList.add('flash');
}
function waitAdvance(autoLen) {
  return new Promise(res => {
    S.advance = v => { clearTimeout(S.autoTimer); res(v); };
    const A = CONFIG.manager.auto;
    clearTimeout(S.autoTimer);
    if (autoOn && S.line.typed !== undefined) {
      const arm = () => { S.autoTimer = setTimeout(() => { if (S.advance && S.line.typed) { const a = S.advance; S.advance = null; a('auto'); } else arm(); }, A.base + autoLen * A.perChar); };
      arm();
    }
    S.onAdvanceAbort = () => res('abort');
  });
}
function toggleAuto() {
  autoOn = !autoOn;
  root.querySelector('[data-k=auto]').classList.toggle('on', autoOn);
  root.querySelector('[data-k=auto]').textContent = autoOn ? '자동 ON' : '자동';
  if (autoOn && S && S.advance && S.line && S.line.typed) { const a = S.advance; S.advance = null; a('auto'); }
}

// ======================================================================
// 건너뛰기 확인
// ======================================================================
function askSkip() {
  if (!S || S.confirming) return;
  S.confirming = true;
  const c = $('.mo-confirm');
  $('.mo-cmsg').textContent = S.mode === 'dialog' ? '이 대화를 건너뛸까요?' : '튜토리얼을 모두 건너뛸까요? 설정에서 다시 볼 수 있어요.';
  $('[data-k=yes]', c).textContent = '건너뛰기';
  c.classList.add('on');
}
function confirmSkip(yes) {
  const c = $('.mo-confirm'); c.classList.remove('on');
  if (!S) return;
  S.confirming = false;
  if (yes) { S.skipped = true; abortWaits(); }
}
function abortWaits() {
  clearInterval(S.typeTimer); clearTimeout(S.autoTimer);
  if (S.advance) { const a = S.advance; S.advance = null; a('abort'); }
  if (S.stepResolve) { const r = S.stepResolve; S.stepResolve = null; r('abort'); }
  if (S.choiceResolve) { const r = S.choiceResolve; S.choiceResolve = null; r(null); }
  if (S.readyAbort) S.readyAbort();
}

// ======================================================================
// 등장·퇴장
// ======================================================================
async function appear(mode) {
  mount();
  try { await preloadLook(); } catch (e) { /* 이미지 없으면 대체 그림 */ }
  root.className = 'mo ' + (mode === 'dialog' ? 'dlg' : 'tut');
  S.root = root;
  $('.mo-mask').classList.remove('on');
  void root.offsetWidth;
  $('.mo-mask').classList.add('on');
  S.blocking = true;
  raf = requestAnimationFrame(tick);
  paint(); layout();
  await new Promise(r => setTimeout(r, 40));
  S.showMgr = true;
  $('.mo-slide').classList.remove('away'); $('.mo-slide').classList.add('in');
  layout();
  await new Promise(r => setTimeout(r, 140));
  const b = $('.mo-bubble'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
  b.style.visibility = 'visible';
}
async function disappear() {
  if (!root) return;
  $('.mo-bubble').classList.add('out');
  $('.mo-choices').classList.remove('on');
  S.showMgr = false; S.active = false;
  $('.mo-slide').classList.add('away'); $('.mo-slide').classList.remove('in');
  $('.mo-mask').classList.remove('on');
  S.blocking = false; S.hole = null; S.anim = null;
  paint();
  root.classList.add('leaving');
  await new Promise(r => setTimeout(r, Math.max(FX().slideMs, FX().maskMs) + 30));
}
function newSession(mode, extra = {}) {
  S = { mode, setName: extra.setName || null, hole: null, anim: null, active: false, blocking: false, hint: 'auto', finger: false, holeOpen: false, showMgr: false, face: null, front: 'b', dirty: true, ...extra };
}
function endSession() { unmount(); S = null; }

// ======================================================================
// 대화 (스포트라이트 없음)
// ======================================================================
// dlg = { lines:[{f,t}], choices?:[{label, kind, reply:[{f,t}]}] }
// opts.onChoice(idx) → { reply, changes } : 선택 결과 반영 (게임 수치) 후 보여 줄 대사·변화 문구
// 돌려주는 값: { choice: idx|null, skipped }
export function say(dlg, opts = {}) {
  const run = () => sayNow(dlg, opts);
  const p = chain.then(run, run);
  chain = p.catch(() => { });
  return p;
}
async function sayNow(dlg, opts) {
  newSession('dialog');
  S.active = false; S.finger = false;
  await appear('dialog');
  S.hint = 'auto';
  $('.mo-name').textContent = MANAGER.name;
  $('.mo-ctl').style.display = 'flex'; $('.mo-pv').style.display = 'none';
  let choice = null;
  const lines = dlg.lines || [];
  try {
    for (let i = 0; i < lines.length && !S.skipped; i++) {
      const last = i === lines.length - 1;
      S.hideNext = false;
      showLine(lines[i]);
      if (last && dlg.choices && dlg.choices.length) {
        $('.mo-next').style.display = 'none';
        await showChoices(dlg.choices);
        choice = S.pickedChoice;
        break;
      }
      $('.mo-next').style.display = '';
      if (last && opts.chips && opts.chips.length) showChips(opts.chips);
      const r = await waitAdvance(lines[i].t.length);
      if (r === 'abort') break;
    }
    if (choice !== null && !S.skipped) {
      const res = opts.onChoice ? await opts.onChoice(choice) : null;
      const reply = (res && res.reply) || dlg.choices[choice].reply || [];
      $('.mo-choices').classList.remove('on');
      $('.mo-next').style.display = '';
      for (let i = 0; i < reply.length && !S.skipped; i++) {
        showLine(reply[i]);
        if (i === reply.length - 1 && res && res.changes && res.changes.length) showChips(res.changes);
        const r = await waitAdvance(reply[i].t.length);
        if (r === 'abort') break;
      }
    }
  } catch (e) { console.error(e); }
  const skipped = !!(S && S.skipped);
  await disappear();
  endSession();
  return { choice, skipped };
}
function showChips(changes) {
  const box = $('.mo-choices');
  box.innerHTML = `<div class="mo-chips">${changes.map(c => `<span>${esc(c)}</span>`).join('')}</div>`;
  box.classList.add('on'); S.dirty = true;
}
function showChoices(choices) {
  return new Promise(res => {
    S.choiceResolve = res;
    const place = () => {
      const box = $('.mo-choices');
      box.innerHTML = choices.map((c, i) => `<button class="mo-choice" data-i="${i}">${esc(c.label)}</button>`).join('');
      box.classList.add('on');
      box.querySelectorAll('.mo-choice').forEach(b => b.addEventListener('click', e => {
        e.stopPropagation();
        S.pickedChoice = Number(b.dataset.i); S.choiceResolve = null; res(S.pickedChoice);
      }));
      S.dirty = true; layout();
    };
    if (S.line.typed) place(); else S.onTyped = () => { S.onTyped = null; place(); };
    S.advance = null;
  });
}

// ======================================================================
// 튜토리얼
// ======================================================================
const modalOpen = () => !!document.querySelector('#modal-root .modal-bg');
function runAction(name) {
  if (!name) return;
  if (name === 'closeModal') { import('./app.js').then(a => a.closeModal()); return; }
  if (name === 'go:hub') { import('./app.js').then(a => { if (App.current !== 'hub') a.go('hub'); }); return; }
  if (name === 'pauseMatch') { const b = document.getElementById('btn-pause'); if (b && b.textContent.trim() === '⏸') b.click(); return; }
  if (name === 'resumeMatch') { const b = document.getElementById('btn-pause'); if (b && b.textContent.trim() !== '⏸') b.click(); return; }
  if (name === 'openSheet') { const h = document.getElementById('sheet-h'); const c = document.getElementById('center'); if (h && c && c.classList.contains('collapsed')) h.click(); return; }
}
// 단계 준비: 화면·팝업·대상 요소가 갖춰질 때까지 기다린다. 기다리는 동안 막은 걷고 게임 조작은 그대로 둔다
function readyFor(step, timeout, preview) {
  return new Promise(res => {
    const t0 = performance.now();
    let before = false;
    const check = () => {
      if (!S) return res('abort');
      if (S.skipped) return res('abort');
      const screenOk = !step.screen || App.current === step.screen;
      if ((screenOk || step.before === 'go:hub') && !before) { before = true; runAction(step.before); }
      const modalOk = !!step.modal === modalOpen() || (!step.modal && !modalOpen());
      const found = step.target ? findTargets(step) : null;
      const ok = screenOk && before && modalOk && (!step.target || found);
      if (ok) { clearInterval(iv); S.readyAbort = null; return res('ok'); }
      if (performance.now() - t0 > timeout && screenOk && before && modalOk) { clearInterval(iv); S.readyAbort = null; return res(step.target ? 'missing' : 'ok'); }
      if (performance.now() - t0 > timeout * 4 && preview) { clearInterval(iv); S.readyAbort = null; return res('missing'); }
    };
    const iv = setInterval(check, 90);
    S.readyAbort = () => { clearInterval(iv); res('abort'); };
    check();
  });
}
function setActive(on) {
  S.active = on; S.blocking = on; S.liveHole = null;
  if (!on) { S.showMgr = false; $('.mo-slide').classList.add('away'); $('.mo-mask').classList.remove('on'); $('.mo-bubble').style.visibility = 'hidden'; $('.mo-ctl').style.display = 'none'; $('.mo-bwrap').style.pointerEvents = 'none'; }
  else { S.showMgr = true; $('.mo-slide').classList.remove('away'); $('.mo-mask').classList.add('on'); $('.mo-bubble').style.visibility = 'visible'; $('.mo-ctl').style.display = 'flex'; $('.mo-bwrap').style.pointerEvents = ''; }
  S.dirty = true;
}
const lineVars = () => ctxOf(App.state);

// 한 단계 보여 주기. 돌려주는 값: 'next' | 'prev' | 'abort'
async function showStep(step, info) {
  const preview = S.mode === 'preview';
  S.step = step; S.found = null; S.missing = false; S.screenWait = false;
  S.hint = step.hint || 'auto'; S.finger = false; S.holeOpen = false;
  setActive(false); S.hole = S.hole; paint();
  const r = await readyFor(step, step.wait ?? (preview ? 1500 : 4000), preview);
  if (r === 'abort') return 'abort';
  if (r === 'missing') {
    if (step.optional && !preview) return 'next';
    S.missing = true;
  }
  // 대상이 스크롤 영역 안이면 화면 안으로
  const found = step.target ? findTargets(step) : null;
  if (found) for (const el of found.els.slice(0, 1)) revealInScroll(el);
  S.found = found;
  S.step = { ...step, target: S.missing ? null : step.target };
  setActive(true);
  // 처음 보이는 단계는 구멍이 대상의 가운데에서 자라나게
  S.anim = null; S.lastLay = null;
  const ctx = lineVars();
  const lines = step.lines.map(l => ({ f: l.f, t: fill(l.t, ctx) }));
  const untilClick = step.until === 'click' || String(step.until || '').startsWith('screen:');
  $('.mo-name').textContent = MANAGER.name;
  $('.mo-pv').style.display = preview ? 'flex' : 'none';
  if (preview) { $('.mo-pvt').textContent = `${info.i + 1} / ${info.n} · ${step.id}${S.missing ? ' ⚠대상없음' : ''}`; }
  return await new Promise(async resolve => {
    S.stepResolve = resolve;
    S.nav = k => { if (k === 'next') finish('next'); else if (k === 'prev') finish('prev'); else if (k === 'close') finish('abort'); };
    let finished = false;
    const finish = v => { if (finished) return; finished = true; cleanup(); S.stepResolve = null; if (S.advance) { const a = S.advance; S.advance = null; a('abort'); } if (S.stepWait) { const w = S.stepWait; S.stepWait = null; w(); } resolve(v); };
    // 눌러야 하는 단계: 대상 클릭 / 화면 전환 감지
    const onClick = e => {
      if (!S || !S.holeOpen || finished) return;
      const hit = selList(step.target).some(sel => { try { return e.target.closest && e.target.closest(sel); } catch { return false; } });
      if (!hit) return;
      if (step.intercept) { e.preventDefault(); e.stopImmediatePropagation(); }
      if (String(step.until).startsWith('screen:')) return;      // 화면 전환 이벤트로 넘어간다
      setTimeout(() => finish('next'), 0);
    };
    const onScreen = e => { if (finished || !String(step.until || '').startsWith('screen:')) return; if (e.detail.name === step.until.slice(7)) setTimeout(() => finish('next'), 0); };
    document.addEventListener('click', onClick, true);
    document.addEventListener('app:screen', onScreen);
    const cleanup = () => { document.removeEventListener('click', onClick, true); document.removeEventListener('app:screen', onScreen); };
    S.cleanupStep = cleanup;
    try {
      for (let i = 0; i < lines.length && !finished; i++) {
        const last = i === lines.length - 1;
        S.hideNext = false;
        const waitClick = last && untilClick && !preview;
        const nt = $('.mo-nt');
        nt.textContent = waitClick ? '강조된 곳을 눌러 보세요' : '다음';
        $('.mo-next i').style.display = waitClick ? 'none' : '';
        showLine(lines[i]);
        S.holeOpen = false; S.finger = false;
        if (waitClick) {
          // 마지막 줄: 구멍을 열어 실제 버튼이 눌리게 하고 손가락 표시
          S.holeOpen = true; S.finger = !!found;
          S.dirty = true;
          await new Promise(r => { S.stepWait = r; });   // onClick/onScreen 이 finish 로 풀어 준다
          break;
        }
        const r = await waitAdvance(lines[i].t.length);
        if (r === 'abort') return finish(S.skipped ? 'abort' : 'abort');
      }
      if (!finished) { if (preview) await new Promise(r => { S.stepWait = r; }); else finish('next'); }
    } catch (e) { console.error(e); finish('abort'); }
  });
}

// 튜토리얼 한 묶음 실행. 돌려주는 값: 'done' | 'skipped' | 'aborted'
export function runTutorial(name, opts = {}) {
  const run = () => runTutorialNow(name, opts);
  const p = chain.then(run, run);
  chain = p.catch(() => { });
  return p;
}
async function runTutorialNow(name, opts) {
  const all = TUTORIALS[name] || [];
  const preview = !!opts.preview;
  const doneIds = new Set(opts.done || []);
  const steps = preview ? all : all.filter(s => !doneIds.has(s.id));
  if (!steps.length) return 'done';
  try { await preloadLook(); } catch (e) { /* 이미지 없으면 대체 그림 */ }
  newSession(preview ? 'preview' : 'tutorial', { setName: name });
  mount();
  root.className = 'mo tut';
  S.active = false;
  await appearTut();
  let i = opts.startAt || 0, result = 'done';
  while (i < steps.length && i >= 0) {
    if (preview && opts.beforeStep) await opts.beforeStep(steps[i], i);
    const v = await showStep(steps[i], { i, n: steps.length });
    if (S && S.skipped) { result = 'skipped'; break; }
    if (v === 'abort') { result = 'aborted'; break; }
    if (v === 'prev') { i = Math.max(0, i - 1); continue; }
    if (opts.onStep) opts.onStep(steps[i], i);
    runAction(steps[i].after);
    i++;
  }
  await disappear();
  endSession();
  return result;
}
async function appearTut() {
  S.blocking = false;
  raf = requestAnimationFrame(tick);
  paint();
}

// ======================================================================
// 외부용 도우미 (검증·디버그)
// ======================================================================
export function overlayState() {
  if (!S || !root) return null;
  const m = metrics();
  const rect = el => (el ? toLocal(el.getBoundingClientRect(), m) : null);
  const spr = $('.mo-spr'), bub = $('.mo-bubble'), wrap = $('.mo-bwrap');
  return {
    mode: S.mode, step: S.step && S.step.id, layout: S.pickId, hole: S.hole ? { ...S.hole } : null, holeTo: S.anim && S.anim.to ? { ...S.anim.to } : null,
    missing: !!S.missing, active: S.active, showMgr: S.showMgr, face: S.face, holeOpen: !!S.holeOpen, until: S.step && S.step.until, typed: !!(S.line && S.line.typed), set: S.setName || null,
    sprite: rect($('.mo-spr .mo-faces')), spriteBox: rect(spr), bubble: rect(bub), wrap: rect(wrap), choices: rect($('.mo-choices')), ctl: rect($('.mo-ctl')), pv: rect($('.mo-pv')), finger: rect($('.mo-finger')),
    layoutHit: S.layout && S.layout.pick.hit ? S.layout.pick.hit : null, metrics: m,
  };
}
export const isBusy = () => !!S;
export function stopAll() { if (S) { S.skipped = true; abortWaits(); } }
