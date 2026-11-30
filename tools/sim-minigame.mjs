// ============================================================
//  미니게임 도입 전후 비교 (자동 모드)
//  사용: node tools/sim-minigame.mjs [판 수=300] [--penalty N]
//  같은 시드·같은 선택 규칙(성공 확률이 가장 높은 선택지)으로 경기를 돌리며
//    기준선: 미니게임 보정 0   /   자동 모드: autoScore(기대값 - autoPenalty) → p 보정
//  의 승률·내 선수 평균 평점을 비교한다. 두 값의 차이가 ±5% 이내여야 한다.
//  엔진의 RNG는 건드리지 않는다 (미니게임용 별도 RNG).
// ============================================================
import { makeGame } from './lib/match-checker.mjs';
import { step, summary } from '../js/engine/match.js';
import { buildScene, resolveScene } from '../js/engine/choices.js';
import { computeRatings } from '../js/engine/rating.js';
import { RNG } from '../js/core/rng.js';
import { CONFIG } from '../js/config.js';

// 미니게임 모듈은 화면 모듈을 끌어오므로 최소한의 브라우저 환경을 흉내 낸다 (화면은 쓰지 않는다)
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.document ??= { addEventListener() {}, createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, addEventListener() {} }), documentElement: { classList: { add() {}, remove() {}, toggle() {} } }, body: {} };
const { pickMinigame } = await import('../js/minigames/index.js');
const { autoScore, pBonusOf } = await import('../js/minigames/core.js');

const args = process.argv.slice(2);
const N = Number(args.find(a => /^\d+$/.test(a)) || 300);
if (args.includes('--penalty')) CONFIG.minigame.autoPenalty = Number(args[args.indexOf('--penalty') + 1]);

function play(seed, useMg) {
  const g = makeGame(seed, true);
  const mgRng = new RNG(seed + '-mg');
  const hist = [];
  const userState = { condition: 70, mental: 60, fatigue: 30 };
  g.userState = userState;
  let guard = 0, scenes = 0, bonusSum = 0;
  while (!g.over && guard++ < 1200) {
    const r = step(g);
    if (r.sceneDue && g.userSide >= 0) {
      const sc = buildScene(g, userState);
      if (sc) {
        let best = 0;
        sc.options.forEach((o, i) => { if ((o.p || 0) > (sc.options[best].p || 0)) best = i; });
        let bonus = 0;
        if (useMg) {
          const me = g.sides[g.userSide].players.find(p => p.isUser);
          const id = pickMinigame(sc, best, me.pos, hist);
          hist.push(id); if (hist.length > 6) hist.shift();
          bonus = pBonusOf(autoScore(id, me, userState, mgRng).score);
        }
        bonusSum += bonus; scenes++;
        resolveScene(g, sc, best, userState, bonus);
      }
    }
  }
  const sum = summary(g);
  const me = g.sides[g.userSide].players.find(p => p.isUser);
  const rt = computeRatings(sum, { pid: me.pid, score: g.choiceScore });
  return { win: sum.winner === g.userSide ? 1 : 0, rating: rt[me.pid].rating, scenes, bonusSum };
}

const agg = { base: { w: 0, r: 0 }, mg: { w: 0, r: 0, sc: 0, b: 0 } };
for (let i = 0; i < N; i++) {
  const seed = `mgsim-${i}`;
  const a = play(seed, false), b = play(seed, true);
  agg.base.w += a.win; agg.base.r += a.rating;
  agg.mg.w += b.win; agg.mg.r += b.rating; agg.mg.sc += b.scenes; agg.mg.b += b.bonusSum;
}
const wb = agg.base.w / N * 100, wm = agg.mg.w / N * 100, rb = agg.base.r / N, rm = agg.mg.r / N;
const avgBonus = agg.mg.sc ? agg.mg.b / agg.mg.sc : 0;
console.log(`판 수 ${N} · 장면 평균 ${(agg.mg.sc / N).toFixed(1)}개/판 · 평균 확률 보정 ${avgBonus.toFixed(2)}%p`);
console.log(`기준선(보정 없음) 승률 ${wb.toFixed(1)}%  평균 평점 ${rb.toFixed(2)}`);
console.log(`자동 모드(미니게임) 승률 ${wm.toFixed(1)}%  평균 평점 ${rm.toFixed(2)}`);
const dw = wm - wb, dr = (rm - rb) / rb * 100;
console.log(`차이: 승률 ${dw >= 0 ? '+' : ''}${dw.toFixed(1)}%p · 평점 ${dr >= 0 ? '+' : ''}${dr.toFixed(1)}%`);
const ok = Math.abs(dw) <= 5 && Math.abs(dr) <= 5;
console.log(ok ? '결과: 통과 ✓ (±5% 이내)' : '결과: 실패 ✗');
process.exit(ok ? 0 : 1);
