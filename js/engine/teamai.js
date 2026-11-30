// ============================================================
//  팀 운영 AI: 팀 계획(상태 머신) → 선수별 임무·목표 지점
//  계획: 라인전 / 정글 동선 / 갱킹 / 귀환 / 사이드 운영(1-4, 1-3-1) / 미드 그룹
//        오브젝트 준비·처치·견제 / 공성 / 다이브 / 끊기 / 수비·후퇴 / 넥서스 공성 / 전령 사용
// ============================================================
import { CONFIG } from '../config.js';
import { clamp } from '../core/util.js';
import * as geo from './mapgeo.js';
import {
  SIM, dt, alive, emit, moveLog, distTo, pdist, byPos, trait, sideLead, LANE_OF,
  nextLaneStructure, attackableStructures, baseOpen, nexusAttackable,
} from './matchcore.js';
import { strength } from './combat.js';
import { steer, separation } from './behavior.js';
import * as nav from './nav.js';
import { nextItemCost, summonHerald } from './world.js';

export const TASK_KO = {
  lane: '라인전', camp: '정글 캠프', gank: '갱킹', recall: '귀환', retreat: '후퇴', side: '사이드 운영', group: '미드 그룹',
  objSetup: '시야 장악', objTake: '처치', objContest: '견제', siege: '공성', dive: '다이브', pick: '끊기', defend: '수비',
  nexus: '넥서스 공성', herald: '전령 소환', fight: '교전', dead: '사망', tp: '텔레포트', walk: '이동',
};
export const PLAN_KO = {
  laning: '라인전', midGroup: '미드 그룹 + 사이드', split131: '1-3-1 운영', objSetup: '오브젝트 준비', objTake: '오브젝트 처치',
  objContest: '오브젝트 견제', siege: '포탑 공성', nexus: '넥서스 공성', defend: '수비', pick: '끊기', herald: '전령 사용', trade: '반대편 교환',
};
const OBJ_KO = { dragon: '드래곤', baron: '바론', herald: '전령', grubs: '유충', elder: '장로', atakhan: '아타칸' };
const OBJ_VALUE = { elder: 10, baron: 8, dragon: 5, herald: 4, grubs: 3.5, atakhan: 5 };

// ---------------------------------------------------------------
export function think(g) {
  for (const s of g.sides) updatePlan(g, s);
  for (const s of g.sides) {
    const sideLaners = chooseSideLaners(g, s);
    s.sideLaners = sideLaners;
    for (const p of s.players) assign(g, s, p);
  }
}

// ---------------- 팀 계획 ----------------
function available(g, s) { return s.players.filter(p => p.alive && !(p.task && p.task.kind === 'recall' && p.chan)); }
function phase(g) { return g.t < CONFIG.match.laningEnd ? 'early' : g.t < CONFIG.match.midEnd ? 'mid' : 'late'; }

function ratioNear(g, s, pt, radius = 0.6, mine = null) {
  const E = g.sides[1 - s.idx];
  const my = mine || available(g, s);
  const en = E.players.filter(p => p.alive && distTo(p, pt) <= radius);
  const n = my.length + en.length;
  if (!en.length) return 9;
  return strength(g, my, n) / Math.max(1e-9, strength(g, en, n));
}

// 오브젝트 준비 중 강가 장악 방식 (팀마다, 히스테리시스 + 최소 유지)
//  control: 둥지 앞 강가로 전진 / push: 크게 우세 → 상대 대기 지점까지 밀어냄 / hold: 우리 쪽 대기 / yield: 열세 → 더 뒤로
function setupMode(g, s, plan) {
  const R = SIM().river, t = g.t;
  const cur = s.setupMode && s.setupMode.key === plan.key ? s.setupMode : null;
  if (cur && cur.t === t) return cur.mode;
  const crew = (plan.parts || []).map(id => g.byId[id]).filter(q => q && q.alive);
  const pit = geo.OBJ_POS[plan.key];
  const r = crew.length ? ratioNear(g, s, pit, R.radius, crew) : 0;
  const st = BIG_OBJ.includes(plan.key) ? stanceOf(g, s, plan.key) : null;
  const bold = st && (st.stance === 'fight' || st.tilt) ? R.boldBonus : 0;
  const was = cur ? cur.mode : 'hold';
  let mode;
  if (R.pushKeys.includes(plan.key) && (r + bold >= R.pushRatio || (was === 'push' && r + bold >= R.pushKeep))) mode = 'push';
  else if (r + bold >= R.controlEnter || ((was === 'control' || was === 'push') && r + bold >= R.controlKeep)) mode = 'control';
  else if (R.pushKeys.includes(plan.key) && (r < R.yieldBelow || (was === 'yield' && r < R.yieldKeep))) mode = 'yield';
  else mode = 'hold';
  if (cur && mode !== was && t - cur.since < R.minHold) mode = was;   // 최소 유지 (들어갔다 빠졌다 반복 방지)
  s.setupMode = { key: plan.key, mode, since: cur && mode === was ? cur.since : t, t };
  return mode;
}

function planValid(g, s, plan) {
  const E = g.sides[1 - s.idx];
  if (['objSetup', 'objTake', 'objContest'].includes(plan.kind)) {
    const o = g.obj[plan.key];
    if (plan.kind === 'objSetup') return !!o && (o.alive || (o.next !== null && o.next - g.t <= SIM().setupLead + 10));
    if (!o || !o.alive) return false;
    // 견제: 상대 처치가 잠깐 끊겨도(둥지에서 잠시 빠짐) 상대가 근처에 있으면 유지
    if (plan.kind === 'objContest') return g.t - plan.since < SIM().stance.holdSec || (!!o.prog && o.prog.side !== s.idx) || E.players.some(p => p.alive && distTo(p, geo.OBJ_POS[plan.key]) < SIM().stance.contestKeepR);
    return true;
  }
  if (plan.kind === 'siege') return !!structureStill(g, s.idx, plan.target);
  if (plan.kind === 'nexus') return g.sides[1 - s.idx].nexus;
  // 수비: 들어올 때 반경보다 넓게(히스테리시스) 보고, 최소 시간은 유지
  if (plan.kind === 'defend') return g.t - plan.since < SIM().stance.defendMinSec || E.players.some(p => p.alive && distTo(p, plan.target.pos) < SIM().stance.defendKeepR);
  if (plan.kind === 'pick') { const v = g.byId[plan.targetPid]; return v && v.alive; }
  if (plan.kind === 'herald') return !!s.heraldEye && !!nextLaneStructure(g, s.idx, plan.lane);
  return true;
}
function structureStill(g, attIdx, t) {
  if (!t) return null;
  return attackableStructures(g, attIdx).find(x => x.kind === t.kind && x.lane === t.lane && x.idx === t.idx) || null;
}

// 공성하던 구조물이 깨지면, 그 자리에 공성 팀이 남아 있고 근처 전력이 밀리지 않으면
// 같은 라인 다음 구조물(→ 억제기 → 넥서스 포탑·넥서스)로 이어 간다 (버그 신고 342066142: 억제기 깨고 미드로 빠짐)
function continueSiege(g, s, plan) {
  if (plan.kind !== 'siege' || !plan.target || plan.until <= g.t || plan.trade) return null;
  if (structureStill(g, s.idx, plan.target)) return null;
  const here = plan.target.pos;
  const crew = available(g, s).filter(p => distTo(p, here) < SIM().siegeChainRadius);
  if (crew.length < 3) return null;
  const E = g.sides[1 - s.idx];
  const next = plan.target.lane ? nextLaneStructure(g, s.idx, plan.target.lane) : null;
  const base = attackableStructures(g, s.idx).filter(x => x.kind === 'nexusTower' || x.kind === 'nexus');
  const tg = next || base.sort((a, b) => Math.hypot(a.pos[0] - here[0], a.pos[1] - here[1]) - Math.hypot(b.pos[0] - here[0], b.pos[1] - here[1]))[0];
  if (!tg) return null;
  if (ratioNear(g, s, tg.pos, 0.3, crew) < SIM().siegeChainRatio) return null;
  const left = Math.max(20, plan.until - g.t);
  if (tg.kind === 'nexusTower' || tg.kind === 'nexus') return mk(g, 'nexus', Math.max(plan.pri, 7), { dur: Math.max(left, 40) });
  return mk(g, 'siege', plan.pri, { target: tg, lane: tg.lane, dur: Math.max(left, 35) });
}

// 오브젝트가 살아 있는데 그 오브젝트 계획을 떠나면 잠시 다시 들어가지 않는다 (왕복 방지)
function leftObj(g, s, plan) {
  if (!plan || !['objTake', 'objContest', 'objSetup'].includes(plan.kind) || !plan.key) return;
  const o = g.obj[plan.key];
  if (o && o.alive) { s.objCooldown = s.objCooldown || {}; s.objCooldown[plan.key] = g.t + SIM().stance.reenterSec; s.objAnyUntil = g.t + SIM().stance.reenterSec; }
  else if (plan.kind === 'objContest') s.objAnyUntil = g.t + SIM().stance.reenterSec;   // 견제하다 상대가 먹었으면: 정비 후 다음 오브젝트
}
// 오브젝트에서 물러난 뒤에는 그 오브젝트도, 다른 오브젝트도 잠시 들어가지 않는다 (물러남 → 옆 오브젝트로 바로 진입 → 다시 물러남 방지)
const objCooling = (g, s, k) => (s.objCooldown && s.objCooldown[k] > g.t) || (s.objAnyUntil || 0) > g.t;

function updatePlan(g, s) {
  const t = g.t;
  if (s.plan && (s.plan.until <= t || !planValid(g, s, s.plan))) {
    if (s.plan.kind === 'objSetup' && !s.plan.lost && g.obj[s.plan.key] && g.obj[s.plan.key].alive) s.plan = { ...s.plan, kind: 'objTake', since: t, until: t + 90, pri: s.plan.pri + 0.5 };
    else {
      leftObj(g, s, s.plan);
      s.plan = continueSiege(g, s, s.plan);
    }
  }
  const cand = choosePlan(g, s);
  const cur = s.plan;
  const OBJP = ['objSetup', 'objTake', 'objContest'];
  // 오브젝트 계획은 최소 유지 시간 동안 큰 변화가 없으면 바꾸지 않는다 (진입 → 후퇴 → 진입 왕복 방지)
  const sameObj = cur && cand.key && cand.key === cur.key;
  let hold = false;
  if (cur && OBJP.includes(cur.kind) && !sameObj && t - cur.since < SIM().stance.holdSec && cand.pri < 8.8) {
    const E = g.sides[1 - s.idx];
    const dead = s.players.filter(p => !p.alive).length;
    const enNear = E.players.filter(p => p.alive && distTo(p, geo.OBJ_POS[cur.key]) < 0.3).length;
    const big = dead - (cur.dead0 || 0) >= 2 || enNear - (cur.en0 || 0) >= 2 || !(g.obj[cur.key] && (g.obj[cur.key].alive || cur.kind === 'objSetup'));
    hold = !big;
  }
  if (!hold && (!cur || cand.pri > cur.pri + 0.6)) {
    // 오브젝트에서 빠지는 것(오브젝트가 아직 살아 있는데) = 후퇴 1회. 두 번이면 이번 등장은 포기
    if (cur && (cur.kind === 'objTake' || cur.kind === 'objContest') && !sameObj && g.obj[cur.key] && g.obj[cur.key].alive && s.objStance[cur.key]) {
      const st = s.objStance[cur.key];
      st.retreats++;
      if (st.retreats >= SIM().stance.maxRetreats) st.stance = st.adv < 0 ? 'trade' : 'concede';
    }
    if (cur && !sameObj) leftObj(g, s, cur);
    s.plan = cand;
    if (OBJP.includes(cand.kind)) { cand.dead0 = s.players.filter(p => !p.alive).length; cand.en0 = g.sides[1 - s.idx].players.filter(p => p.alive && distTo(p, geo.OBJ_POS[cand.key]) < 0.3).length; }
  } else if (cand.kind === s.plan.kind && cand.key === s.plan.key && cand.lane === s.plan.lane) { s.plan.until = Math.max(s.plan.until, cand.until); s.plan.pri = cand.pri; s.plan.parts = cand.parts; }
  s.planLabel = planLabel(s.plan);
  s.planTime[s.plan.kind] = (s.planTime[s.plan.kind] || 0) + dt();
}
export function planLabel(plan) {
  if (!plan) return '';
  if (plan.key) return `${OBJ_KO[plan.key]} ${plan.kind === 'objSetup' ? '준비' : plan.kind === 'objTake' ? '처치' : '견제'}`;
  if (plan.kind === 'siege' && plan.target) return `${plan.target.lane ? geo.regionKo(geo.LANE_REGION[plan.target.lane]).replace(' 라인', '') + ' ' : ''}공성`;
  return PLAN_KO[plan.kind] || plan.kind;
}

// ---------- 오브젝트 스탠스: 등장 1분 전 "이 오브젝트에 얼마나 걸지" 한 번 정한다 ----------
//  fight 정면 승부 / contest 견제만 하고 스틸 노림 / trade 반대편 교환 / concede 완전히 포기하고 정비
const BIG_OBJ = ['elder', 'baron', 'dragon'];
const avgLvl = side => { const a = side.players.filter(p => p.alive); return a.length ? a.reduce((x, p) => x + p.level, 0) / a.length : 0; };
function objImportance(g, s, E, k) {
  const C = SIM().stance;
  if (k === 'elder') return C.importance.elder;
  if (k === 'baron') return C.importance.baron;
  let v = C.importance.dragon;
  if (s.dragons.length >= 3 || E.dragons.length >= 3) v += C.soulPoint;
  else if (s.dragons.length >= 2 || E.dragons.length >= 2) v += C.stack;
  return v;
}
export function objAdvantage(g, s, k) {
  const C = SIM().stance, E = g.sides[1 - s.idx];
  const pit = geo.OBJ_POS[k];
  const my = alive(s), en = alive(E);
  const ult = p => p.alive && g.t >= (p.ultAt || 0) && p.level >= 6;
  const fl = p => p.alive && g.t >= (p.flashAt || 0);
  const wards = side => side.wards.filter(w => w.until > g.t && Math.hypot(w.x - pit[0], w.y - pit[1]) < 0.25).length;
  return clamp(sideLead(g, s.idx) / 1000, -6, 6) * C.w.goldPerK
    + (avgLvl(s) - avgLvl(E)) * C.w.level
    + (my.length - en.length) * C.w.alive
    + (my.filter(ult).length - en.filter(ult).length) * C.w.ult
    + (my.filter(fl).length - en.filter(fl).length) * C.w.flash
    + ((s.comp.teamfight - E.comp.teamfight) - (s.comp.split - E.comp.split) * 0.5) * C.w.comp
    + (wards(s) - wards(E)) * C.w.vision;
}
function stanceOf(g, s, k) {
  const o = g.obj[k];
  const inst = o.alive ? o.spawnedAt : o.next;
  const m = s.objStance[k];
  if (m && m.inst === inst) return m;
  const C = SIM().stance, E = g.sides[1 - s.idx];
  const adv = objAdvantage(g, s, k);
  const imp = objImportance(g, s, E, k);
  // 정면 승부 확률: 오브젝트 중요도 + 유불리. 멘탈이 낮거나 공격적인 조합은 가끔 무리해서 싸운다
  const pFight = 1 / (1 + Math.exp(-(C.bias[k] + imp + adv * C.advScale)));
  const tilt = (s.mental < C.tiltMental || s.comp.engage >= C.tiltEngage) && g.rng.chance(C.tiltChance);
  let stance;
  if (tilt || g.rng.chance(pFight)) stance = 'fight';
  else if (adv < C.tradeBelow) stance = g.rng.chance(C.tradeShare) ? 'trade' : 'concede';
  else stance = g.rng.chance(C.contestShare) ? 'contest' : (g.rng.chance(0.5) ? 'trade' : 'concede');
  s.objStance[k] = { inst, stance, retreats: 0, adv, tilt };
  return s.objStance[k];
}

function mk(g, kind, pri, extra = {}) { return { kind, pri, since: g.t, until: g.t + (extra.dur || 60), ...extra }; }

function choosePlan(g, s) {
  const t = g.t, E = g.sides[1 - s.idx];
  const my = available(g, s), en = alive(E);
  const ph = phase(g);
  const lead = sideLead(g, s.idx);
  const buffed = s.baronUntil > t || s.elderUntil > t;
  const cands = [];

  // 장면 효과로 정해진 계획
  if (s.force && s.force.until > t) {
    const f = s.force;
    if (f.kind === 'objTake' && g.obj[f.key] && g.obj[f.key].alive) cands.push(mk(g, 'objTake', 9.5, { key: f.key, dur: f.until - t, forced: true }));
    if (f.kind === 'siege') { const tg = nearestStructure(g, s, f.near); if (tg) cands.push(mk(g, 'siege', 9.5, { target: tg, lane: tg.lane, dur: f.until - t })); }
    if (f.kind === 'nexus') cands.push(mk(g, 'nexus', 9.6, { dur: f.until - t }));
  }

  // 1) 넥서스 공성
  if (baseOpen(E) && my.length >= 3) {
    const advN = my.length - en.length;
    const lateOk = t >= CONFIG.match.midEnd || buffed;
    // 크게 앞선 팀은 인원이 같아도 기지가 열리면 끝내러 간다 (오브젝트를 돌며 시간을 끌지 않음)
    const closeOut = lateOk && advN >= 0 && lead >= SIM().closeLead;
    if (advN >= 3 || en.length <= 1 || closeOut || (lateOk && (advN >= 2 || (buffed && advN >= 0) || (nexusAttackable(g, s.idx) && advN >= 1)))) cands.push(mk(g, 'nexus', 9, { dur: 50 }));
  }
  // 1-2) 크게 앞선 후반: 억제기가 되살아나 기지가 닫혀 있어도, 드러난 억제기부터 다시 민다 (오브젝트 싸움만 반복하지 않게)
  if (!baseOpen(E) && my.length >= 4 && my.length >= en.length && t >= SIM().reopenAt && lead >= SIM().closeLead) {
    const inh = attackableStructures(g, s.idx).find(x => x.kind === 'inhib');
    if (inh) cands.push(mk(g, 'siege', 9, { target: inh, lane: inh.lane, dur: 50 }));
  }
  // 2) 기지 수비
  const baseThreat = E.players.filter(p => p.alive && geo.inBase(s.idx, p.x, p.y)).length;
  if (baseThreat >= 2 && my.length >= 1) cands.push(mk(g, 'defend', 8.8, { target: { pos: geo.nexusPos(s.idx) }, dur: 25 }));
  // 3) 상대 오브젝트 처치 중 → 견제 또는 반대편 교환
  for (const k of ['elder', 'baron', 'dragon', 'herald', 'grubs', 'atakhan']) {
    const o = g.obj[k];
    if (!o.alive || !o.prog || o.prog.side === s.idx) continue;
    if (s.concede && s.concede[k] > t) continue;
    if (objCooling(g, s, k)) continue;
    const pit = geo.OBJ_POS[k];
    if (BIG_OBJ.includes(k)) {
      // 스탠스대로: 정면 승부면 전원 견제, 견제면 정글+1명이 스틸만, 교환이면 반대편, 포기면 아무것도
      const st = stanceOf(g, s, k);
      // 장로는 4명 이상 모였을 때만 정면으로 (2~3명이 들어가 잘리는 소규모 교전 대신 교환·수비)
      if (st.stance === 'fight' && !(k === 'elder' && my.length < 4)) cands.push(mk(g, 'objContest', 8 + OBJ_VALUE[k] / 10, { key: k, parts: my.map(p => p.pid), dur: 40 }));
      else if (st.stance === 'fight' && ph !== 'early') { const tg = farStructure(g, s, pit); if (tg) cands.push(mk(g, 'siege', 6.6, { target: tg, lane: tg.lane, dur: 45, trade: true })); }
      else if (st.stance === 'contest') {
        const jg = my.find(p => p.pos === 'JGL');
        const crew = my.filter(p => p !== jg).sort((a, b) => distTo(a, pit) - distTo(b, pit)).slice(0, 1);
        if (jg) crew.unshift(jg);
        if (crew.length && crew.some(p => distTo(p, pit) < 0.45)) cands.push(mk(g, 'objContest', 7.9, { key: k, parts: crew.map(p => p.pid), dur: 30, steal: true }));
      } else if (st.stance === 'trade' && ph !== 'early') { const tg = farStructure(g, s, pit); if (tg) cands.push(mk(g, 'siege', 6.6, { target: tg, lane: tg.lane, dur: 45, trade: true })); }
      continue;
    }
    const helpers = ph === 'early' && k !== 'elder' && k !== 'baron' ? objCrew(g, s, k) : my;
    const r = ratioNear(g, s, pit, 0.35, helpers);
    const need = k === 'elder' ? 0.55 : k === 'baron' ? 0.7 : ph === 'early' ? 1.05 : 0.9;
    const reach = helpers.filter(p => distTo(p, pit) < 0.45).length;
    // 견제 여부는 상대가 처치를 시작할 때 한 번만 정한다 (매 틱 다시 굴리지 않음)
    const memo = s.contestMemo[k];
    if (!memo || memo.start !== o.prog.start) s.contestMemo[k] = { start: o.prog.start, yes: g.rng.chance(clamp((r - need + 0.25) / 0.6, 0.04, 0.9)) };
    if (s.contestMemo[k].yes && reach >= Math.min(2, helpers.length)) cands.push(mk(g, 'objContest', 8 + OBJ_VALUE[k] / 10, { key: k, parts: helpers.map(p => p.pid), dur: 40 }));
    else if (ph !== 'early') { const tg = farStructure(g, s, pit); if (tg) cands.push(mk(g, 'siege', 6.5, { target: tg, lane: tg.lane, dur: 45, trade: true })); }
  }
  // 4) 오브젝트 준비·처치
  for (const k of ['elder', 'baron', 'dragon', 'herald', 'grubs', 'atakhan']) {
    const o = g.obj[k];
    if (o.done) continue;
    const soon = o.alive || (o.next !== null && o.next - t <= SIM().setupLead && o.next - t > 0);
    if (!soon) continue;
    if (s.concede && s.concede[k] > t) continue;
    if (o.prog && o.prog.side !== s.idx) continue;
    if (o.alive && objCooling(g, s, k) && !(s.plan && s.plan.key === k)) continue;
    const big = BIG_OBJ.includes(k);
    const st = big ? stanceOf(g, s, k) : null;
    const pitK = geo.OBJ_POS[k];
    const enemyNearPit = E.players.filter(p => p.alive && distTo(p, pitK) < 0.4).length;
    if (big && (st.stance === 'trade' || st.stance === 'concede')) {
      // 교환: 상대가 오브젝트로 모이면 반대편 구조물 / 포기: 정비. 단 상대가 아무도 없으면 공짜로 먹는다
      if (st.stance === 'trade' && ph !== 'early') { const tg = farStructure(g, s, pitK); if (tg) cands.push(mk(g, 'siege', 6.4, { target: tg, lane: tg.lane, dur: 45, trade: true })); }
      if (!(o.alive && enemyNearPit === 0 && my.length >= Math.max(3, en.length))) continue;   // 공짜로 먹는 것도 인원이 밀리지 않을 때만
    }
    // 상대가 이미 처치하러 들어가는 중이면 견제 여부를 한 번만 정한다
    const ep = E.plan;
    if (!big && o.alive && ep && ep.kind === 'objTake' && ep.key === k && !(s.plan && s.plan.kind === 'objTake' && s.plan.key === k)) {
      const m = s.contestMemo['in-' + k];
      if (!m || m.since !== ep.since) s.contestMemo['in-' + k] = { since: ep.since, yes: g.rng.chance(clamp((ratioNear(g, s, geo.OBJ_POS[k], 0.4) - 0.9 + 0.25) / 0.6, 0.04, 0.85)) };
      if (!s.contestMemo['in-' + k].yes) continue;
    }
    const crew = (ph === 'early' && k !== 'baron' && k !== 'elder') ? objCrew(g, s, k) : my.filter(p => !(s.sideLaners || []).includes(p.pid) || k === 'baron' || k === 'elder');
    if (crew.length < (k === 'grubs' || k === 'dragon' ? 2 : k === 'elder' ? 4 : 3)) continue;
    const pit = geo.OBJ_POS[k];
    const r = ratioNear(g, s, pit, 0.4, crew);
    let want = OBJ_VALUE[k] / 10;
    if (k === 'dragon' && (s.dragons.length >= 3 || E.dragons.length >= 3)) want += 0.3;
    if (k === 'baron' && t < 1380) want -= 0.2;
    if (s.idx === 0 ? g.lane.BOT > 6 : g.lane.BOT < -6) want += k === 'dragon' ? 0.15 : 0;
    const enemyAtPit = E.players.filter(p => p.alive && distTo(p, pit) < 0.13).length;
    // 대치: 오래 버티면 한쪽이 먼저 들어간다
    const hold = s.plan && s.plan.kind === 'objSetup' && s.plan.key === k ? t - s.plan.since : 0;
    // 진입 점수(히스테리시스): 이미 들어가 있으면 0.4 아래로 떨어져야 빠지고, 밖이면 0.6 이상이어야 들어간다
    const H = SIM().stance;
    const inNow = s.plan && s.plan.kind === 'objTake' && s.plan.key === k;
    const score = clamp((r - H.scoreBase) / H.scoreSpan, 0, 1) + (st && st.stance === 'fight' ? H.fightBonus : 0) + (st && st.tilt ? H.fightBonus : 0);
    let commit = inNow ? score >= H.exitScore : (score >= H.enterScore || (enemyAtPit === 0 && r >= 0.8) || (hold > 20 && hold > (s.holdPatience || 45) && r >= 0.85));
    if (st && st.stance === 'contest' && enemyAtPit > 0 && !inNow) commit = false;   // 견제 스탠스는 정면으로 들어가지 않는다
    if (r < 0.7 && enemyAtPit >= 2 && !(st && st.stance === 'fight')) continue;
    const pri = 6 + want + (o.alive ? 0.3 : 0);
    if (!o.alive) cands.push(mk(g, 'objSetup', pri, { key: k, parts: crew.map(p => p.pid), dur: 75 }));
    else if (commit) cands.push(mk(g, 'objTake', pri + 0.4, { key: k, parts: crew.map(p => p.pid), dur: 80 }));
    else cands.push(mk(g, 'objSetup', pri, { key: k, parts: crew.map(p => p.pid), dur: 40 }));
  }
  // 5) 전령 사용
  if (s.heraldEye && s.heraldEye.until > t && ph !== 'early') {
    const lane = ['MID', 'TOP', 'BOT'].find(l => { const tg = nextLaneStructure(g, s.idx, l); return tg && tg.kind === 'tower'; });
    if (lane) cands.push(mk(g, 'herald', 6.6, { lane, dur: 70 }));
  }
  // 6) 공성: 버프 / 교전 승리 직후 / 인원 우세 / 후반 웨이브
  if (ph !== 'early' || (s.lastWin && t - s.lastWin.t <= 15 && s.lastWin.kills >= 2)) {
    const advN = my.length - en.length;
    let why = 0;
    if (buffed) why = 7.4;
    else if (s.lastWin && t - s.lastWin.t <= 20 && s.lastWin.kills >= 2) why = 7.1;
    else if (advN >= 2) why = 6.9;
    else if (ph === 'late' && lead > 3000 && g.rng.chance(0.08)) why = 5.5;
    else if (ph !== 'early' && g.rng.chance(ph === 'late' ? 0.05 : 0.025)) why = 4.5;
    if (why && my.length >= 3) {
      const ref = s.lastWin && t - s.lastWin.t <= 20 ? s.lastWin.pos : centroid(my);
      const tg = nearestStructure(g, s, ref);
      if (tg) cands.push(mk(g, 'siege', why, { target: tg, lane: tg.lane, dur: buffed ? 70 : 50 }));
    }
  }
  // 7) 구조물 수비
  for (const tg of attackableStructures(g, 1 - s.idx)) {
    const threat = E.players.filter(p => p.alive && distTo(p, tg.pos) < 0.12);
    const need = ph === 'early' ? 3 : 2;
    if (threat.length >= need || (threat.length && (tg.kind === 'inhib' || tg.kind === 'nexusTower'))) {
      const helpers = my.filter(p => distTo(p, tg.pos) < 0.5);
      const r = ratioNear(g, s, tg.pos, 0.2, helpers);
      if (helpers.length && (r >= 0.7 || tg.kind !== 'tower')) cands.push(mk(g, 'defend', 6 + (tg.kind === 'tower' ? tg.idx * 0.3 : 1.2), { target: tg, lane: tg.lane, dur: 25, parts: helpers.map(p => p.pid) }));
    }
  }
  // 8) 끊기: 고립된 적
  if (ph !== 'early') {
    for (const v of en) {
      if (E.players.some(q => q !== v && q.alive && pdist(q, v) < 0.25)) continue;
      const hunters = my.filter(p => pdist(p, v) < 0.35 && !(s.sideLaners || []).includes(p.pid));
      if (hunters.length >= 2 && !geo.inBase(E.idx, v.x, v.y)) { cands.push(mk(g, 'pick', 5.2, { targetPid: v.pid, parts: hunters.slice(0, 3).map(p => p.pid), dur: 20 })); break; }
    }
  }
  // 9) 기본
  if (ph === 'early') cands.push(mk(g, 'laning', 1, { dur: 9999 }));
  else cands.push(mk(g, s.comp.split >= 7 && ph === 'late' ? 'split131' : 'midGroup', 1, { dur: 9999 }));
  cands.sort((a, b) => b.pri - a.pri);
  return cands[0];
}

// 초반 오브젝트 담당: 드래곤 = 정글·바텀 듀오(+미드), 유충·전령 = 정글·미드(+탑)
function objCrew(g, s, k) {
  const pos = k === 'dragon' || k === 'elder' ? ['JGL', 'ADC', 'SUP', 'MID'] : ['JGL', 'MID', 'TOP'];
  return pos.map(p => byPos(s, p)).filter(p => p.alive && !(p.chan && p.chan.kind === 'recall'));
}
function centroid(ps) { return [ps.reduce((a, p) => a + p.x, 0) / ps.length, ps.reduce((a, p) => a + p.y, 0) / ps.length]; }
function nearestStructure(g, s, ref) {
  const list = attackableStructures(g, s.idx).filter(t => t.kind !== 'nexus');
  if (!list.length) return null;
  return list.sort((a, b) => Math.hypot(a.pos[0] - ref[0], a.pos[1] - ref[1]) - Math.hypot(b.pos[0] - ref[0], b.pos[1] - ref[1]))[0];
}
function farStructure(g, s, ref) {
  const list = attackableStructures(g, s.idx).filter(t => t.kind === 'tower' || t.kind === 'inhib');
  if (!list.length) return null;
  return list.sort((a, b) => Math.hypot(b.pos[0] - ref[0], b.pos[1] - ref[1]) - Math.hypot(a.pos[0] - ref[0], a.pos[1] - ref[1]))[0];
}

// 사이드 라이너: 14분 이후 1~2명
function chooseSideLaners(g, s) {
  if (phase(g) === 'early') return [];
  const plan = s.plan;
  if (plan && plan.pri >= 7) return [];
  const top = byPos(s, 'TOP');
  // 공성·넥서스 공성 중 그 자리에 와 있는 탑 선수는 사이드로 빼지 않는다 (공성 도중 혼자 빠지는 문제)
  if (plan && (plan.kind === 'siege' || plan.kind === 'nexus') && !plan.trade) {
    const at = plan.target ? plan.target.pos : geo.nexusPos(1 - s.idx);
    if (top.alive && distTo(top, at) < SIM().siegeChainRadius * 1.5) return [];
  }
  const out = [];
  const lanes = sideLanesFor(g, s);
  if (top.alive) out.push(top.pid);
  if (plan && plan.kind === 'split131') {
    const cand = ['MID', 'ADC', 'JGL'].map(p => byPos(s, p)).filter(p => p.alive).sort((a, b) => trait(b, 'split') - trait(a, 'split'))[0];
    if (cand) out.push(cand.pid);
  }
  s.sideLaneOf = {};
  out.forEach((pid, i) => { s.sideLaneOf[pid] = lanes[i % lanes.length]; });
  return out;
}
function sideLanesFor(g, s) {
  // 상대 구조물이 더 많이 남은 사이드부터
  const E = g.sides[1 - s.idx];
  const left = l => E.towers[l].filter(h => h > 0).length + (E.inhibs[l].alive ? 1 : 0);
  return ['TOP', 'BOT'].sort((a, b) => left(b) - left(a) || (a === 'TOP' ? -1 : 1));
}

// ---------------- 선수 임무 ----------------
function setTask(p, kind, target, extra = {}) { p.task = { kind, target: target ? [geo.clamp01(target[0]), geo.clamp01(target[1])] : [p.x, p.y], label: TASK_KO[kind], ...extra }; }
const own = (side, d) => (side === 0 ? -d : d);   // 라인 s 방향 아군 쪽 오프셋

function assign(g, s, p) {
  const t = g.t, S = SIM();
  if (!p.alive) { p.task = { kind: 'dead', target: [p.x, p.y], label: TASK_KO.dead }; return; }
  if (p.chan) return; // 채널링 중에는 제자리
  if (p.fightId) { const f = g.fights.find(x => x.id === p.fightId); if (f) { setTask(p, 'fight', jit(f.center, p, 0.012)); return; } p.fightId = null; }
  if (p.flee) {
    if (t >= p.fleeUntil) p.flee = false;
    else { setTask(p, 'retreat', retreatPoint(g, p)); return; }
  }
  // 귀환
  if (needRecall(g, s, p)) { doRecall(g, p); return; }
  if (p.avoidUntil > t && !(s.plan && s.plan.pri >= 8)) {
    // 오브젝트를 두고 대치하다 불리해 물러나는 경우는 교전 거리 밖으로만 물러난다 (포탑까지 가지 않음). 그 밖의 상황(라인전 등)은 기존대로 포탑 쪽 후퇴
    const objy = s.plan && ['objContest', 'objTake', 'objSetup'].includes(s.plan.kind) && (!s.plan.parts || s.plan.parts.includes(p.pid)) && !(s.sideLaners || []).includes(p.pid);
    setTask(p, 'retreat', objy ? avoidPoint(g, p) : retreatPoint(g, p)); return;
  }

  const plan = s.plan;
  const inPlan = plan && (!plan.parts || plan.parts.includes(p.pid)) && !(s.sideLaners || []).includes(p.pid);
  const idx = s.players.indexOf(p);
  if (plan && inPlan && plan.kind !== 'laning' && plan.kind !== 'midGroup' && plan.kind !== 'split131') {
    switch (plan.kind) {
      case 'objSetup': {
        // 장로 준비: 4명이 모임 지점에 모인 뒤 함께 올라간다 (하나씩 도착해 소규모 교전으로 잘리지 않게)
        if (plan.key === 'elder' && !plan.gathered) {
          const crew = (plan.parts || []).map(id => g.byId[id]).filter(q => q && q.alive);
          const gp = geo.setupPoint(s.idx, plan.key, 2, SIM().stance.groupDist);
          const near = crew.filter(q => Math.hypot(q.x - gp[0], q.y - gp[1]) < SIM().stance.groupR).length;
          if (crew.length >= 4 && near >= Math.min(4, crew.length)) plan.gathered = true;
          else if (crew.length >= 4) return goTask(g, p, 'objSetup', geo.setupPoint(s.idx, plan.key, idx, SIM().stance.groupDist), { key: plan.key, gather: true });
        }
        // 강가 장악: 우세하면 둥지 앞 강가를 잡고(크게 우세하면 상대 대기 지점까지 밀어냄), 열세면 더 뒤로 빠진다
        const mode = setupMode(g, s, plan);
        if (mode === 'push') {
          const E = g.sides[1 - s.idx], pit = geo.OBJ_POS[plan.key];
          const tgt = E.players.filter(q => q.alive && distTo(q, pit) < SIM().river.pushR);
          if (tgt.length) {
            const cx = tgt.reduce((a, q) => a + q.x, 0) / tgt.length, cy = tgt.reduce((a, q) => a + q.y, 0) / tgt.length;
            return goTask(g, p, 'objSetup', [cx + (idx - 2) * 0.015, cy], { key: plan.key, push: true });
          }
        }
        if (mode === 'control' || mode === 'push') return goTask(g, p, 'objSetup', geo.riverPoint(plan.key, idx, SIM().river.controlDist), { key: plan.key, control: true });
        return goTask(g, p, 'objSetup', geo.setupPoint(s.idx, plan.key, idx, mode === 'yield' ? SIM().river.yieldDist : 0.12), { key: plan.key });
      }
      case 'objTake': return goTask(g, p, 'objTake', geo.pitPoint(plan.key, idx), { key: plan.key });
      case 'objContest': {
        // 장로·바론 정면 견제: 먼저 온 선수는 준비 지점에서 4명이 모일 때까지 기다렸다 함께 들어간다 (하나씩 들어가 잘리지 않게)
        const o = g.obj[plan.key];
        if (['elder', 'baron'].includes(plan.key) && !plan.steal && o && o.prog && o.prog.val < SIM().stance.groupUntilProg) {
          const crew = (plan.parts || []).map(id => g.byId[id]).filter(q => q && q.alive);
          const need = Math.min(4, crew.length);
          const gp = geo.setupPoint(s.idx, plan.key, 2, SIM().stance.groupDist);
          const near = crew.filter(q => Math.hypot(q.x - gp[0], q.y - gp[1]) < SIM().stance.groupR || distTo(q, geo.OBJ_POS[plan.key]) < 0.16).length;
          if (crew.length >= 4 && near < need) return goTask(g, p, 'objContest', geo.setupPoint(s.idx, plan.key, idx, SIM().stance.groupDist), { key: plan.key, gather: true });
        }
        return goTask(g, p, 'objContest', geo.pitPoint(plan.key, idx + 2), { key: plan.key });
      }
      case 'siege': return siegeTask(g, s, p, plan.target, idx);
      case 'nexus': {
        const list = attackableStructures(g, s.idx);
        const tg = list.find(x => x.kind === 'nexus') || list.find(x => x.kind === 'nexusTower') || nearestStructure(g, s, [p.x, p.y]);
        if (tg) return goTask(g, p, 'nexus', approach(tg.pos, s.idx, 0.02, idx), { struct: tg });
        break;
      }
      case 'defend': return goTask(g, p, 'defend', approach(plan.target.pos, 1 - s.idx, -0.03, idx));
      case 'pick': { const v = g.byId[plan.targetPid]; if (v && v.alive) return goTask(g, p, 'pick', [v.x, v.y], { targetPid: v.pid }); break; }
      case 'herald': {
        const tg = nextLaneStructure(g, s.idx, plan.lane);
        if (!tg) break;
        const spot = geo.pointOnLane(plan.lane, tg.s + own(s.idx, 0.07));
        const holder = byPos(s, 'JGL').alive ? byPos(s, 'JGL') : alive(s)[0];
        if (p === holder && distTo(p, spot) < 0.03 && s.heraldEye) { summonHerald(g, p, plan.lane); s.plan = mk(g, 'siege', 6.8, { target: tg, lane: plan.lane, dur: 50 }); setTask(p, 'herald', [p.x, p.y], { lane: plan.lane, still: true }); return; }
        return goTask(g, p, 'herald', jit(spot, p, 0.015), { lane: plan.lane });
      }
    }
  }
  // 기본 역할
  if (phase(g) === 'early') return laningRole(g, s, p, idx);
  if ((s.sideLaners || []).includes(p.pid)) return sideRole(g, s, p, s.sideLaneOf[p.pid] || 'TOP');
  if (p.pos === 'JGL' && !(plan && plan.pri >= 5) && junglerFarms(g, s)) return jungleRoute(g, s, p);
  return groupRole(g, s, p, idx);
}

function jit(pt, p, a) { const k = (p.side * 0.5 + POS_I[p.pos] * 0.2) % 1; return [pt[0] + Math.cos(k * 6.28) * a, pt[1] + Math.sin(k * 6.28) * a]; }
const POS_I = { TOP: 0, JGL: 1, MID: 2, ADC: 3, SUP: 4 };
function approach(pos, attSide, d, i = 0) {
  // 구조물 앞 (공격 팀 기지 쪽으로 d만큼)
  const n = geo.nexusPos(attSide);
  const dx = n[0] - pos[0], dy = n[1] - pos[1], L = Math.hypot(dx, dy) || 1;
  const sp = ((i % 5) - 2) * 0.012;
  return [pos[0] + dx / L * d - dy / L * sp, pos[1] + dy / L * d + dx / L * sp];
}

function goTask(g, p, kind, target, extra = {}) {
  setTask(p, kind, target, extra);
  maybeTeleport(g, p);
}

function siegeTask(g, s, p, tg, idx) {
  if (!tg) return groupRole(g, s, p, idx);
  if (tg.kind === 'tower' || tg.kind === 'inhib') {
    const w = g.waves[tg.lane];
    const waveThere = s.idx === 0 ? w.atRed : w.atBlue;
    const buffed = s.baronUntil > g.t || s.elderUntil > g.t;
    if (waveThere || tg.kind === 'inhib' || buffed) return goTask(g, p, 'siege', approach(tg.pos, s.idx, 0.025, idx), { struct: tg });
    // 웨이브와 함께 전진
    const front = geo.pointOnLane(tg.lane, w.s + own(s.idx, 0.012));
    return goTask(g, p, 'siege', jit(front, p, 0.015), { struct: tg });
  }
  return goTask(g, p, 'siege', approach(tg.pos, s.idx, 0.02, idx), { struct: tg });
}

function laneFront(g, s, lane, back = 0.025) {
  const w = g.waves[lane];
  return geo.pointOnLane(lane, w.s + own(s.idx, back));
}

function laningRole(g, s, p, idx) {
  if (p.pos === 'JGL') return jungleRoute(g, s, p);
  const lane = LANE_OF[p.pos];
  // 상대 정글이 근처면 체력이 낮을 때 물러난다
  const ej = byPos(g.sides[1 - s.idx], 'JGL');
  const back = ej.alive && pdist(ej, p) < 0.15 && p.hp < 0.6 ? 0.07 : p.pos === 'SUP' ? 0.032 : 0.025;
  let target = laneFront(g, s, lane, back);
  if (g.t < 80) target = geo.pointOnLane(lane, 0.5 + own(s.idx, 0.12));
  setTask(p, 'lane', jit(target, p, 0.008), { lane });
  maybeTeleport(g, p);
}

function sideRole(g, s, p, lane) {
  const E = g.sides[1 - s.idx];
  const threats = E.players.filter(q => q.alive && pdist(q, p) < 0.16).length;
  const allies = s.players.filter(q => q.alive && q !== p && pdist(q, p) < 0.2).length;
  if (threats >= 2 && threats > allies + 1) { setTask(p, 'retreat', retreatPoint(g, p)); return; }
  const tg = nextLaneStructure(g, s.idx, lane);
  const w = g.waves[lane];
  const atStruct = tg && (s.idx === 0 ? w.atRed : w.atBlue);
  const target = atStruct ? approach(tg.pos, s.idx, 0.025, 0) : laneFront(g, s, lane, 0.012);
  setTask(p, 'side', target, { lane });
  maybeTeleport(g, p);
}

function groupRole(g, s, p, idx) {
  // 미드 웨이브 근처에서 그룹 (오브젝트가 곧 나오면 그쪽 강가 근처)
  const lane = 'MID';
  const tg = nextLaneStructure(g, s.idx, lane);
  const w = g.waves[lane];
  let target;
  if (tg && (s.idx === 0 ? w.atRed : w.atBlue) && alive(s).length >= alive(g.sides[1 - s.idx]).length) target = approach(tg.pos, s.idx, 0.03, idx);
  else target = geo.pointOnLane(lane, w.s + own(s.idx, 0.06 + (idx % 3) * 0.015));
  setTask(p, 'group', jit(target, p, 0.014), { lane });
  maybeTeleport(g, p);
}

function junglerFarms(g, s) {
  if (g.t % 150 < 75) return false;
  return !['baron', 'dragon', 'elder', 'herald'].some(k => g.obj[k].alive || (g.obj[k].next !== null && g.obj[k].next - g.t < 70));
}

// 정글 동선: 아군 캠프 순서대로, 도착 후 정리 시간, 그 뒤 갱킹 판단
const ROUTES = [['red', 'krugs', 'raptors', 'wolves', 'blue', 'gromp'], ['blue', 'gromp', 'wolves', 'raptors', 'red', 'krugs']];
function jungleRoute(g, s, p) {
  const S = SIM(), t = g.t;
  const J = p.jg || (p.jg = { route: ROUTES[g.rng.int(0, 1)], i: 0, clearUntil: 0, campAt: {}, gank: null, reached: false });
  // 갱킹 진행 중
  if (J.gank) {
    const v = g.byId[J.gank.targetPid];
    if (!v.alive || t > J.gank.until || v.flee) {
      if (J.gank.reached && v.alive && !J.gank.fought) emit(g, { type: 'gankFail', side: s.idx, pid: p.pid, lane: J.gank.lane, pos: [p.x, p.y], region: geo.regionOf(p.x, p.y), parts: [p.pid, v.pid] });
      J.gank = null;
    } else {
      if (pdist(p, v) < 0.1) J.gank.reached = true;
      if (p.lastFightT && p.lastFightT >= J.gank.start) J.gank.fought = true;
      return goTask(g, p, 'gank', [v.x, v.y], { lane: J.gank.lane, targetPid: v.pid });
    }
  }
  // 캠프 정리 중
  if (J.clearUntil > t) { setTask(p, 'camp', [p.x, p.y], { camp: J.route[J.i % 6] }); return; }
  // 갱킹 판단 (첫 정글 돌기 이후)
  if (t >= 200 && t < CONFIG.match.laningEnd + 300 && (J.lastGank || 0) + 70 <= t) {
    const opp = gankTarget(g, s, p);
    if (opp && g.rng.chance(0.18 * (0.6 + p.st.decision / 150))) {
      J.gank = { targetPid: opp.v.pid, lane: opp.lane, until: t + 35, start: t, reached: false };
      J.lastGank = t;
      return goTask(g, p, 'gank', [opp.v.x, opp.v.y], { lane: opp.lane, targetPid: opp.v.pid });
    }
  }
  // 다음 캠프 (재생성된 캠프만)
  for (let k = 0; k < 6; k++) {
    const id = J.route[J.i % 6];
    if (!J.campAt[id] || t >= J.campAt[id]) break;
    J.i++;
  }
  const id = J.route[J.i % 6];
  const cp = geo.campPos(s.idx, id);
  if (distTo(p, cp) < 0.02) {
    const clearSec = (S.campClear && S.campClear[id]) || S.campClearSec;
    J.clearUntil = t + clearSec;
    J.campAt[id] = t + clearSec + S.campRespawn;
    J.i++;
    setTask(p, 'camp', cp, { camp: id });
    return;
  }
  setTask(p, 'camp', cp, { camp: id });
}
function gankTarget(g, s, p) {
  const E = g.sides[1 - s.idx];
  let best = null, bv = 0;
  for (const lane of ['TOP', 'MID', 'BOT']) {
    const vs = E.players.filter(q => q.alive && LANE_OF[q.pos] === lane && q.task && q.task.kind === 'lane');
    if (!vs.length) continue;
    const v = vs.reduce((a, b) => (a.hp < b.hp ? a : b));
    const d = pdist(p, v);
    if (d > 0.45) continue;
    // 상대가 앞으로 나와 있을수록(웨이브가 우리 쪽) 갱킹 각
    const w = g.waves[lane].s;
    const over = s.idx === 0 ? 0.5 - w : w - 0.5;
    const val = (1.3 - v.hp) + over * 4 + (lane === 'BOT' ? 0.15 : 0) - d;
    if (val > bv) { bv = val; best = { v, lane }; }
  }
  return bv > 0.5 ? best : null;
}

// ---------------- 귀환·후퇴·텔레포트 ----------------
function needRecall(g, s, p) {
  const S = SIM();
  if (p.task && p.task.kind === 'recall') return distTo(p, geo.fountain(p.side)) > 0.05;
  if (distTo(p, geo.fountain(p.side)) < 0.06) return false;
  const important = s.plan && s.plan.pri >= 7.5 && (!s.plan.parts || s.plan.parts.includes(p.pid));
  if (p.hp < S.recallHp && !(important && p.hp > 0.18)) return true;
  if (important) return false;
  const unspent = p.gold - p.spent;
  if (unspent >= nextItemCost(p) + S.recallGoldExtra) {
    if (s.plan && s.plan.pri >= 6 && (!s.plan.parts || s.plan.parts.includes(p.pid))) return false;
    const soon = ['dragon', 'baron', 'elder', 'herald', 'grubs'].some(k => { const o = g.obj[k]; return !o.done && o.next !== null && o.next - g.t > 0 && o.next - g.t < 40; });
    return !soon || g.t < CONFIG.match.laningEnd;
  }
  return false;
}
function doRecall(g, p) {
  const S = SIM();
  const enemyNear = g.sides[1 - p.side].players.some(q => q.alive && pdist(q, p) < 0.12);
  if (!enemyNear) {
    const buffed = g.sides[p.side].baronUntil > g.t;
    p.chan = { kind: 'recall', until: g.t + (buffed ? S.recallChannelBaron : S.recallChannel), dest: geo.fountain(p.side) };
    setTask(p, 'recall', [p.x, p.y]);
  } else setTask(p, 'recall', retreatPoint(g, p));
}
// 교전을 피해 물러날 때(전력이 불리하지만 쫓기지는 않는 상황): 적과 교전 거리 밖으로 조금만 물러나 대치한다.
// 포탑·우물까지 가는 후퇴(retreatPoint)는 도망(flee)·귀환에만 쓴다 (버그 신고 374635097: 쫓아오지 않는데 전원이 먼 포탑까지 빠짐)
export function avoidPoint(g, p) {
  if (p.avoidPt && p.avoidPt.until === p.avoidUntil) return p.avoidPt.pt;      // 같은 회피 구간에서는 같은 자리를 유지 (적이 움직일 때마다 방향을 바꾸지 않는다)
  const pt = avoidPointNow(g, p);
  p.avoidPt = { pt, until: p.avoidUntil };
  return pt;
}
function avoidPointNow(g, p) {
  const S = SIM();
  const E = g.sides[1 - p.side].players.filter(e => e.alive && Math.hypot(e.x - p.x, e.y - p.y) < 0.3);
  if (!E.length) return [p.x, p.y];
  const cx = E.reduce((a, e) => a + e.x, 0) / E.length, cy = E.reduce((a, e) => a + e.y, 0) / E.length;
  const d = Math.hypot(p.x - cx, p.y - cy), want = S.engageRange + S.avoidGap;
  if (d >= want) return [p.x, p.y];
  const home = retreatPoint(g, p), step = want - d;
  // 기본은 아군 포탑 쪽, 그 방향이 적 쪽이면 적의 반대 방향으로
  let t = geo.stepToward(p.x, p.y, home[0], home[1], step);
  if (Math.hypot(t[0] - cx, t[1] - cy) < d) t = geo.stepToward(p.x, p.y, p.x + (p.x - cx), p.y + (p.y - cy), step);
  return t;
}
export function retreatPoint(g, p) {
  // 가장 가까운 아군 포탑(지금 위치보다 기지에서 멀지 않은 것) 바로 뒤, 없으면 우물.
  // 1차 포탑 앞에서 물러날 때 2차 포탑까지 가지 않게, 바로 옆 포탑도 후보로 본다 (버그 신고 56409656: 1차↔2차 왕복)
  const s = g.sides[p.side];
  const nx = geo.nexusPos(p.side);
  const meBase = Math.hypot(p.x - nx[0], p.y - nx[1]);
  let best = geo.fountain(p.side), bd = Infinity;
  const consider = pt => {
    const toBase = Math.hypot(pt[0] - nx[0], pt[1] - nx[1]);
    if (toBase > meBase + SIM().retreatSlack) return;          // 적진 쪽 포탑은 제외
    const d = distTo(p, pt);
    if (d < bd) { bd = d; best = geo.stepToward(pt[0], pt[1], nx[0], nx[1], SIM().retreatBehind); }
  };
  for (const l of geo.LANES) for (let i = 0; i < 3; i++) if (s.towers[l][i] > 0) consider(geo.towerPos(p.side, l, i));
  return best;
}

function maybeTeleport(g, p) {
  const S = SIM();
  if (p.spells[1] !== 'SummonerTeleport' || g.t < (p.tpAt || 0) || g.t < 240) return;
  const tgt = p.task.target;
  if (distTo(p, tgt) < 0.5) return;
  const s = g.sides[p.side];
  // 목적지: 아군 포탑·와드·아군 미니언(웨이브)
  const dests = [];
  for (const l of geo.LANES) for (let i = 0; i < 3; i++) if (s.towers[l][i] > 0) dests.push({ pt: geo.towerPos(p.side, l, i), via: 'tower' });
  for (const w of s.wards) dests.push({ pt: [w.x, w.y], via: 'ward' });
  for (const l of geo.LANES) dests.push({ pt: geo.pointOnLane(l, g.waves[l].s + own(p.side, 0.01)), via: 'minion' });
  let best = null, bd = 0.12;
  for (const d of dests.filter(d => tpDestValid(g, p, d.pt))) { const dd = Math.hypot(d.pt[0] - tgt[0], d.pt[1] - tgt[1]); if (dd < bd) { bd = dd; best = d; } }
  if (!best) return;
  if (g.sides[1 - p.side].players.some(q => q.alive && pdist(q, p) < 0.1)) return;
  p.chan = { kind: 'tp', until: g.t + S.tpChannel, dest: best.pt.slice(), via: best.via };
  p.tpAt = g.t + S.tpCooldown;
  emit(g, { type: 'tpStart', pid: p.pid, side: p.side, pos: [p.x, p.y], dest: best.pt.slice(), via: best.via, parts: [p.pid] });
}

// 텔레포트 목적지: 아군 포탑·와드·아군 미니언(웨이브) 근처만
export function tpDestValid(g, p, pt) {
  const s = g.sides[p.side];
  const near = (q, r) => Math.hypot(q[0] - pt[0], q[1] - pt[1]) <= r;
  for (const l of geo.LANES) for (let i = 0; i < 3; i++) if (s.towers[l][i] > 0 && near(geo.towerPos(p.side, l, i), 0.02)) return true;
  if (s.wards.some(w => w.until > g.t && near([w.x, w.y], 0.02))) return true;
  for (const l of geo.LANES) if (near(geo.pointOnLane(l, g.waves[l].s), 0.07)) return true;
  return false;
}
// 채널링 완료 처리 (이동 전에 호출)
export function channels(g) {
  for (const p of g.sides[0].players.concat(g.sides[1].players)) {
    if (!p.alive || !p.chan) continue;
    if (g.t >= p.chan.until) {
      const c = p.chan;
      p.chan = null;
      if (c.kind === 'recall') { moveLog(g, p, 'recall', c.dest); p.task = { kind: 'walk', target: [p.x, p.y], label: TASK_KO.walk }; }
      else if (c.kind === 'tp') {
        if (tpDestValid(g, p, c.dest)) moveLog(g, p, 'tp', nav.snap(c.dest[0], c.dest[1]), { via: c.via });   // 도착 지점은 길 위로
        else emit(g, { type: 'tpCancel', pid: p.pid, side: p.side, pos: [p.x, p.y], parts: [p.pid] });
      }
    }
  }
}

// ---------------- 이동 ----------------
// 틱(5초)을 1초 단위로 나눠 포지션별 행동(behavior.goalFor) → 길찾기(nav) → 조향(behavior.steer).
// 1초마다 위치를 g.secLog에 남긴다 (화면 보간·검사기).
export function movement(g) {
  const S = SIM(), n = Math.round(dt());
  const all = g.sides[0].players.concat(g.sides[1].players);
  g.secLog = [];
  for (let k = 1; k <= n; k++) {
    const t = g.t - n + k;
    const seps = all.map(p => (p.alive && !p.chan ? separation(g.sides[p.side].players, p) : [0, 0]));
    all.forEach((p, i) => {
      if (!p.alive || p.chan || !p.task) { if (p.mv) { p.mv.vx = 0; p.mv.vy = 0; } return; }
      steer(g, p, t, S.moveSpeed * speedMult(g, p), seps[i]);
    });
    g.secLog.push({ t, ps: all.map(p => [p.x, p.y, p.alive ? 1 : 0]) });
  }
}
export function speedMult(g, p) {
  const S = SIM();
  let m = 1 + (trait(p, 'mobility') - 5) * 0.012 + Math.min(0.05, p.items.length * 0.01);
  if (p.flee) m += 0.03;
  return clamp(m, 0.9, S.maxSpeedMult);
}
