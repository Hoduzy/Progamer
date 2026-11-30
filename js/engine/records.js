// 통산 기록 순위(리그 선수들과 비교)·명예의 전당 점수와 등급·순위 변화 감지
import { CONFIG } from '../config.js';
import { ACHIEVEMENTS } from '../../data/achievements.js';

export const BOARD_CATS = {
  kills: { name: '킬', unit: '킬' },
  assists: { name: '어시스트', unit: '개' },
  pog: { name: 'POG', unit: '회' },
  games: { name: '출전 경기', unit: '세트' },
  titles: { name: '우승', unit: '회' },
};

const FIELD = { kills: 'k', assists: 'a', pog: 'pog', games: 'g', titles: 'titles' };
// 선수 한 명의 통산 값 (지난 시즌까지 + 이번 시즌)
export function careerValue(p, cat) {
  const c = p.career || {}, S = p.season || {};
  const f = FIELD[cat];
  const cur = { k: S.k || 0, a: S.a || 0, pog: S.pogs || 0, g: S.games || 0, titles: 0 }[f] || 0;
  return (c[f] || 0) + cur;
}
// 내 값: 우승은 트로피(출전한 것)로 센다
export function userValue(state, cat) {
  const p = state.players[state.user.pid];
  if (cat === 'titles') return (state.user.trophies || []).filter(t => t.played !== false).length;
  return careerValue(p, cat);
}

// 부문 순위표: [{ nick, value, me, retired, team, pos }] 내림차순. 내 선수는 항상 포함
export function leaderboard(state, cat) {
  const rows = [];
  for (const p of Object.values(state.players)) {
    if (p.isUser || p.squad === 'retired') continue;
    const v = careerValue(p, cat);
    if (v > 0) rows.push({ nick: p.nick, value: v, me: false, retired: false, team: p.teamId, pos: p.pos, age: p.age });
  }
  const f = { kills: 'k', assists: 'a', pog: 'pog', games: 'g', titles: 'titles' }[cat];
  for (const r of state.records.retired || []) if (r[f] > 0) rows.push({ nick: r.nick, value: r[f], me: false, retired: true, team: null, pos: r.pos, age: r.age });
  const u = state.players[state.user.pid];
  rows.push({ nick: u.nick, value: userValue(state, cat), me: true, retired: false, team: u.teamId, pos: u.pos, age: u.age });
  rows.sort((a, b) => b.value - a.value || (a.me ? -1 : 1));
  return rows;
}
export function myRank(rows) { return rows.findIndex(r => r.me) + 1; }
export function ranksOf(state) {
  const out = {};
  for (const c of Object.keys(BOARD_CATS)) out[c] = userValue(state, c) > 0 ? myRank(leaderboard(state, c)) : 999;   // 기록이 0이면 순위 없음
  return out;
}

// 순위가 올랐는지 확인하고 직전 순위를 갱신. 반환: [{ cat, from, to, passed: [닉네임…] }]
export function checkRankChanges(state) {
  const us = state.user, ev = [];
  us.rankPrev = us.rankPrev || {};
  for (const cat of Object.keys(BOARD_CATS)) {
    const rows = leaderboard(state, cat);
    const to = myRank(rows), mine = rows[to - 1].value;
    const from = us.rankPrev[cat];
    us.rankPrev[cat] = to;
    if (mine <= 0 || from == null || to >= from) continue;
    // 새로 넘은 선수: 내 앞이었던 순위 구간(to+1 ~ from) 중 지금 내 뒤에 있는 선수
    const passed = rows.slice(to, from).filter(r => !r.me).slice(0, 2).map(r => r.nick);
    ev.push({ cat, from, to, passed });
  }
  return ev;
}

// ---------- 명예의 전당 ----------
const H = () => CONFIG.longterm.hof;
export function awardPoints(name) {
  const A = H().award;
  if (/정규시즌 MVP/.test(name)) return A.mvp;
  if (/결승 MVP/.test(name)) return A.finalsMvp;
  if (/All-LCK 1st/.test(name)) return A.allLck1;
  if (/All-LCK 2nd/.test(name)) return A.allLck2;
  if (/All-LCK 3rd/.test(name)) return A.allLck3;
  if (/신인왕/.test(name)) return A.rookie;
  return A.other;
}
export function hofGrade(score) {
  let g = H().grades[0][0];
  for (const [name, from] of H().grades) if (score >= from) g = name;
  return g;
}
// 명예의 전당 점수: 우승·수상·통산 순위·업적·최고 종합·활동 연수. 반환: { score, grade, parts[] }
export function hofScore(state, { peakOvr = 0, years = 0 } = {}) {
  const C = H();
  const parts = [];
  const add = (label, v) => { if (v) parts.push({ label, v: Math.round(v) }); };
  let t = 0;
  for (const tr of state.user.trophies || []) { if (tr.played === false) continue; t += C.title[tr.comp] ?? C.title.other; }
  add('우승', t);
  add('수상', (state.user.awards || []).reduce((s, a) => s + awardPoints(a.name), 0));
  const ranks = ranksOf(state);
  let r = 0;
  for (const rk of Object.values(ranks)) r += rk === 1 ? C.rank.top1 : rk <= 3 ? C.rank.top3 : rk <= 10 ? C.rank.top10 : 0;
  add('통산 기록 순위', r);
  const ach = state.user.ach || {};
  add('업적', ACHIEVEMENTS.filter(a => ach[a.id]).reduce((s, a) => s + C.achievement[a.tier], 0));
  add('최고 종합', peakOvr * C.peakOvr);
  add('활동 기간', years * C.years);
  const score = parts.reduce((s, p) => s + p.v, 0);
  return { score, grade: hofGrade(score), parts, ranks };
}
