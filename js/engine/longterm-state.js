// 장기 목표·베테랑 콘텐츠 세이브 상태와 옛 세이브 변환 — 다른 엔진 모듈을 가져오지 않는다 (state.js 가 쓴다)
import { CONFIG } from '../config.js';

export const LONGTERM_VERSION = 1;
export const emptyCareer = () => ({ g: 0, k: 0, a: 0, pog: 0, titles: 0 });

// 선수 id 로 만든 0~1 값 (월드가 같으면 같은 결과)
const hash01 = id => { let h = 2166136261; for (const c of String(id)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) % 1000) / 1000; };

// 나이·종합으로 만든 대략의 통산 기록 (월드 생성·옛 세이브의 AI 선수). ovrFn: p => 종합
export function seedCareer(p, ovrFn) {
  const S = CONFIG.longterm.seed;
  const yrs = Math.max(0, p.age - 19);
  const o = ovrFn(p), h = 0.75 + hash01(p.id) * 0.5;
  const main = p.squad === 'main' || p.squad === undefined;
  const g = Math.round(yrs * S.gamesPerYear * (o >= 80 ? 1.15 : o < 70 ? 0.55 : 0.9) * (main ? 1 : 0.35) * h);
  return {
    g, k: Math.round(g * S.kPerGame[p.pos] * h), a: Math.round(g * S.aPerGame[p.pos] * h),
    pog: Math.round(g * S.pogPerGame * Math.max(0, (o - 68) / 10) * h),
    titles: main ? Math.floor(yrs * Math.max(0, o - 78) * S.titleRate * (0.4 + hash01(p.id + 't') * 1.2)) : 0,
  };
}

// 내 선수 장기 목표 상태 (새 게임)
export function newLongtermUser() {
  return {
    agingVersion: LONGTERM_VERSION, agingHalf: false,
    ach: {},              // 달성한 업적 { id: { year, date } }
    rankPrev: {},         // 통산 순위 부문별 직전 순위
    skins: [],            // 우승 기념 스킨 [{ champ, year, comp }]
    pentas: 0, rivalWins: 0, everMain: false, challenger: false,
    mentee: null,         // { pid, nick, sessions, since }
    menteeLog: [],        // 지금까지 멘토링한 신인 [{ pid, nick, sessions, best }]
    mentorSessions: 0,
    rivalRookie: null,    // 괴물 신인 라이벌 { pid, nick, year }
    rookieLog: [],        // 등장한 괴물 신인 [{ pid, nick, pos, year, teamId }]
    posChange: null,      // { year, from, to }
    afterCareer: null,    // 은퇴 이후 선택 { path, year }
    recentActs: [],
  };
}
export const needsLongtermMigration = state => !!state && !!state.user && (state.user.agingVersion || 0) < LONGTERM_VERSION;

// 옛 세이브: 에이징 커브 첫 시즌은 하락 폭 절반, 업적·통산 기록 필드 추가, AI 통산 기록 추정, 내 통산 기록은 시즌 기록 합계
// ovrFn: 종합 계산 함수(stats.js 의 ovr)
export function migrateLongterm(state, ovrFn) {
  if (!needsLongtermMigration(state)) return false;
  const u = state.user;
  for (const [k, v] of Object.entries(newLongtermUser())) if (!(k in u)) u[k] = v;
  u.agingVersion = LONGTERM_VERSION;
  u.agingHalf = true;
  u.everMain = state.players[u.pid].squad === 'main' || (state.records.seasons || []).some(s => s.squad === 'main');
  u.pentas = u.pentas || 0;
  state.records.retired = state.records.retired || [];
  for (const p of Object.values(state.players)) {
    if (p.career) continue;
    p.career = p.isUser ? emptyCareer() : seedCareer(p, ovrFn);
    if (p.isUser) {
      for (const s of state.records.seasons || []) { p.career.g += s.games || 0; p.career.k += s.k || 0; p.career.a += s.a || 0; p.career.pog += s.pogs || 0; }
    }
    p.champIdle = p.champIdle || {};
  }
  return true;
}
