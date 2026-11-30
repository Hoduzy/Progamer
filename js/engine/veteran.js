// 베테랑 콘텐츠: 후배 멘토링, 괴물 신인·라이벌, 포지션 전향, 우승 기념 스킨 (docs/LONGTERM.md)
import { CONFIG } from '../config.js';
import { clamp, POS, POS_KO, STAT_KEYS, STAT_KO } from '../core/util.js';
import { makePlayer, growStat, genChampPool, marketValue } from './players.js';
import { ovr, academyTarget } from '../stats.js';
import { addNews, addMsg } from './state.js';
import { capOf, leadershipOf } from './aging.js';

const MT = () => CONFIG.longterm.mentor;

// ======================================================================
// 후배 멘토링 (26세 이상 활동)
// ======================================================================
export function mentorCandidates(state) {
  const u = state.players[state.user.pid];
  if (!u.teamId) return [];
  const team = state.teams[u.teamId];
  return Object.keys(team.squadOf)
    .map(id => state.players[id])
    .filter(p => p && !p.isUser && team.squadOf[p.id] === 'academy' && p.age <= 21)
    .sort((a, b) => b.hidden.potential - a.hidden.potential);
}
export const canMentor = state => state.players[state.user.pid].age >= MT().minAge && mentorCandidates(state).length > 0;
export const menteeOf = state => (state.user.mentee ? state.players[state.user.mentee.pid] || null : null);

// 한 번의 멘토링: 신인의 (OVR 비중 × 남은 폭이 큰) 능력치 두 개를 키워 준다. mult: 활동 배율, gain: 연속 감소 배율
export function mentorSession(state, rng, pid, mult = 1, gain = 1) {
  const us = state.user, me = state.players[us.pid], m = state.players[pid];
  if (!m) return { lines: ['멘토링할 후배가 팀에 없다.'], ok: false };
  if (!us.mentee || us.mentee.pid !== pid) {
    if (us.mentee) us.menteeLog.push({ pid: us.mentee.pid, nick: us.mentee.nick, sessions: us.mentee.sessions, best: us.mentee.best || 0, starred: !!us.mentee.starred });
    us.mentee = { pid, nick: m.nick, sessions: 0, since: state.date, best: Math.round(ovr(m)), starred: false };
    addNews(state, `${me.nick}, 2군 ${m.nick}(${POS_KO[m.pos]}) 후배 멘토링 시작`, 'roster');
  }
  const w = CONFIG.ovrWeights[m.pos];
  const keys = STAT_KEYS.map(k => ({ k, v: w[k] * Math.max(0, capOf(m) - m.stats[k]) })).sort((a, b) => b.v - a.v).slice(0, 2).map(x => x.k);
  const lead = 1 + leadershipOf(state) / 200;
  const lines = [];
  for (const k of keys) { const up = growStat(m, k, MT().growthBase * mult * gain * lead * 4, 0); if (up) lines.push(`${m.nick} ${STAT_KO[k]} +${up}`); }
  us.mentee.sessions++; us.mentorSessions = (us.mentorSessions || 0) + 1;
  us.mentee.best = Math.max(us.mentee.best || 0, Math.round(ovr(m)));
  us.chem[pid] = clamp((us.chem[pid] || 0) + 1.2 * mult, 0, 100);
  us.mental = clamp(us.mental + MT().mentorMental * mult, 0, 100);
  lines.unshift(`${m.nick}에게 ${STAT_KO[keys[0]]}·${STAT_KO[keys[1]]}을(를) 가르쳤다 (후배 종합 ${Math.round(ovr(m))}, 멘토링 ${us.mentee.sessions}회)`);
  return { lines, ok: true, mentee: m };
}

// 멘토링한 후배가 정상급이 됐는지: 새로 넘은 기준 이벤트를 돌려준다 [{ kind: 'star' | 'mega', nick, ovr }]
export function checkMentee(state) {
  const us = state.user, out = [];
  const all = [...(us.menteeLog || []), ...(us.mentee ? [us.mentee] : [])];
  for (const e of all) {
    const p = state.players[e.pid];
    if (!p) continue;
    const o = Math.round(ovr(p));
    e.best = Math.max(e.best || 0, o);
    if (!e.starred && o >= MT().stardom) {
      e.starred = true;
      addNews(state, `🌟 ${p.nick}(${POS_KO[p.pos]}), 정상급으로 성장 — "${state.players[us.pid].nick} 선배에게 배웠다"`, 'award');
      out.push({ kind: 'star', nick: p.nick, ovr: o });
    }
    if (!e.mega && o >= MT().megaStar) {
      e.mega = true;
      addNews(state, `🔥 ${p.nick}(${POS_KO[p.pos]}), 종합 ${o} 슈퍼스타 등극 — 멘토 ${state.players[us.pid].nick}`, 'award');
      out.push({ kind: 'mega', nick: p.nick, ovr: o });
    }
  }
  return out;
}

// ======================================================================
// 괴물 신인과 라이벌
// ======================================================================
// 새 시즌마다 잠재력 S급 신인 1~2명이 LCK 2군에 들어온다. 내 포지션과 같으면 라이벌
export function spawnMonsterRookies(state, rng) {
  const R = CONFIG.longterm.rookies, us = state.user, u = state.players[us.pid];
  const lck = Object.values(state.teams).filter(t => t.region === 'LCK');
  const out = [];
  const n = rng.int(...R.n);
  for (let i = 0; i < n; i++) {
    const pos = i === 0 && rng.chance(R.samePosChance) ? u.pos : rng.pick(POS);
    let team = null;
    if (u.squad === 'main' && u.teamId && pos === u.pos && rng.chance(R.sameTeamChance)) team = state.teams[u.teamId];
    if (!team) team = rng.pick(lck.filter(t => !(pos === u.pos && t.id === u.teamId && u.squad === 'academy')));
    const target = academyTarget(rng, team.tier) + CONFIG.stars.rookieBoost.S;
    const p = makePlayer(rng, { nick: state.namePool.pop() || 'Monster' + rng.int(100, 999), pos, age: rng.int(17, 18), target, teamId: team.id, squad: 'academy', region: 'LCK', season: state.year + 1, grade: 'S' });
    p.contract = { salary: marketValue(p), endSeason: state.year + rng.int(2, 3), buyout: 0, starter: false };
    p.monster = true;
    state.players[p.id] = p;
    team.depth[pos].push(p.id); team.squadOf[p.id] = 'academy';
    const rival = pos === u.pos;
    us.rookieLog = (us.rookieLog || []).concat([{ pid: p.id, nick: p.nick, pos, year: state.year + 1, teamId: team.id }]).slice(-12);
    addNews(state, `🌱 [괴물 신인] ${team.name} 2군 ${p.nick}(${POS_KO[pos]}), 잠재력 S급 평가${rival ? ' — 당신과 같은 포지션' : ''}`, 'roster');
    if (rival) {
      us.rivalRookie = { pid: p.id, nick: p.nick, year: state.year + 1, surpassed: false };
      addMsg(state, '에이전트', '같은 포지션에 괴물 신인', `${team.name} 2군에 잠재력 S급 신인 ${p.nick}이(가) 들어왔어요. 같은 ${POS_KO[pos]}라서 커뮤니티가 벌써 비교하고 있습니다. 앞으로 맞붙으면 주목받을 거예요.`);
    }
    out.push({ p, rival, team });
  }
  return out;
}
export const rivalOf = state => (state.user.rivalRookie ? state.players[state.user.rivalRookie.pid] || null : null);
// 이 시리즈에 라이벌이 출전하는가 (상대 팀 선수 명단에 있음)
export function rivalInMatch(state, teamsPlayers) {
  const r = state.user.rivalRookie;
  return !!r && teamsPlayers.some(p => p && p.id === r.pid);
}
// 라이벌 신인이 나를 넘어섰는지 (한 번)
export function checkRival(state) {
  const us = state.user, r = us.rivalRookie;
  if (!r || r.surpassed) return null;
  const rp = state.players[r.pid], me = state.players[us.pid];
  if (!rp) { us.rivalRookie = null; return null; }
  if (ovr(rp) >= ovr(me) + 1 && rp.pos === me.pos) {
    r.surpassed = true;
    addNews(state, `⚡ 괴물 신인 ${rp.nick}, 종합 ${Math.round(ovr(rp))}로 ${me.nick}를 넘어섰다`, 'award');
    return { nick: rp.nick, ovr: Math.round(ovr(rp)) };
  }
  return null;
}
// 2군에서 1군 주전보다 종합이 높은 선수는 승격 (괴물 신인이 주전 경쟁으로 이어지게). 반환: 승격한 괴물 신인 목록
export function promoteBest(state) {
  const out = [];
  for (const team of Object.values(state.teams)) {
    if (team.region !== 'LCK') continue;
    for (const pos of POS) {
      const ids = team.depth[pos].map(id => state.players[id]).filter(p => p && !p.isUser);
      const main = ids.filter(p => team.squadOf[p.id] === 'main').sort((a, b) => ovr(b) - ovr(a))[0];
      const acad = ids.filter(p => team.squadOf[p.id] === 'academy').sort((a, b) => ovr(b) - ovr(a))[0];
      if (main && acad && ovr(acad) >= ovr(main) + 2 && acad.age <= 21) {
        team.squadOf[acad.id] = 'main'; acad.squad = 'main';
        // 기존 주전은 2군으로 (같은 포지션 1군 후보가 계속 있게)
        team.squadOf[main.id] = 'academy'; main.squad = 'academy';
        if (acad.monster) { out.push(acad); addNews(state, `🚀 ${team.name}, 괴물 신인 ${acad.nick}(${POS_KO[pos]}) 1군 승격`, 'roster'); }
      }
    }
  }
  return out;
}

// ======================================================================
// 포지션 전향 (27세 이상 FA 제안)
// ======================================================================
// generateOffers 끝에서 호출: 다른 포지션 제안을 1~2개 더한다
export function addPositionOffers(state, rng, fa, baseOffers) {
  const P = CONFIG.longterm.posChange, u = state.players[state.user.pid];
  if (u.age < P.minAge || !rng.chance(P.chance) || !baseOffers.length) return 0;
  const opts = P.map[u.pos] || [];
  let n = 0;
  const pool = baseOffers.filter(o => o.squad === 'main' && o.status === 'open');
  for (let i = 0; i < Math.min(2, pool.length); i++) {
    const o = pool.splice(rng.int(0, pool.length - 1), 1)[0];
    const newPos = rng.pick(opts);
    fa.offers.push({ ...o, id: fa.nextOfferId++, newPos, starter: false, own: false, rounds: 0, status: 'open', salary: Math.round(o.salary * 0.95 / 1e6) * 1e6 });
    n++;
  }
  return n;
}
// 전향: 일부 능력치는 이어지고 나머지는 깎이며, 새 포지션 챔피언 숙련도는 처음부터. 팀 depth 도 옮긴다
export function convertPosition(state, rng, newPos) {
  const P = CONFIG.longterm.posChange, us = state.user, u = state.players[us.pid];
  if (u.pos === newPos) return null;
  const from = u.pos;
  const before = ovr(u);
  for (const k of STAT_KEYS) if (!P.keep.includes(k)) u.stats[k] = Math.max(30, u.stats[k] - P.lose);
  const team = u.teamId ? state.teams[u.teamId] : null;
  if (team) { team.depth[from] = team.depth[from].filter(id => id !== u.id); if (!team.depth[newPos].includes(u.id)) team.depth[newPos].push(u.id); }
  u.pos = newPos;
  u.champs = genChampPool(rng, newPos, P.newPool, []);
  u.champIdle = {};
  u.mains = [];
  us.posChange = { year: state.year, from, to: newPos };
  us.competitorId = null;
  addNews(state, `🔄 ${u.nick}, ${POS_KO[from]}에서 ${POS_KO[newPos]}로 포지션 전향 (종합 ${Math.round(before)} → ${Math.round(ovr(u))})`, 'roster');
  return { from, to: newPos, before: Math.round(before), after: Math.round(ovr(u)) };
}

// ======================================================================
// 우승 기념 스킨
// ======================================================================
// 이번 월즈에서 내가 쓴 챔피언 (경기 기록에서)
export function worldsChampsUsed(state) {
  const y = String(state.year);
  const set = [];
  for (const m of state.user.matchLog || []) if (m.comp === 'worlds' && m.date.startsWith(y) && !set.includes(m.champ)) set.push(m.champ);
  return set;
}
export function grantSkin(state, champ) {
  const us = state.user;
  us.skins = us.skins || [];
  if (us.skins.some(s => s.champ === champ)) return false;
  us.skins.push({ champ, year: state.year, comp: 'worlds' });
  return true;
}
export const hasSkin = (state, champ) => !!(state.user.skins || []).some(s => s.champ === champ);
