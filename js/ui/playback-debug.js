// 디버그 모드: "결과 재생 테스트" — 장면 유형 × 결과(대성공/성공/실패/대실패)를 바로 재생해 본다
import { App, modal } from './app.js';
import { champIcon, fallbackMapSVG, mapUrl } from './assets.js';
import { DEMO_KINDS, demoCase, abridge } from '../fx/playback.js';
import { playResult } from '../fx/stage.js';
import { CHAMPIONS } from '../../data/champions.js';

const TIERS = [['crit', '대성공'], ['succ', '성공'], ['fail', '실패'], ['fumble', '대실패']];
export async function openPlaybackTest() {
  const champs = Object.keys(CHAMPIONS).slice(0, 12);
  const body = `<div class="small muted" style="margin-bottom:8px">버튼을 누르면 해당 장면의 결과 재생이 화면 가운데에서 나옵니다. (가짜 장면 — 게임 수치에는 영향 없음) <label style="margin-left:8px"><input type="checkbox" id="pbt-short"> 간단(1.5초)</label></div>
    <table class="tbl" style="width:100%"><tr><th>장면</th>${TIERS.map(t => `<th>${t[1]}</th>`).join('')}</tr>
    ${DEMO_KINDS.map(([k, n]) => `<tr><td><b>${n}</b></td>${TIERS.map(([t, l]) => `<td><button class="btn sm" data-k="${k}" data-t="${t}">▶ ${l}</button></td>`).join('')}</tr>`).join('')}</table>
    <div id="pbt-info" class="tiny dim" style="margin-top:8px"></div>`;
  await modal({
    title: '🎬 결과 재생 테스트', body, wide: true, buttons: [{ label: '닫기', primary: true }],
    onOpen: bg => {
      bg.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => {
        const { snap, res, script } = demoCase(b.dataset.k, b.dataset.t, champs);
        const sc = bg.querySelector('#pbt-short').checked ? abridge(script) : script;
        bg.querySelector('#pbt-info').textContent = `${b.dataset.k}/${b.dataset.t} · 사망 ${script.deaths.length}명 · ${script.steps.length}단계 · ${sc.duration}ms`;
        const host = document.getElementById('app') || document.body;
        playResult({ host: document.querySelector('#modal-root') || host, snap, script: sc, bgHTML: mapUrl() ? `<img src="${mapUrl()}" draggable="false">` : fallbackMapSVG(), icon: (c, sz) => champIcon(c, sz) });
      }));
    },
  });
}
window.__pbDebug = { openPlaybackTest, demoCase };
