// 커리어 업적: 이미 세이브에 있는 기록(트로피·수상·시즌 기록·통산·이적)에서 값을 모으고 조건을 확인한다
import { CONFIG } from '../config.js';
import { STAT_KEYS } from '../core/util.js';
import { ovr } from '../stats.js';
import { ACHIEVEMENTS, CONFIG_MENTOR } from '../../data/achievements.js';
import { addNews, addMsg } from './state.js';
import { ranksOf, hofScore } from './records.js';
import { leadershipOf } from './aging.js';

Object.assign(CONFIG_MENTOR, { stardom: CONFIG.longterm.mentor.stardom, megaStar: CONFIG.longterm.mentor.megaStar });

const countAward = (awards, re) => awards.filter(a => re.test(a.name)).length;

// 조건 계산에 쓰는 값 모음 (업적·검증 도구 공용)
export function buildFacts(state, { withRanks = true } = {}) {
  const us = state.user, p = state.players[us.pid];
  const trophies = (us.trophies || []).filter(t => t.played !== false);
  const titles = {};
  const years = {};
  for (const t of trophies) { titles[t.comp] = (titles[t.comp] || 0) + 1; (years[t.comp] = years[t.comp] || []).push(t.year); }
  const byYear = {};
  for (const t of trophies) (byYear[t.year] = byYear[t.year] || new Set()).add(t.comp);
  const GS = ['lckCup', 'lckpo', 'fs', 'msi', 'worlds'];
  const grandSlams = Object.entries(byYear).filter(([, s]) => GS.every(c => s.has(c))).map(([y]) => Number(y));
  const doubleCrowns = Object.values(byYear).filter(s => s.has('lckpo') && s.has('worlds')).length;
  const wy = [...new Set(years.worlds || [])].sort((a, b) => a - b);
  let worldsStreak = 0, run = 0;
  for (let i = 0; i < wy.length; i++) { run = i && wy[i] === wy[i - 1] + 1 ? run + 1 : 1; worldsStreak = Math.max(worldsStreak, run); }
  const awards = us.awards || [];
  const seasons = (state.records.seasons || []).slice();
  const S = p.season;
  const cur = S && S.games ? { year: state.year, team: p.teamId, games: S.games, rating: S.ratingSum / S.games } : null;
  const rated = [...seasons.filter(s => s.rating && s.games >= 30).map(s => s.rating), ...(cur && cur.games >= 30 ? [cur.rating] : [])];
  const teamsSeq = [...seasons.map(s => s.team), ...(p.teamId ? [p.teamId] : [])].filter(Boolean);
  let longest = 0, runT = 0;
  for (let i = 0; i < teamsSeq.length; i++) { runT = i && teamsSeq[i] === teamsSeq[i - 1] ? runT + 1 : 1; longest = Math.max(longest, runT); }
  const lckTrophy = trophies.filter(t => t.comp === 'lckpo');
  const posYear = us.posChange ? us.posChange.year : null;
  const stats = STAT_KEYS.map(k => p.stats[k]);
  const menteeBest = Math.max(0, ...(us.menteeLog || []).map(m => m.best || 0), us.mentee ? (us.mentee.best || 0) : 0);
  const facts = {
    titles, total: trophies.length, years, grandSlams, doubleCrowns, worldsStreak,
    pog: (p.career ? p.career.pog : 0) + (S ? S.pogs : 0),
    kills: (p.career ? p.career.k : 0) + (S ? S.k : 0),
    assists: (p.career ? p.career.a : 0) + (S ? S.a : 0),
    games: (p.career ? p.career.g : 0) + (S ? S.games : 0),
    wins: seasons.reduce((s, x) => s + (x.wins || 0), 0) + (S ? S.wins : 0),
    pentas: us.pentas || 0,
    awards: {
      mvp: countAward(awards, /정규시즌 MVP/), finalsMvp: countAward(awards, /결승 MVP/), worldsFinalsMvp: countAward(awards, /월즈 결승 MVP/), msiFinalsMvp: countAward(awards, /MSI 결승 MVP/),
      allLck: countAward(awards, /All-LCK/), allLck1: countAward(awards, /All-LCK 1st/), rookie: countAward(awards, /신인왕/),
    },
    awardCount: awards.length,
    bestRating: Math.max(0, ...rated),
    ovr: ovr(p), peakOvr: Math.max(ovr(p), ...seasons.map(s => s.ovr || 0)),
    minStat: Math.min(...stats), maxStat: Math.max(...stats),
    age: p.age, years_: seasons.length, fans: us.fans, salary: p.contract ? p.contract.salary : 0, money: us.money,
    longestStay: longest,
    lowTierTitle: lckTrophy.some(t => t.transferred && (t.joinTier === 'C' || t.joinTier === 'D')),
    overseasMove: teamsSeq.some(id => state.teams[id] && state.teams[id].region !== 'LCK'),
    overseasTitle: trophies.some(t => t.region && t.region !== 'LCK'),
    posChanged: us.posChange, posChangeAllLck: !!posYear && awards.some(a => a.year >= posYear && /All-LCK/.test(a.name)),
    everMain: !!us.everMain || p.squad === 'main', challenger: !!us.challenger || (us.soloRank && us.soloRank.tier === '챌린저'),
    vetTitle: trophies.some(t => (t.age || 0) >= 30), vetWorlds: trophies.some(t => t.comp === 'worlds' && (t.age || 0) >= 30),
    leadership: leadershipOf(state), mentorSessions: us.mentorSessions || 0, menteeBest, rivalWins: us.rivalWins || 0,
    hofGrade: us.hofGrade || null,
    ranks: {},
  };
  facts.years = seasons.length + (cur ? 1 : 0);
  facts.titleYears = years;
  if (withRanks) facts.ranks = ranksOf(state);
  return facts;
}

// 달성 확인: 새로 달성한 업적 목록(정의)을 돌려준다. 뉴스·메시지는 여기서 남기고, 연출은 부르는 쪽이 한다.
export function checkAchievements(state, { quiet = false } = {}) {
  const us = state.user;
  us.ach = us.ach || {};
  const facts = buildFacts(state);
  const fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (us.ach[a.id]) continue;
    let ok = false;
    try { ok = !!a.test(facts); } catch { ok = false; }
    if (!ok) continue;
    us.ach[a.id] = { year: state.year, date: state.date };
    fresh.push(a);
  }
  if (fresh.length && !quiet) {
    for (const a of fresh) {
      addNews(state, `🎖 업적 달성: ${a.name} — ${a.desc}`, 'award');
      addMsg(state, '커리어', `업적 달성: ${a.name}`, `${a.desc}\n등급: ${a.tier}`);
    }
  }
  return fresh;
}
export const achievementProgress = (state, a, facts) => (a.progress ? a.progress(facts) : null);
export const achievedCount = state => ACHIEVEMENTS.filter(a => (state.user.ach || {})[a.id]).length;
export { ACHIEVEMENTS, hofScore };
