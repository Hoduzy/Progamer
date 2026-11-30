// 매니저 한서아를 게임 흐름에 연결: 튜토리얼 시작, 아침 브리핑, 경기 전후 반응, 큰 이벤트
import { App, go } from './app.js';
import { say, runTutorial } from './manager-overlay.js';
import { showToast, refreshBadge } from './manager-toast.js';
import * as MG from '../engine/manager.js';
import { saveTo } from './save.js';
import { TUTORIALS } from '../../data/tutorial.js';
import { POS_KO } from '../core/util.js';

const save = () => { try { saveTo('auto', App.state, App.rng); } catch (e) { console.error(e); } };
let running = false;
export const tutorialRunning = () => running;

// ---------- 대사 노출 규칙 ----------
// 화면을 막는 연출(오버레이)은 튜토리얼과 "큰 이벤트"만. 나머지는 구석 토스트(3초, 하루 2번까지) + 매니저 탭 메시지함.
// 매니저 말 빈도(설정): many = 경기 전 응원까지 토스트 / normal / few = 큰 이벤트·튜토리얼만 (나머지는 메시지함에만)
const BLOCKING = new Set(['callup', 'jacket', 'contract', 'faOffer', 'intl', 'champion', 'injury', 'tier', 'story']);
export const isBlocking = key => BLOCKING.has(key) || String(key).startsWith('epilogue_');

export async function playDialogue(dlg, opts = {}) {
  if (!dlg) return { choice: null, skipped: true };
  return say(dlg, { ...opts, onChoice: idx => MG.applyChoice(App.state, dlg, idx) });
}
export async function playKey(file, key, extra = {}, opts = {}) {
  await MG.loadDialogues();
  const d = MG.makeDialogue(App.state, App.rng, file, key, extra);
  return d ? playDialogue(d, opts) : null;
}
// 만든 대사를 규칙대로 전한다. blocking 이면 오버레이, 아니면 메시지함 + (허용되면) 토스트
export async function deliver(d, { kind, key = '', blocking = false, category = 'minor', chips = null, storyId = null } = {}) {
  const st = App.state;
  const msg = MG.pushMsg(st, { kind, key, lines: d.lines, title: d.title || '', storyId, choices: blocking ? null : d.choices, advice: d.advice });
  if (blocking) {
    const r = await playDialogue(d, chips ? { chips } : {});
    MG.markMsgRead(st, msg.id);
    refreshBadge();
    return r;
  }
  const freq = MG.freqOf(App.settings);
  const wanted = freq !== 'few' && (category !== 'pre' || freq === 'many');
  if (wanted && MG.toastAllowed(st, freq)) showToast(msg);
  refreshBadge();
  return { choice: null, toast: wanted, msg };
}
export async function announce(file, key, extra = {}, o = {}) {
  await MG.loadDialogues();
  const d = MG.makeDialogue(App.state, App.rng, file, key, extra);
  return d ? deliver(d, { kind: o.kind || file, key, ...o }) : null;
}

// ---------- 아침 브리핑 (하루 한 번, 허브에 들어올 때) ----------
// 오버레이 없이 메시지함에 쌓고 토스트(허용되면). 신뢰도 +1 은 매니저 탭에서 읽을 때.
export async function dailyBriefing() {
  const st = App.state;
  if (!st || !st.user || !st.user.manager) return null;
  const m = MG.mgr(st);
  if (m.briefMadeDate === st.date) return null;
  await MG.loadDialogues();
  m.briefMadeDate = st.date;
  const d = MG.makeBriefing(st, App.rng);
  if (!d) return null;
  MG.applyBriefingFlags(st, d.key);
  const r = await deliver(d, { kind: 'briefing', key: d.key, category: 'briefing' });
  save();
  return r;
}
// 신뢰도 단계 보상이 새로 열렸으면 (큰 이벤트) 화면을 막는 대사. 개인 스토리는 90+에서 간격을 두고
export async function checkTierUnlock() {
  const st = App.state;
  if (!st || !st.user || !st.user.manager) return;
  let t = MG.pendingTier(st), guard = 0;
  while (t && guard++ < 4) {
    MG.markTierSeen(st, t);
    await announce('event', 'tier' + ({ 1: 30, 2: 50, 3: 70, 4: 90 })[t], {}, { kind: 'tier', blocking: true });
    save();
    t = MG.pendingTier(st);
  }
}
export async function checkStory() {
  const st = App.state;
  if (!st || !st.user || !st.user.manager) return;
  const story = MG.makeStory(st);
  if (!story) return;
  const r = await deliver(story, { kind: 'story', key: 'story', blocking: true, storyId: story.storyId });
  if (!r.skipped) MG.markStoryRead(st, story.storyId);
  save();
}

// ---------- 경기 전후 ----------
export async function matchPre(match) {
  if (!App.settings.mgrMatchTalk) return;
  await announce('match', 'pre', {}, { kind: 'match', category: 'pre' });
}
// info: { played, win, rating, pog, penta }
export async function matchAfter(info) {
  const st = App.state;
  if (!App.settings.mgrMatchTalk) { const rx = MG.matchReaction(st, info); if (rx.gain) MG.trustAdd(st, rx.gain, rx.key); return; }
  await MG.loadDialogues();
  const rx = MG.matchReaction(st, info);
  const chips = [];
  if (rx.gain) { const d = MG.trustAdd(st, rx.gain, rx.key); if (d) chips.push(`매니저 신뢰 +${d}`); }
  const mental = MG.comfortReward(st, rx.key);
  if (mental) chips.push(`멘탈 +${mental}`);
  const d = MG.makeDialogue(st, App.rng, 'match', rx.key, { rating: info.rating != null ? info.rating.toFixed(1) : '-' });
  if (d) await deliver(d, { kind: 'match', key: rx.key, category: 'match', chips });
  // 신뢰도 50+ 패배 후에는 위로 대사 (메시지함에만 — 하루 토스트가 넘치지 않게)
  if ((rx.key === 'lose' || rx.key === 'badRating') && MG.trustOf(st) >= 50) { await MG.loadDialogues(); const c = MG.makeDialogue(st, App.rng, 'match', 'comfort', {}); if (c) await deliver(c, { kind: 'match', key: 'comfort', category: 'match' }); }
  await checkTierUnlock();
}

// ---------- 이벤트 ----------
// 큰 이벤트(콜업·계약·FA 제안·국제대회·우승·MVP급 수상·부상·에필로그)만 화면을 막는다. 나머지는 토스트 + 메시지함
export async function bigEvent(key, extra = {}, opts = {}) {
  await MG.loadDialogues();
  const blocking = opts.blocking !== undefined ? opts.blocking : isBlocking(key);
  return announce('event', key, extra, { kind: 'event', blocking, category: 'event' });
}
// 1군 콜업: 콜업 대사 뒤, 처음이면 구단 재킷이 나왔다는 대사와 함께 새 재킷을 입고 나온다
export async function callupEvent() {
  await bigEvent('callup');
  if (MG.unlockJacket(App.state)) { save(); await bigEvent('jacket'); save(); }
}
// 이적·FA로 팀이 바뀌었는지 확인하고 설정이 바뀌는 대사를 보여 준다 (토스트)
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
  if (name === 'hub' && MG.tutorialFinished(st, 'main')) hubArrival();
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

// 허브에 들어올 때: 오늘 브리핑(메시지함) → 새로 열린 신뢰도 보상 → 개인 스토리 (모달이 떠 있으면 건너뜀)
let arriving = false;
async function hubArrival() {
  if (arriving) return;
  arriving = true;
  try {
    await new Promise(r => setTimeout(r, 500));
    if (App.current !== 'hub' || running) return;
    await dailyBriefing();
    if (document.querySelector('#modal-root .modal-bg')) return;
    await checkTierUnlock();
    await checkStory();
  } catch (e) { console.error(e); } finally { arriving = false; }
}
