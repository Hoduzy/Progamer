// 미니게임 선택·실행 진입점
import { CONFIG } from '../config.js';
import { MINIGAME_BY_OPTION, OBJ_OPTION, KEYWORDS, TAG_GAME, POS_POOL } from '../../data/minigame-map.js';
import { GAMES, GAME_IDS } from './games.js';
export { GAMES, GAME_IDS };
export { runMinigame, autoScore, pBonusOf, gradeOf, difficultyOf, skillOf, expectedScore } from './core.js';

const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 100003; return h; };
// 선택지에 연결된 미니게임 id (history: 이 경기에서 최근에 한 미니게임 목록)
export function pickMinigame(sc, optIdx, pos, history = []) {
  const opt = sc.options[optIdx];
  let id = MINIGAME_BY_OPTION[`${sc.id}:${optIdx}`] || null;
  if (!id && sc.gen) id = OBJ_OPTION[(sc.gen.opts[optIdx] || {}).id] || null;
  if (!id) { const hit = KEYWORDS.find(([re]) => re.test(opt.label)); if (hit) id = hit[1]; }
  if (!id) { const tg = (opt.tags || []).find(t => TAG_GAME[t]); if (tg) id = TAG_GAME[tg]; }
  const pool = POS_POOL[pos] || GAME_IDS;
  if (!id) id = pool[hash(sc.id + ':' + optIdx) % pool.length];
  // 같은 미니게임이 연속으로 나오지 않게
  const n = CONFIG.minigame.noRepeat;
  if (history.length >= n && history.slice(-n).every(h => h === id)) {
    const alt = [...pool, ...GAME_IDS].filter(x => x !== id && !history.slice(-1).includes(x));
    id = alt[hash(sc.id + optIdx + history.length) % alt.length];
  }
  return id;
}
