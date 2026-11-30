// 이적시장 현황판·다음 시즌 로스터 총정리·오피셜 카드
import { App, go, modal } from '../app.js';
import { shell } from '../layout.js';
import { esc, POS, POS_KO, fmtWon } from '../../core/util.js';
import { teamLogo } from '../assets.js';
import { ovr } from '../../stats.js';
import { transfersOf, transferYears, teamMoves, rosterSummary, openFAs, eventLine, TYPE_KO, marketActive, eventById } from '../../engine/market.js';

export function register(reg) { reg('market', { render: marketPage }); reg('rosterSummary', { render: summaryPage }); }

// ---------- 오피셜 카드 ----------
const WORD = { fa: 'WELCOME', trade: 'WELCOME', overseas: 'WELCOME', return: 'WELCOME', rookie: 'WELCOME', promote: 'PROMOTED', resign: 'RE-SIGNED', retire: 'THANK YOU FOR EVERYTHING', fa_enter: 'THANK YOU', release: 'THANK YOU', demote: 'THANK YOU' };
const SUB = { fa: 'OFFICIAL · FREE AGENT', trade: 'OFFICIAL · TRANSFER', overseas: 'OFFICIAL · OVERSEAS', return: 'OFFICIAL · LCK RETURN', rookie: 'OFFICIAL · ROOKIE', promote: 'OFFICIAL · CALL-UP', resign: 'OFFICIAL · CONTRACT', retire: 'OFFICIAL · RETIREMENT', fa_enter: 'OFFICIAL · FREE AGENCY', release: 'OFFICIAL · RELEASE', demote: 'OFFICIAL · ROSTER' };
export function cardTeam(st, ev) { const id = ['retire', 'fa_enter', 'release', 'demote'].includes(ev.type) ? ev.from : (ev.to || ev.from); return id && st.teams[id] ? st.teams[id] : null; }
export function officialCardHTML(st, ev) {
  const t = cardTeam(st, ev), color = t ? t.color : '#33487f';
  const from = ev.from && st.teams[ev.from] ? st.teams[ev.from] : null, to = ev.to && st.teams[ev.to] ? st.teams[ev.to] : null;
  const pay = ev.mine && ev.salary ? `연봉 ${fmtWon(ev.salary)}` : ev.grade || ev.fee || '';
  const word = WORD[ev.type] || 'OFFICIAL';
  const move = ev.type === 'resign' ? `${t ? esc(t.name) : ''} · ${ev.years}년 재계약`
    : ev.type === 'promote' ? `${t ? esc(t.name) : ''} 2군 → 1군`
    : ev.type === 'demote' ? `${t ? esc(t.name) : ''} 1군 → 2군`
    : ev.type === 'retire' ? `${from ? esc(from.name) + ' · ' : ''}${ev.age}세 현역 은퇴`
    : ev.type === 'rookie' ? `${to ? esc(to.name) : ''} 신인 영입 (${ev.toSq === 'main' ? '1군' : '2군'})`
    : `${from ? esc(from.name) : 'FA'} → ${to ? esc(to.name) : 'FA'}`;
  return `<div class="ocard ${ev.mine || ev.myTeam ? 'mine-ev' : ''} ${word.length > 12 ? 'long' : ''}" style="--oc:${color}">
    <div class="oc-top"><span class="oc-sub">${SUB[ev.type] || 'OFFICIAL'}</span>${ev.mine || ev.myTeam ? '<span class="mine-badge">내 소식</span>' : ''}${ev.big ? '<span class="oc-big">속보</span>' : ''}</div>
    <div class="oc-word">${word}</div>
    <div class="oc-main"><div class="oc-who"><div class="oc-pos">${POS_KO[ev.pos]} · OVR ${ev.ovr}</div><div class="oc-nick">${esc(ev.nick)}</div></div>${t ? `<div class="oc-logo">${teamLogo(t, 84)}</div>` : ''}</div>
    <div class="oc-move">${from && to && from.id !== to.id ? `<span class="oc-lg">${teamLogo(from, 26)}</span>` : ''}${move}${from && to && from.id !== to.id ? `<span class="oc-lg">${teamLogo(to, 26)}</span>` : ''}</div>
    <div class="oc-foot"><span>${ev.date.replace(/-/g, '.')}</span>${pay ? `<span>${esc(pay)}</span>` : ''}${ev.type === 'trade' && ev.fee ? `<span>${esc(ev.fee)}</span>` : ''}</div>
  </div>`;
}
export function showCard(st, ev) {
  return modal({ title: '', body: officialCardHTML(st, ev), buttons: [{ label: '확인', primary: true }] });
}

// ---------- 타임라인 ----------
const LEAGUES = [['all', '전체'], ['LCK', 'LCK 관련'], ['abroad', '해외']];
const isAbroad = e => !e.lck || e.fromRegion !== 'LCK' && e.toRegion !== 'LCK' && ![e.from, e.to].some(id => id && App.state.teams[id] && App.state.teams[id].region === 'LCK');
export function filterEvents(st, list, { pos = 'ALL', league = 'all', rumors = true } = {}) {
  return list.filter(e => (pos === 'ALL' || e.pos === pos) && (league === 'all' || (league === 'LCK' ? e.lck : isAbroad(e))) && (rumors || e.type !== 'rumor'));
}
const TYPE_CLS = { resign: 'blue', fa: 'green', trade: 'gold', overseas: 'purple', return: 'purple', promote: 'green', demote: 'red', retire: 'red', rookie: 'blue', release: 'red', fa_enter: '', rumor: 'dim' };
export function timelineHTML(st, list, { limit = 200, year = st.year } = {}) {
  const rows = list.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id)).slice(0, limit);
  if (!rows.length) return '<div class="muted small" style="padding:10px">해당하는 소식이 없습니다.</div>';
  const today = st.date;
  return `<div class="tl">${rows.map(e => {
    const f = e.from && st.teams[e.from] ? st.teams[e.from] : null, t = e.to && st.teams[e.to] ? st.teams[e.to] : null;
    return `<div class="tl-row ${e.mine || e.myTeam ? 'mine-ev' : ''} ${e.type === 'rumor' ? 'rumor' : ''} ${e.date === today ? 'today' : ''}" data-ev="${e.id}" data-year="${year}">
      <span class="tl-d">${e.date.slice(5).replace('-', '/')}</span>
      <span class="chip ${TYPE_CLS[e.type] || ''}">${e.big ? '속보 · ' : ''}${TYPE_KO[e.type]}</span>
      <span class="tl-logos">${f ? teamLogo(f, 20) : '<i class="tl-fa">FA</i>'}${f && t && f.id !== t.id ? '<b>→</b>' : t && !f ? '<b>→</b>' : ''}${t && !(f && t.id === f.id && e.type !== 'resign') ? teamLogo(t, 20) : (!t ? '<i class="tl-fa">FA</i>' : '')}</span>
      <span class="tl-t"><b>${esc(e.nick)}</b> <span class="dim">${POS_KO[e.pos]} · ${e.ovr}</span> — ${esc(eventLine(st, e).replace(/^\S+\s*/, ''))}${e.mine || e.myTeam ? ' <span class="mine-badge">내 소식</span>' : ''}</span>
    </div>`;
  }).join('')}</div>`;
}
export function bindEvRows(root, st) {
  root.querySelectorAll('[data-ev]').forEach(r => r.addEventListener('click', () => {
    const ev = eventById(st, Number(r.dataset.ev), Number(r.dataset.year || st.year));
    if (ev && ev.type !== 'rumor') showCard(st, ev);
  }));
}

// ---------- 현황판 ----------
function marketPage(root, params = {}) {
  const st = App.state;
  const years = transferYears(st);
  const year = params.year && years.includes(params.year) ? params.year : (years[0] || st.year);
  const tab = params.tab || 'timeline';
  const pos = params.pos || 'ALL', league = params.league || 'all';
  const live = year === st.year && st.market && st.market.year === year;
  const list = transfersOf(st, year);
  const filters = `<div class="row wrap" style="gap:6px;margin-bottom:10px">
    <span class="small muted">포지션</span>${['ALL', ...POS].map(p => `<button class="btn sm ${pos === p ? 'active' : ''}" data-pos="${p}">${p === 'ALL' ? '전체' : POS_KO[p]}</button>`).join('')}
    <span class="small muted" style="margin-left:8px">리그</span>${LEAGUES.map(([k, l]) => `<button class="btn sm ${league === k ? 'active' : ''}" data-lg="${k}">${l}</button>`).join('')}</div>`;
  let body = '';
  if (!list.length && !live) body = '<div class="panel"><b>아직 이적시장이 열리지 않았습니다.</b><div class="small muted" style="margin-top:6px">월드 챔피언십이 끝난 다음 날부터 12월 말까지 FA·재계약·이적 소식이 날짜별로 올라옵니다.</div></div>';
  else if (tab === 'timeline') {
    const fl = filterEvents(st, list, { pos, league });
    const big = fl.filter(e => e.big && e.type !== 'rumor').sort((a, b) => b.id - a.id).slice(0, 3);
    body = `${big.length ? `<div class="oc-strip">${big.map(e => `<div data-ev="${e.id}" data-year="${year}" style="cursor:pointer">${officialCardHTML(st, e)}</div>`).join('')}</div>` : ''}
      <div class="panel"><h3>이적 타임라인 <span class="small muted">${fl.length}건 · 오늘 확정된 이동이 맨 위</span></h3>${timelineHTML(st, fl, { year })}</div>`;
  } else if (tab === 'teams') {
    const moves = teamMoves(st, year), sum = rosterSummary(st);
    const teams = sum.filter(s => league === 'all' ? true : league === 'LCK' ? s.lck : !s.lck);
    body = `<div class="team-grid">${teams.map(s => {
      const m = moves[s.team.id], my = st.players[st.user.pid].teamId === s.team.id;
      const li = e => `<div class="tm-row ${e.mine || e.myTeam ? 'mine-ev' : ''}" data-ev="${e.id}" data-year="${year}"><span class="chip ${TYPE_CLS[e.type]}">${TYPE_KO[e.type]}</span> <b>${esc(e.nick)}</b> <span class="dim">${POS_KO[e.pos]} ${e.ovr}</span></div>`;
      const fi = l => l.filter(e => pos === 'ALL' || e.pos === pos);
      return `<div class="panel tm ${my ? 'mine-ev' : ''}"><div class="row" style="gap:8px">${teamLogo(s.team, 34)}<div class="grow"><b>${esc(s.team.name)}</b>${my ? ' <span class="mine-badge">내 팀</span>' : ''}<div class="tiny dim">${s.team.region}</div></div>
        <div class="delta ${s.delta > 0.05 ? 'up' : s.delta < -0.05 ? 'down' : ''}" title="로스터 변화로 계산한 예상 전력 (${s.before} → ${s.strength})">${s.delta > 0.05 ? '▲' : s.delta < -0.05 ? '▼' : '–'} ${s.delta > 0 ? '+' : ''}${s.delta}</div></div>
        <div class="tm-cols"><div><div class="tiny gold bold">IN ${fi(m.in).length}</div>${fi(m.in).map(li).join('') || '<div class="tiny dim">-</div>'}</div><div><div class="tiny neg bold">OUT ${fi(m.out).length}</div>${fi(m.out).map(li).join('') || '<div class="tiny dim">-</div>'}</div></div>
        <div class="tiny muted" style="margin:6px 0 3px">다음 시즌 1군</div><div class="lineup">${s.lineup.map(l => `<div class="lu ${l.changed ? 'new' : ''} ${pos === l.pos ? 'sel' : ''}"><span class="tiny dim">${POS_KO[l.pos]}</span><b>${l.p ? esc(l.p.nick) : '공석'}</b>${l.p ? `<span class="tiny">${Math.round(ovr(l.p))}${l.changed ? ' <i>NEW</i>' : ''}</span>` : ''}</div>`).join('')}</div></div>`;
    }).join('')}</div>`;
  } else if (tab === 'fa') {
    const fas = openFAs(st, 40).filter(p => (pos === 'ALL' || p.pos === pos) && (league === 'all' || (league === 'LCK' ? p.region === 'LCK' : p.region !== 'LCK'))).slice(0, 15);
    body = `<div class="panel"><h3>아직 FA인 주요 선수 <span class="small muted">${live ? '' : '(지금 열린 시장 기준)'}</span></h3><table class="tbl"><tr><th>선수</th><th>포지션</th><th>종합</th><th>나이</th><th>리그</th><th>이전 팀</th></tr>
      ${fas.map(p => `<tr><td><b>${esc(p.nick)}</b></td><td>${POS_KO[p.pos]}</td><td><b>${Math.round(ovr(p))}</b></td><td>${p.age}</td><td>${p.region}</td><td>${p.lastTeam && st.teams[p.lastTeam] ? esc(st.teams[p.lastTeam].name) : '-'}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">조건에 맞는 FA가 없습니다.</td></tr>'}</table></div>`;
  }
  const tabs = [['timeline', '타임라인'], ['teams', '팀별 보기'], ['fa', '아직 FA'], ['roster', '로스터 총정리']];
  const yearSel = years.length > 1 ? `<span class="small muted" style="margin-left:10px">시즌</span>${years.map(y => `<button class="btn sm ${y === year ? 'active' : ''}" data-year="${y}">${y}</button>`).join('')}` : '';
  const html = `<div class="tabs">${tabs.map(([k, l]) => `<button class="btn sm ${tab === k ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}<div class="grow"></div>${yearSel}</div>${tab === 'roster' ? '' : filters}${tab === 'roster' ? '<div id="rs"></div>' : body}`;
  const c = shell(root, 'market', html);
  const nav = patch => go('market', { tab, pos, league, year, ...patch });
  c.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => nav({ tab: b.dataset.tab })));
  c.querySelectorAll('button[data-pos]').forEach(b => b.addEventListener('click', () => nav({ pos: b.dataset.pos })));
  c.querySelectorAll('[data-lg]').forEach(b => b.addEventListener('click', () => nav({ league: b.dataset.lg })));
  c.querySelectorAll('.tabs [data-year]').forEach(b => b.addEventListener('click', () => nav({ year: Number(b.dataset.year) })));
  if (tab === 'roster') summaryInto(c.querySelector('#rs'), st, { final: false });
  bindEvRows(c, st);
}

// ---------- 다음 시즌 로스터 총정리 ----------
function summaryInto(el, st, { final }) {
  const sum = rosterSummary(st).filter(s => s.lck).sort((a, b) => b.strength - a.strength);
  const myTeam = st.players[st.user.pid].teamId;
  el.innerHTML = `<div class="panel"><h3>${st.market ? st.market.year + 1 : ''} 시즌 LCK 1군 로스터 <span class="small muted">바뀐 선수는 <i class="newtag">NEW</i> · 전력은 로스터 변화 기준(성장·노화 반영 전)</span></h3>
    <div class="rs-wrap"><table class="tbl rs"><tr><th>예상 순위</th><th>팀</th>${POS.map(p => `<th>${POS_KO[p]}</th>`).join('')}<th>예상 전력</th><th>변화</th><th>IN/OUT</th></tr>
    ${sum.map((s, i) => `<tr class="${s.team.id === myTeam ? 'mine-ev' : ''}"><td class="rank-num">${i + 1}</td><td><span class="row" style="gap:6px">${teamLogo(s.team, 24)}<b>${esc(s.team.code)}</b>${s.team.id === myTeam ? ' <span class="mine-badge">내 팀</span>' : ''}</span></td>
      ${s.lineup.map(l => `<td class="${l.changed ? 'chg' : ''}">${l.p ? `<b>${esc(l.p.nick)}</b> <span class="tiny dim">${Math.round(ovr(l.p))}</span>${l.changed ? ' <i class="newtag">NEW</i>' : ''}` : '<span class="dim">공석</span>'}</td>`).join('')}
      <td><b>${s.strength}</b></td><td class="${s.delta > 0.05 ? 'pos' : s.delta < -0.05 ? 'neg' : ''}">${s.delta > 0.05 ? '▲' : s.delta < -0.05 ? '▼' : '–'} ${s.delta > 0 ? '+' : ''}${s.delta}</td><td class="small">IN ${s.in} / OUT ${s.out}</td></tr>`).join('')}</table></div>
    ${final ? '<div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn primary" id="rs-ok" style="min-width:180px">확인 (홈으로)</button></div>' : ''}</div>`;
}
function summaryPage(root) {
  const st = App.state;
  const c = shell(root, 'market', '<div id="rs"></div>');
  summaryInto(c.querySelector('#rs'), st, { final: true });
  const ok = c.querySelector('#rs-ok'); if (ok) ok.addEventListener('click', () => go('hub'));
}
