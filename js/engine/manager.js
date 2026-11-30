// 구단 매니저 한서아: 상황 판정·대사 선택(중복 방지)·매니저 신뢰도·보상·튜토리얼 진행 기록
// 화면(연출)은 js/ui/manager-overlay.js 가 맡고, 여기는 상태와 규칙만 다룬다.
import { CONFIG } from '../config.js';
import { clamp, fill, dateDiff, POS_KO } from '../core/util.js';
import { newManagerState, newWardrobe, newInbox } from './manager-state.js';
import { userMatchOn, nextUserMatch, userRef } from './season.js';
import { lineup, teamInfo, teamIdOf } from './roster.js';
import { topChamps } from './players.js';
import { ovr } from '../stats.js';
import { champName } from '../../data/champions.js';
import { eventById, TYPE_KO } from './market.js';
import * as SHOP from './shop.js';

const M = () => CONFIG.manager;

// ---------- 대사 데이터 (data/dialogue/*.json) ----------
export const DIALOGUE_FILES = ['briefing', 'match', 'event', 'memo', 'story', 'wardrobe'];
export const DIALOGUE = {};
export function setDialogues(obj) { for (const k of DIALOGUE_FILES) if (obj[k]) DIALOGUE[k] = obj[k]; }
export const dialogueReady = () => DIALOGUE_FILES.every(k => DIALOGUE[k]);
// 브라우저: 모듈 위치 기준 상대 주소로 받는다 (GitHub Pages 하위 경로에서도 동작)
export async function loadDialogues() {
  if (dialogueReady()) return true;
  try {
    const out = {};
    await Promise.all(DIALOGUE_FILES.map(async k => {
      const r = await fetch(new URL(`../../data/dialogue/${k}.json`, import.meta.url));
      if (!r.ok) throw new Error(`${k} ${r.status}`);
      out[k] = await r.json();
    }));
    setDialogues(out);
    return true;
  } catch (e) { console.error('[대사] 불러오기 실패', e); return false; }
}
// 파일 안 상황 목록: [파일, 키] → 변형 배열
export function situations() {
  const out = [];
  for (const f of DIALOGUE_FILES) for (const [k, v] of Object.entries(DIALOGUE[f] || {})) if (!k.startsWith('_') && Array.isArray(v)) out.push({ file: f, key: k, variants: v });
  return out;
}

// ---------- 상태 ----------
export function mgr(state) {
  const u = state.user;
  if (!u.manager) u.manager = newManagerState({ teamId: state.players[u.pid].teamId });
  return u.manager;
}
export const trustOf = state => Math.round(mgr(state).trust);
export const personaOf = state => mgr(state).persona;
export const roleName = (state, MANAGER) => (personaOf(state) === 'agent' ? MANAGER.roleAgent : MANAGER.roleClub);

export function trustAdd(state, n, why = '') {
  const m = mgr(state), before = m.trust;
  m.trust = clamp(m.trust + n, 0, 100);
  const d = Math.round((m.trust - before) * 10) / 10;
  if (d) { m.log.unshift({ d: state.date, n: d, why }); if (m.log.length > 20) m.log.length = 20; }
  return d;
}

// ---------- 문맥 변수 ----------
function streaks(state) {
  const log = state.user.matchLog || [];
  let w = 0, l = 0;
  for (const g of log) { if (g.win) w++; else break; }
  for (const g of log) { if (!g.win) l++; else break; }
  return { win: w, lose: l };
}
export function nextOpponent(state) {
  const m = nextUserMatch(state), ref = userRef(state);
  if (!m || !ref) return null;
  const oppRef = m.teams.find(t => t !== ref) || m.teams[0];
  return { match: m, ref: oppRef, info: teamInfo(state, oppRef), days: dateDiff(state.date, m.date) };
}
export function ctxOf(state, extra = {}) {
  const u = state.players[state.user.pid], us = state.user;
  const team = u.teamId ? state.teams[u.teamId] : null;
  const opp = nextOpponent(state);
  const last = (us.recentRatings || []).slice(-1)[0];
  return {
    nick: u.nick, team: team ? team.name : '소속 팀', pos: POS_KO[u.pos], opp: opp ? opp.info.name : '상대 팀',
    streak: Math.max(streaks(state).win, streaks(state).lose), fatigue: Math.round(us.fatigue), days: us.injury ? us.injury.days : 0,
    patch: state.meta ? state.meta.version : '', rating: last != null ? last.toFixed(1) : '-', champ: topChamps(u, 1)[0] ? champName(topChamps(u, 1)[0]) : '', trust: trustOf(state),
    pay: SHOP.fmtMoney(SHOP.monthlyPay(state)), fixed: SHOP.fmtMoney(SHOP.fixedMonthly(state).total), money: SHOP.fmtMoney(us.money),
    grade: us.hofGrade || '', titles: (us.trophies || []).filter(t => t.played !== false).length, years: (state.records.seasons || []).length + 1,
    ...extra,
  };
}
const fillLines = (lines, ctx) => lines.map(l => ({ f: l.f, t: fill(l.t, ctx) }));

// ---------- 대사 고르기: 최근에 나온 것은 뺀다 (커뮤니티 템플릿과 같은 방식) ----------
export function pickVariant(state, rng, file, key) {
  const arr = (DIALOGUE[file] || {})[key];
  if (!arr || !arr.length) return null;
  const m = mgr(state), rk = `${file}.${key}`;
  const recent = m.recent[rk] || [];
  let pool = arr.map((_, i) => i).filter(i => !recent.includes(i));
  if (!pool.length) pool = arr.map((_, i) => i);
  const i = rng.pick(pool);
  m.recent[rk] = [...recent, i].slice(-Math.min(M().recentKeep, arr.length - 1));
  return { index: i, v: arr[i] };
}
// 대사 묶음 만들기: { id, lines, choices?, advice? } 변수는 채워서 돌려준다
export function makeDialogue(state, rng, file, key, extra = {}) {
  const pk = pickVariant(state, rng, file, key);
  if (!pk) return null;
  return buildFrom(state, pk.v, `${file}.${key}#${pk.index}`, extra);
}
export function buildFrom(state, v, id, extra = {}) {
  const ctx = ctxOf(state, extra);
  return {
    id, lines: fillLines(v.lines, ctx), advice: v.advice || null, title: v.title || null,
    choices: (v.choices || []).map(c => ({ label: fill(c.label, ctx), kind: c.kind || 'neutral', effects: c.effects || null, reply: fillLines(c.reply || [], ctx) })),
  };
}

// ---------- 아침 브리핑 ----------
export function briefingSituation(state) {
  const us = state.user, c = M();
  const m = mgr(state), sk = streaks(state), opp = nextOpponent(state);
  if (us.injury) return 'injured';
  if (userMatchOn(state, state.date)) return 'matchToday';
  const tev = transferEvent(state);
  if (tev) return tev.rival ? 'rivalSigned' : tev.to === state.players[us.pid].teamId ? 'teamTransferIn' : 'teamTransferOut';
  if (SHOP.shopShortNeeded(state)) return 'moneyShort';
  if (SHOP.shopIntroNeeded(state) && us.joinedDate && dateDiff(us.joinedDate, state.date) >= 3) return 'shopIntro';
  if (us.fatigue >= c.tired) return 'tired';
  if (sk.lose >= c.streakLose) return 'loseStreak';
  if (us.mental < c.lowMental) return 'lowMental';
  const recentActs = m.acts.slice(-c.lazyDays);
  if (recentActs.length >= c.lazyDays && recentActs.every(a => a === 'rest') && us.fatigue < c.lazyFatigue) return 'lazy';
  if (opp && opp.days === 1) return 'matchTomorrow';
  if (sk.win >= c.streakWin) return 'winStreak';
  if (m.patchDate && m.patchSeen !== m.patchDate && dateDiff(m.patchDate, state.date) <= c.patchDays) return 'patch';
  return 'normal';
}
export const briefingUnread = state => mgr(state).briefingDate !== state.date;
// 우리 팀 이적 소식 중 브리핑으로 알릴 것 (경쟁자 영입이 우선)
export function transferEvent(state) {
  const ids = state.user.mgrTransfers || [];
  const evs = ids.map(id => eventById(state, id)).filter(Boolean);
  return evs.find(e => e.rival) || evs[evs.length - 1] || null;
}
export function makeBriefing(state, rng) {
  const key = briefingSituation(state);
  const tev = ['rivalSigned', 'teamTransferIn', 'teamTransferOut'].includes(key) ? transferEvent(state) : null;
  const other = tev ? (tev.to && tev.to !== state.players[state.user.pid].teamId ? tev.to : tev.from) : null;
  const extra = tev ? { mover: tev.nick, movePos: POS_KO[tev.pos], moveOvr: tev.ovr, moveTeam: other && state.teams[other] ? state.teams[other].name : 'FA', moveType: TYPE_KO[tev.type] || '이동' } : {};
  const d = makeDialogue(state, rng, 'briefing', key, extra);
  if (!d) return null;
  d.key = key;
  // 신뢰도 30+: 다음 상대 분석 메모를 이어서 알려 준다 (경기 하루 전·당일)
  if ((trustOf(state) >= M().tier.memo || SHOP.hasAnalyst(state)) && (key === 'matchTomorrow' || key === 'matchToday')) {
    const memo = opponentMemo(state);
    if (memo) {
      const md = makeDialogue(state, rng, 'memo', 'memo', memo.vars);
      if (md) { d.lines.push(...md.lines); d.memo = memo; }
    }
  }
  if (d.advice) mgr(state).advice = { kind: d.advice, date: state.date, pending: true };
  return d;
}
// 브리핑을 만들 때 처리할 것(이적 소식·패치·상점 안내를 "알렸다"고 표시). 신뢰도는 매니저 탭에서 읽을 때 오른다
export function applyBriefingFlags(state, key) {
  const m = mgr(state);
  if (['rivalSigned', 'teamTransferIn', 'teamTransferOut'].includes(key)) state.user.mgrTransfers = [];
  if (key === 'patch') m.patchSeen = m.patchDate;
  if (key === 'shopIntro') SHOP.shopOf(state).introSeen = true;
  if (key === 'moneyShort') SHOP.shopOf(state).short = null;
}
// 그날 브리핑을 읽었을 때 신뢰도 +1 (하루 한 번)
export function readBriefingTrust(state) {
  const m = mgr(state);
  if (m.briefingDate !== state.date) { m.briefingDate = state.date; trustAdd(state, M().trust.read, '브리핑'); return true; }
  return false;
}
export function markBriefingRead(state, key) { applyBriefingFlags(state, key); readBriefingTrust(state); }
export function opponentMemo(state) {
  const o = nextOpponent(state);
  if (!o) return null;
  const pl = lineup(state, o.ref).filter(Boolean);
  if (pl.length < 3) return null;
  const champs = [];
  for (const p of pl.slice().sort((a, b) => ovr(b) - ovr(a))) {
    const c = topChamps(p, 1)[0];
    if (c && !champs.includes(c)) champs.push(c);
    if (champs.length >= 3) break;
  }
  const weak = pl.slice().sort((a, b) => ovr(a) - ovr(b))[0];
  return { opp: o.info.name, champs, weakPos: weak.pos, vars: { opp: o.info.name, oppChamps: champs.map(champName).join('·'), oppWeak: POS_KO[weak.pos] } };
}

// ---------- 선택지 결과 ----------
// 돌려주는 값: { reply, changes: [표시 문구], dm: 매니저 신뢰도 증감 }
export function applyChoice(state, dlg, idx) {
  const c = dlg.choices[idx], us = state.user, m = mgr(state), T = M().trust;
  const changes = [];
  let dm = 0;
  if (c.kind === 'sincere') dm += trustAdd(state, T.sincere, '성의 있는 대답');
  else if (c.kind === 'brush') { dm += trustAdd(state, T.careless, '대충 넘김'); if (m.advice && m.advice.pending) m.advice = null; }
  else if (c.kind === 'follow') { if (m.advice) m.advice.pending = false; }
  const fx = c.effects || {};
  const bump = (key, label, val, lo = 0, hi = 100) => {
    if (!val) return;
    const before = us[key]; us[key] = clamp(us[key] + val, lo, hi);
    const d = Math.round(us[key] - before);
    if (d) changes.push(`${label} ${d > 0 ? '+' : ''}${d}`);
  };
  bump('mental', '멘탈', fx.mental); bump('trust', '감독 신뢰', fx.trust); bump('fatigue', '피로', fx.fatigue); bump('condition', '컨디션', fx.condition);
  if (dm) changes.unshift(`매니저 신뢰 ${dm > 0 ? '+' : ''}${dm}`);
  return { reply: c.reply, changes, dm };
}

// ---------- 조언 따르기 ----------
const ACTIVE = new Set(['scrim', 'train', 'solo', 'practice', 'replay']);
export function onActivity(state, actKey) {
  const m = mgr(state);
  m.acts.push(actKey); if (m.acts.length > 10) m.acts.shift();
  const a = m.advice;
  if (!a || a.pending) return null;
  const age = dateDiff(a.date, state.date);
  if (age > 1) { m.advice = null; return null; }
  const ok = a.kind === 'rest' ? actKey === 'rest' : ACTIVE.has(actKey);
  if (!ok) return null;
  m.advice = null;
  const d = trustAdd(state, M().trust.advice, '조언을 따름');
  return d ? { d, text: a.kind === 'rest' ? '한서아: 잘 쉬었어요! 이게 프로예요.' : '한서아: 오늘 열심히 했네요, 멋져요!' } : null;
}
export function notePatch(state) { mgr(state).patchDate = state.date; }

// ---------- 경기 전후 ----------
// info: { played, win, rating, pog, penta }  → { key, mentalGain, trustGain } (대사는 호출하는 쪽이 makeDialogue 로)
export function matchReaction(state, info) {
  const T = M().trust;
  let key, gain = 0;
  if (info.played && info.penta) { key = 'penta'; gain = T.penta; }
  else if (info.played && info.pog) { key = 'pog'; gain = T.pog; }
  else if (info.played && info.rating != null && info.rating < M().lowRating) { key = 'badRating'; gain = 0; }
  else if (info.win) { key = 'win'; gain = info.played ? T.win : 0; }
  else { key = 'lose'; gain = 0; }
  return { key, gain };
}
// 신뢰도 50+: 패배·낮은 평점 뒤 위로 대사가 멘탈을 조금 회복시킨다
export function comfortReward(state, key) {
  if (key !== 'lose' && key !== 'badRating') return 0;
  if (trustOf(state) < M().tier.comfort) return 0;
  const us = state.user, before = us.mental;
  us.mental = clamp(us.mental + M().comfortMental, 0, 100);
  return Math.round(us.mental - before);
}
export function onTrophy(state) { return trustAdd(state, M().trust.trophy, '우승'); }
export function onCallup(state) {
  const m = mgr(state);
  if (!m.wardrobe) m.wardrobe = newWardrobe();
  if (!m.wardrobe.seenUnlock) m.wardrobe.callupPending = true;     // 처음 콜업: 재킷은 콜업 연출 뒤에 해금
  return trustAdd(state, M().trust.callup, '1군 콜업');
}

// ---------- 국제대회 진출 감지 (오늘 뉴스에 우리 팀이 진출팀으로 나왔는지) ----------
export function checkIntl(state) {
  const u = state.players[state.user.pid];
  if (!u.teamId) return null;
  const team = state.teams[u.teamId], m = mgr(state);
  m.intlSeen = m.intlSeen || [];
  for (const n of state.news) {
    if (n.date !== state.date) break;
    if (n.kind !== 'comp' || !/진출/.test(n.text)) continue;
    if (!(/MSI 진출|월드 챔피언십 진출/.test(n.text)) || !n.text.includes(team.name)) continue;
    const key = `${state.year}:${n.text.slice(0, 6)}`;
    if (m.intlSeen.includes(key)) continue;
    m.intlSeen.push(key);
    return key;
  }
  return null;
}

// ---------- 신뢰도 70+: 연봉 협상 보너스 ----------
export const negotiateBonus = state => (trustOf(state) >= M().tier.negotiate ? M().negotiateBonus : 0);

// ---------- 이적·FA: 구단 매니저 → 에이전트 겸 개인 매니저 ----------
// 돌려주는 값: 'transfer'(처음 설정이 바뀌는 순간) | 'newTeam'(이미 에이전트 매니저, 새 팀 도착) | null
export function checkTransfer(state) {
  const m = mgr(state), p = state.players[state.user.pid];
  const fa = state.fa && (state.fa.status === 'free');
  if (m.persona === 'club') {
    if (m.teamId == null && p.teamId) { m.teamId = p.teamId; return null; }
    if (fa || (p.teamId && p.teamId !== m.teamId)) { m.persona = 'agent'; if (p.teamId) m.teamId = p.teamId; return 'transfer'; }
    return null;
  }
  if (p.teamId && p.teamId !== m.teamId) { m.teamId = p.teamId; return 'newTeam'; }
  return null;
}

// ---------- 신뢰도 90+: 개인 이야기 3편 ----------
export function nextStory(state) {
  const m = mgr(state), c = M();
  if (trustOf(state) < c.tier.story) return null;
  if (m.storyDate && dateDiff(m.storyDate, state.date) < c.storyGapDays) return null;
  const list = (DIALOGUE.story && DIALOGUE.story.stories) || [];
  const v = list.find(s => !m.storySeen.includes(s.id));
  return v ? { v, id: v.id } : null;
}
export function makeStory(state) {
  const n = nextStory(state);
  if (!n) return null;
  return { ...buildFrom(state, n.v, `story.${n.id}`), storyId: n.id };
}
export function markStoryRead(state, id) {
  const m = mgr(state);
  if (!m.storySeen.includes(id)) { m.storySeen.push(id); m.storyDate = state.date; trustAdd(state, M().trust.story, '개인 이야기'); }
}
export const storyCount = state => mgr(state).storySeen.length;

// ---------- 튜토리얼 진행 기록 ----------
export function tutorialOf(state) { return mgr(state).tutorial; }
export const tutorialFinished = (state, name) => !!tutorialOf(state).finished[name] || tutorialOf(state).skipped;
export function markStep(state, id) { const t = tutorialOf(state); if (!t.done.includes(id)) t.done.push(id); }
export function markTutorialFinished(state, name) { tutorialOf(state).finished[name] = true; }
export function skipTutorials(state) { tutorialOf(state).skipped = true; }
// 설정 "튜토리얼 다시 보기": 처음부터
export function resetTutorials(state) { const t = tutorialOf(state); t.done = []; t.finished = {}; t.skipped = false; t.legacy = false; t.replay = true; }

// ---------- 옷장 ----------
export function wardrobeOf(state) {
  const m = mgr(state);
  if (!m.wardrobe) m.wardrobe = newWardrobe();
  const p = state.players[state.user.pid];
  if (p && p.squad === 'main' && !m.wardrobe.jacketUnlocked && !m.wardrobe.callupPending) m.wardrobe.jacketUnlocked = true;   // 콜업 연출 중에는 연출이 해금한다
  return m.wardrobe;
}
// 지금 소속에 맞는 재킷 색: 1군·2군 어느 쪽이든 LCK 팀이면 그 팀 코드, 소속이 없거나(FA) 해외 팀이면 GRAY
export function jacketTeamOf(state) {
  const p = state.players[state.user.pid];
  const t = p && p.teamId ? state.teams[p.teamId] : null;
  return t && t.region === 'LCK' && CONFIG.manager.look.jacketTeams.includes(t.code) ? t.code : 'GRAY';
}
// 화면에 쓸 모습: 재킷이 아직 잠겼으면 오피스룩으로 (override 로 디버그·미리보기)
export function lookOf(state, override = null) {
  const w = wardrobeOf(state);
  const o = override || {};
  const outfit = (o.outfit || w.outfit) === 'jacket' && (o.force || w.jacketUnlocked) ? 'jacket' : 'office';
  return { outfit, glasses: o.glasses != null ? !!o.glasses : !!w.glasses, team: o.team || jacketTeamOf(state) };
}
export function setOutfit(state, outfit) { const w = wardrobeOf(state); if (outfit === 'jacket' && !w.jacketUnlocked) return false; w.outfit = outfit; return true; }
export function setGlasses(state, on) { wardrobeOf(state).glasses = !!on; }
// 처음 1군 콜업: 재킷 해금 + 바로 입고 나온다. 새로 해금했으면 true
export function unlockJacket(state) {
  const m = mgr(state);
  if (!m.wardrobe) m.wardrobe = newWardrobe();
  const w = m.wardrobe;
  if (w.seenUnlock) return false;
  const was = w.jacketUnlocked;
  w.jacketUnlocked = true; w.seenUnlock = true; delete w.callupPending;
  if (!was) w.outfit = 'jacket';
  return !was;
}
export const wardrobeKey = look => (look.outfit === 'jacket' ? 'jacket' : 'office') + (look.glasses ? '_glasses' : '');

// ======================================================================
// 메시지함 · 토스트 · 신뢰도 보상 · 잡담 (매니저 탭)
// ======================================================================
const inbox = state => { const m = mgr(state); if (!m.msgs) Object.assign(m, newInbox()); return m; };
// 메시지 한 줄 요약용: 대사 줄 최대 3개
export function pushMsg(state, { kind, key = '', lines, title = '', storyId = null, choices = null, advice = null }) {
  const m = inbox(state);
  const msg = { id: ++m.msgSeq, date: state.date, kind, key, title, lines: lines.slice(0, 3).map(l => ({ f: l.f, t: l.t })), read: false, storyId, choices: choices && choices.length ? choices.map(c => ({ label: c.label, kind: c.kind, effects: c.effects, reply: c.reply })) : null, advice: advice || null, answered: null };
  m.msgs.unshift(msg);
  if (m.msgs.length > M().inboxKeep) m.msgs.length = M().inboxKeep;
  return msg;
}
export const msgsOf = state => inbox(state).msgs;
export const unreadCount = state => inbox(state).msgs.filter(x => !x.read).length;
export function markMsgRead(state, id) { const x = inbox(state).msgs.find(y => y.id === id); if (x) x.read = true; return x; }
export function markAllRead(state) { for (const x of inbox(state).msgs) x.read = true; }
export const freqOf = settings => (settings && settings.mgrFreq) || M().freqDefault;
// 토스트를 지금 띄워도 되는지(하루 상한). 되면 횟수를 올린다
export function toastAllowed(state, freq) {
  if (freq === 'few') return false;
  const m = inbox(state);
  if (m.toastDay.date !== state.date) m.toastDay = { date: state.date, n: 0 };
  if (m.toastDay.n >= M().toast.perDay) return false;
  m.toastDay.n++;
  return true;
}
export const toastCountToday = state => (inbox(state).toastDay.date === state.date ? inbox(state).toastDay.n : 0);
// 잡담 (하루 3번)
export function chatLeft(state) { const m = inbox(state); return m.chatDay.date === state.date ? Math.max(0, M().chatPerDay - m.chatDay.n) : M().chatPerDay; }
export function chatUse(state) {
  const m = inbox(state);
  if (m.chatDay.date !== state.date) m.chatDay = { date: state.date, n: 0 };
  if (m.chatDay.n >= M().chatPerDay) return false;
  m.chatDay.n++; return true;
}
// 신뢰도 단계 보상
export const REWARDS = () => [
  { tier: 1, need: M().tier.memo, name: '상대 분석 메모', desc: '경기 전 상대 팀 주력 챔피언·약점 포지션' },
  { tier: 2, need: M().tier.comfort, name: '패배 위로', desc: '지거나 평점이 낮은 날 멘탈을 조금 회복' },
  { tier: 3, need: M().tier.negotiate, name: '협상 지원', desc: `연봉 협상 수락 확률 +${Math.round(M().negotiateBonus * 100)}%p` },
  { tier: 4, need: M().tier.story, name: '개인 스토리', desc: '매니저 한서아의 이야기 3편' },
];
export const tierReached = state => { const t = trustOf(state); return REWARDS().filter(r => t >= r.need).length; };
// 새로 열린 보상 단계 (연출을 아직 안 한 것 중 가장 낮은 단계). 없으면 null
export function pendingTier(state) {
  const m = inbox(state), cur = tierReached(state);
  return cur > (m.tierSeen || 0) ? (m.tierSeen || 0) + 1 : null;
}
export function markTierSeen(state, tier) { const m = inbox(state); m.tierSeen = Math.max(m.tierSeen || 0, tier); }
export function nextReward(state) {
  const t = trustOf(state), r = REWARDS().find(x => t < x.need);
  return r ? { ...r, left: r.need - t } : null;
}
// 오늘의 추천 활동 한 줄 (브리핑 카드)
export function adviceLine(state) {
  const us = state.user, c = M();
  if (us.injury) return `부상 회복이 먼저예요 (${us.injury.days}일 남음). 휴식·리플레이 분석을 추천해요.`;
  const opp = nextOpponent(state);
  if (us.fatigue >= c.tired) return '피로가 높아요. 오늘은 휴식을 추천해요.';
  if (opp && opp.days <= 1) return '경기가 가까워요. 가볍게 컨디션을 관리해요.';
  if (us.mental < c.lowMental) return '멘탈이 낮아요. 팀원과 시간이나 휴식이 좋아요.';
  return us.fatigue < 30 ? '컨디션이 좋아요. 스크림이나 훈련을 추천해요.' : '무리하지 않는 선에서 훈련이나 리플레이 분석을 추천해요.';
}
export const rememberedStories = state => { const m = mgr(state); return (m.storySeen || []).map(id => ((DIALOGUE.story && DIALOGUE.story.stories) || []).find(v => v.id === id)).filter(Boolean); };

// 메시지함의 선택지에 답하기: 결과 대사·변화 문구를 돌려준다 (한 번만)
export function answerMsg(state, id, idx) {
  const x = msgsOf(state).find(y => y.id === id);
  if (!x || !x.choices || x.answered !== null) return null;
  const dlg = { choices: x.choices, advice: x.advice };
  const mm = mgr(state);
  if (x.advice) mm.advice = { kind: x.advice, date: state.date, pending: true };
  const r = applyChoice(state, dlg, idx);
  x.answered = idx;
  x.read = true;
  return r;
}
