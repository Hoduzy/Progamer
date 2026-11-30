// 은퇴 이후: 코치로 남기 / 해설위원 / 스트리머 / 완전 은퇴 (지금은 엔딩 + 짧은 에필로그만)
// 코치 모드는 나중에 확장할 수 있게 상태(user.coach)와 진입점(COACH_MODE.enter)만 잡아 둔다.
export const AFTER_PATHS = {
  coach: { name: '코치로 남기', icon: '📋', desc: '팀에 남아 후배들을 이끄는 코치가 됩니다. (코치 모드는 나중에 확장 예정)', epilogue: 'epilogue_coach' },
  caster: { name: '해설위원', icon: '🎙', desc: '중계석에서 선수 시절의 경험으로 경기를 풀어 줍니다.', epilogue: 'epilogue_caster' },
  streamer: { name: '스트리머', icon: '🎥', desc: '팬들과 가까이에서 방송하며 새 커리어를 시작합니다.', epilogue: 'epilogue_streamer' },
  none: { name: '완전 은퇴', icon: '🌅', desc: '모든 일정을 내려놓고 쉽니다.', epilogue: 'epilogue_none' },
};
// 코치 모드 확장 자리: user.coach = { stage, teamId, since, ... }
export const COACH_MODE = {
  ready: false,
  enter(state) {
    state.user.coach = { stage: 'assistant', teamId: state.players[state.user.pid].teamId || null, since: state.year, reputation: 0 };
    return state.user.coach;
  },
};
export function chooseAfterCareer(state, path) {
  const P = AFTER_PATHS[path];
  if (!P) return null;
  state.user.afterCareer = { path, year: state.year };
  if (path === 'coach') COACH_MODE.enter(state);
  return P;
}
