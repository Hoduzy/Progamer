// 이적시장: 월즈 종료 다음 날 ~ 12월 말, 모든 선수 이동을 날짜별로 진행하고 소식(이벤트·뉴스)으로 남긴다 (docs/MARKET.md)
//  - 재계약 · FA 이적 · 이적료 이적 · 1군 콜업 · 2군 강등 · 해외 진출 · 해외에서 LCK 복귀 · 은퇴 · 신인 영입 · 방출 · FA 선언 · 루머
//  - 이동은 시장 기간에 퍼진다: 대형 FA(OVR 85+)는 초반~중반, 마지막 주에 남은 선수·빈자리 정리
//  - 실제 선수(로스터 이름)는 확정된 이동만 소식으로 낸다. 루머는 내 선수와 가상 선수에게만
//  - 소식은 records.transfers[연도] 에 저장 (지난 시즌 기록실)
import { CONFIG } from '../config.js';
import { clamp, avg, POS, POS_KO, dateAdd, dateDiff } from '../core/util.js';
import { ovr } from '../stats.js';
import { marketValue } from './players.js';
import { addNews } from './state.js';
import { signPlayer, releasePlayer, newRookie, teamStrength, posStarterOvr, archiveRetired } from './career.js';
import { generateTransferPosts } from './community.js';
import { ROSTER_NICKS } from '../../data/rosters.js';

const MK = () => CONFIG.market;
const REAL = new Set(ROSTER_NICKS);
export const isRealNick = nick => REAL.has(nick);

// ---------- 접근 ----------
export const marketOf = state => state.market || null;
export const transfersOf = (state, year = state.year) => (state.records.transfers && state.records.transfers[year]) || [];
export const transferYears = state => Object.keys(state.records.transfers || {}).map(Number).sort((a, b) => b - a);
export const marketActive = state => !!state.market && state.market.year === state.year && !state.market.closed;
const teamName = (state, id) => (id && state.teams[id] ? state.teams[id].name : 'FA');
const teamCode = (state, id) => (id && state.teams[id] ? state.teams[id].code : 'FA');

// ---------- 등급 표기 (내 계약만 정확한 금액) ----------
export function salaryGrade(state, salary) {
  const br = state.market ? state.market.salaryBreaks : null;
  const G = MK().salaryGrades;
  if (!br) return G[0][0];
  let g = G[0][0];
  G.forEach(([name], i) => { if (i && salary >= br[i - 1]) g = name; });
  return g;
}
export function feeGrade(o) {
  let g = MK().feeGrades[0][0];
  for (const [name, from] of MK().feeGrades) if (o >= from) g = name;
  return g;
}

// ======================================================================
// 소식 만들기
// ======================================================================
const SIGN_TYPES = ['fa', 'trade', 'overseas', 'return'];
function lineOf(state, ev) {
  const nm = `${ev.nick}(${POS_KO[ev.pos]})`;
  const f = teamName(state, ev.from), t = teamName(state, ev.to);
  const pay = ev.mine && ev.salary ? `연봉 ${fmtSalary(ev.salary)}` : ev.grade;
  const yrs = ev.years ? `${ev.years}년, ` : '';
  switch (ev.type) {
    case 'resign': return `${t} ${nm} 재계약 (${yrs}${pay})`;
    case 'fa': return `${nm} ${f} → ${t} 영입 (${yrs}${pay})`;
    case 'trade': return `${nm} ${f} → ${t} 이적 (${ev.fee}${ev.mine && ev.salary ? `, 연봉 ${fmtSalary(ev.salary)}` : ''}, ${yrs.replace(/, $/, '')})`;
    case 'overseas': return `${nm} 해외 진출 ${f} → ${t} (${yrs}${pay})`;
    case 'return': return `${nm} LCK 복귀 ${f} → ${t} (${yrs}${pay})`;
    case 'promote': return `${t} ${nm} 1군 콜업`;
    case 'demote': return `${f} ${nm} 2군 이동`;
    case 'retire': return `${nm} 현역 은퇴${ev.from ? ` (${f})` : ''}`;
    case 'rookie': return `${t}, 신인 ${nm} 영입 (2군)`;
    case 'release': return `${f}, ${nm} 방출`;
    case 'fa_enter': return `${f} ${nm} FA 선언`;
    case 'rumor': return `${t}, ${nm} 영입 관심… 이적설`;
    default: return `${nm}`;
  }
}
const fmtSalary = w => (w >= 1e8 ? `${(w / 1e8).toFixed(w % 1e8 ? 1 : 0)}억 원` : `${Math.round(w / 1e4).toLocaleString()}만 원`);
export const eventLine = lineOf;
export const TYPE_KO = { resign: '재계약', fa: 'FA 이적', trade: '이적료 이적', overseas: '해외 진출', return: 'LCK 복귀', promote: '1군 콜업', demote: '2군 강등', retire: '은퇴', rookie: '신인 영입', release: '방출', fa_enter: 'FA 선언', rumor: '루머' };

// 이벤트 기록 + 뉴스 + 매니저·커뮤니티 연결. 반환: 이벤트
// 같은 날 같은 선수가 두 번 움직이지 않게: 오늘 소식이 난 선수 목록
function touch(M, state, pid) { if (M.touchedDate !== state.date) { M.touchedDate = state.date; M.touched = []; } if (!M.touched.includes(pid)) M.touched.push(pid); }
const touched = (M, state, pid) => M.touchedDate === state.date && M.touched.includes(pid);

function emit(state, rng, ev) {
  const M = state.market, us = state.user, up = state.players[us.pid];
  if (ev.type !== 'rumor') touch(M, state, ev.pid);
  ev.id = ++M.seq; ev.date = state.date;
  ev.real = isRealNick(ev.nick);
  ev.mine = ev.pid === us.pid;
  ev.myTeam = !!up.teamId && (ev.from === up.teamId || ev.to === up.teamId);
  const lck = [ev.from, ev.to].some(id => id && state.teams[id] && state.teams[id].region === 'LCK');
  ev.lck = lck || ev.fromRegion === 'LCK' || ev.toRegion === 'LCK';
  ev.big = ev.type !== 'rumor' && ((ev.ovr >= MK().bigOvr && ['fa', 'trade', 'overseas', 'return', 'retire'].includes(ev.type)) || (ev.grade === '역대급 계약' && SIGN_TYPES.includes(ev.type)));
  // 내 포지션 경쟁자 영입
  ev.rival = !ev.mine && ev.to && ev.to === up.teamId && ev.pos === up.pos && ['fa', 'trade', 'overseas', 'return', 'rookie', 'promote'].includes(ev.type);
  const list = (state.records.transfers = state.records.transfers || {});
  const arr = list[state.year] = list[state.year] || [];
  arr.push(ev);
  if (arr.length > MK().eventsKeep) arr.splice(0, arr.length - MK().eventsKeep);
  // 뉴스: LCK 관련·대형·내 소식은 항상, 그 밖에는 OVR 기준 이상만
  const notable = ev.mine || ev.myTeam || ev.big || ev.type === 'rumor' || (lck && ev.ovr >= MK().news.minOvr) || (ev.type === 'retire' && lck && ev.ovr >= 76) || (['trade', 'overseas', 'return'].includes(ev.type) && lck);
  if (notable) {
    const tag = ev.type === 'rumor' ? '[루머]' : ev.big ? '[속보]' : '[이적]';
    addNews(state, `${tag} ${lineOf(state, ev)}`, 'transfer', { ev: ev.id, mine: ev.mine || ev.myTeam, big: ev.big, tag });
  }
  // 매니저: 우리 팀 소식(내 이동 제외)
  if (ev.myTeam && !ev.mine && ev.type !== 'rumor') { us.mgrTransfers = (us.mgrTransfers || []).concat([ev.id]).slice(-12); }
  if (ev.mine || ev.myTeam) { M.cards = (M.cards || []).concat([ev.id]).slice(-8); }
  // 커뮤니티: 대형 이적·우리 팀 이동
  if (ev.type !== 'rumor' && (ev.big || (ev.myTeam && SIGN_TYPES.includes(ev.type)))) { try { generateTransferPosts(state, rng, ev); } catch (e) { console.error(e); } }
  return ev;
}
const base = (p, extra = {}) => ({ pid: p.id, nick: p.nick, pos: p.pos, ovr: Math.round(ovr(p)), age: p.age, ...extra });

// ======================================================================
// 시작: 계획 (재계약·FA 선언·은퇴 날짜를 시장 기간에 퍼뜨림)
// ======================================================================
export function startMarket(state, rng) {
  const S = state.season;
  const start = state.date, end = S.faEnd > start ? S.faEnd : dateAdd(start, 30);
  const days = Math.max(10, dateDiff(start, end) + 1);
  // 연봉 등급 경계 (그 시점 1군 연봉 분포)
  const sal = Object.values(state.players).filter(p => p.squad === 'main' && p.contract && !p.isUser).map(p => p.contract.salary).sort((a, b) => a - b);
  const G = MK().salaryGrades;
  const breaks = G.slice(1).map(([, q]) => sal[Math.min(sal.length - 1, Math.floor(sal.length * q))] || 0);
  const snapshot = {};
  for (const t of Object.values(state.teams)) snapshot[t.id] = { strength: Math.round(teamStrength(state, t.id) * 10) / 10, main: Object.keys(t.squadOf).filter(id => t.squadOf[id] === 'main' && state.players[id]) };
  const M = state.market = { year: state.year, start, end, days, seq: 0, queue: [], salaryBreaks: breaks, snapshot, trades: 0, doneDays: [], closed: false, cards: [], rumored: [] };
  const F = CONFIG.fa, R = MK().renew;
  const day = (a, b) => Math.min(days - 1, Math.max(0, Math.round(rng.float(a, b) * (days - 1))));
  for (const p of Object.values(state.players)) {
    if (p.isUser || !p.teamId || p.squad === 'retired') continue;
    const a = p.age + 1;   // 새 시즌 나이
    // 은퇴 (agePlayers 와 같은 식. 시장이 열린 해에는 agePlayers 가 따로 굴리지 않는다)
    if (a >= F.retireAge[0]) {
      const pr = F.retireBase + (a - F.retireAge[0]) * F.retirePerYear + (ovr(p) < 66 ? 0.25 : 0) + (a >= F.retireAge[1] ? 0.5 : 0);
      if (rng.chance(pr)) { M.queue.push({ day: day(0.05, 0.9), kind: 'retire', pid: p.id }); continue; }
    }
    if (!p.contract || p.contract.endSeason > state.year) continue;
    const o = ovr(p);
    const renew = clamp(R.base + (o - 75) * R.perOvr - (a >= R.oldAge ? R.oldPenalty : 0), R.min, R.max);
    if (rng.chance(renew)) M.queue.push({ day: day(R.renew ? 0.05 : 0, MK().renewSpread[1]), kind: 'resign', pid: p.id });
    else {
      const big = o >= MK().bigOvr;
      M.queue.push({ day: big ? rng.int(0, Math.min(2, days - 1)) : day(0, MK().faEnterSpread), kind: 'fa_enter', pid: p.id });
    }
  }
  M.queue.sort((x, y) => x.day - y.day);
  state.user.tickerSeen = state.user.tickerSeen || 0;
  return M;
}

// ======================================================================
// 팀 로스터 도구
// ======================================================================
const mainOf = (state, team, pos) => team.depth[pos].map(id => state.players[id]).filter(p => p && team.squadOf[p.id] === 'main');
const academyOf = (state, team, pos) => team.depth[pos].map(id => state.players[id]).filter(p => p && team.squadOf[p.id] === 'academy');
const userMainAt = (state, team, pos) => { const u = state.players[state.user.pid]; return u.teamId === team.id && u.pos === pos && team.squadOf[u.id] === 'main'; };
// 포지션이 비었는가 (내 선수가 주전이면 비지 않은 것)
const vacant = (state, team, pos) => !mainOf(state, team, pos).length;
function detach(team, p) {
  for (const pos of POS) team.depth[pos] = team.depth[pos].filter(id => id !== p.id);
  delete team.squadOf[p.id];
}
function attach(team, p, squad) {
  if (!team.depth[p.pos].includes(p.id)) team.depth[p.pos].push(p.id);
  team.squadOf[p.id] = squad; p.teamId = team.id; p.squad = squad; p.region = team.region;
}
const contractFor = (state, rng, p, years) => { p.contract = { salary: Math.round(marketValue(p) * rng.float(0.92, 1.25) / 1e6) * 1e6, endSeason: state.year + years, buyout: 0, starter: p.squad === 'main' }; };

// 주전 교체 시 기존 주전: 어린 LCK 선수는 2군으로, 아니면 방출
function replaceOld(state, rng, team, pos, keepId) {
  const old = mainOf(state, team, pos).filter(p => p.id !== keepId && !p.isUser).sort((a, b) => ovr(b) - ovr(a))[0];
  if (old && touched(state.market, state, old.id)) return;   // 오늘 이미 움직인 주전은 그대로 둔다 (2군·방출은 이후 정리에서)
  if (!old) return;
  if (team.region === 'LCK' && old.age <= 22) {
    team.squadOf[old.id] = 'academy'; old.squad = 'academy';
    emit(state, rng, { type: 'demote', ...base(old), from: team.id, to: team.id, fromSq: 'main', toSq: 'academy' });
  } else {
    const was = base(old);
    releasePlayer(state, team, old.id);
    emit(state, rng, { type: 'release', ...was, from: team.id, to: null });
  }
}

// 영입할 팀 고르기 (FA 선수 p)
function pickBuyer(state, rng, p, { cleanup = false } = {}) {
  const o = ovr(p), M = MK();
  let best = null, bs = -1;
  for (const team of Object.values(state.teams)) {
    const cur = mainOf(state, team, p.pos);
    const user = userMainAt(state, team, p.pos);
    let need;
    if (!cur.length && !user) need = 100;
    else if (user || !cur.length) continue;
    else {
      if (cleanup) continue;
      const st = Math.max(...cur.map(ovr));
      if (o < st + M.upgradeMargin) continue;
      if ((team._ups || 0) >= (team.region === 'LCK' ? MK().upgradesLck : 1)) continue;
      need = (o - st) * 5;
    }
    // 리그를 넘는 이동은 정상급만 (LCK→해외는 OVR 82+, 해외→LCK 복귀는 76+) 그리고 드물게
    if (p.region !== team.region && (team.region === 'LCK' ? o < 76 || rng.chance(0.4) : o < 82 || rng.chance(0.75))) continue;
    const sameRegion = p.region === team.region;
    const score = need + team.prestige * 0.3 + (sameRegion ? M.langRegionBonus.same : M.langRegionBonus.other) + rng.float(0, 15) + (team.region === 'LCK' ? 3 : 0);
    if (score > bs) { bs = score; best = team; }
  }
  return best;
}

function signFA(state, rng, p, team, { years = null } = {}) {
  const from = p.teamId || null, fromRegion = p.region;
  const pos = p.pos;
  const upgrade = mainOf(state, team, pos).some(x => !x.isUser);
  const ups = (team._ups || 0) + (upgrade ? 1 : 0); team._ups = ups;
  state.faPool = state.faPool.filter(id => id !== p.id);
  attach(team, p, 'main');
  contractFor(state, rng, p, years || rng.int(1, 3));
  if (upgrade) replaceOld(state, rng, team, pos, p.id);
  const type = fromRegion === 'LCK' && team.region !== 'LCK' ? 'overseas' : fromRegion !== 'LCK' && team.region === 'LCK' ? 'return' : 'fa';
  const fromTeam = p.lastTeam || null; p.lastTeam = null;
  const type2 = type === 'fa' && fromTeam === team.id ? 'resign' : type;
  return emit(state, rng, { type: type2, ...base(p), from: fromTeam, to: team.id, fromRegion, toRegion: team.region, years: p.contract.endSeason - state.year, grade: salaryGrade(state, p.contract.salary), toSq: 'main' });
}

// ======================================================================
// 하루 진행
// ======================================================================
// 반환: 오늘 새로 생긴 이벤트 목록. 시장 마지막 날(faEnd)에는 마감(정리 + closed)
export function marketDay(state, rng) {
  const M = state.market;
  if (!M || M.year !== state.year || M.closed || M.doneDays.includes(state.date)) return [];
  M.doneDays.push(state.date);
  const before = M.seq;
  const d = dateDiff(M.start, state.date), N = M.days, t = N > 1 ? clamp(d / (N - 1), 0, 1) : 1;
  const last = state.date >= M.end;
  const lastWeek = d >= N - 7;
  const H = MK().hazard;
  for (const team of Object.values(state.teams)) team._ups = team._ups || 0;
  // 1) 계획된 일정 (재계약·FA 선언·은퇴)
  const due = M.queue.filter(q => q.day <= d);
  M.queue = M.queue.filter(q => q.day > d);
  for (const q of due) runQueued(state, rng, q);
  // 2) FA 영입: 대형 FA 먼저
  let signs = 0;
  const pool = state.faPool.map(id => state.players[id]).filter(p => p && !p.isUser && p.squad !== 'retired').sort((a, b) => ovr(b) - ovr(a));
  for (const p of pool) {
    if (signs >= MK().maxSignPerDay && !last) break;
    if (touched(M, state, p.id)) continue;
    const big = ovr(p) >= MK().bigOvr;
    const hz = last ? 1 : lastWeek ? H.lastWeek : big ? (t < H.bigUntil ? H.big[0] : H.big[1]) : H.normal[0] + H.normal[1] * t;
    if (!rng.chance(hz)) continue;
    const team = pickBuyer(state, rng, p, { cleanup: last || (lastWeek && !big && rng.chance(0.4)) });
    if (!team) continue;
    signFA(state, rng, p, team); signs++;
  }
  // 3) 이적료 이적
  const T = MK().trade;
  if (t >= T.from && t <= T.to && M.trades < T.max && rng.chance(T.perDay)) tryTrade(state, rng);
  // 4) 방출(로스터 정리), 루머
  if (rng.chance(MK().release.perDay) && !last) tryRelease(state, rng);
  maybeRumor(state, rng);
  // 5) 마지막 주: 빈자리 정리(콜업·신인), 마지막 날 마감
  if (lastWeek) cleanupRosters(state, rng, last ? 1 : 0.35);
  if (last) { finalize(state, rng); M.closed = true; }
  return transfersOf(state).filter(e => e.id > before);
}

function runQueued(state, rng, q) {
  const p = state.players[q.pid];
  if (!p || p.isUser || p.squad === 'retired') return;
  if (touched(state.market, state, p.id)) { state.market.queue.push({ ...q, day: q.day + 1 }); return; }   // 오늘 이미 움직인 선수는 내일로
  const team = p.teamId ? state.teams[p.teamId] : null;
  if (q.kind === 'resign') {
    if (!team || !p.contract || p.contract.endSeason > state.year) return;
    contractFor(state, rng, p, rng.int(1, 2));
    emit(state, rng, { type: 'resign', ...base(p), from: team.id, to: team.id, years: p.contract.endSeason - state.year, grade: salaryGrade(state, p.contract.salary) });
  } else if (q.kind === 'fa_enter') {
    if (!team) return;
    const was = base(p);
    p.lastTeam = team.id;
    releasePlayer(state, team, p.id);
    emit(state, rng, { type: 'fa_enter', ...was, from: team.id, to: null });
  } else if (q.kind === 'retire') {
    const was = base(p), from = p.teamId || null;
    if (team) releasePlayer(state, team, p.id);
    state.faPool = state.faPool.filter(id => id !== p.id);
    archiveRetired(state, p);
    p.squad = 'retired'; p.teamId = null; delete state.players[p.id];
    emit(state, rng, { type: 'retire', ...was, from, to: null });
  }
}

function tryTrade(state, rng) {
  const M = state.market, T = MK().trade;
  const teams = Object.values(state.teams).filter(t => t.region === 'LCK' || rng.chance(0.4));
  rng.shuffle(teams);
  for (const buyer of teams) {
    const weak = POS.map(pos => [pos, mainOf(state, buyer, pos).filter(p => !p.isUser)]).filter(([pos, list]) => list.length && !userMainAt(state, buyer, pos)).map(([pos, list]) => [pos, Math.max(...list.map(ovr))]).sort((a, b) => a[1] - b[1])[0];
    if (!weak || buyer._ups >= (buyer.region === 'LCK' ? MK().upgradesLck : 1)) continue;
    const [pos, cur] = weak;
    // 파는 팀: 같은 포지션 주전이 더 강하고, 그 팀에 대체자가 있음
    const cands = [];
    for (const seller of Object.values(state.teams)) {
      if (seller.id === buyer.id) continue;
      for (const p of mainOf(state, seller, pos)) {
        if (p.isUser || !p.contract || p.contract.endSeason <= state.year || touched(M, state, p.id)) continue;
        if (ovr(p) < cur + T.margin) continue;
        const backup = Math.max(0, ...academyOf(state, seller, pos).map(ovr), ...mainOf(state, seller, pos).filter(x => x.id !== p.id).map(ovr));
        if (backup < ovr(p) - 9) continue;
        cands.push({ p, seller });
      }
    }
    if (!cands.length) continue;
    const { p, seller } = rng.pick(cands);
    const was = base(p), fromTeam = seller.id;
    detach(seller, p);
    attach(buyer, p, 'main');
    contractFor(state, rng, p, rng.int(2, 3));
    buyer._ups++;
    const type = seller.region === 'LCK' && buyer.region !== 'LCK' ? 'overseas' : seller.region !== 'LCK' && buyer.region === 'LCK' ? 'return' : 'trade';
    emit(state, rng, { type, ...was, from: fromTeam, to: buyer.id, fromRegion: seller.region, toRegion: buyer.region, fee: feeGrade(was.ovr), years: p.contract.endSeason - state.year, grade: salaryGrade(state, p.contract.salary), toSq: 'main' });
    replaceOld(state, rng, buyer, pos, p.id);
    // 판 팀의 빈자리: 2군 콜업
    if (vacant(state, seller, pos) && seller.region === 'LCK') promoteBest(state, rng, seller, pos);
    M.trades++;
    return;
  }
}

function tryRelease(state, rng) {
  // 로스터 정리: 2군에서 너무 약한 선수 방출 (교체 신인이 들어옴)
  const lck = Object.values(state.teams).filter(t => t.region === 'LCK');
  const team = rng.pick(lck), pos = rng.pick(POS);
  const ac = academyOf(state, team, pos).filter(p => !p.isUser && !p.monster).sort((a, b) => ovr(a) - ovr(b));
  if (ac.length && ovr(ac[0]) < CONFIG.academy.mean - 6 && ac[0].age >= 20) {
    const was = base(ac[0]);
    releasePlayer(state, team, ac[0].id);
    emit(state, rng, { type: 'release', ...was, from: team.id, to: null });
  }
}

function maybeRumor(state, rng) {
  const M = state.market, R = MK().rumor, us = state.user, up = state.players[us.pid];
  if (!rng.chance(R.perDay)) return;
  // 가상 선수(실제 로스터가 아닌)만, 또는 내 선수
  const pool = state.faPool.map(id => state.players[id]).filter(p => p && !isRealNick(p.nick) && ovr(p) >= R.minOvr && !M.rumored.includes(p.id));
  if (!pool.length) return;
  const p = rng.pick(pool);
  const team = pickBuyer(state, rng, p);
  if (!team) return;
  M.rumored.push(p.id);
  emit(state, rng, { type: 'rumor', ...base(p), from: null, to: team.id });
}
// 내 FA 제안 루머 (startFA 에서 호출)
export function userRumors(state, rng, offers) {
  const M = state.market, up = state.players[state.user.pid];
  if (!M) return;
  for (const o of offers.filter(x => x.status === 'open').slice(0, 3)) emit(state, rng, { type: 'rumor', ...base(up), from: up.teamId, to: o.teamId });
}

// 2군 최고 선수를 1군으로 (콜업)
function promoteBest(state, rng, team, pos) {
  const ac = academyOf(state, team, pos).filter(p => !p.isUser && !touched(state.market, state, p.id)).sort((a, b) => ovr(b) - ovr(a))[0];
  if (!ac) return null;
  team.squadOf[ac.id] = 'main'; ac.squad = 'main';
  emit(state, rng, { type: 'promote', ...base(ac), from: team.id, to: team.id, fromSq: 'academy', toSq: 'main' });
  return ac;
}

// 빈자리 정리: 콜업 → FA 영입 → 신인. 마지막 주에 몰아서 (비율 share 만큼의 팀·포지션)
function cleanupRosters(state, rng, share) {
  const target = CONFIG.tierOvr;
  for (const team of Object.values(state.teams)) {
    for (const pos of POS) {
      if (share < 1 && !rng.chance(share)) continue;
      if (vacant(state, team, pos) && !userMainAt(state, team, pos)) {
        const lck = team.region === 'LCK';
        const fa = state.faPool.map(id => state.players[id]).filter(p => p && p.pos === pos && !p.isUser && p.region === team.region).sort((a, b) => ovr(b) - ovr(a))[0];
        const ac = academyOf(state, team, pos).filter(p => !p.isUser).sort((a, b) => ovr(b) - ovr(a))[0];
        const tgt = target[team.tier] || 75;
        if (fa && ovr(fa) >= tgt - 6 && (!ac || ovr(fa) > ovr(ac) + 2)) signFA(state, rng, fa, team);
        else if (ac && lck) promoteBest(state, rng, team, pos);
        else if (fa && !lck) signFA(state, rng, fa, team);
        else {
          const r = newRookie(state, rng, team, pos, 'main'); r.fresh = true;
          emit(state, rng, { type: 'rookie', ...base(r), from: null, to: team.id, toSq: 'main', years: r.contract.endSeason - state.year, grade: salaryGrade(state, r.contract.salary) });
        }
      }
      if (team.region === 'LCK' && !academyOf(state, team, pos).length && (share >= 1 || rng.chance(share))) {
        const r = newRookie(state, rng, team, pos, 'academy'); r.fresh = true;
        emit(state, rng, { type: 'rookie', ...base(r), from: null, to: team.id, toSq: 'academy', years: r.contract.endSeason - state.year, grade: salaryGrade(state, r.contract.salary) });
      }
    }
  }
}

// 마감: 2군이 주전보다 확연히 강하면 승격, 남은 FA 일부 은퇴
function finalize(state, rng) {
  for (const team of Object.values(state.teams)) {
    if (team.region !== 'LCK') continue;
    for (const pos of POS) {
      const M = state.market;
      const main = mainOf(state, team, pos).filter(p => !p.isUser && !touched(M, state, p.id)).sort((a, b) => ovr(b) - ovr(a))[0];
      const ac = academyOf(state, team, pos).filter(p => !p.isUser && !touched(M, state, p.id)).sort((a, b) => ovr(b) - ovr(a))[0];
      if (main && ac && ovr(ac) >= ovr(main) + 2 && ac.age <= 21 && !userMainAt(state, team, pos)) {
        team.squadOf[ac.id] = 'main'; ac.squad = 'main'; team.squadOf[main.id] = 'academy'; main.squad = 'academy';
        emit(state, rng, { type: 'promote', ...base(ac), from: team.id, to: team.id, fromSq: 'academy', toSq: 'main' });
        emit(state, rng, { type: 'demote', ...base(main), from: team.id, to: team.id, fromSq: 'main', toSq: 'academy' });
      }
    }
  }
  for (const id of state.faPool.slice()) {
    const p = state.players[id];
    if (!p || p.isUser || touched(state.market, state, p.id)) continue;
    if (p.age >= 22 && rng.chance(0.3)) {
      const was = base(p);
      state.faPool = state.faPool.filter(x => x !== id);
      archiveRetired(state, p); p.squad = 'retired'; delete state.players[id];
      emit(state, rng, { type: 'retire', ...was, from: null, to: null });
    }
  }
  state.faPool = state.faPool.filter(id => state.players[id]);
  addNews(state, `📋 ${state.year} 이적시장 마감 — 다음 시즌 로스터가 확정됐습니다. (이적시장 화면에서 총정리를 볼 수 있습니다)`, 'transfer', { tag: '[이적]' });
}

// ======================================================================
// 내 이동 (acceptOffer 에서)
// ======================================================================
export function logUserMove(state, rng, o, fromTeamId, buyout = false) {
  if (!state.market || state.market.year !== state.year) return null;
  const up = state.players[state.user.pid], to = o.teamId;
  const fromRegion = fromTeamId && state.teams[fromTeamId] ? state.teams[fromTeamId].region : 'LCK', toRegion = state.teams[to].region;
  const type = to === fromTeamId ? 'resign' : buyout ? 'trade' : fromRegion === 'LCK' && toRegion !== 'LCK' ? 'overseas' : fromRegion !== 'LCK' && toRegion === 'LCK' ? 'return' : 'fa';
  const ev = emit(state, rng, { type, ...base(up), from: fromTeamId || null, to, fromRegion, toRegion, years: o.years, grade: salaryGrade(state, o.salary), salary: o.salary, fee: buyout ? '바이아웃' : undefined, toSq: o.squad });
  return ev;
}

// ======================================================================
// 현황판·총정리용 집계
// ======================================================================
// 팀별 IN / OUT (같은 시장의 이동 소식으로)
export function teamMoves(state, year = state.year) {
  const out = {};
  for (const t of Object.values(state.teams)) out[t.id] = { in: [], out: [], resign: [], other: [] };
  for (const e of transfersOf(state, year)) {
    if (e.type === 'rumor') continue;
    const to = out[e.to], from = out[e.from];
    if (['fa', 'trade', 'overseas', 'return', 'rookie'].includes(e.type)) { if (to) to.in.push(e); if (from && e.from !== e.to) from.out.push(e); }
    else if (['fa_enter', 'release', 'retire'].includes(e.type)) { if (from) from.out.push(e); }
    else if (e.type === 'resign') { if (to) to.resign.push(e); }
    else if (to) to.other.push(e);
  }
  return out;
}
// 다음 시즌 1군 로스터(포지션별 주전) + 바뀐 선수 표시 + 예상 전력 변화
export function rosterSummary(state) {
  const M = state.market, moves = teamMoves(state);
  const res = [];
  for (const t of Object.values(state.teams)) {
    const lineup = POS.map(pos => {
      const p = mainOf(state, t, pos).sort((a, b) => ovr(b) - ovr(a))[0] || null;
      const inEv = p ? transfersOf(state).find(e => e.pid === p.id && ['fa', 'trade', 'overseas', 'return', 'rookie', 'promote'].includes(e.type) && e.to === t.id) : null;
      const resigned = p ? transfersOf(state).some(e => e.pid === p.id && e.type === 'resign') : false;
      return { pos, p, changed: !!inEv, ev: inEv || null, resigned };
    });
    const now = Math.round(teamStrength(state, t.id) * 10) / 10;
    const before = M && M.snapshot[t.id] ? M.snapshot[t.id].strength : now;
    res.push({ team: t, lineup, strength: now, before, delta: Math.round((now - before) * 10) / 10, in: moves[t.id].in.length, out: moves[t.id].out.length, lck: t.region === 'LCK' });
  }
  return res;
}
// 아직 FA인 주요 선수
export function openFAs(state, n = 15) {
  return state.faPool.map(id => state.players[id]).filter(p => p && !p.isUser && p.squad !== 'retired').sort((a, b) => ovr(b) - ovr(a)).slice(0, n);
}
// 허브 띠 배너용: 최근 속보 중 아직 안 보여 준 것
export function tickerEvents(state) {
  const M = state.market;
  if (!M) return [];
  const seen = state.user.tickerSeen || 0;
  return transfersOf(state).filter(e => e.big && e.id > seen && dateDiff(e.date, state.date) <= MK().tickerKeep);
}
export function markTickerSeen(state, evs) { if (evs.length) state.user.tickerSeen = Math.max(state.user.tickerSeen || 0, ...evs.map(e => e.id)); }
// 내 소식 카드(아직 안 본 것)
export function takeCards(state) {
  const M = state.market;
  if (!M || !M.cards || !M.cards.length) return [];
  const list = transfersOf(state).filter(e => M.cards.includes(e.id));
  M.cards = [];
  return list;
}
export function eventById(state, id, year = state.year) { return transfersOf(state, year).find(e => e.id === id) || null; }
