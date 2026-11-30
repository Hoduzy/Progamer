// 이적시장 검사 (node tools/validate-market.mjs [시장 수=3] [--show])
//  월즈가 끝난 직후부터 12월 말까지 이적시장을 날짜별로 돌려서 (리그 경기는 생략, 계약·로스터는 새 월드 그대로)
//   - 이동 건수: 시즌당 LCK 관련 이동(FA 이적·이적료 이적·해외 진출·복귀) 15~30건
//   - 날짜 분포: 한 날에 몰리지 않음, 대형 FA는 초반~중반, 마지막 주에 빈자리 정리
//   - 팀별 IN/OUT: 시작 로스터 + 소식 = 마감 로스터 (소식으로 재현)
//   - 같은 선수가 같은 날 두 번 이동하는 오류 0, 한 선수가 두 팀에 있는 오류 0
//   - 루머는 내 선수·가상 선수만 (실제 로스터 선수 0)
import { newWorld, createUserPlayer, signUserToTeam } from '../js/engine/state.js';
import { createSeason } from '../js/engine/season.js';
import { seasonTick, newSeason } from '../js/engine/career.js';
import { transfersOf, isRealNick } from '../js/engine/market.js';
import { dateAdd, dateDiff, POS, avg } from '../js/core/util.js';
import { ovr } from '../js/stats.js';
import { CONFIG } from '../js/config.js';

const args = process.argv.slice(2);
const N = Number(args.find(a => /^\d+$/.test(a)) || 3);
const bad = [];
const ok = (c, m) => { if (!c) bad.push(m); };
const MOVE = ['fa', 'trade', 'overseas', 'return'];
const DAYMOVE = ['fa', 'trade', 'overseas', 'return', 'fa_enter', 'release', 'retire', 'demote', 'promote', 'rookie'];
const rows = [];

for (let s = 0; s < N; s++) {
  const { state, rng } = newWorld('mkt-' + (s + 1));
  createUserPlayer(state, rng, { nick: 'U', pos: POS[s % 5], age: 20, style: '캐리형', mains: [] });
  signUserToTeam(state, rng, 'DRX', 'academy', { salary: 3e7, endSeason: state.year + 3, buyout: 1e8, starter: false });
  createSeason(state, rng);
  const S = state.season;
  for (const id of S.order) S.comps[id].done = true;
  state.date = `${state.year}-11-02`; S.phase = 'season';
  const marketEvs = [];
  for (let i = 0; i < 80 && state.date <= `${state.year}-12-31`; i++) {
    const evs = seasonTick(state, rng);
    for (const e of evs) if (e.type === 'marketEvents') marketEvs.push(...e.events);
    state.date = dateAdd(state.date, 1);
  }
  const M = state.market, list = transfersOf(state);
  ok(M && M.closed, `[시장 ${s + 1}] 시장이 마감되지 않음`);
  // 1) 이동 건수
  const lckMoves = list.filter(e => MOVE.includes(e.type) && e.lck).length;
  ok(lckMoves >= 15 && lckMoves <= 30, `[시장 ${s + 1}] LCK 이동 ${lckMoves}건 (목표 15~30)`);
  // 2) 날짜 분포
  const days = M.days, byDay = {};
  for (const e of list) byDay[e.date] = (byDay[e.date] || 0) + 1;
  const maxDay = Math.max(...Object.values(byDay)), distinct = Object.keys(byDay).length;
  const weeks = new Set(list.map(e => Math.floor(dateDiff(M.start, e.date) / 7)));
  ok(maxDay <= list.length * 0.3, `[시장 ${s + 1}] 한 날(${maxDay}건)에 몰림 (전체 ${list.length}건)`);
  ok(weeks.size >= Math.floor(days / 7) - 1, `[시장 ${s + 1}] 주 ${weeks.size}/${Math.ceil(days / 7)}개에만 소식이 있음`);
  const big = list.filter(e => ['fa', 'overseas', 'return'].includes(e.type) && e.ovr >= CONFIG.market.bigOvr);
  const bigPos = big.map(e => dateDiff(M.start, e.date) / (days - 1));
  if (big.length) ok(avg(bigPos) <= 0.6, `[시장 ${s + 1}] 대형 FA(${big.length}명) 계약 평균 위치 ${avg(bigPos).toFixed(2)} (초반~중반이어야 함)`);
  const lastWeek = list.filter(e => dateDiff(M.start, e.date) >= days - 7);
  const cleanup = lastWeek.filter(e => ['promote', 'rookie'].includes(e.type)).length;
  const allCleanup = list.filter(e => ['promote', 'rookie'].includes(e.type)).length;
  ok(allCleanup === 0 || cleanup / allCleanup >= 0.6, `[시장 ${s + 1}] 콜업·신인 영입 중 마지막 주 비율 ${(cleanup / Math.max(1, allCleanup) * 100).toFixed(0)}% (정리는 마지막 주에)`);
  // 3) 팀별 IN/OUT = 로스터
  const set = {};
  for (const t of Object.values(state.teams)) set[t.id] = new Set(M.snapshot[t.id].main);
  for (const e of list.slice().sort((a, b) => a.id - b.id)) {
    if (e.type === 'rumor') continue;
    const F = e.from && set[e.from], T = e.to && set[e.to];
    if (['fa_enter', 'release', 'retire', 'demote'].includes(e.type)) { if (F) F.delete(e.pid); }
    else if (e.type === 'resign') { if (T && e.toSq === 'main') T.add(e.pid); }
    else if (e.type === 'promote') { if (T) T.add(e.pid); }
    else if (['fa', 'overseas', 'return', 'trade'].includes(e.type)) { if (F && e.type === 'trade') F.delete(e.pid); else if (F && e.from !== e.to) F.delete(e.pid); if (T && e.toSq === 'main') T.add(e.pid); }
    else if (e.type === 'rookie') { if (T && e.toSq === 'main') T.add(e.pid); }
  }
  let mismatch = 0;
  for (const t of Object.values(state.teams)) {
    const actual = new Set(Object.keys(t.squadOf).filter(id => t.squadOf[id] === 'main' && state.players[id]));
    const exp = set[t.id];
    const a = [...actual].filter(x => !exp.has(x)), b = [...exp].filter(x => !actual.has(x) && state.players[x] && state.players[x].teamId === t.id);
    // 소식에 없는 이동(사용자 팀 제외)
    if (a.length || b.length) { mismatch++; if (mismatch <= 3) bad.push(`[시장 ${s + 1}] ${t.code}: 소식과 로스터가 다름 (로스터에만 ${a.map(x => state.players[x].nick).join(',') || '-'} / 소식에만 ${b.map(x => state.players[x].nick).join(',') || '-'})`); }
  }
  // 4) 같은 날 두 번 이동, 한 선수가 두 팀
  const seen = {};
  for (const e of list) {
    if (!DAYMOVE.includes(e.type)) continue;
    const k = e.date + ':' + e.pid;
    ok(!seen[k], `[시장 ${s + 1}] ${e.nick}가 ${e.date}에 두 번 이동 (${seen[k]} + ${e.type})`);
    seen[k] = e.type;
  }
  const where = {};
  for (const t of Object.values(state.teams)) for (const pos of POS) for (const id of t.depth[pos]) { ok(state.players[id], `[시장 ${s + 1}] ${t.code} 로스터에 없는 선수 ${id}`); ok(!where[id], `[시장 ${s + 1}] ${id}가 두 팀(${where[id]}, ${t.code})에 있음`); where[id] = t.code; }
  for (const id of state.faPool) ok(state.players[id] && state.players[id].squad !== 'retired', `[시장 ${s + 1}] FA 풀에 없는/은퇴한 선수 ${id}`);
  // 5) 루머·실제 선수
  ok(list.filter(e => e.type === 'rumor' && isRealNick(e.nick) && !e.mine).length === 0, `[시장 ${s + 1}] 실제 선수 루머가 있음`);
  const newsRumor = state.news.filter(n => n.kind === 'transfer' && /\[루머\]/.test(n.text));
  ok(newsRumor.every(n => { const e = list.find(x => x.id === n.ev); return e && (!isRealNick(e.nick) || e.mine); }), `[시장 ${s + 1}] 루머 뉴스가 실제 선수를 다룸`);
  // 6) 속보: 대형만
  ok(list.filter(e => e.big).every(e => e.ovr >= CONFIG.market.bigOvr || e.grade === '역대급 계약'), `[시장 ${s + 1}] 대형 기준을 넘지 않은 속보`);
  // 새 시즌으로 넘어가도 오류 없음
  try { newSeason(state, rng); } catch (e) { bad.push(`[시장 ${s + 1}] newSeason 오류: ${e.message}`); }
  const byType = {};
  for (const e of list) byType[e.type] = (byType[e.type] || 0) + 1;
  rows.push({ s: s + 1, total: list.length, lckMoves, byType, days, distinct, maxDay, big: big.length, bigPos: big.length ? avg(bigPos) : null, lastWeek: lastWeek.length, left: state.faPool.length, mismatch });
}

console.log(`이적시장 ${N}회`);
console.log('회  소식  LCK이동  날짜수/기간  최다일  대형FA(위치)  마지막주  남은FA  소식≠로스터 팀');
for (const r of rows) console.log(String(r.s).padEnd(3), String(r.total).padEnd(5), String(r.lckMoves).padEnd(7), `${r.distinct}/${r.days}`.padEnd(11), String(r.maxDay).padEnd(6), `${r.big}명 (${r.bigPos == null ? '-' : r.bigPos.toFixed(2)})`.padEnd(12), String(r.lastWeek).padEnd(8), String(r.left).padEnd(6), r.mismatch);
for (const r of rows) console.log(`  시장 ${r.s}: ${Object.entries(r.byType).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
if (bad.length) { console.log(`\n위반 ${bad.length}건`); bad.slice(0, 40).forEach(b => console.log(' - ' + b)); process.exit(1); }
console.log('\n위반 0건 · 결과: 통과 ✓');
