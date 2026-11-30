// 결과 재생: 선택 장면의 엔진 결과(참여 선수·위치·사망자·오브젝트·체력 변화)를 짧은 재생 대본으로 바꾼다.
// 이 파일은 화면(DOM)을 모른다 — 대본(steps)만 만들고, 그리는 일은 js/fx/stage.js 가 한다. (검사기가 노드에서 그대로 돌린다)
//   snapshotScene(g, scene)         선택 직전 상태를 찍는다 (참여자 위치·체력·점멸·궁, 오브젝트, 가까운 포탑)
//   completeSnapshot(g, snap, res)  판정 뒤, 킬에 관여한 선수가 빠졌으면 채운다
//   buildPlayback(snap, res)        { kind, steps, duration, deaths, actors, ... }
// 대본의 사망자는 res.kills 의 피해자와, 마지막 체력은 판정 뒤 실제 체력(res.wounds)과 같아야 한다 (tools/lib/match-checker.mjs 가 확인).
import * as geo from '../engine/mapgeo.js';
import { CONFIG } from '../config.js';

export const SIDE_COLOR = ['#5aa0ff', '#ff5a6a'];
const dd = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const toward = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const stepTo = (a, b, d) => { const L = dd(a, b) || 1; return toward(a, b, Math.min(1, d / L)); };
const away = (a, from, d) => { const L = dd(a, from) || 1; return clampXY([a[0] + (a[0] - from[0]) / L * d, a[1] + (a[1] - from[1]) / L * d]); };
const side = (a, b, d) => { const L = dd(a, b) || 1; const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; return clampXY([a[0] + nx * d, a[1] + ny * d]); };
const clampXY = p => [Math.min(0.97, Math.max(0.03, p[0])), Math.min(0.97, Math.max(0.03, p[1]))];
const r2 = v => Math.round(v * 1000) / 1000;

const OBJ_RE = [[/baron/, 'baron'], [/elder/, 'elder'], [/dragon|soul/, 'dragon'], [/herald/, 'herald'], [/void/, 'grubs']];

// ---------- 선택 직전 상태 ----------
export function snapshotScene(g, scene) {
  const actors = {};
  for (const pid of scene.involved) {
    const p = g.byId[pid]; if (!p) continue;
    const c = (scene.cards || {})[pid] || {};
    actors[pid] = { pid, side: p.side, champ: p.champ, pos: p.pos, nick: p.nick, x: p.x, y: p.y, hp: p.hp, me: !!p.isUser, flash: !!c.flash, ult: !!c.ult };
  }
  const meId = scene.involved.find(id => actors[id] && actors[id].me) || scene.involved[0];
  let objKey = scene.gen ? scene.gen.key : null;
  if (!objKey) for (const [re, k] of OBJ_RE) if (re.test(scene.id) && g.obj[k]) { objKey = k; break; }
  let obj = null;
  if (objKey && g.obj[objKey] && geo.OBJ_POS[objKey]) {
    const o = g.obj[objKey];
    obj = { key: objKey, pos: geo.OBJ_POS[objKey].slice(), hp: o.alive ? (o.prog ? Math.max(0.05, 1 - o.prog.val) : 1) : null, takerSide: o.prog ? o.prog.side : null };
  }
  let tower = null, best = 0.16;
  for (const s of [0, 1]) for (const l of geo.LANES) for (let i = 0; i < 3; i++) {
    const hp = g.sides[s].towers[l][i];
    if (!(hp > 0)) continue;
    const tp = geo.towerPos(s, l, i), d = dd(tp, scene.loc);
    if (d < best) { best = d; tower = { pos: tp.slice(), side: s }; }
  }
  return { sceneId: scene.id, gen: scene.gen ? { key: scene.gen.key } : null, loc: scene.loc.slice(), R: scene.R || CONFIG.match.sim.sceneRadius, meId, actors, obj, tower, mine: actors[meId] ? actors[meId].side : 0 };
}
export function completeSnapshot(g, snap, res) {
  for (const k of res.kills || []) for (const pid of [k.victim, k.killer, ...(k.assisters || [])]) {
    if (!pid || snap.actors[pid]) continue;
    const p = g.byId[pid]; if (!p) continue;
    snap.actors[pid] = { pid, side: p.side, champ: p.champ, pos: p.pos, nick: p.nick, x: p.x, y: p.y, hp: 1, me: false, flash: false, ult: false, extra: true };
  }
  return snap;
}

// ---------- 대본 ----------
export function kindOf(snap, res) {
  const A = snap.actors, mine = A[snap.meId].side;
  const foes = Object.values(A).filter(a => a.side !== mine);
  const eff = res.eff || {};
  const fight = ['kill', 'assist', 'death', 'allyKill', 'allyDeath'].some(k => eff[k]) || (res.kills || []).length > 0;
  const id = snap.sceneId || '';
  if (res.optId === 'retreat' || (res.risk === 'low' && !fight && foes.length)) return 'retreat';
  if (snap.obj && (snap.gen || OBJ_RE.some(([re]) => re.test(id)))) return 'obj';
  if (eff.tower || eff.enemyTower || /tower|dive|backdoor|nexus|all_end/.test(id)) return snap.tower ? 'siege' : (foes.length >= 3 ? 'tf' : 'duel');
  if (foes.length >= 3 && Object.keys(A).length >= 5) return 'tf';
  if (/roam|gank|track|ambush|flank|invade|assassin|pick|hook|chase|counter/.test(id) && foes.length) return 'gank';
  if (!foes.length) return 'quiet';
  return 'duel';
}

export function buildPlayback(snap, res) {
  const A = snap.actors, meId = snap.meId, mine = A[meId].side, tier = res.tier;
  const win = tier === 'crit' || tier === 'succ';
  const kind = kindOf(snap, res);
  const eff = res.eff || {};
  const steps = [];
  const pos = {};
  for (const a of Object.values(A)) pos[a.pid] = [a.x, a.y];
  const hp = {}; for (const a of Object.values(A)) hp[a.pid] = a.hp;
  const push = (t, type, o = {}) => { steps.push({ t: Math.round(t), type, ...o }); };
  const mv = (t, pid, to, dur, type = 'move') => { if (!A[pid]) return; to = to.map(r2); push(t, type, { pid, from: pos[pid].map(r2), to, dur }); pos[pid] = to; };
  const kills = (res.kills || []).map(k => ({ killer: k.killer, victim: k.victim, ass: (k.assisters || []).filter(x => A[x]) })).filter(k => A[k.victim]);
  const dead = new Set(kills.map(k => k.victim));
  const me = A[meId];
  const foes = Object.values(A).filter(a => a.side !== mine && !a.extra).sort((a, b) => dd([a.x, a.y], [me.x, me.y]) - dd([b.x, b.y], [me.x, me.y]));
  const mates = Object.values(A).filter(a => a.side === mine && a.pid !== meId && !a.extra);
  const color = pid => SIDE_COLOR[A[pid].side];
  const wounds = {}; for (const w of res.wounds || []) if (A[w.pid]) wounds[w.pid] = w;
  const loc = snap.loc;
  const seed = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 997; return h; };
  const dmgNum = (pid, frac, k = 0) => Math.round(Math.max(0.02, frac) * 2200 + (seed(pid + k) % 40));
  // 체력: 판정 뒤 실제 체력으로 맞춘다. 한 번에 깎지 않고 여러 번에 나눠 깎는다
  const hpDrop = (t, pid, to, parts = 2, gap = 260) => {
    if (!A[pid]) return;
    const from = hp[pid]; if (!(to < from - 1e-6)) return;
    for (let i = 1; i <= parts; i++) {
      const v = from + (to - from) * i / parts;
      push(t + (i - 1) * gap, 'hp', { pid, to: r2(v), dur: 180 });
      push(t + (i - 1) * gap, 'dmg', { pid, amount: dmgNum(pid, (from - to) / parts, i) });
    }
    hp[pid] = to;
  };
  const volley = (t, a, b, n = 1, gap = 220) => {          // 투사체 + 타격
    for (let i = 0; i < n; i++) {
      push(t + i * gap, 'proj', { from: pos[a].map(r2), pid: a, to: pos[b].map(r2), target: b, color: color(a), dur: 170 });
      push(t + i * gap + 170, 'hit', { at: pos[b].map(r2), target: b });
    }
  };
  const burst = (t, at, c, r = 0.05) => push(t, 'aoe', { at: at.map(r2), r, color: c, dur: 380 });
  const killStep = (t, k) => {
    const v = k.victim, killer = k.killer && A[k.killer] ? k.killer : null;
    for (const a of k.ass) if (a !== killer && a !== v) push(t - 220, 'proj', { from: pos[a].map(r2), pid: a, to: pos[v].map(r2), target: v, color: color(a), dur: 170 });
    if (killer) push(t - 160, 'proj', { from: pos[killer].map(r2), pid: killer, to: pos[v].map(r2), target: v, color: color(killer), dur: 150 });
    else if (snap.tower) push(t - 200, 'tower', { from: snap.tower.pos.map(r2), to: pos[v].map(r2), target: v, color: SIDE_COLOR[snap.tower.side], dur: 200 });
    push(t, 'hit', { at: pos[v].map(r2), target: v, big: true });
    push(t, 'hp', { pid: v, to: 0, dur: 120 }); hp[v] = 0;
    push(t + 60, 'die', { pid: v, killer });
  };
  // 정해진 사망자(엔진 결과)를 시간 순서대로 재생
  const playKills = (t0, gap) => kills.forEach((k, i) => killStep(t0 + i * gap, k));

  // 공통: 내가 들어가는 방식 (점멸을 썼으면 점멸, 아니면 돌진)
  const engageMove = (t, pid, to) => (pid === meId && eff.flashUsed ? mv(t, pid, to, 120, 'blink') : mv(t, pid, to, 260, 'dash'));
  const mainFoe = (kills.find(k => A[k.victim] && A[k.victim].side !== mine) || {}).victim || (foes[0] || {}).pid;
  const myDeath = kills.find(k => k.victim === meId);
  let end = 0;

  if (kind === 'duel' || kind === 'gank' || kind === 'quiet') {
    const f = mainFoe && A[mainFoe] ? mainFoe : null;
    if (kind === 'gank' && f) {
      // 길을 돌아 상대 뒤로 들어간다 → 아군 합류 → 협공
      const target = pos[f], via = side(pos[meId], target, 0.08);
      push(0, 'alert', { pid: meId });
      mv(150, meId, via, 700);
      for (const m of mates.slice(0, 2)) mv(250, m.pid, stepTo(pos[m.pid], target, 0.06), 500);
      mv(950, meId, away(target, pos[meId], 0.04), 420, 'dash');
      if (win && !kills.length) mv(900, f, away(target, pos[meId], 0.06), 400, 'retreat');
    } else if (f) {
      const gap = 0.05, c = toward(pos[meId], pos[f], 0.5);
      mv(0, meId, stepTo(pos[meId], c, 0.03), 350); mv(0, f, stepTo(pos[f], c, 0.03), 350);
      volley(300, meId, f, 1); volley(420, f, meId, 1);
      mv(900, meId, stepTo(pos[meId], pos[f], Math.max(0, dd(pos[meId], pos[f]) - gap)), 260, eff.flashUsed ? 'blink' : 'dash');
      if (me.ult && eff.ultUsed) burst(1180, pos[f], '#ffd23c', 0.06);
    }
    if (f) {
      burst(1200, pos[f], color(meId), 0.04); volley(1250, meId, f, 2); volley(1350, f, meId, 1);
      // 상대가 점멸로 도망 → 추격 → 마무리
      const myKill = kills.find(k => k.killer === meId && A[k.victim] && A[k.victim].flash && k.victim === f);
      if (myKill) { mv(2000, f, away(pos[f], pos[meId], 0.1), 100, 'blink'); mv(2150, meId, stepTo(pos[meId], pos[f], dd(pos[meId], pos[f]) - 0.02), 350, 'dash'); volley(2500, meId, f, 1); }
      // 대성공/성공이어도 킬이 없으면 상대가 물러나고, 실패면 내가 물러난다
      if (!kills.length) {
        if (win) { mv(2100, f, away(pos[f], pos[meId], 0.08), 450, 'retreat'); }
        else { mv(2100, meId, away(pos[meId], pos[f], 0.08), 500, 'retreat'); mv(2200, f, stepTo(pos[f], pos[meId], 0.04), 400); volley(2300, f, meId, 1); }
      }
    }
    // 아군 합류로 끝나는 킬
    for (const m of mates) if (kills.some(k => k.killer === m.pid || k.ass.includes(m.pid))) { const v = kills.find(k => k.killer === m.pid || k.ass.includes(m.pid)).victim; mv(1500, m.pid, stepTo(pos[m.pid], pos[v], dd(pos[m.pid], pos[v]) - 0.03), 450, 'dash'); }
    // 체력 변화(실제 값): 교환 중에 나눠서
    for (const w of Object.values(wounds)) hpDrop(1300 + (w.pid === meId ? 0 : 120), w.pid, w.to, 3, 300);
    // 사망
    const tk = myDeath ? 2700 : 2900;
    playKills(tk, 600);
    end = tk + kills.length * 600 + 700;
  } else if (kind === 'retreat') {
    const chasers = foes.slice(0, 3);
    push(0, 'alert', { pid: meId });
    const cen = chasers.length ? [chasers.reduce((s, a) => s + a.x, 0) / chasers.length, chasers.reduce((s, a) => s + a.y, 0) / chasers.length] : away(pos[meId], loc, 0.05);
    for (const c of chasers) mv(200, c.pid, stepTo(pos[c.pid], pos[meId], 0.07), 700);
    mv(400, meId, away(pos[meId], cen, 0.14), 1100, 'retreat');
    for (const m of mates.slice(0, 2)) mv(500, m.pid, away(pos[m.pid], cen, 0.08), 900, 'retreat');
    if (myDeath) { for (const c of chasers.slice(0, 2)) mv(1500, c.pid, stepTo(pos[c.pid], pos[meId], 0.1), 500, 'dash'); }
    else for (const c of chasers) mv(1500, c.pid, stepTo(pos[c.pid], pos[meId], 0.015), 600);      // 쫓다가 포기
    if (!myDeath && chasers.length) push(2300, 'giveup', { pid: chasers[0].pid });
    const myEnd = wounds[meId] ? wounds[meId].to : me.hp;
    if (!myDeath && myEnd < 0.45) push(2500, 'recall', { pid: meId, dur: 1000 });       // 체력이 낮으면 귀환 시도
    for (const w of Object.values(wounds)) hpDrop(1400, w.pid, w.to, 2, 300);
    playKills(2200, 600);
    end = 2300 + Math.max(1, kills.length) * 600 + (myEnd < 0.45 && !myDeath ? 1300 : 400);
  } else if (kind === 'obj') {
    const P = snap.obj.pos, key = snap.obj.key;
    push(0, 'objShow', { key, at: P.map(r2), hp: snap.obj.hp == null ? 1 : snap.obj.hp });
    const takerSide = snap.obj.takerSide;
    // 한쪽이 둥지를 치는 중이면 체력이 줄어든다
    const startHp = snap.obj.hp == null ? 1 : snap.obj.hp;
    const ourSide = eff.obj ? mine : eff.enemyObj ? 1 - mine : takerSide != null ? takerSide : null;
    for (const a of Object.values(A)) if (!a.extra && a.side !== mine) mv(100, a.pid, stepTo(pos[a.pid], P, Math.min(0.06, dd(pos[a.pid], P))), 600);
    push(700, 'objhp', { to: r2(Math.max(0.08, startHp * 0.7)), dur: 700 });
    // 내가(또는 아군이) 벽 너머로 진입
    const jg = Object.values(A).find(a => a.side === mine && a.pos === 'JGL') || me;
    const inPit = stepTo(pos[jg.pid], P, Math.max(0, dd(pos[jg.pid], P) - 0.03));
    if (res.optId === 'retreat') { mv(900, meId, away(pos[meId], P, 0.12), 900, 'retreat'); }
    else { engageMove(1000, jg.pid, inPit); if (jg.pid !== meId) mv(1100, meId, stepTo(pos[meId], P, Math.max(0, dd(pos[meId], P) - 0.05)), 400, 'dash'); }
    // 싸움이 났으면 한타, 아니면 강타 대결
    if (kills.length || (res.optId === 'engage' || res.optId === 'flank')) {
      for (let i = 0; i < 3; i++) { burst(1500 + i * 260, toward(P, pos[meId], 0.4 + 0.1 * i), i % 2 ? SIDE_COLOR[1 - mine] : SIDE_COLOR[mine], 0.05); }
      for (const w of Object.values(wounds)) hpDrop(1600, w.pid, w.to, 2, 300);
      playKills(2200, 520);
    } else for (const w of Object.values(wounds)) hpDrop(1700, w.pid, w.to, 2, 300);
    const tSm = 2300 + kills.length * 520;
    if (res.optId !== 'retreat' && (eff.obj || eff.enemyObj || res.optId === 'steal')) {
      // 강타: 이긴 쪽이 마지막에 번쩍
      const winnerSide = eff.obj ? mine : eff.enemyObj ? 1 - mine : (win ? mine : 1 - mine);
      push(tSm, 'smite', { at: P.map(r2), side: 1 - winnerSide, miss: true });
      push(tSm + 250, 'smite', { at: P.map(r2), side: winnerSide });
      push(tSm + 250, 'objhp', { to: winnerSide === mine && eff.obj ? 0.04 : 0.15, dur: 300 });
      push(tSm + 600, 'label', { text: winnerSide === mine ? '우리가 가져간다!' : '상대가 가져간다…', tone: winnerSide === mine ? 'win' : 'lose' });
      end = tSm + 1300;
    } else {
      push(tSm, 'label', { text: res.optId === 'retreat' ? '물러서서 정비' : '대치', tone: 'neutral' });
      end = tSm + 900;
    }
  } else if (kind === 'tf') {
    const myTeam = Object.values(A).filter(a => a.side === mine && !a.extra), their = Object.values(A).filter(a => a.side !== mine && !a.extra);
    const cMine = loc.slice();
    const slot = (i, n, sgn) => clampXY([cMine[0] + sgn * (0.03 + (i % 2) * 0.02), cMine[1] + (i - (n - 1) / 2) * 0.028]);   // 두 줄로 마주 서기
    myTeam.forEach((a, i) => mv(0, a.pid, slot(i, myTeam.length, -1), 600));
    their.forEach((a, i) => mv(0, a.pid, slot(i, their.length, 1), 600));
    // 앞라인 진입 → 범위 스킬들
    const front = [...myTeam.slice(0, 2), ...their.slice(0, 2)];
    for (const a of front) engageMove(700 + (a.pid === meId ? 0 : 60), a.pid, toward(pos[a.pid], cMine, 0.4));
    for (let i = 0; i < 5; i++) { const a = (i % 2 ? their : myTeam)[i % Math.max(1, (i % 2 ? their : myTeam).length)]; if (a) burst(1100 + i * 230, pos[a.pid], color(a.pid), 0.045); }
    for (let i = 0; i < Math.min(3, their.length); i++) volley(1200 + i * 200, myTeam[i % myTeam.length].pid, their[i].pid, 1);
    for (let i = 0; i < Math.min(3, myTeam.length); i++) volley(1300 + i * 200, their[i % their.length].pid, myTeam[i].pid, 1);
    for (const w of Object.values(wounds)) hpDrop(1500, w.pid, w.to, 2, 300);
    playKills(2400, 450);
    const tEnd = 2400 + kills.length * 450 + 300;
    // 이어서: 남은 쪽이 오브젝트·포탑·적 기지로 이동
    const winSide = eff.obj || eff.tower || (kills.filter(k => A[k.victim].side !== mine).length >= kills.filter(k => A[k.victim].side === mine).length) ? mine : 1 - mine;
    const dest = eff.obj && snap.obj ? snap.obj.pos : (eff.enemyObj && snap.obj ? snap.obj.pos : snap.tower ? snap.tower.pos : geo.nexusPos(1 - winSide));
    for (const a of Object.values(A)) if (!a.extra && a.side === winSide && !dead.has(a.pid)) mv(tEnd, a.pid, stepTo(pos[a.pid], dest, 0.09), 800);
    end = tEnd + 1000;
  } else if (kind === 'siege') {
    const T = snap.tower;
    const atk = Object.values(A).filter(a => a.side !== T.side && !a.extra);
    for (const a of atk) mv(0, a.pid, stepTo(pos[a.pid], T.pos, Math.max(0, dd(pos[a.pid], T.pos) - 0.06)), 800);
    const defenders = Object.values(A).filter(a => a.side === T.side && !a.extra);
    for (const a of defenders) mv(200, a.pid, stepTo(pos[a.pid], T.pos, Math.min(0.05, dd(pos[a.pid], T.pos))), 600);
    const tgt = atk.find(a => a.pid === meId) ? atk[0] : atk[0] || me;
    push(900, 'towerHp', { at: T.pos.map(r2), side: T.side, to: eff.tower ? 0.5 : 0.8 });
    for (let i = 0; i < 3; i++) push(1000 + i * 420, 'tower', { from: T.pos.map(r2), to: pos[(atk[i % atk.length] || me).pid].map(r2), target: (atk[i % atk.length] || me).pid, color: SIDE_COLOR[T.side], dur: 220 });
    for (const w of Object.values(wounds)) hpDrop(1100, w.pid, w.to, 2, 350);
    for (let i = 0; i < 2; i++) burst(1300 + i * 300, pos[(atk[i % atk.length] || me).pid], SIDE_COLOR[1 - T.side], 0.045);
    playKills(2500, 500);
    const tEnd = 2500 + kills.length * 500 + 300;
    if (!win && !kills.length) for (const a of atk) mv(tEnd, a.pid, away(pos[a.pid], T.pos, 0.08), 600, 'retreat');
    end = tEnd + 800;
  }

  // 마지막 한 순간: 대성공은 슬로모션 + 금빛, 대실패는 화면 흔들림
  const tFinal = Math.max(end, 2500);
  if (tier === 'crit') { push(tFinal - 450, 'slowmo', { dur: 450 }); push(tFinal - 150, 'goldflash', {}); }
  if (tier === 'fumble') { push(tFinal - 500, 'shake', { dur: 500 }); }
  steps.sort((a, b) => a.t - b.t);
  // 3~6초에 맞춘다
  let duration = tFinal + 500;
  if (duration > 6000) { const k = 6000 / duration; for (const s of steps) { s.t = Math.round(s.t * k); if (s.dur) s.dur = Math.max(80, Math.round(s.dur * k)); } duration = 6000; }
  const finalHp = {};
  for (const a of Object.values(A)) finalHp[a.pid] = dead.has(a.pid) ? 0 : (wounds[a.pid] ? wounds[a.pid].to : a.hp);
  return { kind, tier, steps, duration, loc, obj: snap.obj, tower: snap.tower, meId, mine, actors: A, deaths: kills.map(k => k.victim), participants: Object.keys(A), finalHp, killCount: kills.length };
}

// 연출 강도: 간단은 1.5초로 줄인다 (끄기는 호출하는 쪽에서 재생하지 않는다)
export function abridge(script, ms = 1500) {
  if (script.duration <= ms) return script;
  const k = ms / script.duration;
  const steps = script.steps.map(s => ({ ...s, t: Math.round(s.t * k), dur: s.dur ? Math.max(60, Math.round(s.dur * k)) : s.dur }));
  return { ...script, steps, duration: ms, abridged: true };
}

// ---------- 디버그: 가짜 장면 (장면 유형 × 결과) ----------
export const DEMO_KINDS = [['duel', '솔로킬'], ['gank', '로밍·갱'], ['retreat', '후퇴'], ['obj', '바론 스틸'], ['tf', '한타'], ['siege', '포탑 공성']];
export function demoCase(kind, tier, champs) {
  const C = champs.length ? champs : ['Ahri', 'LeeSin', 'Jinx', 'Thresh', 'Garen', 'Zed', 'Viego', 'Ashe', 'Lulu', 'Ornn'];
  const mk = (i, side, x, y, o = {}) => ({ pid: 'd' + i, side, champ: C[i % C.length], pos: ['TOP', 'JGL', 'MID', 'ADC', 'SUP'][i % 5], nick: 'P' + i, x, y, hp: 0.85, me: i === 0, flash: i % 2 === 0, ult: true, ...o });
  const loc = kind === 'obj' ? [0.34, 0.64] : kind === 'siege' ? [0.72, 0.3] : [0.5, 0.5];
  const A = {};
  const nF = kind === 'tf' || kind === 'obj' ? 5 : kind === 'retreat' ? 3 : kind === 'siege' ? 3 : kind === 'gank' ? 2 : 1;
  const nM = kind === 'tf' || kind === 'obj' ? 4 : kind === 'siege' ? 2 : kind === 'gank' ? 1 : 1;
  const all = [mk(0, 0, loc[0] - 0.05, loc[1] + 0.03)];
  for (let i = 1; i <= nM; i++) all.push(mk(i, 0, loc[0] - 0.07 - i * 0.012, loc[1] + 0.05 - i * 0.02));
  for (let i = 0; i < nF; i++) all.push(mk(10 + i, 1, loc[0] + 0.04 + i * 0.012, loc[1] - 0.03 + i * 0.022));
  for (const a of all) A[a.pid] = a;
  const win = tier === 'crit' || tier === 'succ';
  const foes = all.filter(a => a.side === 1), mates = all.filter(a => a.side === 0 && !a.me);
  const kills = [];
  const K = (killer, victim) => kills.push({ killer: killer.pid, victim: victim.pid, assisters: [] });
  if (kind === 'duel' || kind === 'gank') { if (win) K(all[0], foes[0]); else if (tier === 'fumble') K(foes[0], all[0]); }
  else if (kind === 'tf') {
    if (win) { K(all[0], foes[0]); K(mates[0], foes[1]); if (tier === 'crit') K(mates[1], foes[2]); K(foes[3], mates[2]); } else { K(foes[0], all[0]); K(foes[1], mates[0]); if (tier === 'fumble') K(foes[2], mates[1]); K(mates[2], foes[3]); }
  } else if (kind === 'obj') { if (win) { K(all[0], foes[0]); } else { K(foes[0], mates[0]); if (tier === 'fumble') K(foes[1], all[0]); } }
  else if (kind === 'siege') { if (!win && tier === 'fumble') K(foes[0], all[0]); if (win && tier === 'crit') K(all[0], foes[0]); }
  const wounds = [];
  const me = all[0];
  if (!kills.some(k => k.victim === me.pid)) wounds.push({ pid: me.pid, from: me.hp, to: Math.max(0.1, me.hp - ({ crit: 0.08, succ: 0.18, fail: 0.28, fumble: 0.34 })[tier]) });
  const live = foes.find(f => !kills.some(k => k.victim === f.pid));
  if (live && kind !== 'retreat') wounds.push({ pid: live.pid, from: live.hp, to: Math.max(0.1, live.hp - ({ crit: 0.34, succ: 0.22, fail: 0.06, fumble: 0 })[tier]) });
  const optId = kind === 'obj' ? 'steal' : kind === 'retreat' ? 'retreat' : '';
  const eff = { flashUsed: kind === 'duel', obj: kind === 'obj' && win ? 'baron' : undefined, enemyObj: kind === 'obj' && !win ? 'baron' : undefined, tower: kind === 'siege' ? 1 : undefined, kill: kills.some(k => k.killer === me.pid) ? 1 : 0, death: kills.some(k => k.victim === me.pid) };
  const idOf = { duel: 'mid_solo', gank: 'mid_roam', retreat: 'demo_retreat', obj: 'obj:baron:theyTake', tf: 'all_tf_open', siege: 'all_tower_dive_def' }[kind];
  const snap = {
    sceneId: idOf, gen: kind === 'obj' ? { key: 'baron' } : null, loc, R: 0.09, meId: me.pid, actors: A, mine: 0,
    obj: kind === 'obj' ? { key: 'baron', pos: loc.slice(), hp: 0.6, takerSide: 1 } : null,
    tower: kind === 'siege' ? { pos: [loc[0] + 0.07, loc[1] - 0.02], side: 1 } : null,
  };
  const res = { tier, kills, eff, wounds, optId, risk: kind === 'retreat' ? 'low' : 'high' };
  return { snap, res, script: buildPlayback(snap, res) };
}
