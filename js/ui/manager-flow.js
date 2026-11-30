// 매니저 한서아를 게임 흐름에 연결: 튜토리얼 시작, 아침 브리핑, 경기 전후 반응, 큰 이벤트
import { App, go } from './app.js';
import { say, runTutorial } from './manager-overlay.js';
import * as MG from '../engine/manager.js';
import { saveTo } from './save.js';
import { TUTORIALS } from '../../data/tutorial.js';
import { POS_KO } from '../core/util.js';

const save = () => { try { saveTo('auto', App.state, App.rng); } catch (e) { console.error(e); } };
let running = false;
export const tutorialRunning = () => running;

// ---------- 대사 재생 ----------
export async function playDialogue(dlg, opts = {}) {
  if (!dlg) return { choice: null, skipped: true };
  return say(dlg, { ...opts, onChoice: idx => MG.applyChoice(App.state, dlg, idx) });
}
export async function playKey(file, key, extra = {}, opts = {}) {
  await MG.loadDialogues();
  const d = MG.makeDialogue(App.state, App.rng, file, key, extra);
  return d ? playDialogue(d, opts) : null;
}

// ---------- 아침 브리핑 (허브 왼쪽 아래 아이콘) ----------
export async function openBriefing() {
  await MG.loadDialogues();
  const st = App.state;
  const d = MG.makeBriefing(st, App.rng);
  if (!d) return;
  const r = await playDialogue(d);
  MG.markBriefingRead(st, d.key);
  if (!r.skipped) {
    const story = MG.makeStory(st);
    if (story) { const sr = await playDialogue(story); if (!sr.skipped) MG.markStoryRead(st, story.storyId); }
  }
  save();
  if (App.current === 'hub') go('hub');
}

// ---------- 경기 전후 ----------
export async function matchPre(match) {
  if (!App.settings.mgrMatchTalk) return;
  await playKey('match', 'pre');
}
// info: { played, win, rating, pog, penta }
export async function matchAfter(info) {
  if (!App.settings.mgrMatchTalk) { const rx = MG.matchReaction(App.state, info); if (rx.gain) MG.trustAdd(App.state, rx.gain, rx.key); return; }
  await MG.loadDialogues();
  const st = App.state;
  const rx = MG.matchReaction(st, info);
  const chips = [];
  if (rx.gain) { const d = MG.trustAdd(st, rx.gain, rx.key); if (d) chips.push(`매니저 신뢰 +${d}`); }
  const mental = MG.comfortReward(st, rx.key);
  if (mental) chips.push(`멘탈 +${mental}`);
  const d = MG.makeDialogue(st, App.rng, 'match', rx.key, { rating: info.rating != null ? info.rating.toFixed(1) : '-' });
  if (d) await say(d, { chips });
  // 신뢰도 50+ 패배 후에는 위로 대사를 한 번 더 (멘탈은 위에서 이미 회복)
  if ((rx.key === 'lose' || rx.key === 'badRating') && MG.trustOf(st) >= 50) await playKey('match', 'comfort');
}

// ---------- 큰 이벤트 (바로 열림) ----------
export async function bigEvent(key, extra = {}) {
  await MG.loadDialogues();
  return playKey('event', key, extra);
}
// 1군 콜업: 콜업 대사 뒤, 처음이면 구단 재킷이 나왔다는 대사와 함께 새 재킷을 입고 나온다
export async function callupEvent() {
  await bigEvent('callup');
  if (MG.unlockJacket(App.state)) { save(); await bigEvent('jacket'); save(); }
}
// 이적·FA로 팀이 바뀌었는지 확인하고 설정이 바뀌는 대사를 보여 준다
export async function checkTransferEvent() {
  const k = MG.checkTransfer(App.state);
  if (k) { await bigEvent(k); save(); }
  const pc = App.state.user.pendingConversion;     // 포지션 전향 (FA 제안 수락)
  if (pc) { App.state.user.pendingConversion = null; await bigEvent('posChange', { fromPos: POS_KO[pc.from], toPos: POS_KO[pc.to], ovrBefore: pc.before, ovrAfter: pc.after }); save(); }
  return k;
}

// ---------- 튜토리얼 ----------
export async function startTutorial(name, opts = {}) {
  if (running) return 'busy';
  running = true;
  const st = App.state;
  let res = 'done';
  try {
    res = await runTutorial(name, {
      done: MG.tutorialOf(st).done,
      onStep: step => { MG.markStep(st, step.id); save(); },
      ...opts,
    });
  } finally { running = false; }
  if (!opts.preview) {
    if (res === 'skipped') MG.skipTutorials(st);
    else if (res === 'done') MG.markTutorialFinished(st, name);
    save();
  }
  return res;
}
// 화면에 처음 들어오면 그 화면 튜토리얼
let pendingTimer = null;
export function onScreen(name) {
  if (!App.state || !App.state.user || running) return;
  const st = App.state;
  const map = { hub: 'main', draft: 'draft', match: 'match' };
  const set = map[name];
  if (!set || !TUTORIALS[set]) return;
  if (MG.tutorialFinished(st, set)) return;
  clearTimeout(pendingTimer);
  pendingTimer = setTimeout(() => {
    if (App.current !== name || running) return;
    if (document.querySelector('#modal-root .modal-bg') && name === 'hub') { pendingTimer = setTimeout(() => onScreen(name), 800); return; }
    startTutorial(set);
  }, name === 'hub' ? 700 : 900);
}
export function initFlow() {
  document.addEventListener('mgr:scene', () => {
    if (!App.state || running || App.current !== 'match') return;
    if (MG.tutorialFinished(App.state, 'matchScene')) return;
    window.__sceneHold = true;           // 선택 제한 시간을 멈춘다
    startTutorial('matchScene').finally(() => { window.__sceneHold = false; document.dispatchEvent(new Event('mgr:scene-done')); });
  });
}
export function replayTutorial() {
  MG.resetTutorials(App.state);
  save();
  go('hub');
}
