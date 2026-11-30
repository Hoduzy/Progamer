// 하루 진행 / 경기일까지 자동 진행 / 사용자 경기 처리
import { showCard } from './screens/market.js';
import { eventLine } from '../engine/market.js';
import { App, go, modal, toast } from './app.js';
import { CONFIG } from '../config.js';
import { esc, fmtDate, weekday, POS_KO, fmtTime } from '../core/util.js';
import { beginDay, endDay, userMatchOn, simulateMatch, buildSeries, recordSeries, simOtherMatches } from '../engine/season.js';
import { runDayActivity, markMatchDay, ACTIVITIES, computeCondition } from '../engine/daily.js';
import { decideStarter, teamInfo } from '../engine/roster.js';
import { playSeries } from './seriesFlow.js';
import { saveTo } from './save.js';
import { teamLogo } from './assets.js';
import { STAT_KO } from '../core/util.js';
import { champName } from '../../data/champions.js';
import * as hooks from './hooks.js';
import { seasonTick, newSeason } from '../engine/career.js';
import { generateTopicPosts } from '../engine/community.js';
import { autoApply } from '../routine-advisor.js';
import * as MGR from '../engine/manager.js';
import * as flow from './manager-flow.js';
import * as SHOP from '../engine/shop.js';
import { longtermChecks, offerSkin } from './longterm-flow.js';
import { lineup } from '../engine/roster.js';
import { rivalInMatch } from '../engine/veteran.js';

// 오늘 활동: 직접 고른 것(dayAct) 또는 요일 루틴
export function todayAct(state) {
  const u = state.user;
  if (u.dayAct && u.dayAct.date === state.date) return { ...u.dayAct.act };
  return { ...(u.routine[weekday(state.date)] || { a: 'rest' }) };
}
export function setTodayAct(state, act) { state.user.dayAct = { date: state.date, act: { ...act } }; }
export function actLabel(state, s) {
  const a = ACTIVITIES[s.a];
  if (!a) return '?';
  let extra = '';
  if (s.a === 'train' && s.stat) extra = ` · ${STAT_KO[s.stat]}`;
  if ((s.a === 'practice' || s.a === 'solo') && s.champ) extra = ` · ${champName(s.champ)}`;
  if (s.a === 'bond' && s.mate && state.players[s.mate]) extra = ` · ${state.players[s.mate].nick}`;
  if (s.a === 'mentor' && s.mentee && state.players[s.mentee]) extra = ` · ${state.players[s.mentee].nick}`;
  return `${a.icon} ${a.name}${extra}`;
}

function autosave() { saveTo('auto', App.state, App.rng); }

// ---------------- 하루 진행 ----------------
// act: 오늘 할 활동 (없으면 루틴). 경기일은 활동 없이 경기만.
export async function runDay(act = null) {
  const st = App.state, rng = App.rng;
  beginDay(st, rng);
  const match = userMatchOn(st, st.date);
  if (match) {
    markMatchDay(st);
    const a = teamInfo(st, match.teams[0]), b = teamInfo(st, match.teams[1]);
    await modal({
      title: `${fmtDate(st.date)} 경기일`,
      body: `<div class="day-card"><div class="dc-act">⚔ 경기</div><div><b>${esc(a.name)} vs ${esc(b.name)}</b> · ${esc(st.season.comps[match.compId].short)} Bo${match.bo}</div>
        <div class="small muted">경기일에는 다른 활동 없이 경기만 합니다. 내일은 회복일입니다.</div>
        <div class="dc-state">컨디션 ${Math.round(computeCondition(st))} · 피로 ${Math.round(st.user.fatigue)} · 멘탈 ${Math.round(st.user.mental)}</div></div>`,
      buttons: [{ label: '경기 준비 ▶', primary: true }],
    });
    await flow.matchPre(match);
    playUserMatch(match, () => finishDay());
    return;
  }
  if (act) setTodayAct(st, act);
  const res = runDayActivity(st, rng, todayAct(st));
  const adv = MGR.onActivity(st, res.act);
  const evs = await hooks.afterActivities(st, rng, { manual: true });
  await modal({
    title: `${fmtDate(st.date)} 하루 요약`,
    body: dayCardHTML(st, res, evs) + (adv ? `<div class="small gold" style="margin-top:6px">💬 ${esc(adv.text)} (매니저 신뢰 +${adv.d})</div>` : ''),
    buttons: [{ label: '다음 날로 ▶', primary: true }],
  });
  if (res.injury) await flow.bigEvent('injury');
  else if (res.controversy) await flow.bigEvent('controversy');
  finishDay();
}
// 그날 결과 요약 카드
export function dayCardHTML(st, res, evs = []) {
  const a = ACTIVITIES[res.act];
  return `<div class="day-card"><div class="dc-act">${a.icon} ${a.name}</div>
    <div class="day-log">${res.lines.map(x => `<div>${esc(x)}</div>`).join('') || '<div class="muted">특별한 변화 없음</div>'}
    ${evs.length ? `<div class="dl-h">이벤트</div>${evs.map(x => `<div>${esc(x)}</div>`).join('')}` : ''}</div>
    <div class="dc-state">컨디션 ${Math.round(st.user.condition)} · 피로 ${Math.round(st.user.fatigue)} · 멘탈 ${Math.round(st.user.mental)}</div></div>`;
}

// 시즌 단계 전환 처리 (시즌 종료 / FA 시작 / FA 마감 / 새 시즌)
export async function handleSeasonEvents(evs) {
  const st = App.state, rng = App.rng;
  let navigated = false;
  for (const e of evs) {
    if (e.type === 'seasonEnd') {
      await hooks.onSeasonEnd(st, rng);
    } else if (e.type === 'faStart') {
      autosave();
      go('contract'); navigated = true;
      const free = st.fa && st.fa.status === 'free';
      const faModal = () => modal({ title: 'FA 기간 시작', body: free ? `계약이 만료되어 FA가 됐습니다. <b>${st.fa.offers.filter(o => o.status === 'open').length}개</b>의 제안이 도착했습니다. 계약·FA 화면에서 확인하세요.` : '계약 기간이 남아 있습니다. 원한다면 구단에 이적을 요청할 수 있습니다.', buttons: [{ label: '확인', primary: true }] });
      await faModal();
      await flow.checkTransferEvent();
      if (free && st.fa.offers.some(o => o.status === 'open')) await flow.bigEvent('faOffer');
    } else if (e.type === 'faEnd') {
      if (st.fa && (st.fa.status === 'free' || st.fa.status === 'transfer') && !st.fa.signed) {
        const best = st.fa.offers.filter(o => o.status === 'open').sort((a, b) => b.salary - a.salary)[0];
        if (best) {
          const { acceptOffer } = await import('../engine/career.js');
          acceptOffer(st, rng, best.id);
          await modal({ title: 'FA 마감', body: `FA 기간이 끝나 가장 좋은 제안(<b>${esc(st.teams[best.teamId].name)}</b>, ${fmtWonS(best.salary)})과 자동으로 계약했습니다.`, buttons: [{ label: '확인', primary: true }] });
          await flow.bigEvent('contract');
          await flow.checkTransferEvent();
        }
      }
    } else if (e.type === 'marketEvents') {
      // 내 이동·우리 팀 이동은 오피셜 카드로 (그 밖의 소식은 뉴스·이적시장 화면에서)
      for (const ev of e.events.filter(x => (x.mine || x.myTeam) && x.type !== 'rumor')) await showCard(st, ev);
    } else if (e.type === 'marketEnd') {
      go('rosterSummary'); navigated = true;
    } else if (e.type === 'newSeasonReady') {
      newSeason(st, rng);
      autosave();
      { const me = st.players[st.user.pid]; if (me.age >= 32 && st.user.lastRetireThought !== st.year) { st.user.lastRetireThought = st.year; st.user.retireThoughtPending = true; } }
      go('hub'); navigated = true;
      await modal({ title: `${st.year} 시즌 개막`, body: `새 시즌이 시작됩니다! ${esc(st.players[st.user.pid].nick)} (${st.players[st.user.pid].age}세) · ${esc(st.teams[st.players[st.user.pid].teamId].name)} ${st.players[st.user.pid].squad === 'main' ? '1군' : '2군'}<br><span class="small muted">지난 시즌 기록은 기록실에서 볼 수 있습니다.</span>`, buttons: [{ label: '시작!', primary: true }] });
      if (st.user.retireThoughtPending) { st.user.retireThoughtPending = false; await flow.bigEvent('retireThought'); }
      await longtermChecks();
    }
  }
  return navigated;
}
const fmtWonS = w => (w >= 1e8 ? `${Math.floor(w / 1e8)}억 ${Math.round((w % 1e8) / 1e4).toLocaleString()}만 원` : `${Math.round(w / 1e4).toLocaleString()}만 원`);

export async function finishDay(extraLines = []) {
  const st = App.state, rng = App.rng;
  const r = endDay(st, rng);
  const sevs = seasonTick(st, rng);
  autosave();
  const lines = [...extraLines];
  if (r.patch) { lines.push(`📝 패치 ${r.patch}가 적용됐습니다. 메타가 바뀌었습니다.`); generateTopicPosts(st, rng, 'patch'); MGR.notePatch(st); }
  if (r.review && r.review.type === 'callup') { lines.push('🎉 1군으로 콜업됐습니다!'); MGR.onCallup(st); }
  if (r.review && r.review.type === 'demote') lines.push('⬇ 2군으로 내려갔습니다.');
  go('hub');
  if (lines.length) await modal({ title: '알림', body: lines.map(esc).join('<br>'), buttons: [{ label: '확인', primary: true }] });
  if (r.review && r.review.type === 'callup') await flow.callupEvent();
  if (r.review && r.review.type === 'demote') await flow.bigEvent('demote');
  const intl = MGR.checkIntl(st);
  if (intl) await flow.bigEvent('intl');
  await longtermChecks();
  await flow.checkTransferEvent();
  await hooks.afterDayEnd(st, rng);
  if (sevs.length) await handleSeasonEvents(sevs);
}

// ---------------- 자동 진행 (루틴대로 하루 1개 활동) ----------------
// maxDays: 일주일 넘기기 = 7, 다음 경기까지 = 60 (경기일·부상·로스터 변동·시즌 단계에서 멈춤)
export async function autoAdvance(maxDays = 60, title = '자동 진행', { advise = false } = {}) {
  const st = App.state, rng = App.rng;
  if (userMatchOn(st, st.date)) { toast('오늘은 경기일입니다. "경기 준비"로 경기를 진행하세요.'); return; }
  const notes = [];
  const tally = {};
  let days = 0, stopReason = '', review = null, intlHit = false;
  while (days < maxDays) {
    // 설정 "매주 자동으로 균형형 추천 적용": 일주일 넘기기 때 그 주 상황으로 추천 루틴을 새로 계산해 쓴다
    if (advise && App.settings.autoRoutine && days % 7 === 0 && !userMatchOn(st, st.date)) {
      const plan = autoApply(st, 'balance');
      notes.push(`${st.date} ⚖ ${plan.name} 추천 루틴을 새로 계산해 적용`);
    }
    beginDay(st, rng);
    if (userMatchOn(st, st.date)) { stopReason = '경기일'; break; }
    const before = { inj: st.user.injury };
    const res = runDayActivity(st, rng, todayAct(st));
    const adv = MGR.onActivity(st, res.act);
    if (adv) notes.push(`${st.date} 💬 ${adv.text} (매니저 신뢰 +${adv.d})`);
    tally[res.act] = (tally[res.act] || 0) + 1;
    if (res.injury) notes.push(`${st.date} 🚑 ${res.injury.type} (${res.injury.days}일 결장)`);
    if (res.controversy) notes.push(`${st.date} ⚠ 방송 논란`);
    const evs = await hooks.afterActivities(st, rng, { manual: false });
    for (const e of evs) notes.push(`${st.date} ${e}`);
    const r = endDay(st, rng);
    const allSevs = seasonTick(st, rng);
    const mk = allSevs.filter(e => e.type === 'marketEvents'), sevs = allSevs.filter(e => e.type !== 'marketEvents');
    days++;
    let marketStop = false;
    for (const ev of mk.flatMap(e => e.events)) if (ev.type !== 'rumor' && (ev.mine || ev.myTeam || ev.big)) notes.push(`${st.date} ${ev.big ? '[속보]' : '[이적]'} ${eventLine(st, ev)}${ev.rival ? ' ⚠ 내 포지션 경쟁자' : ''}`);
    if (mk.some(e => e.events.some(ev => (ev.mine || ev.myTeam) && ev.type !== 'rumor'))) { autosave(); await handleSeasonEvents(mk); marketStop = true; }
    if (sevs.length) { autosave(); await handleSeasonEvents(sevs); if (sevs.some(e => e.type !== 'seasonEnd')) return; stopReason = '시즌 종료'; break; }
    if (r.patch) { notes.push(`${st.date} 📝 패치 ${r.patch}`); generateTopicPosts(st, rng, 'patch'); MGR.notePatch(st); }
    if (MGR.checkIntl(st)) intlHit = true;
    if (r.review) { review = r.review; if (r.review.type === 'callup') MGR.onCallup(st); notes.push(`${st.date} ${r.review.type === 'callup' ? '🎉 1군 콜업!' : '⬇ 2군 이동'}`); stopReason = '로스터 변동'; break; }
    if (!before.inj && st.user.injury) { stopReason = '부상'; break; }
    if (marketStop) { stopReason = '우리 팀 이적 소식'; break; }
    if (hooks.shouldStop(st)) { stopReason = '중요 일정'; break; }
    if (userMatchOn(st, st.date)) { stopReason = '경기일'; break; }
  }
  autosave();
  go('hub');
  const done = Object.entries(tally).map(([k, n]) => `${ACTIVITIES[k].icon} ${ACTIVITIES[k].name} ${n}일`).join(' · ');
  await modal({
    title: `${title} · ${days}일`,
    body: `<div>현재: <b>${fmtDate(st.date)}</b>${stopReason ? ` · 정지 사유: <b class="gold">${stopReason}</b>` : ''}</div>
      ${done ? `<div class="small" style="margin-top:6px">${done}</div>` : ''}
      <div class="small" style="margin-top:8px;max-height:360px;overflow:auto">${notes.length ? notes.map(esc).join('<br>') : '특별한 일 없이 루틴대로 보냈습니다.'}</div>
      <div class="small muted" style="margin-top:8px">컨디션 ${Math.round(st.user.condition)} · 피로 ${Math.round(st.user.fatigue)} · 멘탈 ${Math.round(st.user.mental)}</div>`,
    buttons: [{ label: '확인', primary: true }],
  });
  if (review && review.type === 'callup') await flow.callupEvent();
  if (review && review.type === 'demote') await flow.bigEvent('demote');
  if (stopReason === '부상') await flow.bigEvent('injury');
  if (intlHit) await flow.bigEvent('intl');
  await longtermChecks();
  await flow.checkTransferEvent();
}

// ---------------- 사용자 팀 경기 ----------------
export async function playUserMatch(match, done) {
  const st = App.state, rng = App.rng;
  const u = st.players[st.user.pid];
  const comp = st.season.comps[match.compId];
  st.user.condition = computeCondition(st);
  const trophies0 = st.user.trophies.length;
  const reaction = async (played, penta = false) => {
    const L = st.user.matchLog, n = Math.min(L.length, match.games.length);
    const mine = played ? L.slice(0, n).filter(g => g.date === st.date) : [];
    const rating = mine.length ? mine.reduce((s, g) => s + g.rating, 0) / mine.length : null;
    const ref = u.squad === 'academy' ? u.teamId + ':A' : u.teamId;
    const win = match.winner === ref;
    await flow.matchAfter({ played, win, rating, pog: mine.some(g => g.pog), penta });
    if (st.user.trophies.length > trophies0) {
      MGR.onTrophy(st); await flow.bigEvent('champion');
      const tr = st.user.trophies[st.user.trophies.length - 1];
      if (tr.comp === 'worlds' && tr.played) await offerSkin();   // 월즈 우승: 기념 스킨
    }
    if (penta) st.user.pentas = (st.user.pentas || 0) + 1;
    const oppRef = match.teams.find(t => t !== ref);
    if (oppRef && rivalInMatch(st, lineup(st, oppRef))) {
      if (win) st.user.rivalWins = (st.user.rivalWins || 0) + 1;
      generateTopicPosts(st, rng, 'rival');
      toast(`💬 커뮤니티: 괴물 신인 ${esc(st.user.rivalRookie.nick)}와(과) 비교하는 글이 올라오고 있습니다`, 3500);
    }
    await longtermChecks();
  };
  let plays = true;
  {
    const dec = decideStarter(st, rng);
    if (!dec.solo) {
      plays = dec.starter === u.id;
      const rows = dec.reasons && dec.reasons.length && dec.user ? dec.reasons.map(r => `<tr><td>${r.k}</td><td class="${r.user > r.rival ? 'better' : ''}">${fmtV(r.user)}</td><td class="${r.rival > r.user ? 'better' : ''}">${fmtV(r.rival)}</td></tr>`).join('') : '';
      await modal({
        title: `감독 ${esc(st.teams[u.teamId].coach.nick)}의 결정`,
        body: `${dec.injured ? '<p>부상으로 이번 경기는 출전하지 않습니다.</p>' : `<p style="font-size:18px">이번 경기 주전 ${POS_KO[u.pos]}: <b class="${plays ? 'gold' : 'neg'}">${esc(st.players[dec.starter].nick)}</b></p>`}
          ${rows ? `<table class="tbl lineup-tbl"><tr><th>항목</th><th>나 (${esc(u.nick)})</th><th>${esc(dec.rival.nick)}</th></tr>${rows}</table>
          <p class="small muted">가장 크게 작용한 요인: <b>${esc(dec.reasons[0].k)}</b>${dec.reasons[1] ? `, ${esc(dec.reasons[1].k)}` : ''}</p>` : ''}
          ${!plays && !dec.injured ? `<p class="small">벤치에서 경기를 지켜봅니다. (연속 벤치 ${st.user.benchStreak}회)</p>` : ''}`,
        buttons: [{ label: plays ? '출전 준비 ▶' : '경기 결과 보기', primary: true }],
      });
    }
  }
  if (st.user.injury) plays = false;
  const s0 = plays ? buildSeries(st, match) : null;
  // 출전 명단에 내가 없으면(예상 밖) 조용히 넘기지 않고 결과를 보여 준다
  if (s0 && !s0.teams.some(t => t.players.some(p => p && p.id === u.id))) plays = false;
  if (!plays) {
    const s = simulateMatch(st, rng, match);
    st.user.lineupOverride = null;
    const mine = match.teams.findIndex(t => t.replace(':A', '') === u.teamId);
    await modal({
      title: `${comp.short} 경기 결과`,
      body: seriesResultHTML(st, match, mine),
      buttons: [{ label: '확인', primary: true }],
    });
    await hooks.afterSeries(st, rng, match, { played: false });
    await reaction(false);
    return done();
  }
  const s = s0;
  const ut = s.teams.findIndex(t => t.players.some(p => p && p.id === u.id));
  const scenes = [];
  let penta = false;
  playSeries({
    series: s, userTeamIdx: ut, userPid: u.id, meta: st.meta, rng,
    getUserState: () => ({ condition: st.user.condition, mental: st.user.mental, fatigue: st.user.fatigue, equip: SHOP.equipBonus(st) }),
    onGameEnd: result => { st.user.fatigue = Math.min(100, st.user.fatigue + CONFIG.daily.fatigue.match / s.bo); if (result.sceneLog) scenes.push(...result.sceneLog); if (result.penta) penta = true; },
    onSeriesEnd: async ser => {
      recordSeries(st, rng, match, ser);
      st.user.lineupOverride = null;
      go('hub');
      await modal({ title: `${comp.short} 시리즈 종료`, body: seriesResultHTML(st, match, ut), buttons: [{ label: '확인', primary: true }] });
      await hooks.afterSeries(st, rng, match, { played: true, series: ser, userTeamIdx: ut, scenes });
      await reaction(true, penta);
      done();
    },
  });
}
const fmtV = v => (typeof v === 'number' ? (v % 1 ? v.toFixed(1) : String(Math.round(v))) : v);

export function seriesResultHTML(st, match, mineIdx = -1) {
  const a = teamInfo(st, match.teams[0]), b = teamInfo(st, match.teams[1]);
  const win = mineIdx >= 0 ? match.winner === match.teams[mineIdx] : null;
  return `<div class="row center" style="gap:14px;font-size:24px;margin-bottom:10px">${teamLogo(a, 48)}<b>${esc(a.code)} ${match.wins[0]} : ${match.wins[1]} ${esc(b.code)}</b>${teamLogo(b, 48)}</div>
    ${win !== null ? `<div style="text-align:center;font-size:20px;font-weight:900" class="${win ? 'gold' : 'neg'}">${win ? '승리!' : '패배'}</div>` : ''}
    <table class="tbl" style="margin-top:8px"><tr><th>세트</th><th>승리</th><th>시간</th><th>킬</th><th>POG</th></tr>
    ${match.games.map((gm, i) => `<tr><td>${i + 1}세트</td><td>${esc(teamInfo(st, gm.w).code)}</td><td>${fmtTime(gm.d)}</td><td>${gm.k[0]}:${gm.k[1]}</td><td>${gm.pog && st.players[gm.pog] ? esc(st.players[gm.pog].nick) : '-'}</td></tr>`).join('')}</table>`;
}
