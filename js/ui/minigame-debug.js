// 디버그 모드: "미니게임 테스트" — 12종을 능력치 낮음/보통/높음으로 바로 해 보고 걸린 시간을 잰다
import { modal } from './app.js';
import { GAMES, GAME_IDS, runMinigame, autoScore, difficultyOf, gradeOf } from '../minigames/index.js';
import { CHAMPIONS } from '../../data/champions.js';
import { RNG } from '../core/rng.js';
import { prefetchSkills } from './assets.js';
import { esc } from '../core/util.js';

const LEVELS = [['low', '낮음', 35, 30], ['mid', '보통', 65, 60], ['high', '높음', 92, 90]];
const fakeMe = (v, m) => ({ st: { laning: v, teamfight: v, mechanics: v, decision: v, vision: v, mental: v, pool: v, stamina: v }, mastery: m, level: 9 });
export async function openMinigameTest() {
  const results = {};
  const body = () => `<div class="small muted" style="margin-bottom:8px">버튼을 누르면 그 능력치로 미니게임이 시작됩니다. 걸린 시간(시작 연출 → 결과 표시)은 6초 이내여야 합니다. <b>최대 <span id="mgt-max">0</span>ms</b></div>
    <table class="tbl" style="width:100%"><tr><th>미니게임</th><th>관련 능력치</th>${LEVELS.map(l => `<th>${l[1]}</th>`).join('')}</tr>
    ${GAME_IDS.map(id => `<tr><td><b>${GAMES[id].icon} ${esc(GAMES[id].name)}</b></td><td class="tiny">${GAMES[id].stats.join('·')}</td>${LEVELS.map(([k, , v, m]) => { const d = difficultyOf(GAMES[id], fakeMe(v, m), {}); const a = autoScore(id, fakeMe(v, m), {}, new RNG(5)); return `<td><button class="btn sm" data-g="${id}" data-l="${k}">▶</button> <span class="tiny dim" id="r-${id}-${k}">구간 ×${d.zone.toFixed(2)} · 자동 ${a.score}</span></td>`; }).join('')}</tr>`).join('')}</table>`;
  await modal({
    title: '🎮 미니게임 테스트', body: body(), wide: true, buttons: [{ label: '닫기', primary: true }],
    onOpen: bg => {
      let max = 0;
      bg.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', async () => {
        const [, , v, m] = LEVELS.find(l => l[0] === b.dataset.l), id = b.dataset.g;
        const champs = Object.keys(CHAMPIONS), champ = champs[Math.floor(Math.random() * champs.length)] || 'Ahri';
        await prefetchSkills([champ]);                 // 스킬 콤보에 쓸 실제 스킬 아이콘
        const r = await runMinigame({ host: document.getElementById('modal-root') || document.body, id, me: fakeMe(v, m), champ, userState: {}, rng: new RNG(Date.now() & 0xffff), first: false });
        max = Math.max(max, r.ms);
        const out = bg.querySelector(`#r-${id}-${b.dataset.l}`);
        if (out) out.innerHTML = `<b class="${r.ms > 6000 ? 'neg' : 'pos'}">${r.grade} ${r.score}점 · ${r.ms}ms</b>`;
        const mx = bg.querySelector('#mgt-max'); if (mx) mx.textContent = max;
      }));
    },
  });
}
window.__mgDebug = { openMinigameTest, GAMES, runMinigame, gradeOf };
