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
  };
}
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
