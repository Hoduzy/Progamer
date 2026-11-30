// 장기 성장·장기 목표·베테랑 콘텐츠 검사 (node tools/validate-longterm.mjs)
//  에이징 커브 규칙, 상한 감소, 폼·숙련도 하락, 업적 60개 이상, 통산 순위·명예의 전당, 옛 세이브 변환(첫 시즌 하락 절반),
//  멘토링·괴물 신인·포지션 전향·리더십
import { CONFIG } from '../js/config.js';
import { newWorld, createUserPlayer, signUserToTeam, serialize, deserialize, needsLongtermMigration } from '../js/engine/state.js';
import * as AG from '../js/engine/aging.js';
import { ACHIEVEMENTS, CATEGORIES } from '../data/achievements.js';
import { buildFacts, checkAchievements } from '../js/engine/achievements.js';
import { leaderboard, myRank, hofScore, hofGrade, BOARD_CATS } from '../js/engine/records.js';
import { mentorCandidates, mentorSession, spawnMonsterRookies, convertPosition, canMentor } from '../js/engine/veteran.js';
import { ovr } from '../js/stats.js';
import { RNG } from '../js/core/rng.js';
import { STAT_KEYS, avg } from '../js/core/util.js';
import { champsForPos, CHAMPIONS } from '../data/champions.js';

const bad = [];
const ok = (cond, msg) => { if (!cond) bad.push(msg); };
const A = CONFIG.aging;

// ---------- 1. 에이징 커브 규칙 ----------
const g = AG.growthFactor, d = AG.declineMean;
for (const k of ['mechanics', 'stamina']) {
  ok(g(k, 22) >= 0.85 && g(k, 24) >= 0.85, `${k}: 20~24세에 가장 잘 올라야 함`);
  ok(g(k, 26) < g(k, 24) * 0.5, `${k}: 26세부터 성장 급감`);
  ok(d(k, 25) === 0 && d(k, 26) >= 1.5 && d(k, 26) <= 2.5, `${k}: 26세부터 매년 -1~-3 (평균 2)`);
  ok(d(k, 29) >= 2.5 && d(k, 29) <= 3.5 && d(k, 31) >= 2.5, `${k}: 29세 이후 -2~-4 (평균 3)`);
}
ok(d('laning', 26) === 0 && d('laning', 27) > 0 && d('laning', 27) <= 2, '라인전: 27세부터 완만한 하락');
ok(g('laning', 22) >= 0.95 && g('laning', 25) >= 0.5 && g('laning', 28) < 0.2, '라인전: 22~25세 정점');
ok(d('teamfight', 27) === 0 && d('teamfight', 28) > 0, '한타: 28세부터 하락');
ok(g('teamfight', 23) >= 0.95, '한타: 23~26세 정점');
for (const k of ['decision', 'vision']) {
  ok(g(k, 27) > 0.3 && g(k, 28) > 0.2, `${k}: 28세까지 계속 오름`);
  ok(d(k, 30) === 0 && d(k, 31) > 0, `${k}: 31세 이후에야 하락`);
}
ok(d('mental', 30) === 0 && d('mental', 36) <= 0.5, '멘탈: 나이로는 거의 안 떨어짐');
// 상한 근처 성장 감소
ok(AG.ceilingFactor(11) === 1 && AG.ceilingFactor(10) === 0.5 && AG.ceilingFactor(5) === 0.25 && AG.ceilingFactor(2) === 0.1, '상한 근처 훈련 효과: -10 이내 50%, -5 이내 25%, -2 이내 10%');
// 하락 폭 범위 (실제 값)
{
  const rng = new RNG(7), vals = { 27: [], 30: [] };
  for (let i = 0; i < 400; i++) for (const a of [27, 30]) {
    const p = { stats: { mechanics: 80, stamina: 80, laning: 80, teamfight: 80, decision: 80, vision: 80, mental: 80, pool: 80 } };
    AG.declineYear(p, rng, a, 1); vals[a].push(80 - p.stats.mechanics);
  }
  ok(Math.min(...vals[27]) >= 1 && Math.max(...vals[27]) <= 3, `26~28세 피지컬 하락 -1~-3 범위 (실제 ${Math.min(...vals[27])}~${Math.max(...vals[27])})`);
  ok(Math.min(...vals[30]) >= 2 && Math.max(...vals[30]) <= 4, `29세 이후 피지컬 하락 -2~-4 범위 (실제 ${Math.min(...vals[30])}~${Math.max(...vals[30])})`);
}
// 기존 세이브: 첫 시즌 하락 절반
{
  const sum = (half) => { const rng = new RNG(11); let t = 0; for (let i = 0; i < 600; i++) { const p = { stats: Object.fromEntries(STAT_KEYS.map(k => [k, 85])) }; AG.declineYear(p, rng, 30, half); t += STAT_KEYS.reduce((s, k) => s + 85 - p.stats[k], 0); } return t; };
  const full = sum(1), half = sum(A.legacyHalf);
  ok(Math.abs(half / full - A.legacyHalf) < 0.08, `첫 시즌 하락 폭 절반 (실제 ${(half / full).toFixed(2)})`);
}

// ---------- 2. 월드·내 선수 ----------
const { state, rng } = newWorld('lt-1');
const mains = champsForPos('MID').filter(id => CHAMPIONS[id].pos[0] === 'MID').slice(0, 3);
createUserPlayer(state, rng, { nick: 'LT', pos: 'MID', age: 27, style: '캐리형', mains });
signUserToTeam(state, rng, 'DRX', 'main', { salary: 1e8, endSeason: state.year + 1, buyout: 1e8, starter: true });
const me = state.players[state.user.pid], us = state.user;
// 폼: 범위·방향
{
  us.recentRatings = [8, 8, 8, 8, 8]; us.recentActs = ['train', 'scrim', 'train', 'solo', 'replay', 'train', 'scrim']; us.fatigue = 20;
  const hi = AG.formTarget(state);
  us.recentRatings = [4, 4, 4, 4, 4]; us.recentActs = ['rest', 'rest', 'rest', 'rest', 'rest', 'rest', 'rest']; us.fatigue = 95;
  const lo = AG.formTarget(state);
  ok(hi > 3 && lo < -3 && hi <= CONFIG.form.range && lo >= -CONFIG.form.range, `폼 목표: 좋은 평점·성실·낮은 피로 ${hi.toFixed(1)} / 나쁜 평점·게으름·높은 피로 ${lo.toFixed(1)}`);
  me.form = 0; for (let i = 0; i < 60; i++) AG.updateUserForm(state, rng);
  ok(me.form < -2 && me.form >= -10, `폼이 나쁜 생활에서 떨어짐 (${me.form.toFixed(1)})`);
  us.fatigue = 20; us.recentRatings = []; us.recentActs = [];
}
// 숙련도 하락: 30일마다 -2, 최저 50
{
  const p = { champs: { Ahri: 70, Lux: 51, Zed: 40 }, champIdle: {} };
  for (let i = 0; i < 29; i++) AG.idleTick(p);
  ok(p.champs.Ahri === 70, '29일까지는 안 떨어짐');
  AG.idleTick(p);
  ok(p.champs.Ahri === 68 && p.champs.Lux === 50 && p.champs.Zed === 40, `30일째 -2, 최저 50, 50 아래는 유지 (${p.champs.Ahri}/${p.champs.Lux}/${p.champs.Zed})`);
  AG.touchChamp(p, 'Ahri'); for (let i = 0; i < 29; i++) AG.idleTick(p);
  ok(p.champs.Ahri === 68, '쓰면 타이머가 0으로');
}
// 리더십
{
  const before = AG.leadershipOf(state);
  us.trophies.push({ year: state.year, comp: 'lckpo', played: true }); us.totalGames = 400; us.mentorSessions = 10;
  ok(AG.leadershipOf(state) > before + 8, `리더십: 우승·출전·멘토링으로 오름 (${before} → ${AG.leadershipOf(state)})`);
  const lb = AG.leadershipBonus(state);
  ok(lb.mental > 0 && lb.chem > 0, '리더십 보너스: 팀원 멘탈·케미');
  us.trophies.length = 0; us.totalGames = 0; us.mentorSessions = 0;
}
// 멘토링
{
  ok(canMentor(state), '26세 이상 + 같은 팀 2군 신인이 있으면 멘토링 가능');
  const c = mentorCandidates(state)[0];
  const before = STAT_KEYS.reduce((s, k) => s + c.stats[k], 0) + Object.values(c.statFrac || {}).reduce((s, v) => s + v, 0);
  for (let i = 0; i < 20; i++) mentorSession(state, rng, c.id, 3, 1);
  const after = STAT_KEYS.reduce((s, k) => s + c.stats[k], 0) + Object.values(c.statFrac || {}).reduce((s, v) => s + v, 0);
  ok(after > before && us.mentee && us.mentee.sessions === 20 && us.mentorSessions === 20, `멘토링: 후배 능력치 +${(after - before).toFixed(1)}, 20회 기록`);
  const young = { ...me, age: 24 };
  ok(young.age < CONFIG.longterm.mentor.minAge, '25세 이하는 멘토링 활동 없음 (설정값 확인)');
}
// 괴물 신인·라이벌
{
  const before = Object.keys(state.players).length;
  let rivals = 0, total = 0, sGrade = 0;
  for (let i = 0; i < 30; i++) {
    const out = spawnMonsterRookies(state, rng);
    total += out.length; rivals += out.filter(o => o.rival).length;
    sGrade += out.filter(o => o.p.hidden.potential >= CONFIG.stars.potGrade.S[0]).length;
  }
  ok(total >= 30 && total <= 60, `시즌마다 1~2명 (30시즌 ${total}명)`);
  ok(sGrade === total, `모두 잠재력 S급 (${sGrade}/${total})`);
  ok(rivals > 0 && us.rivalRookie && state.players[us.rivalRookie.pid].pos === me.pos, `같은 포지션 신인이 라이벌로 지정됨 (라이벌 ${rivals}명)`);
  ok(Object.keys(state.players).length === before + total, '신인이 선수 목록에 들어감');
}
// 포지션 전향
{
  const stats0 = { ...me.stats }, from = me.pos;
  const r = convertPosition(state, rng, 'SUP');
  const kept = CONFIG.longterm.posChange.keep.every(k => me.stats[k] === stats0[k]);
  const lost = ['laning', 'mechanics'].every(k => me.stats[k] === Math.max(30, stats0[k] - CONFIG.longterm.posChange.lose));
  const team = state.teams[me.teamId];
  ok(r && me.pos === 'SUP' && kept && lost, `전향: 일부 능력치 유지(${CONFIG.longterm.posChange.keep.join('·')}), 나머지 -${CONFIG.longterm.posChange.lose}`);
  ok(team.depth.SUP.includes(me.id) && !team.depth[from].includes(me.id), '전향: 팀 로스터 포지션 이동');
  ok(Object.keys(me.champs).every(c => CHAMPIONS[c] && CHAMPIONS[c].pos.includes('SUP')), '전향: 새 포지션 챔피언 숙련도를 처음부터');
  ok(us.posChange && us.posChange.to === 'SUP', '전향 기록');
}

// ---------- 3. 업적 ----------
ok(ACHIEVEMENTS.length >= 60, `업적 60개 이상 (${ACHIEVEMENTS.length}개)`);
ok(new Set(ACHIEVEMENTS.map(a => a.id)).size === ACHIEVEMENTS.length, '업적 id 겹침');
for (const a of ACHIEVEMENTS) {
  ok(CATEGORIES.includes(a.cat) && ['bronze', 'silver', 'gold', 'platinum'].includes(a.tier) && a.name && a.desc && typeof a.test === 'function', `업적 정의 이상: ${a.id}`);
}
{
  const facts = buildFacts(state);
  for (const a of ACHIEVEMENTS) { try { a.test(facts); if (a.progress) a.progress(facts); } catch (e) { bad.push(`업적 조건 계산 오류 ${a.id}: ${e.message}`); } }
  // 그랜드슬램·월즈 연속·펜타킬·통산 1000킬 등 대표 조건 확인
  const mk = (...comps) => comps.map(c => ({ year: 2030, comp: c, name: c, played: true, region: 'LCK', age: 30 }));
  us.trophies.push(...mk('lckCup', 'lckpo', 'fs', 'msi', 'worlds'), { year: 2031, comp: 'worlds', played: true, age: 31 }, { year: 2032, comp: 'worlds', played: true, age: 32 });
  me.career.k = 995; me.season.k = 10; us.pentas = 1;
  const fresh = checkAchievements(state, { quiet: true }).map(a => a.id);
  for (const id of ['grandSlam', 'worldsStreak3', 'kills1000', 'penta1', 'worlds3', 'vetWorlds', 'doubleCrown']) ok(fresh.includes(id), `대표 업적 달성 확인: ${id}`);
  us.trophies.length = 0; me.career.k = 0; me.season.k = 0; us.pentas = 0; us.ach = {};
  // 부분 우승 5개 중 4개는 그랜드슬램이 아님
  us.trophies.push(...mk('lckCup', 'lckpo', 'fs', 'msi'));
  ok(buildFacts(state).grandSlams.length === 0, '그랜드슬램은 다섯 대회를 모두 우승해야 함');
  us.trophies.length = 0;
}

// ---------- 4. 통산 순위·명예의 전당 ----------
{
  for (const cat of Object.keys(BOARD_CATS)) { const rows = leaderboard(state, cat); ok(rows.length > (cat === 'titles' ? 5 : 100) && rows.filter(r => r.me).length === 1 && rows.every((r, i) => !i || rows[i - 1].value >= r.value), `통산 ${cat} 순위표 정렬·내 선수 1명`); }
  me.career.k = 999999; ok(myRank(leaderboard(state, 'kills')) === 1, '내 킬이 가장 많으면 1위');
  me.career.k = 0;
  const grades = CONFIG.longterm.hof.grades;
  ok(grades.every((x, i) => !i || x[1] > grades[i - 1][1]) && grades.length === 6 && hofGrade(0) === '브론즈' && hofGrade(99999) === '레전드', '명예의 전당 등급 6단계(브론즈~레전드)');
  us.trophies.push({ year: 2030, comp: 'worlds', played: true });
  const h = hofScore(state, { peakOvr: 90, years: 10 });
  ok(h.score > hofScore({ ...state, user: { ...us, trophies: [] } }, { peakOvr: 90, years: 10 }).score && h.parts.some(p => p.label === '우승'), '명예의 전당 점수: 우승이 오르면 점수 상승');
  us.trophies.length = 0;
}
// 통산 기록 합계 보존: 시즌 기록 → career 로 누적(옛 세이브 변환)
{
  const { state: s2 } = newWorld('lt-2'); createUserPlayer(s2, new RNG(3), { nick: 'Old', pos: 'MID', age: 24, style: '캐리형', mains });
  signUserToTeam(s2, new RNG(3), 'DRX', 'academy', { salary: 3e7, endSeason: 2027, buyout: 1e8, starter: false });
  const m2 = s2.players[s2.user.pid];
  s2.records.seasons.push({ year: 2026, games: 80, wins: 50, k: 300, d: 100, a: 400, pogs: 5, squad: 'main' }, { year: 2027, games: 70, wins: 40, k: 250, d: 90, a: 300, pogs: 3, squad: 'main' });
  const json = JSON.parse(serialize(s2, new RNG(3)));
  delete json.user.agingVersion; delete json.user.ach; delete json.records.retired;
  for (const p of Object.values(json.players)) delete p.career;
  ok(needsLongtermMigration(json), '옛 세이브는 변환 필요');
  const { state: s3 } = deserialize(json);
  const m3 = s3.players[s3.user.pid];
  ok(s3.user.agingHalf === true && s3.user.agingVersion === 1 && s3.user.ach && Array.isArray(s3.records.retired), '옛 세이브: 에이징 첫 시즌 절반 표시·필드 추가');
  ok(m3.career.g === 150 && m3.career.k === 550 && m3.career.a === 700 && m3.career.pog === 8, `내 통산 기록은 시즌 기록 합계 (${JSON.stringify(m3.career)})`);
  ok(Object.values(s3.players).filter(p => !p.isUser).every(p => p.career && p.career.g >= 0), 'AI 선수 통산 기록 추정');
  ok(!needsLongtermMigration(s3), '변환 뒤에는 다시 변환하지 않음');
}

// ---------- 결과 ----------
const ap = ACHIEVEMENTS.reduce((a, x) => (a[x.tier] = (a[x.tier] || 0) + 1, a), {});
console.log(`업적 ${ACHIEVEMENTS.length}개 (${Object.entries(ap).map(([k, v]) => `${k} ${v}`).join(' · ')}) · 범주 ${CATEGORIES.join('·')}`);
console.log(`에이징: 정점 나이·하락 규칙·상한 감소·폼·숙련도 하락·리더십·멘토링·라이벌·전향·옛 세이브 변환 점검`);
if (bad.length) { console.log(`\n위반 ${bad.length}건`); bad.forEach(b => console.log(' - ' + b)); process.exit(1); }
console.log('\n위반 0건 · 결과: 통과 ✓');
