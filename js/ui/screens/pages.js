// 캘린더 · 팀 · 내 선수 · 패치 노트 · 메시지함 · 설정
import * as MGR from '../../engine/manager.js';
import { replayTutorial } from '../manager-flow.js';
import { App, go, modal, toast, saveSettings } from '../app.js';
import { shell } from '../layout.js';
import { CONFIG } from '../../config.js';
import { esc, fmtDate, fmtWon, dateAdd, dateDiff, weekday, WEEKDAY_KO, POS, POS_KO, STAT_KO, STAT_KEYS, avg } from '../../core/util.js';
import { allMatches, userRef, lckRegularStandings } from '../../engine/season.js';
import { teamInfo, rivalProfile } from '../../engine/roster.js';
import { topChamps } from '../../engine/players.js';
import { rivalOf, menteeOf } from '../../engine/veteran.js';
import { leadershipOf } from '../../engine/aging.js';
import { ACHIEVEMENTS, achievedCount } from '../../engine/achievements.js';
import { ovr } from '../../stats.js';
import { coachEvaluation, soloRankLabel } from '../../engine/daily.js';
import { TIER_ORDER, TIER_LABEL } from '../../engine/meta.js';
import { champIcon, teamLogo, playerPhoto } from '../assets.js';
import { CHAMPIONS, champName } from '../../../data/champions.js';
import { REGIONS } from '../../../data/teams.js';
import { SLOT_KEYS, SLOT_NAMES, loadKeys, isBackupKey, slotInfo, saveTo, loadFrom, deleteSlot, exportJSON, importJSON, describeSlot } from '../save.js';
import { startLoaded } from './title.js';
import { copyCodeFlow, pasteCodeFlow, importFile } from '../saveTransfer.js';
import { setImgDebug } from '../imgLoader.js';
import { resetCaches } from '../pwa.js';

export function register(reg) {
  reg('calendar', { render: calendar });
  reg('team', { render: teamPage });
  reg('me', { render: mePage });
  reg('patch', { render: patchPage });
  reg('inbox', { render: inboxPage });
  reg('settings', { render: settingsPage });
}

// ---------------- 캘린더 ----------------
function calendar(root, params) {
  const st = App.state;
  const month = params.month || st.date.slice(0, 7);
  const first = month + '-01';
  const startPad = weekday(first);
  const ref = userRef(st);
  const myTeam = st.players[st.user.pid].teamId;
  const byDate = {};
  for (const m of allMatches(st)) if (m.date && m.date.startsWith(month)) (byDate[m.date] = byDate[m.date] || []).push(m);
  const patchBase = `${st.year}-01-07`;
  const compStarts = {};
  for (const c of Object.values(st.season.comps)) (compStarts[c.start] = compStarts[c.start] || []).push(c.short);
  const cells = [];
  for (let i = 0; i < startPad; i++) cells.push('<div class="cal-d out"></div>');
  for (let d = 1; d <= 31; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    if (date.slice(0, 7) !== month || isNaN(new Date(date).getTime()) || new Date(date + 'T00:00:00Z').getUTCMonth() + 1 !== Number(month.slice(5))) break;
    const ms = byDate[date] || [];
    const mine = ms.filter(m => m.teams.some(t => t && t.replace(':A', '') === myTeam));
    const evs = [];
    for (const m of mine) {
      const myIdx = m.teams.findIndex(t => t.replace(':A', '') === myTeam);
      const opp = teamInfo(st, m.teams[1 - myIdx]);
      const cls = m.done ? (m.winner === m.teams[myIdx] ? 'win' : 'lose') : 'mine';
      evs.push(`<div class="cal-ev ${cls}" title="${esc(st.season.comps[m.compId].name)}">${m.teams[myIdx].endsWith(':A') ? 'CL ' : ''}vs ${esc(opp.code)}${m.done ? ` ${m.wins[myIdx]}:${m.wins[1 - myIdx]}` : ''}</div>`);
    }
    const others = ms.length - mine.length;
    if (others) {
      const comps = [...new Set(ms.filter(m => !mine.includes(m)).map(m => st.season.comps[m.compId].short))];
      evs.push(`<div class="cal-ev">${esc(comps.join('·'))} ${others}경기</div>`);
    }
    if (dateDiff(patchBase, date) >= 0 && dateDiff(patchBase, date) % CONFIG.patch.everyDays === 0) evs.push('<div class="cal-ev patch">패치</div>');
    if (compStarts[date]) evs.push(`<div class="cal-ev comp">${esc(compStarts[date].join(', '))} 개막</div>`);
    if (date === st.season.faStart) evs.push('<div class="cal-ev comp">FA 시작</div>');
    cells.push(`<div class="cal-d ${date === st.date ? 'today' : ''}"><span class="dn">${d}</span>${evs.join('')}</div>`);
  }
  const prev = dateAdd(first, -1).slice(0, 7), next = dateAdd(first, 32).slice(0, 7);
  const html = `<div class="row between" style="margin-bottom:10px"><button class="btn sm" id="prev">◀ ${prev.slice(5)}월</button><b style="font-size:20px">${month.slice(0, 4)}년 ${Number(month.slice(5))}월</b><button class="btn sm" id="next">${next.slice(5)}월 ▶</button></div>
    <div class="cal">${WEEKDAY_KO.map(w => `<div class="cal-h">${w}</div>`).join('')}${cells.join('')}</div>
    <div class="small muted" style="margin-top:8px">노란색: 우리 팀 경기 · 초록/빨강: 승/패 · 파랑: 패치 · 보라: 대회 개막</div>`;
  const c = shell(root, 'calendar', html);
  c.querySelector('#prev').addEventListener('click', () => go('calendar', { month: prev }));
  c.querySelector('#next').addEventListener('click', () => go('calendar', { month: next }));
}

// ---------------- 팀 ----------------
function teamPage(root, params) {
  const st = App.state;
  const u = st.players[st.user.pid];
  const tid = params.team || u.teamId || 'GEN';
  const team = st.teams[tid];
  const lckIds = Object.values(st.teams).filter(t => t.region === 'LCK').map(t => t.id);
  const ovIds = Object.values(st.teams).filter(t => t.region !== 'LCK').map(t => t.id);
  const row = (pid) => {
    const p = st.players[pid];
    const isMe = p.isUser;
    return `<tr class="${isMe ? 'me' : ''} clickable" data-p="${pid}"><td>${POS_KO[p.pos]}</td><td><b>${isMe ? '★ ' : ''}${esc(p.nick)}</b></td><td>${p.age}</td><td><b>${Math.round(ovr(p))}</b></td>
      ${['laning', 'teamfight', 'mechanics', 'decision'].map(k => `<td>${p.stats[k]}</td>`).join('')}
      <td>${topChamps(p, 3).map(c => champIcon(c, 22)).join('')}</td>
      <td>${p.contract ? `${p.contract.endSeason}년` : '-'}</td><td>${p.contract ? fmtWon(p.contract.salary) : '-'}</td>
      <td>${tid === u.teamId && !isMe ? Math.round(st.user.chem[pid] || 0) : ''}</td><td>${p.season.games ? (p.season.ratingSum / p.season.games).toFixed(1) : '-'}</td></tr>`;
  };
  const squad = sq => POS.flatMap(pos => team.depth[pos].filter(id => team.squadOf[id] === sq && st.players[id]));
  const head = `<tr><th>포지션</th><th>선수</th><th>나이</th><th>종합</th><th>라인</th><th>한타</th><th>피지컬</th><th>판단</th><th>주력</th><th>계약</th><th>연봉</th><th>케미</th><th>평점</th></tr>`;
  const html = `<div class="row wrap" style="margin-bottom:8px">${lckIds.map(id => `<button class="btn sm ${id === tid ? 'active' : ''}" data-t="${id}">${esc(st.teams[id].code)}</button>`).join('')}
      <select class="inp" id="ov" style="height:44px;font-size:13px;width:auto"><option value="">해외 팀…</option>${ovIds.map(id => `<option value="${id}" ${id === tid ? 'selected' : ''}>[${st.teams[id].region}] ${esc(st.teams[id].name)}</option>`).join('')}</select></div>
    <div class="panel" style="margin-bottom:12px"><div class="row">${teamLogo(team, 64)}<div><div style="font-size:24px;font-weight:900;color:${team.color}">${esc(team.name)}</div>
      <div class="muted small">${team.region} · 전력 ${team.tier}티어 · 1군 평균 ${Math.round(avg(squad('main').map(id => ovr(st.players[id]))))}</div></div><div class="grow"></div>
      <div class="col" style="gap:2px;text-align:right"><span class="tiny dim">감독</span><b>${esc(team.coach.nick)}</b><span class="small muted">${team.coach.style} · 엄격함 ${Math.round(team.coach.strictness * 100)}</span></div></div></div>
    <div class="panel" style="margin-bottom:12px"><h3>1군</h3><table class="tbl">${head}${squad('main').map(row).join('')}</table></div>
    ${team.region === 'LCK' ? `<div class="panel"><h3>2군 (LCK CL)</h3><table class="tbl">${head}${squad('academy').map(row).join('')}</table></div>` : ''}`;
  const c = shell(root, 'team', html);
  c.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => go('team', { team: b.dataset.t })));
  c.querySelector('#ov').addEventListener('change', e => { if (e.target.value) go('team', { team: e.target.value }); });
  c.querySelectorAll('[data-p]').forEach(r => r.addEventListener('click', () => playerModal(r.dataset.p)));
}

export function playerModal(pid) {
  const st = App.state;
  const p = st.players[pid];
  const S = p.season;
  modal({
    title: `${esc(p.nick)} <span class="small muted">${POS_KO[p.pos]} · ${p.age}세 · ${p.teamId ? esc(st.teams[p.teamId].name) : 'FA'}</span>`,
    body: `<div class="grid2"><div>${STAT_KEYS.map(k => `<div class="statbar"><span>${STAT_KO[k]}</span><div class="bar"><i style="width:${p.stats[k]}%"></i></div><b>${p.stats[k]}</b></div>`).join('')}</div>
      <div><div class="kv-row"><span>종합</span><b>${Math.round(ovr(p))}</b></div>
      <div class="kv-row"><span>시즌 경기</span><b>${S.games}전 ${S.wins}승</b></div>
      <div class="kv-row"><span>KDA</span><b>${S.k}/${S.d}/${S.a}</b></div>
      <div class="kv-row"><span>평균 평점</span><b>${S.games ? (S.ratingSum / S.games).toFixed(2) : '-'}</b></div>
      <div class="kv-row"><span>POG</span><b>${S.pogs}</b></div>
      <div style="margin-top:8px" class="row wrap">${topChamps(p, 6).map(cid => `<span class="row" style="gap:4px">${champIcon(cid, 26)}<span class="tiny">${Math.round(p.champs[cid])}</span></span>`).join('')}</div></div></div>`,
    buttons: [{ label: '닫기', primary: true }], dismiss: true,
  });
}

// ---------------- 내 선수 ----------------
// 비교 대상: 같은 팀 1군 주전 경쟁자 · LCK 2군 같은 포지션 평균 · LCK 1군 같은 포지션 평균 (모두 같은 OVR 공식)
function compareSets(st, u) {
  const team = u.teamId ? st.teams[u.teamId] : null;
  const lck = Object.values(st.teams).filter(t => t.region === 'LCK');
  const of = squad => lck.flatMap(t => t.depth[u.pos].filter(id => t.squadOf[id] === squad && id !== u.id)).map(id => st.players[id]).filter(Boolean);
  const mean = ps => Object.fromEntries(STAT_KEYS.map(k => [k, avg(ps.map(p => p.stats[k]))]));
  const rival = team ? team.depth[u.pos].filter(id => id !== u.id && team.squadOf[id] === 'main').map(id => st.players[id]).filter(Boolean).sort((a, b) => ovr(b) - ovr(a))[0] : null;
  const cl = of('academy'), main = of('main');
  const sets = [{ key: 'me', name: '나', stats: u.stats, ovr: ovr(u), color: 'var(--me)' }];
  if (rival) sets.push({ key: 'rival', name: `1군 주전 경쟁자 ${rival.nick}`, stats: rival.stats, ovr: ovr(rival), color: 'var(--red)' });
  if (cl.length) sets.push({ key: 'cl', name: `2군 ${POS_KO[u.pos]} 평균 (${cl.length}명)`, stats: mean(cl), ovr: avg(cl.map(ovr)), color: 'var(--blue)' });
  if (main.length) sets.push({ key: 'lck', name: `LCK 1군 ${POS_KO[u.pos]} 평균 (${main.length}명)`, stats: mean(main), ovr: avg(main.map(ovr)), color: 'var(--gold)' });
  return sets;
}
// 레이더 차트 (능력치 8개). 바깥 = 100, 가운데 = 값들 중 최솟값보다 조금 아래
function radarSVG(sets) {
  const n = STAT_KEYS.length, R = 120, cx = 160, cy = 150;
  const all = sets.flatMap(s => STAT_KEYS.map(k => s.stats[k]));
  const lo = Math.max(0, Math.floor((Math.min(...all) - 8) / 10) * 10), hi = 100;
  const pt = (i, v) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n, r = R * Math.max(0, (v - lo) / (hi - lo)); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
  let h = `<svg viewBox="0 0 320 300" class="radar" role="img" aria-label="능력치 비교 레이더 차트">`;
  for (let ring = 1; ring <= 4; ring++) { const v = lo + (hi - lo) * ring / 4; h += `<polygon points="${STAT_KEYS.map((_, i) => pt(i, v).join(',')).join(' ')}" class="radar-grid"/>`; if (ring < 4) h += `<text x="${cx + 3}" y="${pt(0, v)[1] + 10}" class="radar-tick">${Math.round(v)}</text>`; }
  STAT_KEYS.forEach((k, i) => { const [x, y] = pt(i, hi); h += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="radar-grid"/>`; const [lx, ly] = pt(i, hi + (hi - lo) * 0.13); h += `<text x="${lx}" y="${ly + 4}" text-anchor="middle" class="radar-lbl">${STAT_KO[k]}</text>`; });
  for (const s of sets.slice().reverse()) {
    const pts = STAT_KEYS.map((k, i) => pt(i, s.stats[k]).map(v => v.toFixed(1)).join(',')).join(' ');
    h += `<polygon points="${pts}" fill="${s.color}" fill-opacity="${s.key === 'me' ? 0.28 : 0.08}" stroke="${s.color}" stroke-width="${s.key === 'me' ? 2.5 : 1.6}" ${s.key === 'me' ? '' : 'stroke-dasharray="4 3"'}/>`;
  }
  return h + '</svg>';
}
function compareHTML(st, u) {
  const sets = compareSets(st, u);
  const me = sets[0];
  const legend = sets.map(s => `<div class="row" style="gap:6px"><i class="radar-key" style="background:${s.color}"></i><span class="small">${esc(s.name)}</span><b class="small">OVR ${s.ovr.toFixed(1)}</b></div>`).join('');
  const head = `<tr><th>능력치</th>${sets.map(s => `<th>${esc(s.key === 'me' ? '나' : s.key === 'rival' ? '경쟁자' : s.key === 'cl' ? '2군 평균' : '1군 평균')}</th>`).join('')}</tr>`;
  const w = CONFIG.ovrWeights[u.pos];
  const rows = STAT_KEYS.map(k => `<tr><td>${STAT_KO[k]} <span class="tiny dim">×${w[k]}</span></td>${sets.map(s => { const v = s.stats[k], d = s.key === 'me' ? 0 : me.stats[k] - v; return `<td>${s.key === 'me' ? `<b>${v}</b>` : `${v.toFixed(s.key === 'rival' ? 0 : 1)} <span class="tiny ${d >= 0 ? 'pos' : 'neg'}">${d >= 0 ? '+' : ''}${d.toFixed(0)}</span>`}</td>`; }).join('')}</tr>`).join('');
  const ovrRow = `<tr><td><b>OVR</b></td>${sets.map(s => `<td><b>${s.ovr.toFixed(1)}</b></td>`).join('')}</tr>`;
  return `<div class="grid2" style="grid-template-columns:1fr 1fr;align-items:start">
    <div class="panel"><h3>능력치 비교</h3><div class="radar-wrap">${radarSVG(sets)}</div><div class="col" style="gap:4px;margin-top:6px">${legend}</div></div>
    <div class="panel"><h3>숫자로 보기</h3><table class="tbl cmp-tbl">${head}${rows}${ovrRow}</table>
      <div class="small muted" style="margin-top:8px">모든 선수가 같은 공식(${POS_KO[u.pos]} 가중치, 옆의 ×값)으로 OVR을 계산합니다. 작은 숫자는 나와의 차이(+면 내가 높음)입니다.</div></div></div>`;
}

function mePage(root, params = {}) {
  const st = App.state;
  const u = st.players[st.user.pid];
  const tab = params.tab || 'info';
  const tabs = `<div class="tabs"><button class="btn sm ${tab === 'info' ? 'active' : ''}" data-metab="info">정보</button><button class="btn sm ${tab === 'cmp' ? 'active' : ''}" data-metab="cmp">비교</button></div>`;
  if (tab === 'cmp') {
    const c = shell(root, 'me', tabs + compareHTML(st, u));
    c.querySelectorAll('[data-metab]').forEach(b => b.addEventListener('click', () => go('me', { tab: b.dataset.metab })));
    return;
  }
  const ev = coachEvaluation(st);
  const S = u.season;
  const team = u.teamId ? st.teams[u.teamId] : null;
  const champs = Object.keys(u.champs).sort((a, b) => u.champs[b] - u.champs[a]).slice(0, 18);
  const html = `${tabs}<div class="grid2" style="grid-template-columns:1.1fr 1fr;align-items:start">
    <div class="panel">
      <div class="row" style="margin-bottom:10px">${playerPhoto(true, u.nick, team ? team.color : '#555', 76)}
        <div><div style="font-size:26px;font-weight:900">${esc(u.nick)}</div><div class="muted">${POS_KO[u.pos]} · ${u.age}세 · ${esc(u.style || '')}</div>
        <div class="row" style="margin-top:4px"><span class="chip gold">종합 ${Math.round(ovr(u))}</span><span class="chip">${team ? esc(team.name) + (u.squad === 'academy' ? ' 2군' : ' 1군') : 'FA'}</span></div></div></div>
      <h3>능력치</h3>
      ${STAT_KEYS.map(k => `<div class="statbar"><span>${STAT_KO[k]}</span><div class="bar"><i style="width:${u.stats[k]}%"></i></div><b>${u.stats[k]}</b></div>`).join('')}
      <h3 style="margin-top:12px">코치 평가 (숨은 능력치)</h3>
      <div class="small" style="line-height:1.6">${esc(ev.text)}</div>
    </div>
    <div class="col" style="gap:12px">
      <div class="panel"><h3>챔피언 숙련도</h3><div class="pick-grid" style="grid-template-columns:repeat(3,1fr);max-height:260px">
        ${champs.map(id => `<div class="pick-item" style="cursor:default">${champIcon(id, 30)}<div class="grow"><div class="row between"><b class="small">${esc(champName(id))}</b><span class="tiny dim">${st.meta.tiers[id] === 'OP' ? 'OP' : st.meta.tiers[id] + 'T'}</span></div><div class="bar" style="height:5px"><i style="display:block;height:100%;width:${u.champs[id]}%;background:var(--gold)"></i></div><span class="tiny">${Math.round(u.champs[id])}${u.mains && u.mains.includes(id) ? ' · 주력' : ''}</span></div></div>`).join('')}</div></div>
      <div class="panel"><h3>계약·시즌</h3>
        <div class="kv-row"><span>연봉</span><b>${u.contract ? fmtWon(u.contract.salary) : '-'}</b></div>
        <div class="kv-row"><span>계약 만료</span><b>${u.contract ? u.contract.endSeason + ' 시즌 종료' : '-'}</b></div>
        <div class="kv-row"><span>바이아웃</span><b>${u.contract ? fmtWon(u.contract.buyout) : '-'}</b></div>
        <div class="kv-row"><span>솔로 랭크</span><b>${esc(soloRankLabel(st.user.soloRank))} (${st.user.soloRank.wins}승 ${st.user.soloRank.games - st.user.soloRank.wins}패)</b></div>
        <div class="kv-row"><span>시즌 기록</span><b>${S.games}전 ${S.wins}승 · KDA ${S.k}/${S.d}/${S.a} · 평점 ${S.games ? (S.ratingSum / S.games).toFixed(2) : '-'} · POG ${S.pogs}</b></div>
      </div>
      ${longtermPanel(st, u)}
      <div class="panel"><h3>최근 경기</h3><table class="tbl"><tr><th>날짜</th><th>대회</th><th>상대</th><th>결과</th><th>챔피언</th><th>KDA</th><th>평점</th></tr>
        ${st.user.matchLog.slice(0, 8).map(m => `<tr><td>${m.date.slice(5)}</td><td>${esc(m.compName)}</td><td>${esc(m.opp ? teamInfo(st, m.opp).code : '')}</td><td class="${m.win ? 'pos' : 'neg'}">${m.win ? '승' : '패'}</td><td>${champIcon(m.champ, 22)} ${esc(champName(m.champ))}</td><td>${m.k}/${m.d}/${m.a}</td><td><b>${m.rating.toFixed(1)}</b>${m.pog ? ' <span class="chip gold">POG</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">아직 경기 기록이 없습니다.</td></tr>'}</table></div>
    </div></div>`;
  const c = shell(root, 'me', html);
  c.querySelectorAll('[data-metab]').forEach(b => b.addEventListener('click', () => go('me', { tab: b.dataset.metab })));
  const ga = c.querySelector('[data-go-ach]'); if (ga) ga.addEventListener('click', () => go('records', { tab: 'ach' }));
}

// 폼·리더십·멘토링 후배·라이벌 신인·전향 기록·우승 스킨
function longtermPanel(st, u) {
  const us = st.user, rv = rivalOf(st), mt = menteeOf(st);
  const lead = leadershipOf(st);
  const rows = [
    `<div class="kv-row"><span>폼 <span class="tiny dim">(경기력에 더해짐)</span></span><b class="${(u.form || 0) >= 2 ? 'pos' : (u.form || 0) <= -2 ? 'neg' : ''}">${(u.form || 0) > 0 ? '+' : ''}${(u.form || 0).toFixed(1)}</b></div>`,
    `<div class="kv-row"><span>리더십 <span class="tiny dim">(팀 멘탈·케미 보너스)</span></span><b>${lead}</b></div>`,
    mt ? `<div class="kv-row"><span>멘토링 후배</span><b>${esc(mt.nick)} · 종합 ${Math.round(ovr(mt))} · ${us.mentee.sessions}회</b></div>` : (u.age >= CONFIG.longterm.mentor.minAge ? '<div class="kv-row"><span>멘토링 후배</span><b class="dim">없음 (활동 "후배 멘토링")</b></div>' : ''),
    rv ? `<div class="kv-row"><span>라이벌 신인</span><b>${esc(rv.nick)} · 종합 ${Math.round(ovr(rv))} <span class="tiny dim">(나 ${Math.round(ovr(u))})</span>${us.rivalRookie.surpassed ? ' <span class="chip red">추월당함</span>' : ''}</b></div>` : '',
    us.posChange ? `<div class="kv-row"><span>포지션 전향</span><b>${POS_KO[us.posChange.from]} → ${POS_KO[us.posChange.to]} (${us.posChange.year})</b></div>` : '',
    (us.skins || []).length ? `<div class="kv-row"><span>우승 기념 스킨</span><b class="gold">${us.skins.map(s => `🏆 ${esc(champName(s.champ))}`).join(' · ')}</b></div>` : '',
    `<div class="kv-row"><span>업적</span><b>${achievedCount(st)} / ${ACHIEVEMENTS.length} <button class="btn sm" data-go-ach style="margin-left:6px">보기</button></b></div>`,
  ].filter(Boolean).join('');
  return `<div class="panel"><h3>장기 목표·베테랑</h3>${rows}</div>`;
}

// ---------------- 패치 노트 ----------------
function patchPage(root, params) {
  const st = App.state;
  const m = st.meta;
  const tab = params.pos || 'TOP';
  const hist = m.history.length ? m.history : [{ version: m.version, notes: m.notes }];
  const list = Object.keys(CHAMPIONS).filter(id => CHAMPIONS[id].pos[0] === tab).sort((a, b) => TIER_ORDER.indexOf(m.tiers[a]) - TIER_ORDER.indexOf(m.tiers[b]) || m.power[b] - m.power[a]);
  const html = `<div class="grid2" style="grid-template-columns:1.1fr 1fr;align-items:start">
    <div class="panel"><h3>패치 ${esc(m.version)} 노트</h3>
      ${hist.slice(0, 4).map((h, hi) => `<div style="margin-bottom:12px"><div class="gold bold" style="margin-bottom:4px">${hi === 0 ? '최신' : '이전'} · ${esc(h.version)}</div>
        ${h.notes.length ? h.notes.map(n => `<div class="row" style="align-items:flex-start;padding:6px 0;border-bottom:1px solid var(--line)">${champIcon(n.champ, 34)}<div class="grow"><div class="row"><b>${esc(champName(n.champ))}</b><span class="chip ${n.type === 'buff' ? 'green' : 'red'}">${n.type === 'buff' ? '상향' : '하향'}</span>${n.from ? `<span class="tiny dim">${TIER_LABEL[n.from]} → <b>${TIER_LABEL[n.to]}</b></span>` : ''}</div>${n.lines.map(l => `<div class="small muted">${esc(l)}</div>`).join('')}</div></div>`).join('') : '<div class="muted small">시즌 첫 패치 — 변경 사항 없음</div>'}</div>`).join('')}
    </div>
    <div class="panel"><h3>메타 티어</h3><div class="tabs">${POS.map(p => `<button class="btn sm ${tab === p ? 'active' : ''}" data-pos="${p}">${POS_KO[p]}</button>`).join('')}</div>
      ${TIER_ORDER.map(t => `<div class="row" style="align-items:flex-start;margin-bottom:8px"><span class="chip ${t === 'OP' ? 'red' : t === '1' ? 'gold' : ''}" style="width:52px;justify-content:center">${TIER_LABEL[t]}</span><div class="row wrap" style="gap:4px">${list.filter(id => m.tiers[id] === t).map(id => `<span title="${esc(champName(id))}">${champIcon(id, 34)}</span>`).join('')}</div></div>`).join('')}
      <div class="small muted">메타 챔피언은 경기에서 더 강하고 밴 확률도 높습니다. 패치는 ${CONFIG.patch.everyDays}일마다 적용됩니다.</div></div></div>`;
  const c = shell(root, 'patch', html);
  c.querySelectorAll('[data-pos]').forEach(b => b.addEventListener('click', () => go('patch', { pos: b.dataset.pos })));
}

// ---------------- 메시지함 ----------------
function inboxPage(root, params) {
  const st = App.state;
  const sel = params.id ? st.inbox.find(m => m.id === params.id) : st.inbox[0];
  if (sel) sel.read = true;
  const html = `<div class="grid2" style="grid-template-columns:360px 1fr;align-items:start;height:100%">
    <div class="panel scroll" style="max-height:700px;padding:6px">${st.inbox.map(m => `<div class="news-item clickable" data-id="${m.id}" style="cursor:pointer;padding:8px;border-radius:6px;${sel && m.id === sel.id ? 'background:rgba(212,175,55,.1)' : ''}"><div class="grow"><div class="row between"><b class="${m.read ? 'muted' : ''}">${esc(m.from)}</b><span class="tiny dim">${m.date.slice(5)}</span></div><div class="small ${m.read ? 'dim' : ''}">${m.read ? '' : '● '}${esc(m.title)}</div></div></div>`).join('') || '<div class="muted">메시지 없음</div>'}</div>
    <div class="panel">${sel ? `<div class="tiny dim">${fmtDate(sel.date)}</div><h3 style="margin-top:6px">${esc(sel.title)}</h3><div class="muted small" style="margin-bottom:10px">보낸 사람: ${esc(sel.from)}</div><div style="line-height:1.8;white-space:pre-line">${esc(sel.body)}</div>` : ''}</div></div>`;
  const c = shell(root, 'inbox', html);
  c.querySelectorAll('[data-id]').forEach(el => el.addEventListener('click', () => go('inbox', { id: Number(el.dataset.id) })));
}

// ---------------- 설정·저장 ----------------
function settingsPage(root) {
  const st = App.state;
  const html = `<div class="grid2" style="align-items:start">
    <div class="panel"><h3>세이브 슬롯</h3>
      ${loadKeys().map(k => { const i = slotInfo(k); return `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><div><b>${SLOT_NAMES[k]}</b><div class="small muted">${esc(describeSlot(i))}${i ? ` · ${(i.size / 1024).toFixed(0)}KB` : ''}</div></div>
        <div class="row">${k !== 'auto' && !isBackupKey(k) ? `<button class="btn sm" data-save="${k}">저장</button>` : ''}<button class="btn sm" data-load="${k}" ${i ? '' : 'disabled'}>불러오기</button>${k !== 'auto' && i ? `<button class="btn sm danger" data-del="${k}">삭제</button>` : ''}</div></div>`; }).join('')}
      <h3 style="margin-top:16px">다른 기기로 옮기기</h3>
      <div class="row wrap"><button class="btn primary" id="code-copy">📋 세이브 코드 복사</button><button class="btn" id="code-paste">세이브 코드 붙여넣기</button></div>
      <div class="row wrap" style="margin-top:8px"><button class="btn" id="export">JSON 파일로 내보내기</button><label class="btn" style="cursor:pointer">JSON 불러오기<input type="file" id="file" accept=".json,application/json" style="display:none"></label></div>
      <div class="small muted" style="margin-top:6px">세이브 코드는 지금 진행 상황을 압축한 글자입니다. 복사해서 메모·메신저로 다른 기기에 보내고, 그 기기에서 붙여넣으면 그대로 이어집니다.</div>
      <div class="small muted" style="margin-top:8px">자동 저장: 경기가 끝날 때, 하루가 지날 때. 시드: ${esc(String(st.seed))}</div>
    </div>
    <div class="panel"><h3>연출·진행</h3>
      <label class="row" style="min-height:44px"><input type="checkbox" id="big" ${App.settings.showBigEvents ? 'checked' : ''} style="width:24px;height:24px"> 큰 장면(바론·장로·대규모 한타·다른 라인 솔로킬) 연출 보기</label>
      <label class="row" style="min-height:44px"><input type="checkbox" id="debugMatch" ${App.settings.debugMatch ? 'checked' : ''} style="width:24px;height:24px"> 디버그 모드 (경기 미니맵에 이동 그래프·선수별 계획·목표 화살표·팀 계획·오브젝트 처치 게이지 표시, 화면 왼쪽 아래 🖼 이미지 상태 패널)</label>
      <label class="row" style="min-height:44px"><input type="checkbox" id="autoRoutine" ${App.settings.autoRoutine ? 'checked' : ''} style="width:24px;height:24px"> 매주 자동으로 균형형 추천 적용 ("일주일 넘기기"를 할 때 그 주 상황에 맞는 균형형 추천 루틴을 새로 계산해서 씁니다)</label>
      <label class="row" style="min-height:44px"><input type="checkbox" id="moveTrails" ${App.settings.moveTrails ? 'checked' : ''} style="width:24px;height:24px"> 이동 궤적 (경기 미니맵에 선수별 최근 20초 이동 경로를 희미한 선으로)</label>
      <label class="row" style="min-height:44px"><input type="checkbox" id="fastDraft" ${App.settings.fastDraft ? 'checked' : ''} style="width:24px;height:24px"> AI 밴픽 빠르게</label>
      <div class="row wrap" style="min-height:44px">커뮤니티 수위 ${[['mild', '순한맛'], ['normal', '보통'], ['spicy', '매운맛']].map(([k, l]) => `<button class="btn sm ${(App.settings.communityTone || 'spicy') === k ? 'active' : ''}" data-tone="${k}">${l}</button>`).join('')}</div>
      <div class="small muted">순한맛: 욕을 ㅇㅇ 처리하거나 빼고 순하게 · 보통: 센 욕만 가림 · 매운맛: 실제 커뮤니티처럼</div>
      <div class="row wrap" style="min-height:44px">매니저 대사 속도 ${[['slow', '느리게'], ['normal', '보통'], ['fast', '빠르게'], ['instant', '바로']].map(([k, l]) => `<button class="btn sm ${(App.settings.dialogSpeed || 'normal') === k ? 'active' : ''}" data-dspd="${k}">${l}</button>`).join('')}</div>
      <div class="row wrap" style="min-height:44px">미니게임 ${[['manual', '🎮 직접 하기'], ['auto', '🤖 자동']].map(([k, l]) => `<button class="btn sm ${(App.settings.minigame || 'manual') === k ? 'active' : ''}" data-mg="${k}">${l}</button>`).join('')}<label style="margin-left:10px"><input type="checkbox" id="sfxOn" ${App.settings.sfx !== false ? 'checked' : ''}> 효과음</label><span class="small muted">주요 장면에서 선택하면 짧은 미니게임(최대 4초)이 나옵니다. 자동 = 능력치로 판정(점수는 기대값보다 10점 낮게)</span></div>
      <div class="row wrap" style="min-height:44px">경기 표시 방식 ${[['minimap', '🗺 미니맵 모드'], ['broadcast', '📺 중계 모드']].map(([k, l]) => `<button class="btn sm ${(App.settings.matchView || 'minimap') === k ? 'active' : ''}" data-mview="${k}">${l}</button>`).join('')}<span class="small muted">같은 경기를 보여 주는 방식만 다릅니다 (경기 화면에서도 바꿀 수 있어요)</span></div>
      <div class="row wrap" style="min-height:44px">결과 재생 연출 강도 ${[['full', '전체'], ['short', '간단'], ['off', '끄기']].map(([k, l]) => `<button class="btn sm ${(App.settings.fxLevel || 'full') === k ? 'active' : ''}" data-fx="${k}">${l}</button>`).join('')}<span class="small muted">선택 결과를 확대 장면으로 보여 줍니다 (간단 = 1.5초)</span></div>
      <div class="row wrap" style="min-height:44px">매니저 말 빈도 ${[['many', '많이'], ['normal', '보통'], ['few', '적게']].map(([k, l]) => `<button class="btn sm ${(App.settings.mgrFreq || 'normal') === k ? 'active' : ''}" data-mfreq="${k}">${l}</button>`).join('')}<span class="small muted">튜토리얼·큰 이벤트(콜업·계약·FA 제안·국제대회·우승·MVP급 수상·부상·보상 해금·개인 스토리)는 화면을 막고, 나머지는 구석 토스트(하루 2번까지)와 매니저 탭 메시지함으로 갑니다. 적게 = 토스트 없이 메시지함에만</span></div>
      <label class="row" style="min-height:44px"><input type="checkbox" id="mgrTalk" ${App.settings.mgrMatchTalk !== false ? 'checked' : ''} style="width:24px;height:24px"> 경기 전후 매니저 한마디 (응원·승리·위로)</label>
      <div class="row wrap" style="min-height:44px"><button class="btn sm primary" id="tut-replay">🎓 튜토리얼 다시 보기</button><button class="btn sm" id="wardrobe-open">👗 매니저 탭 열기</button><span class="small muted">한서아 매니저의 안내를 처음부터 다시 봅니다 · 매니저 신뢰도 <b>${MGR.trustOf(st)}</b>/100</span></div>
      ${App.settings.debugMatch ? `<div class="row wrap" style="min-height:44px"><button class="btn sm" id="dbg-dlg">💬 대사 테스트</button><button class="btn sm" id="dbg-tut">🎓 튜토리얼 미리보기</button><button class="btn sm" id="dbg-pb">🎬 결과 재생 테스트</button><button class="btn sm" id="dbg-mg">🎮 미니게임 테스트</button><span class="small muted">디버그 모드 전용</span></div>` : ''}
      <div class="row" style="min-height:44px">기본 경기 속도 ${CONFIG.ui.speeds.map(s => `<button class="btn sm ${App.settings.defaultSpeed === s ? 'active' : ''}" data-spd="${s}">${s}배</button>`).join('')}</div>
      <div class="row wrap" style="min-height:44px;margin-top:6px"><button class="btn sm" id="cache-reset">🧹 캐시 초기화</button><span class="small muted">이미지가 안 뜰 때: 앱 캐시·챔피언 데이터 캐시를 지우고 새로고침 (세이브는 그대로)</span></div>
      <div class="small muted">수치(확률·성장·연봉 등)는 js/config.js에서 조정합니다.</div>
      <div style="margin-top:20px"><button class="btn danger" id="title">타이틀로 (자동 저장 후)</button></div>
    </div></div>`;
  const c = shell(root, 'settings', html);
  c.querySelectorAll('[data-save]').forEach(b => b.addEventListener('click', () => { if (saveTo(b.dataset.save, App.state, App.rng)) toast(`${SLOT_NAMES[b.dataset.save]}에 저장했습니다.`); else toast('저장 실패 (저장 공간 부족?)'); go('settings'); }));
  c.querySelectorAll('[data-load]').forEach(b => b.addEventListener('click', () => { const r = loadFrom(b.dataset.load); if (r) { startLoaded(r); toast('불러왔습니다.'); } }));
  c.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => { if (confirm('이 슬롯을 삭제할까요?')) { deleteSlot(b.dataset.del); go('settings'); } }));
  c.querySelector('#export').addEventListener('click', () => exportJSON(App.state, App.rng));
  c.querySelector('#file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); });
  c.querySelector('#code-copy').addEventListener('click', () => copyCodeFlow());
  c.querySelector('#code-paste').addEventListener('click', () => pasteCodeFlow());
  c.querySelector('#big').addEventListener('change', e => { App.settings.showBigEvents = e.target.checked; saveSettings(); });
  c.querySelector('#debugMatch').addEventListener('change', e => { App.settings.debugMatch = e.target.checked; saveSettings(); setImgDebug(e.target.checked); });
  c.querySelector('#autoRoutine').addEventListener('change', e => { App.settings.autoRoutine = e.target.checked; saveSettings(); });
  c.querySelectorAll('[data-dspd]').forEach(b => b.addEventListener('click', () => { App.settings.dialogSpeed = b.dataset.dspd; saveSettings(); go('settings'); }));
  c.querySelectorAll('[data-mg]').forEach(b => b.addEventListener('click', () => { App.settings.minigame = b.dataset.mg; saveSettings(); go('settings'); }));
  c.querySelector('#sfxOn').addEventListener('change', e => { App.settings.sfx = e.target.checked; saveSettings(); });
  c.querySelectorAll('[data-mview]').forEach(b => b.addEventListener('click', () => { App.settings.matchView = b.dataset.mview; saveSettings(); go('settings'); }));
  c.querySelectorAll('[data-fx]').forEach(b => b.addEventListener('click', () => { App.settings.fxLevel = b.dataset.fx; saveSettings(); go('settings'); }));
  c.querySelectorAll('[data-mfreq]').forEach(b => b.addEventListener('click', () => { App.settings.mgrFreq = b.dataset.mfreq; saveSettings(); go('settings'); }));
  c.querySelector('#mgrTalk').addEventListener('change', e => { App.settings.mgrMatchTalk = e.target.checked; saveSettings(); });
  c.querySelector('#tut-replay').addEventListener('click', () => replayTutorial());
  c.querySelector('#wardrobe-open').addEventListener('click', () => go('manager', { tab: 'wardrobe' }));
  const dd = c.querySelector('#dbg-dlg'); if (dd) dd.addEventListener('click', () => import('../manager-debug.js').then(m => m.openDialogueTest()));
  const dmg = c.querySelector('#dbg-mg'); if (dmg) dmg.addEventListener('click', () => import('../minigame-debug.js').then(m => m.openMinigameTest()));
  const dpb = c.querySelector('#dbg-pb'); if (dpb) dpb.addEventListener('click', () => import('../playback-debug.js').then(m => m.openPlaybackTest()));
  const dt = c.querySelector('#dbg-tut'); if (dt) dt.addEventListener('click', () => import('../manager-debug.js').then(m => m.openTutorialPreview()));
  c.querySelector('#moveTrails').addEventListener('change', e => { App.settings.moveTrails = e.target.checked; saveSettings(); });
  c.querySelector('#fastDraft').addEventListener('change', e => { App.settings.fastDraft = e.target.checked; saveSettings(); });
  c.querySelector('#cache-reset').addEventListener('click', async () => {
    const ok = await modal({ title: '캐시 초기화', body: '앱 파일·이미지 캐시와 챔피언 데이터 캐시를 지우고 새로고침합니다.<br><b>세이브와 설정은 지우지 않습니다.</b>', buttons: [{ label: '취소', value: false }, { label: '지우고 새로고침', primary: true, value: true }] });
    if (ok) resetCaches();
  });
  c.querySelectorAll('[data-tone]').forEach(b => b.addEventListener('click', () => { App.settings.communityTone = b.dataset.tone; saveSettings(); go('settings'); }));
  c.querySelectorAll('[data-spd]').forEach(b => b.addEventListener('click', () => { App.settings.defaultSpeed = Number(b.dataset.spd); saveSettings(); go('settings'); }));
  c.querySelector('#title').addEventListener('click', () => { saveTo('auto', App.state, App.rng); go('title'); });
}
