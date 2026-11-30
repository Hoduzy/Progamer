// 매니저(한서아) 세이브 상태 — state.js 가 가져다 쓰므로 다른 엔진 모듈을 가져오지 않는다
import { CONFIG } from '../config.js';

export function newManagerState({ legacy = false, teamId = null } = {}) {
  return {
    trust: CONFIG.manager.trust.start,   // 매니저 신뢰도 0~100
    persona: 'club',                     // club = 구단 매니저, agent = 에이전트 겸 개인 매니저 (이적해도 따라옴)
    teamId,
    briefingDate: null,                  // 오늘 브리핑을 읽은 날짜
    advice: null,                        // { kind, date } 따를 조언
    acts: [],                            // 최근 활동 기록 (게으름 판정)
    recent: {},                          // 상황별 최근 나온 대사 번호 (중복 방지)
    patchDate: null, patchSeen: null,
    storySeen: [], storyDate: null,
    tutorial: { done: [], finished: {}, skipped: false, legacy },
    log: [],
    wardrobe: newWardrobe(),
    ...newInbox(),
  };
}
// 옷장: 의상(office/jacket)·안경·팀 재킷 해금 (처음 1군 콜업 때 해금)
export const newWardrobe = () => ({ outfit: 'office', glasses: false, jacketUnlocked: false, seenUnlock: false });
export const needsManagerMigration = state => !!state && !!state.user && !state.user.manager;
// 매니저가 없던 세이브: 튜토리얼은 이미 본 것으로 둔다 (설정에서 다시 볼 수 있다)
export function migrateManager(state) {
  if (!needsManagerMigration(state)) return false;
  const u = state.user, p = state.players && state.players[u.pid];
  const m = newManagerState({ legacy: true, teamId: p ? p.teamId : null });
  m.tutorial.skipped = true;
  m.tutorial.finished = { main: true, draft: true, match: true, matchScene: true };
  if (p && !p.teamId) m.persona = 'agent';
  u.manager = m;
  return true;
}
// 옛 세이브(옷장 없음): 기본 오피스룩. 이미 1군인 선수는 재킷을 열어 둔다 (필드만 더하는 변환이라 원본을 바꾸지 않는다)
export function migrateWardrobe(state) {
  const m = state && state.user && state.user.manager;
  if (!m || m.wardrobe) return false;
  m.wardrobe = newWardrobe();
  const p = state.players && state.players[state.user.pid];
  if (p && p.squad === 'main') { m.wardrobe.jacketUnlocked = true; m.wardrobe.seenUnlock = true; }
  return true;
}

// 메시지함·토스트·잡담 기록 (매니저 탭). 옛 세이브는 필드만 더한다
export const newInbox = () => ({ msgs: [], msgSeq: 0, toastDay: { date: null, n: 0 }, chatDay: { date: null, n: 0 }, tierSeen: 0, briefMadeDate: null });
export function migrateInbox(state) {
  const m = state && state.user && state.user.manager;
  if (!m || m.msgs) return false;
  Object.assign(m, newInbox());
  // 이미 쌓인 신뢰도 단계는 해금 연출을 다시 하지 않는다
  const T = CONFIG.manager.tier, t = m.trust;
  m.tierSeen = t >= T.story ? 4 : t >= T.negotiate ? 3 : t >= T.comfort ? 2 : t >= T.memo ? 1 : 0;
  return true;
}
