// 커리어 곡선 시뮬레이션 (node tools/sim-career.mjs --curve [횟수=200] 로 호출)
//  내 선수 한 명만 18세부터 은퇴할 때까지 하루 단위로 진행한다 (리그 전체는 돌리지 않음).
//   - 일상 활동·피로·폼·성장은 실제 게임 함수(runDayActivity, nightRecovery, growStat …) 그대로
//   - 경기: 주 1번(연 40시리즈 × 평균 2.4세트). 평점은 종합·폼으로 만든 근사값, 성장·숙련도·피로는 실제 함수
//   - 팀 성적(우승)은 리그를 돌리지 않으므로 통계 모델(CONFIG.longterm.sim)로 근사
//  출력: 나이별 평균 OVR, 정점 나이, 28세 이후 하락, 은퇴 고민 나이, 능력치별 곡선, 상한 도달률, 업적 달성 분포, 그랜드슬램 달성률
//  옵션: --legacy (예전 성장 공식으로), --years N, --json 파일 (결과 저장), --verbose
import { newWorld, createUserPlayer, signUserToTeam } from '../js/engine/state.js';
import { runDayActivity, markMatchDay, nightRecovery, computeCondition } from '../js/engine/daily.js';
import { growStat, growMastery, topChamps } from '../js/engine/players.js';
import * as AG from '../js/engine/aging.js';
import { ovr } from '../js/stats.js';
import { CONFIG } from '../js/config.js';
import { STAT_KEYS, STAT_KO, POS, weekday, dateAdd, avg, clamp } from '../js/core/util.js';
import { champsForPos, CHAMPIONS } from '../data/champions.js';
import { writeFileSync } from 'node:fs';
import { checkAchievements, buildFacts } from '../js/engine/achievements.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { hofScore } from '../js/engine/records.js';
import { RNG } from '../js/core/rng.js';

const args = process.argv.slice(2);
const N = Number(args.find(a => /^\d+$/.test(a)) || 200);
const flag = f => (args.includes(f) ? args[args.indexOf(f) + 1] : null);
const LEGACY = args.includes('--legacy');
const MAXAGE = 38;
if (LEGACY) CONFIG.growth.legacy = true;
const STYLES = ['라인전 괴물', '한타 장인', '운영형', '캐리형', '헌신형'];

function weeklyTrain(me) {
  // 보통 플레이: OVR 비중 × 아직 남은 폭이 큰 능력치를 훈련
  const w = CONFIG.ovrWeights[me.pos];
  return STAT_KEYS.map(k => ({ k, v: w[k] * Math.max(0, me.hidden.potential + 3 - me.stats[k]) })).sort((a, b) => b.v - a.v)[0].k;
}

function career(seed) {
  const { state, rng } = newWorld('curve-' + seed);
  const pos = POS[seed % 5];
  const mains = champsForPos(pos).filter(id => CHAMPIONS[id].pos[0] === pos).slice(0, 3);
  createUserPlayer(state, rng, { nick: 'Sim', pos, age: 18, style: STYLES[seed % 5], mains });
  signUserToTeam(state, rng, 'DRX', 'academy', { salary: 3e7, endSeason: state.year, buyout: 1e8, starter: false });
  const u = state.user, me = state.players[u.pid];
  const byAge = {}, statByAge = {}, capAt = {};
  let retireAge = null, peakOvr = 0, peakAge = 0;
  const record = () => {
    byAge[me.age] = ovr(me);
    statByAge[me.age] = { ...me.stats };
    if (ovr(me) > peakOvr) { peakOvr = ovr(me); peakAge = me.age; }
    capAt[me.age] = STAT_KEYS.filter(k => me.stats[k] >= me.hidden.potential - 2).length / STAT_KEYS.length;
  };
  record();
  const sim = { games: 0, titles: {}, trophies: [], ratings: [], seasonRatings: [], pentas: 0, kills: 0, assists: 0, pogs: 0, titleYears: [] };
  let trainStat = 'laning';
  const lead = [];
  for (let yr = 0; yr < MAXAGE - 18; yr++) {
    const y0 = state.year;
    state.year = y0 + 0;
    let yearRatings = [];
    const start = state.date;
    // 한 해 = 365일. 날짜는 월~일 요일 계산에만 쓴다
    for (let d = 0; d < 365; d++) {
      const wd = weekday(state.date);
      if (d % 7 === 0) { trainStat = weeklyTrain(me); u.routine[1] = { a: 'train', stat: trainStat }; u.routine[3] = { a: 'train', stat: weeklyTrain(me) }; }
      const inSeason = d >= 14 && d < 14 + 40 * 7;
      const matchDay = inSeason && wd === 3;
      if (matchDay && !u.injury) {
        markMatchDay(state);
        // 경기: 2~3세트 (성장·숙련도·피로)
        const sets = rng.chance(0.4) ? 3 : 2;
        const cond = computeCondition(state);
        const f = AG.formOf ? AG.formOf(me) : (me.form || 0);
        const rating = clamp(6.3 + (ovr(me) - 76) * 0.05 + f * 0.06 + (cond - 75) * 0.01 + rng.normal(0, 0.9), 3, 10);
        for (let s = 0; s < sets; s++) {
          growStat(me, rng.pick(['laning', 'teamfight', 'mechanics', 'decision']), CONFIG.growth.baseGain.match);
          growMastery(me, topChamps(me, 1)[0], CONFIG.growth.masteryGain.match);
          if (AG.onMatchPlayed) AG.onMatchPlayed(state, me, { rating, win: rating > 6.3, big: false });
        }
        u.recentRatings = u.recentRatings.concat([rating]).slice(-10);
        u.totalGames += sets; yearRatings.push(rating);
        me.form = clamp((me.form || 0) + (rating - 6.5) * 0.5, -10, 10);
        u.fatigue = Math.min(100, u.fatigue + CONFIG.daily.fatigue.match * 0.8);
        sim.games += sets;
        const per = rating >= 8 ? 4 : rating >= 6.5 ? 3 : 2;
        sim.kills += Math.round(per * sets * (pos === 'SUP' ? 0.4 : 1)); sim.assists += Math.round((pos === 'SUP' ? 9 : 5) * sets);
      } else {
        const act = u.routine[wd] || { a: 'rest' };
        const a = { ...act };
        if (a.a === 'practice' && !a.champ) a.champ = topChamps(me, 1)[0];
        if (a.a === 'bond') a.a = 'rest';
        runDayActivity(state, rng, a);
      }
      nightRecovery(state, rng);
      state.date = dateAdd(state.date, 1);
    }
    sim.seasonRatings.push({ age: me.age, r: yearRatings.length ? avg(yearRatings) : 0, games: yearRatings.length * 2.4 });
    yearModel(state, me, rng, sim, yearRatings, yr);
    // 연말: 나이 한 살, 노화
    if (LEGACY) legacyAge(me, rng);
    else AG.ageUserYear(state, me, rng, { seasonIndex: yr });
    me.age++;
    state.year = y0 + 1;
    record();
    if (AG.leadershipOf) lead.push(AG.leadershipOf(state));
    // 은퇴 고민: 정점에서 10 이상 떨어졌거나 종합이 LCK 주전 평균(tierOvr.B) 아래로 내려온 첫 해 (29세 이후)
    if (retireAge === null && me.age >= 29 && (ovr(me) < peakOvr - 10 || ovr(me) < CONFIG.tierOvr.B)) retireAge = me.age;
    if (retireAge !== null && me.age >= retireAge + 1) break;
  }
  let facts = buildFacts(state, { withRanks: false });
  const hof = hofScore(state, { peakOvr: facts.peakOvr, years: facts.years });
  u.hofGrade = hof.grade; checkAchievements(state, { quiet: true });   // 은퇴 때 등급 업적
  return { pos, byAge, statByAge, capAt, retireAge, peakOvr, peakAge, pot: me.hidden.potential, sim, lead, ach: Object.keys(u.ach), grandSlam: facts.grandSlams.length, titlesTotal: facts.total, hof: hof.grade, hofScore: hof.score, retiredAt: me.age };
}
// 연말 통계 모델 (리그를 돌리지 않으므로 근사): 팀 전력(종합 → 티어)·그 해 흐름(공통 잡음)으로 대회별 우승, 평점으로 수상
const Lz = () => CONFIG.longterm.sim;
function yearModel(state, me, rng, sim, ratings, yr) {
  const L = Lz(), u = state.user;
  if (yr >= 1) me.squad = 'main';
  const o = ovr(me), r = ratings.length ? avg(ratings) : 0;
  const tier = L.teamTierByOvr.find(([min]) => o >= min)[1];
  const z = rng.normal(0, L.yearSd);
  const base = clamp(L.tierBase[tier] * Math.exp(L.ovrSlope * (o - 85) + z), 0, 0.9);
  const won = {};
  const sq = x => Math.sqrt(clamp(x / 0.3, 0.05, 3));
  if (me.squad === 'main' && o >= 70) {
    won.lckCup = rng.chance(base * L.comps.lckCup);
    won.lckpo = rng.chance(base * L.comps.lckpo);
    won.fs = won.lckCup && rng.chance(clamp(L.comps.fsGivenCup * sq(base), 0, 0.9));
    const qM = rng.chance(clamp(0.25 + base * 2, 0, 0.95)), qW = rng.chance(clamp(0.2 + base * 2.2, 0, 0.95)) || won.lckpo;
    won.msi = qM && rng.chance(clamp(L.comps.msiGivenQual * sq(base), 0, 0.9));
    won.worlds = (qW || won.lckpo) && rng.chance(clamp(L.comps.worldsGivenQual * sq(base), 0, 0.9));
  }
  const names = { lckCup: 'LCK컵', lckpo: 'LCK 플레이오프', fs: 'First Stand', msi: 'MSI', worlds: '월즈' };
  const year = state.year;
  const trophies = [], awards = [];
  for (const [c, w] of Object.entries(won)) if (w) { u.trophies.push({ year, comp: c, name: names[c], team: 'DRX', played: true, region: 'LCK', tier: 'B', joinTier: null, age: me.age, pos: me.pos }); trophies.push(names[c]); }
  // 수상 (평점·종합·우승 기반)
  const a = (name, pr) => { if (rng.chance(clamp(pr, 0, 0.95))) { u.awards.push({ year, name }); awards.push(name); } };
  const strong = me.squad === 'main' && ratings.length >= 20;
  if (strong) {
    a('정규시즌 MVP', (r - 7.0) * 0.35 + (won.lckpo ? 0.1 : 0));
    a('All-LCK 1st 팀 (' + me.pos + ')', (r - 6.7) * 0.7);
    if (won.worlds) a('월즈 결승 MVP', 0.35); if (won.msi) a('MSI 결승 MVP', 0.3); if (won.lckpo) a('LCK 플레이오프 결승 MVP', 0.3);
    if (yr === 1 || yr === 2) a('신인왕', (r - 6.5) * 0.3);
  }
  const g = Math.round(ratings.length * 2.4), pogs = Math.round(g * 0.06 * Math.max(0, (r - 6.2) * 2));
  me.career = me.career || { g: 0, k: 0, a: 0, pog: 0, titles: 0 };
  me.career.g += g; me.career.pog += pogs; me.career.k += Math.round(g * (sim.kills / Math.max(1, sim.games))); me.career.a += Math.round(g * (sim.assists / Math.max(1, sim.games)));
  sim.kills = 0; sim.assists = 0; sim.games = 0;
  state.records.seasons.push({ year, team: 'DRX', squad: me.squad, games: g, wins: Math.round(g * (0.45 + base * 0.6)), k: 0, d: 0, a: 0, rating: ratings.length ? +r.toFixed(2) : null, pogs, ovr: Math.round(o), trophies, awards });
  sim.titleYears.push({ age: me.age, trophies });
  for (const t of trophies) sim.titles[t] = (sim.titles[t] || 0) + 1;
  // 펜타킬: 종합이 높을수록 가끔
  if (rng.chance(Math.max(0, (o - 80) * 0.01))) u.pentas = (u.pentas || 0) + 1;
  checkAchievements(state, { quiet: true });
}
function legacyAge(p, rng) {
  const G = CONFIG.growth;
  const age = p.age + 1;
  if (age >= G.declineStartAge) {
    const d = G.declinePerYear[Math.min(G.declinePerYear.length - 1, age - G.declineStartAge)] || 4;
    for (const k of ['mechanics', 'stamina', 'laning']) p.stats[k] = clamp(Math.round(p.stats[k] - d * rng.float(0.6, 1.3)), 30, 99);
  }
}

const rows = [];
const t0 = Date.now();
for (let i = 0; i < N; i++) rows.push(career(i));
const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-');
console.log(`커리어 ${N}회 (${LEGACY ? '예전 성장 공식' : '새 성장 공식'}) · ${((Date.now() - t0) / 1000).toFixed(0)}초`);
console.log('\n나이별 평균 OVR (살아남은 커리어 기준, ● = 정점)');
const ages = []; for (let a = 18; a <= MAXAGE; a++) ages.push(a);
const meanOvr = ages.map(a => avg(rows.filter(r => r.byAge[a] != null).map(r => r.byAge[a])));
const n_at = ages.map(a => rows.filter(r => r.byAge[a] != null).length);
const best = Math.max(...meanOvr.filter(Number.isFinite));
for (let i = 0; i < ages.length; i++) {
  if (!Number.isFinite(meanOvr[i])) continue;
  console.log(`${ages[i]}세 ${fmt(meanOvr[i])}`.padEnd(14), '█'.repeat(Math.max(0, Math.round((meanOvr[i] - 50) / 1.2))), meanOvr[i] === best ? '●' : '', `(${n_at[i]}명)`);
}
const peakAges = rows.map(r => r.peakAge);
console.log(`\n개인 정점 나이 평균 ${fmt(avg(peakAges))} · 분포 ${[20, 22, 24, 26, 28, 30].map((a, i, arr) => `${a}-${arr[i + 1] ? arr[i + 1] - 1 : '+'}세 ${Math.round(peakAges.filter(x => x >= a && (!arr[i + 1] || x < arr[i + 1])).length / N * 100)}%`).join(' · ')}`);
const full = rows.filter(r => r.byAge[28] != null && r.byAge[34] != null);
const pk = avg(rows.map(r => r.peakOvr));
console.log(`평균 정점 OVR ${fmt(pk)} · 28세 ${fmt(avg(rows.map(r => r.byAge[28]).filter(Number.isFinite)))} (정점 대비 ${fmt(avg(rows.map(r => r.byAge[28] - r.peakOvr).filter(Number.isFinite)))}) · 31세 ${fmt(avg(rows.map(r => r.byAge[31]).filter(Number.isFinite)))} · 34세 ${fmt(avg(rows.map(r => r.byAge[34]).filter(Number.isFinite)))}`);
const ret = rows.map(r => r.retireAge).filter(x => x != null);
console.log(`은퇴 고민 나이(정점 -10 또는 LCK 주전 평균 77 미만) 평균 ${fmt(avg(ret))}세 · ${ret.length}/${N}명 도달 · 분포 ${[29, 31, 33, 35].map((a, i, arr) => `${a}-${arr[i + 1] ? arr[i + 1] - 1 : '+'}세 ${Math.round(ret.filter(x => x >= a && (!arr[i + 1] || x < arr[i + 1])).length / Math.max(1, ret.length) * 100)}%`).join(' · ')}`);
console.log('\n능력치별 평균 곡선 (24세 대비 증감)');
const showAges = [20, 22, 24, 26, 28, 30, 32, 34];
console.log('능력치'.padEnd(8) + showAges.map(a => String(a).padStart(6)).join(''));
for (const k of STAT_KEYS) {
  const at = a => avg(rows.filter(r => r.statByAge[a]).map(r => r.statByAge[a][k]));
  const b = at(24);
  console.log(STAT_KO[k].padEnd(7) + showAges.map(a => { const v = at(a); return Number.isFinite(v) ? ((v - b >= 0 ? '+' : '') + (v - b).toFixed(1)).padStart(6) : '     -'; }).join('') + `   (24세 ${fmt(b)})`);
}
console.log('\n상한(잠재력 -2) 안에 든 능력치 비율');
console.log(showAges.map(a => `${a}세 ${fmt(avg(rows.filter(r => r.capAt[a] != null).map(r => r.capAt[a])) * 100, 0)}%`).join(' · '));
console.log(`잠재력 평균 ${fmt(avg(rows.map(r => r.pot)))}`);
const a24 = rows.filter(r => r.byAge[24] != null);
console.log(`24세에 평균 정점의 ${fmt(avg(a24.map(r => r.byAge[24] / r.peakOvr)) * 100, 1)}%, 25세 이후 더 오른 OVR 평균 ${fmt(avg(a24.map(r => r.peakOvr - r.byAge[24])))}`);
// ---------- 업적·우승 분포 ----------
console.log('\n우승·업적 분포 (팀 성적은 통계 모델 — CONFIG.longterm.sim)');
const gs = rows.filter(r => r.grandSlam > 0).length;
console.log(`그랜드슬램 달성 ${gs}/${N} = ${fmt(gs / N * 100, 1)}%  (목표 5~15%) · Worlds 우승 경험 ${fmt(rows.filter(r => (r.sim.titles['월즈'] || 0) > 0).length / N * 100, 0)}% · LCK 우승 경험 ${fmt(rows.filter(r => (r.sim.titles['LCK 플레이오프'] || 0) > 0).length / N * 100, 0)}% · 우승 평균 ${fmt(avg(rows.map(r => r.titlesTotal)))}회`);
console.log(`평균 은퇴 나이 ${fmt(avg(rows.map(r => r.retiredAt)))}세 · 업적 평균 ${fmt(avg(rows.map(r => r.ach.length)))} / ${ACHIEVEMENTS.length}개 · 명예의 전당 등급 ${['브론즈', '실버', '골드', '플래티넘', '다이아', '레전드'].map(g => `${g} ${Math.round(rows.filter(r => r.hof === g).length / N * 100)}%`).join(' · ')}`);
const rate = id => rows.filter(r => r.ach.includes(id)).length / N;
const byCat = {};
for (const a of ACHIEVEMENTS) (byCat[a.cat] = byCat[a.cat] || []).push([a, rate(a.id)]);
for (const [cat, list] of Object.entries(byCat)) console.log(`  ${cat}: ` + list.map(([a, r]) => `${a.name} ${Math.round(r * 100)}%`).join(' · '));
const never = ACHIEVEMENTS.filter(a => rate(a.id) === 0).map(a => a.name);
console.log(`한 번도 안 나온 업적 ${never.length}개${never.length ? ': ' + never.join(', ') : ''} (멘토링·라이벌·전향·해외 등은 이 시뮬에서 다루지 않음)`);
const out = args.indexOf('--json') >= 0 ? args[args.indexOf('--json') + 1] : null;
if (out) writeFileSync(out, JSON.stringify({ N, legacy: LEGACY, meanOvr, ages, ret: avg(ret), rows: rows.map(r => ({ byAge: r.byAge, peakAge: r.peakAge, peakOvr: r.peakOvr, retireAge: r.retireAge, pot: r.pot, sim: r.sim, lead: r.lead })) }));
export { rows };
