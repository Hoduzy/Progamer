// 중계 모드: 가운데 미니맵 자리를 "중계 패널"로 바꿔 보여 준다 (엔진은 그대로, 표시만 다름).
//   위: 상황판(라인별 포탑·주도권·챔피언, 정글러 위치) / 가운데: 실시간 문자중계 / 아래: 오브젝트 타이머·골드 차이
//   큰 사건은 챔피언 스플래시 컷인 카드가 사선으로 0.8초 슬라이드 인
// 화면은 엔진 상태(g)와 이벤트(ev)만 읽는다. 위치를 따로 만들지 않는다.
import { CONFIG } from '../config.js';
import { champIcon, itemIcon, skillIcon, skillName, teamLogo, splashStyle } from './assets.js';
import { champName } from '../../data/champions.js';
import { ITEMS } from '../../data/items.js';
import { fmtTime, esc, POS_KO } from '../core/util.js';
import * as geo from '../engine/mapgeo.js';

const LANE_KO = { TOP: '탑', MID: '미드', BOT: '바텀' };
const CAMP_KO = { blue: '블루 버프', gromp: '그롬프', wolves: '늑대', raptors: '칼날부리', red: '레드 버프', krugs: '돌거북' };
const LANE_OF_REGION = { topLane: 'TOP', midLane: 'MID', botLane: 'BOT' };
const OBJ_SHORT = { dragon: '드래곤', grubs: '유충', herald: '전령', baron: '바론', elder: '장로', atakhan: '아타칸' };
const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 100003; return h; };

// 정글러 위치 문장: 가장 가까운 캠프가 가까우면 "블루 정글 레드 버프 근처", 아니면 지역 이름
export function junglePlace(p) {
  let best = null;
  for (const side of [0, 1]) for (const id of geo.CAMP_IDS) {
    const [x, y] = geo.campPos(side, id), d = Math.hypot(p.x - x, p.y - y);
    if (!best || d < best.d) best = { d, side, id };
  }
  const region = geo.regionKo(geo.regionOf(p.x, p.y));
  if (best && best.d < 0.09 && /Jungle/.test(geo.regionOf(p.x, p.y))) return `${best.side === 0 ? '블루' : '레드'} 정글 ${CAMP_KO[best.id] || best.id} 근처`;
  return region;
}

export function createBroadcast({ g, root, pById, T, goldGraphSVG, isUserEv }) {
  const $ = id => root.querySelector('#' + id);
  const state = { lines: [], spk: 0, cutQ: [], cutBusy: false, lastCutT: -99 };

  // ---------- 상황판 ----------
  function towerIcons(side, lane) {
    let h = '';
    for (let i = 2; i >= 0; i--) h += `<i class="bc-tw ${side === 0 ? 'blue' : 'red'} ${g.sides[side].towers[lane][i] ? '' : 'dead'}"></i>`;
    h += `<i class="bc-ih ${side === 0 ? 'blue' : 'red'} ${g.sides[side].inhibs[lane].alive ? '' : 'dead'}" title="억제기"></i>`;
    return h;
  }
  function board() {
    const byLane = { TOP: [[], []], MID: [[], []], BOT: [[], []] };
    for (const side of g.sides) for (const p of side.players) {
      if (!p.alive) continue;
      const lane = LANE_OF_REGION[geo.regionOf(p.x, p.y)];
      if (lane) byLane[lane][side.idx].push(p);
    }
    const rows = ['TOP', 'MID', 'BOT'].map(l => {
      const s = g.waves[l].s, pct = Math.max(2, Math.min(98, s * 100));
      const lead = s > 0.5 + 0.03 ? 'blue' : s < 0.5 - 0.03 ? 'red' : '';
      return `<div class="bc-lane"><span class="bc-ln">${LANE_KO[l]}</span>
        <div class="bc-tws">${towerIcons(0, l)}</div>
        <div class="bc-ch">${byLane[l][0].map(p => champIcon(p.champ, 22, 'sq' + (p.isUser ? ' me' : ''))).join('')}</div>
        <div class="bc-push ${lead}" title="라인 주도권"><b style="left:${pct}%"></b><i style="width:${pct}%"></i></div>
        <div class="bc-ch r">${byLane[l][1].map(p => champIcon(p.champ, 22, 'sq' + (p.isUser ? ' me' : ''))).join('')}</div>
        <div class="bc-tws r">${towerIcons(1, l)}</div></div>`;
    }).join('');
    const jg = g.sides.map(s => { const p = s.players.find(x => x.pos === 'JGL'); return `<div class="bc-jg ${s.idx === 0 ? 'blue' : 'red'}">${champIcon(p.champ, 20, 'sq')}<span><b>${s.idx === 0 ? '블루' : '레드'} 정글</b> ${esc(p.nick)} · ${p.alive ? esc(junglePlace(p)) : `<span class="neg">사망 (${Math.ceil(p.respawnAt - g.t)}초)</span>`}</span></div>`; }).join('');
    $('bc-board').innerHTML = rows + jg;
  }
  // ---------- 오브젝트 타이머 ----------
  function timers() {
    let h = '';
    for (const k of ['dragon', 'grubs', 'herald', 'baron', 'elder']) {
      const o = g.obj[k];
      if (!o || (o.done && !o.alive)) continue;
      let st, cls = '';
      if (o.alive) { st = '등장!'; cls = 'on'; }
      else if (o.next != null && o.next > g.t) st = fmtTime(o.next - g.t);
      else continue;
      h += `<span class="bc-tm ${cls}"><b>${OBJ_SHORT[k]}${k === 'dragon' && o.type ? ` (${o.type})` : ''}</b>${st}</span>`;
    }
    $('bc-timers').innerHTML = h || '<span class="tiny dim">남은 오브젝트 없음</span>';
    $('bc-gg').innerHTML = goldGraphSVG(g.goldHist.concat([{ t: g.t, diff: g.sides[0].players.reduce((a, p) => a + p.gold, 0) - g.sides[1].players.reduce((a, p) => a + p.gold, 0) }]), 300, 64);
  }
  function update() { board(); timers(); }

  // ---------- 문자중계 ----------
  function push(html, big = false) {
    const el = document.createElement('div');
    el.className = 'bc-line' + (big ? ' big' : '');
    el.innerHTML = html;
    const feed = $('bc-feed');
    feed.prepend(el);
    while (feed.children.length > 40) feed.lastChild.remove();
    state.lines.push(html);
    if (state.lines.length > 40) state.lines.shift();
  }
  function line(icons, text, big) {
    const spk = state.spk++ % 2;
    push(`<span class="bc-t">${fmtTime(g.t)}</span><span class="bc-ic">${icons}</span><span class="bc-tx"><b class="spk ${spk ? 'a' : ''}">${spk ? '해설' : '캐스터'}</b>${text}</span>`, big);
  }
  // 킬 줄에 곁들이는 스킬 언급 (연출용 — 엔진은 스킬 단위로 계산하지 않으므로 챔피언의 실제 스킬 중 하나를 고른다)
  function skillFlavor(killer, ev) {
    const h = hash(`${g.t}:${ev.killer}:${ev.victim}`);
    if (h % 100 >= 45) return { icon: '', text: '' };
    const slots = killer.level >= 6 ? ['Q', 'W', 'E', 'R'] : ['Q', 'W', 'E'];
    const sl = slots[h % slots.length], nm = skillName(killer.champ, sl);
    return { icon: skillIcon(killer.champ, sl, 22), text: ` — ${esc(nm || sl)}${nm ? ` (${sl})` : ''}` };
  }
  function onEvent(ev, d, text) {
    if (ev.type === 'item') {
      const p = pById[ev.pid], it = ITEMS[ev.item];
      if (!p || !it) return;
      line(`${champIcon(p.champ, 22, 'sq')}${itemIcon(ev.item, 22)}`, `${esc(p.nick)}(${esc(champName(p.champ))}), <b>${esc(it.name)}</b> 완성!`);
      return;
    }
    if (ev.type === 'kill') {
      const k = ev.killer ? pById[ev.killer] : null, v = pById[ev.victim];
      if (!v) return;
      const fl = k ? skillFlavor(k, ev) : { icon: '', text: '' };
      const icons = `${k ? champIcon(k.champ, 24, 'sq') : '<span class="fb sq" style="width:24px;height:24px;background:#444;font-size:9px">처형</span>'}<span class="sw">⚔</span>${champIcon(v.champ, 24, 'sq')}${fl.icon}`;
      line(icons, `${esc(text || `${k ? k.nick : '처형'}이(가) ${v.nick}을(를) 처치!`)}${fl.text}`, !!ev.firstBlood || !!ev.shutdown);
      return;
    }
    if (!d || !text) return;
    const pid = ev.pid || (ev.parts && ev.parts[0]);
    const p = pid && pById[pid];
    const side = ev.side >= 0 ? ev.side : ev.winner;
    const icons = p ? champIcon(p.champ, 24, 'sq') : side != null && side >= 0 ? teamLogo(T[side], 24) : '';
    line(icons, esc(text), !!d.big);
  }

  // ---------- 컷인 카드 ----------
  function runCut() {
    if (state.cutBusy || !state.cutQ.length) return;
    const c = state.cutQ.shift();
    state.cutBusy = true;
    const slot = $('bc-cut');
    if (!slot) { state.cutBusy = false; state.cutQ.length = 0; return; }      // 화면이 바뀐 뒤(경기 종료 등)에는 그리지 않는다
    const sp = splashStyle(c.champ);
    slot.innerHTML = `<div class="bc-cutcard ${c.big ? 'big' : ''} ${c.side === 0 ? 'blue' : c.side === 1 ? 'red' : ''}"><div class="bc-cutbg ${sp ? '' : 'fbbg'}" style="${sp}"></div><div class="bc-cuttx"><b>${esc(c.title)}</b><span>${esc(c.sub || '')}</span></div></div>`;
    setTimeout(() => { if (slot.isConnected) slot.innerHTML = ''; state.cutBusy = false; runCut(); }, 800);
  }
  function cut(c) {
    if (!c || !c.champ) return;
    if (g.t - state.lastCutT < 2 && !c.big && !c.force) return;
    state.lastCutT = g.t;
    state.cutQ.push(c);
    if (state.cutQ.length > 3) state.cutQ.shift();
    runCut();
  }
  // 이벤트 → 컷인 (킬은 첫 킬·셧다운·내 관여만, 오브젝트·한타·멀티킬은 항상)
  function cutFor(ev, d, text) {
    const P = pid => pid && pById[pid];
    const side = ev.side >= 0 ? ev.side : ev.winner;
    switch (ev.type) {
      case 'kill': {
        const k = P(ev.killer), v = P(ev.victim);
        if (!k || !v) return;
        if (ev.firstBlood || ev.shutdown || isUserEv(ev)) cut({ champ: k.champ, title: ev.firstBlood ? '퍼스트 블러드!' : ev.shutdown ? '셧다운!' : '킬!', sub: `${k.nick} → ${v.nick}`, side: ev.side });
        return;
      }
      case 'multi': { const p = P(ev.pid); if (p && ev.n >= 2) cut({ champ: p.champ, title: ['', '', '더블 킬!', '트리플 킬!', '쿼드라 킬!', '펜타 킬!!'][Math.min(5, ev.n)], sub: p.nick, side: p.side, big: ev.n >= 3, force: true }); return; }
      case 'teamfight': if (d && d.big) { const p = P((ev.parts || [])[0]); if (p) cut({ champ: p.champ, title: '대규모 한타!', sub: text, side, big: true, force: true }); } return;
      case 'dragon': case 'baron': case 'elder': case 'herald': case 'grubs': case 'atakhan': {
        const p = P((ev.parts || [])[0]);
        if (p) cut({ champ: p.champ, title: { dragon: '드래곤 처치', baron: '바론 처치', elder: '장로 드래곤!', herald: '전령 처치', grubs: '유충 처치', atakhan: '아타칸 처치' }[ev.type], sub: `${T[side].name}`, side, big: ev.type === 'baron' || ev.type === 'elder', force: true });
        return;
      }
      case 'tower': case 'inhib': case 'nexus': {
        if (ev.type === 'tower' && !ev.first) return;
        const p = P((ev.parts || [])[0] || ev.pid);
        if (p) cut({ champ: p.champ, title: ev.type === 'nexus' ? '넥서스 파괴!' : ev.type === 'inhib' ? '억제기 파괴!' : '첫 포탑 파괴', sub: T[side >= 0 ? side : p.side].name, side: p.side, force: true });
      }
    }
  }
  return { update, onEvent: (ev, d, text) => { onEvent(ev, d, text); cutFor(ev, d, text); }, cut, lines: () => state.lines, restore() { const f = $('bc-feed'); if (f && !f.children.length) for (const h of state.lines.slice().reverse()) { const el = document.createElement('div'); el.className = 'bc-line'; el.innerHTML = h; f.appendChild(el); } } };
}

// ---------- 중계 모드 결과 재생: 스플래시 컷인 + 결과 문장 + 킬 배너 ----------
export function playResultCut({ host, champ, side, title, text, banner, tier, ms = 2200, onDone }) {
  const sp = splashStyle(champ);
  const el = document.createElement('div');
  el.className = `bc-res ${side === 0 ? 'blue' : 'red'} t-${tier}`;
  el.innerHTML = `<div class="bc-res-bg ${sp ? '' : 'fbbg'}" style="${sp}"></div><div class="bc-res-slash"></div>
    <div class="bc-res-in"><b class="bc-res-title">${esc(title)}</b><div class="bc-res-text">${esc(text)}</div>${banner || ''}</div><div class="pb-skip">탭하면 건너뛰기</div>`;
  host.appendChild(el);
  let done = false;
  const finish = () => { if (done) return; done = true; clearTimeout(t); el.classList.add('out'); setTimeout(() => { el.remove(); onDone && onDone(); }, 220); };
  const t = setTimeout(finish, ms);
  el.addEventListener('click', finish);
  return { skip: finish };
}
