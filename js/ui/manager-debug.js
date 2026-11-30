// 디버그 모드: 매니저 "대사 테스트"(모든 상황의 대사·표정)와 "튜토리얼 미리보기"(단계별 앞뒤 이동)
import { App, go, modal, closeModal } from './app.js';
import { esc, POS } from '../core/util.js';
import { MANAGER } from '../../data/characters/manager.js';
import { TUTORIALS, TUTORIAL_ORDER } from '../../data/tutorial.js';
import * as MG from '../engine/manager.js';
import { say } from './manager-overlay.js';
import { startTutorial } from './manager-flow.js';
import { spriteSrc, usesPlaceholder, setDebugLook, getDebugLook, preloadLook } from './manager-sprite.js';
import { CONFIG } from '../config.js';
import { RNG } from '../core/rng.js';
import { newMeta } from '../engine/meta.js';
import { createDraft, autoDraft, draftToMatchInput } from '../engine/draft.js';
import { buildTestTeams } from './screens/testMatch.js';

// ---------- 대사 테스트 ----------
export async function openDialogueTest() {
  await MG.loadDialogues();
  const st = App.state;
  const sits = MG.situations().filter(s => s.key !== 'stories');
  const stories = ((MG.DIALOGUE.story || {}).stories || []);
  const faces = MANAGER.expressions.map(e => `<button class="dt-face" data-face="${e}"><img src="${spriteSrc(e)}" alt="${e}" style="width:64px;height:64px;image-rendering:pixelated"><div class="tiny">${e}</div></button>`).join('');
  const body = `<div class="small muted" style="margin-bottom:8px">변형 번호를 누르면 그 대사가 연출로 재생됩니다. 선택지 결과는 게임 수치에 반영하지 않습니다. ${usesPlaceholder() ? '<b class="gold">(이미지 파일이 없어 대체 도트 그림을 쓰는 중)</b>' : ''}</div>
    <div class="row wrap dt-look" style="gap:8px;margin-bottom:8px">👗 의상 <select id="dt-outfit"><option value="">현재</option><option value="office">오피스룩</option><option value="jacket">팀 재킷</option></select>
      안경 <select id="dt-glasses"><option value="">현재</option><option value="1">쓰기</option><option value="0">벗기</option></select>
      팀 <select id="dt-team"><option value="">현재 소속</option>${[...CONFIG.manager.look.jacketTeams, MANAGER.noTeam].map(c => `<option>${c}</option>`).join('')}</select>
      <span class="tiny dim">(바꾼 뒤 아래 표정·대사를 재생하면 그 모습으로 나옵니다. 닫으면 원래대로)</span></div>
    <div class="row wrap" id="dt-faces" style="gap:6px;margin-bottom:10px">${faces}</div>
    <div class="dt-list">${sits.map(s => `<div class="dt-row"><b>${s.file}.${s.key}</b> <span class="tiny dim">${s.variants.length}개</span> ${s.variants.map((v, i) => `<button class="btn sm" data-f="${s.file}" data-k="${s.key}" data-i="${i}">${i + 1}${v.choices ? '?' : ''}</button>`).join('')}</div>`).join('')}
      <div class="dt-row"><b>story</b> ${stories.map((s, i) => `<button class="btn sm" data-story="${i}">${i + 1}편</button>`).join('')}</div></div>
    <div class="small muted" style="margin-top:8px">매니저 신뢰도: <b>${MG.trustOf(st)}</b> <button class="btn sm" data-trust="10">+10</button> <button class="btn sm" data-trust="-10">-10</button> · 호칭: ${esc(MG.personaOf(st) === 'agent' ? MANAGER.roleAgent : MANAGER.roleClub)}</div>`;
  setDebugLook(null);
  await modal({
    title: '🛠 매니저 대사 테스트', body, wide: true, buttons: [{ label: '닫기', primary: true }],
    onOpen: bg => {
      const upd = async () => {
        const d = {}; const o = bg.querySelector('#dt-outfit').value, g = bg.querySelector('#dt-glasses').value, t = bg.querySelector('#dt-team').value;
        if (o) d.outfit = o; if (g !== '') d.glasses = g === '1'; if (t) { d.team = t; if (!o) d.outfit = 'jacket'; }
        setDebugLook(d); await preloadLook();
        bg.querySelectorAll('[data-face] img').forEach(im => { im.src = spriteSrc(im.parentElement.dataset.face); });
      };
      ['#dt-outfit', '#dt-glasses', '#dt-team'].forEach(q => bg.querySelector(q).addEventListener('change', upd));
      const play = async d => { if (d) await say(d, { onChoice: idx => ({ reply: d.choices[idx].reply, changes: ['(테스트: 반영 안 함)'] }) }); };
      bg.querySelectorAll('[data-face]').forEach(b => b.addEventListener('click', () => play({ lines: [{ f: b.dataset.face, t: `표정 확인: ${b.dataset.face}` }] })));
      bg.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => {
        const v = MG.DIALOGUE[b.dataset.f][b.dataset.k][Number(b.dataset.i)];
        play(MG.buildFrom(st, v, `${b.dataset.f}.${b.dataset.k}#${b.dataset.i}`, { oppChamps: '아리·리신·제리', oppWeak: '정글' }));
      }));
      bg.querySelectorAll('[data-story]').forEach(b => b.addEventListener('click', () => play(MG.buildFrom(st, stories[Number(b.dataset.story)], 'story'))));
      bg.querySelectorAll('[data-trust]').forEach(b => b.addEventListener('click', () => { MG.trustAdd(st, Number(b.dataset.trust), '디버그'); closeModal(); openDialogueTest(); }));
    },
  });
  if (!document.querySelector('#modal-root .modal-bg')) setDebugLook(null);
}

// ---------- 튜토리얼 미리보기 ----------
// 단계가 보여 줄 화면으로 이동 (밴픽·경기는 테스트 팀으로 만든 화면)
function testParams() {
  const rng = new RNG(1234), meta = newMeta(rng, 2026);
  const teams = buildTestTeams(rng, 'MID');
  const user = teams[0].players.find(p => p.isUser);
  return { rng, meta, teams, user };
}
const wait = ms => new Promise(r => setTimeout(r, ms));
export async function prepareStep(step) {
  if (!step.modal) closeModal();
  const need = step.screen || 'hub';
  const on = App.current === need;
  if (need === 'draft' && !(on && App.params && App.params.preview)) {
    const { rng, meta, teams, user } = testParams();
    const fast = App.settings.fastDraft; App.settings.fastDraft = true;
    go('draft', { preview: true, teams, blueIdx: 0, firstIdx: 0, unavailable: [], meta, userPid: user.id, rng, series: { label: '미리보기', wins: [0, 0], gameNo: 1, bo: 3 }, onDone: () => { } });
    App.settings.fastDraft = fast;
    await wait(300);
  } else if (need === 'match' && !(on && App.params && App.params.preview)) {
    const { rng, meta, teams, user } = testParams();
    const d = createDraft({ teams, blueIdx: 0, firstIdx: 0, meta, userPid: user.id });
    autoDraft(d, rng);
    go('match', { preview: true, input: draftToMatchInput(d), seed: 77, meta, userPid: user.id, userState: { condition: 78, mental: 70, fatigue: 20 }, series: { label: '미리보기', blueWins: 0, redWins: 0, gameNo: 1, bo: 1 }, onEnd: () => go('hub') });
    await wait(400);
  } else if (!['draft', 'match'].includes(need) && !on) { go(need); await wait(250); }
  if (step.modal && !document.querySelector('#modal-root .modal-bg')) {
    if (App.current !== 'hub') { go('hub'); await wait(250); }
    const b = document.getElementById('editRoutine'); if (b) b.click();
    await wait(200);
  }
  if (step.id === 's-scene') {
    window.__sceneHold = true;
    for (let i = 0; i < 40 && !document.getElementById('scene'); i++) {
      const sk = document.querySelector('[data-act=skip]'); if (sk) sk.click();
      await wait(350);
    }
  }
}
export async function previewTutorial(name, startAt = 0) {
  const prev = { ...App.settings };
  const res = await startTutorial(name, { preview: true, startAt, beforeStep: step => prepareStep(step) });
  closeModal();
  window.__sceneHold = false;
  App.settings.fastDraft = prev.fastDraft;
  go('settings');
  return res;
}
export async function openTutorialPreview() {
  const names = TUTORIAL_ORDER.filter(n => TUTORIALS[n]);
  const label = { main: '처음 허브 (기본 안내)', draft: '처음 밴픽 화면', match: '처음 경기 화면', matchScene: '처음 주요 장면' };
  const v = await modal({
    title: '🛠 튜토리얼 미리보기',
    body: `<div class="small muted">단계 사이를 ◀ 이전 / 다음 ▶ 버튼으로 오갑니다. 밴픽·경기는 테스트 팀 화면에서 보여 줍니다. (진행 기록은 바뀌지 않음)</div>`,
    buttons: [...names.map(n => ({ label: `${label[n] || n} (${TUTORIALS[n].length}단계)`, value: n })), { label: '닫기', value: null }],
  });
  if (v) previewTutorial(v);
}
// 개발·검증용
window.__mgrDebug = { prepareStep, previewTutorial, openDialogueTest, openTutorialPreview };
