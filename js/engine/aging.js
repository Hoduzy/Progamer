// 에이징 커브·상한 근처 성장 감소·폼·메타 적응·리더십 (docs/LONGTERM.md)
// 계산은 이 파일 하나로만: 훈련(growStat)·AI 연간 성장·연말 노화·폼·숙련도 하락·리더십이 모두 여기 함수를 쓴다.
import { CONFIG } from '../config.js';
import { clamp, STAT_KEYS, avg } from '../core/util.js';
import { ovr } from '../stats.js';

const A = () => CONFIG.aging;

// [[나이, 값], …] 선형 보간 (범위 밖은 양 끝 값)
export function interp(knots, age) {
  if (age <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++) {
    if (age <= knots[i][0]) {
      const [a0, v0] = knots[i - 1], [a1, v1] = knots[i];
      return v0 + (v1 - v0) * (age - a0) / (a1 - a0);
    }
  }
  return knots[knots.length - 1][1];
}
// 능력치별 성장 배율 (나이)
export const growthFactor = (key, age) => interp(A().growth[key], age);
// 능력치별 해마다 자연 하락 평균 (나이)
export const declineMean = (key, age) => interp(A().decline[key], age);
// 상한 근처 훈련 효과 배율: 남은 폭(상한 - 현재)
export function ceilingFactor(gap) {
  for (const [g, f] of A().ceiling) if (gap <= g) return f;
  return 1;
}
export const capOf = p => p.hidden.potential + A().capSlack;

// 소수 하락을 확률적으로 반올림
const stochRound = (x, rng) => { const f = Math.floor(x); return f + (rng.chance(x - f) ? 1 : 0); };

// 연말 노화: 모든 선수 공통 하락. age = 새로 먹은 나이. half: 하락 폭 배율(기존 세이브 첫 시즌)
export function declineYear(p, rng, age, half = 1) {
  const R = A().declineRange, lost = {};
  for (const k of STAT_KEYS) {
    const m = declineMean(k, age);
    if (m <= 0) continue;
    const d = stochRound(m * rng.float(R[0], R[1]) * half, rng);
    if (d > 0) { p.stats[k] = clamp(p.stats[k] - d, 30, 99); lost[k] = d; }
  }
  return lost;
}

// 내 선수: 나이 한 살 (성장은 훈련·경기로, 하락만 여기서). p.age 는 호출하는 쪽이 올린다 — 새 나이 = p.age + 1
export function ageUserYear(state, p, rng, { half = 1, newAge = p.age + 1 } = {}) {
  return declineYear(p, rng, newAge, half);
}

// AI 선수: 연간 자연 성장(남은 폭 × growK × 능력치별 나이 배율) + 하락. 새 나이 = p.age (이미 올림)
export function agePlayerYear(p, rng, { half = 1 } = {}) {
  const C = CONFIG.stars, cap = capOf(p), age = p.age;
  const star = ovr(p) >= C.topFrom;
  for (const k of STAT_KEYS) {
    const f = growthFactor(k, age);
    if (f <= 0) continue;
    const gap = cap - p.stats[k];
    if (gap <= 0) continue;
    let up = gap * C.growK * f * p.hidden.growth * rng.float(0.7, 1.3);
    if (star) up *= C.topGrowth;
    p.stats[k] = clamp(Math.round(p.stats[k] + up), 30, 99);
  }
  declineYear(p, rng, age, half);
}

// 훈련·경기 성장 배율 (growStat 에서): 능력치별 나이 배율 × 상한 근처 감소
export function trainFactor(p, key) {
  const gap = capOf(p) - p.stats[key];
  return growthFactor(key, p.age) * (gap <= 0 ? 0.05 : ceilingFactor(gap));
}

// ---------- 멘탈: 경험으로 오른다 ----------
export function mentalFromExperience(p, sets = 1, big = false) {
  if (p.age >= A().mentalCapAge) return 0;
  const xp = sets * A().mentalPerSet * (big ? A().mentalBig : 1);
  const gap = capOf(p) - p.stats.mental;
  p.statFrac = p.statFrac || {};
  p.statFrac.mental = (p.statFrac.mental || 0) + xp * (gap <= 0 ? 0.05 : ceilingFactor(gap));
  let up = 0;
  while (p.statFrac.mental >= 1 && p.stats.mental < 99) { p.statFrac.mental -= 1; p.stats.mental += 1; up++; }
  return up;
}
// 경기를 치른 뒤 (세트마다): 멘탈 경험. 시리즈 단위 호출은 sets 를 넘긴다
export function onMatchPlayed(state, p, { sets = 1, big = false } = {}) { return mentalFromExperience(p, sets, big); }

// 베테랑 회복 저하: 밤 회복량에서 빼는 값
export function recoveryPenalty(p) {
  const R = A().recovery;
  return Math.min(R.max, Math.max(0, p.age - R.from + 1) * R.perYear);
}

// ---------- 폼 ----------
export const formOf = p => p.form || 0;
const TRAINING_ACTS = new Set(['scrim', 'train', 'practice', 'solo', 'replay']);
// 폼 목표값 = 최근 평점 + 훈련 성실도(최근 7일 훈련한 날) + 피로
export function formTarget(state) {
  const F = CONFIG.form, u = state.user;
  const rs = (u.recentRatings || []).slice(-F.ratingN);
  const rating = rs.length ? (avg(rs) - F.ratingRef) * F.ratingK : 0;
  const acts = (u.recentActs || []).slice(-F.activeDays);
  const train = acts.filter(a => TRAINING_ACTS.has(a)).length;
  const diligence = acts.length ? clamp((train - F.activeRef) * F.activeK, F.activeMin, F.activeMax) : 0;
  const fat = -Math.max(0, u.fatigue - F.fatigueFrom) * F.fatigueK + (u.fatigue < F.restUnder ? F.restBonus : 0);
  return clamp(rating + diligence + fat, -F.range, F.range);
}
export function updateUserForm(state, rng) {
  const F = CONFIG.form, me = state.players[state.user.pid];
  const t = formTarget(state);
  me.form = clamp((me.form || 0) + (t - (me.form || 0)) * F.pull + rng.normal(0, F.noise), -F.range, F.range);
  return me.form;
}
export function noteActivity(state, actKey) {
  const u = state.user;
  u.recentActs = (u.recentActs || []).concat([actKey]).slice(-CONFIG.form.activeDays);
}

// ---------- 메타 적응: 안 쓴 챔피언 숙련도 ----------
export function touchChamp(p, champ) { p.champIdle = p.champIdle || {}; p.champIdle[champ] = 0; }
// 하루가 지날 때마다: 안 쓴 날이 30일의 배수가 되면 -2 (최저 50). 반환: 떨어진 챔피언 목록
export function idleTick(p) {
  const M = A(), out = [];
  p.champIdle = p.champIdle || {};
  for (const c of Object.keys(p.champs)) {
    const n = (p.champIdle[c] || 0) + 1;
    p.champIdle[c] = n;
    if (n % M.masteryIdleDays === 0 && p.champs[c] > M.masteryFloor) {
      p.champs[c] = Math.max(M.masteryFloor, Math.round((p.champs[c] - M.masteryDecay) * 10) / 10);
      out.push(c);
    }
  }
  return out;
}

// ---------- 리더십 (파생 값) ----------
export function leadershipOf(state) {
  const L = CONFIG.leadership, u = state.user, p = state.players[u.pid];
  const sets = Math.min(L.setCap, (u.totalGames || 0) * L.perSet);
  const trophies = Math.min(L.trophyCap, (u.trophies || []).filter(t => t.played !== false).length * L.perTrophy);
  const age = Math.min(L.ageCap, Math.max(0, p.age - L.ageFrom) * L.perAge);
  const mentor = Math.min(L.mentorCap, (u.mentorSessions || 0) * L.perMentor);
  return Math.round(clamp(L.base + sets + trophies + age + mentor, 0, 100));
}
// 팀원 전체 멘탈·케미 보너스 (경기 합산용)
export function leadershipBonus(state) {
  const L = CONFIG.leadership, v = leadershipOf(state);
  return { mental: v * L.teamMental, chem: v * L.teamChem, value: v };
}
