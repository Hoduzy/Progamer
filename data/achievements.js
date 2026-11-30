// 커리어 업적 (60개 이상). 조건은 achievements.js 의 buildFacts() 값으로 계산한다.
// tier: bronze / silver / gold / platinum (명예의 전당 점수 CONFIG.longterm.hof.achievement)
// f 필드: titles{대회:횟수} total 우승 합 pog kills assists games wins pentas awards{종류:횟수} bestRating ovr peakOvr age years fans salary money
//         ranks{부문:순위} mentorSessions menteeBest rivalWins leadership grandSlams worldsStreak posChanged ...
const A = (id, cat, tier, name, desc, test, progress = null) => ({ id, cat, tier, name, desc, test, progress });
const n = (get, need) => [f => get(f) >= need, f => [Math.min(get(f), need), need]];
const T = (id, cat, tier, name, desc, get, need) => { const [t, p] = n(get, need); return A(id, cat, tier, name, desc, t, p); };

const nT = k => f => f.titles[k] || 0;
const intl = f => (f.titles.fs || 0) + (f.titles.msi || 0) + (f.titles.worlds || 0);

export const ACHIEVEMENTS = [
  // ---------- 우승 ----------
  T('title1', '우승', 'bronze', '첫 우승', '아무 대회든 처음 우승했다', f => f.total, 1),
  T('cup1', '우승', 'bronze', 'LCK컵 첫 우승', 'LCK컵에서 우승했다', nT('lckCup'), 1),
  T('cup3', '우승', 'silver', 'LCK컵 3회 우승', 'LCK컵을 3번 들어 올렸다', nT('lckCup'), 3),
  T('lck1', '우승', 'silver', 'LCK 첫 우승', 'LCK(플레이오프) 정상에 올랐다', nT('lckpo'), 1),
  T('lck3', '우승', 'gold', 'LCK 3회 우승', 'LCK 우승 3회', nT('lckpo'), 3),
  T('lck5', '우승', 'platinum', 'LCK 5회 우승', 'LCK 우승 5회 — 왕조', nT('lckpo'), 5),
  T('fs1', '우승', 'silver', 'First Stand 우승', '첫 국제대회 우승', nT('fs'), 1),
  T('fs2', '우승', 'gold', 'First Stand 2회 우승', 'First Stand 2회', nT('fs'), 2),
  T('msi1', '우승', 'gold', 'MSI 우승', 'MSI에서 세계를 꺾었다', nT('msi'), 1),
  T('msi2', '우승', 'platinum', 'MSI 2회 우승', 'MSI 2회', nT('msi'), 2),
  T('worlds1', '우승', 'platinum', 'Worlds 우승', '소환사의 컵을 들었다', nT('worlds'), 1),
  T('worlds2', '우승', 'platinum', 'Worlds 2회 우승', 'Worlds를 두 번 제패', nT('worlds'), 2),
  T('worlds3', '우승', 'platinum', 'Worlds 3회 우승', 'Worlds를 세 번 제패', nT('worlds'), 3),
  T('worldsStreak2', '우승', 'platinum', 'Worlds 2연속 우승', '두 해 연속 Worlds 우승', f => f.worldsStreak, 2),
  T('worldsStreak3', '우승', 'platinum', 'Worlds 3연속 우승', '세 해 연속 Worlds 우승 — 전설', f => f.worldsStreak, 3),
  T('grandSlam', '우승', 'platinum', '그랜드슬램', '한 해에 LCK컵·LCK·First Stand·MSI·Worlds를 전부 우승', f => f.grandSlams.length, 1),
  T('intl3', '우승', 'gold', '국제대회 3관왕', 'First Stand·MSI·Worlds 우승 합계 3회', intl, 3),
  T('intl5', '우승', 'platinum', '국제대회 5관왕', '국제대회 우승 합계 5회', intl, 5),
  T('title10', '우승', 'gold', '통산 우승 10회', '통산 우승 10회', f => f.total, 10),
  A('doubleCrown', '우승', 'gold', '더블 크라운', '한 해에 LCK와 Worlds를 모두 우승', f => f.doubleCrowns > 0),

  // ---------- 개인 ----------
  T('pog1', '개인', 'bronze', '첫 POG', '경기 최우수 선수에 선정됐다', f => f.pog, 1),
  T('pog10', '개인', 'silver', 'POG 10회', '통산 POG 10회', f => f.pog, 10),
  T('pog50', '개인', 'gold', 'POG 50회', '통산 POG 50회', f => f.pog, 50),
  T('pog100', '개인', 'platinum', 'POG 100회', '통산 POG 100회', f => f.pog, 100),
  T('mvp1', '개인', 'gold', '정규시즌 MVP', '시즌 MVP에 올랐다', f => f.awards.mvp, 1),
  T('mvp3', '개인', 'platinum', '정규시즌 MVP 3회', '시즌 MVP 3회', f => f.awards.mvp, 3),
  T('finalsMvp1', '개인', 'silver', '결승 MVP', '결승전 MVP에 선정됐다', f => f.awards.finalsMvp, 1),
  T('worldsFinalsMvp', '개인', 'platinum', 'Worlds 결승 MVP', 'Worlds 결승의 주인공', f => f.awards.worldsFinalsMvp, 1),
  T('msiFinalsMvp', '개인', 'gold', 'MSI 결승 MVP', 'MSI 결승 MVP', f => f.awards.msiFinalsMvp, 1),
  T('allLck', '개인', 'silver', 'All-LCK 선정', 'All-LCK 팀에 이름을 올렸다', f => f.awards.allLck, 1),
  T('allLck1', '개인', 'gold', 'All-LCK 1st 팀', 'All-LCK 1st 팀 선정', f => f.awards.allLck1, 1),
  T('allLck1x3', '개인', 'platinum', 'All-LCK 1st 3회', 'All-LCK 1st 팀 3회', f => f.awards.allLck1, 3),
  T('rookie', '개인', 'silver', '신인왕', 'LCK 신인왕', f => f.awards.rookie, 1),
  T('penta1', '개인', 'silver', '첫 펜타킬', '펜타킬을 기록했다', f => f.pentas, 1),
  T('penta5', '개인', 'gold', '펜타킬 5회', '통산 펜타킬 5회', f => f.pentas, 5),
  T('kills500', '개인', 'silver', '통산 500킬', '통산 500킬', f => f.kills, 500),
  T('kills1000', '개인', 'gold', '통산 1000킬', '통산 1000킬', f => f.kills, 1000),
  T('kills2000', '개인', 'platinum', '통산 2000킬', '통산 2000킬', f => f.kills, 2000),
  T('assists1000', '개인', 'silver', '통산 1000어시스트', '통산 1000어시스트', f => f.assists, 1000),
  T('assists2500', '개인', 'gold', '통산 2500어시스트', '통산 2500어시스트', f => f.assists, 2500),
  T('games100', '개인', 'bronze', '100경기 출전', '통산 100세트 출전', f => f.games, 100),
  T('games500', '개인', 'silver', '500경기 출전', '통산 500세트 출전', f => f.games, 500),
  T('games1000', '개인', 'gold', '1000경기 출전', '통산 1000세트 출전', f => f.games, 1000),
  T('wins300', '개인', 'silver', '통산 300승', '통산 300승', f => f.wins, 300),
  A('rating75', '개인', 'silver', '평점 7.5 시즌', '한 시즌(30세트 이상) 평균 평점 7.5 이상', f => f.bestRating >= 7.5, f => [Math.min(f.bestRating, 7.5), 7.5]),
  A('rating8', '개인', 'gold', '평점 8.0 시즌', '한 시즌(30세트 이상) 평균 평점 8.0 이상', f => f.bestRating >= 8, f => [Math.min(f.bestRating, 8), 8]),

  // ---------- 도전 ----------
  A('lowTierTitle', '도전', 'platinum', '언더독의 반란', '하위권(C·D) 팀으로 이적해서 LCK 우승', f => f.lowTierTitle),
  A('overseasMove', '도전', 'silver', '해외 진출', '해외 리그 팀으로 이적했다', f => f.overseasMove),
  A('overseasTitle', '도전', 'gold', '해외 리그 우승', '해외 리그 팀으로 우승했다', f => f.overseasTitle),
  A('posChange', '도전', 'silver', '새 포지션', '포지션을 바꿨다', f => !!f.posChanged),
  A('posChangeAllLck', '도전', 'platinum', '전향 성공', '포지션 전향 후 All-LCK에 선정됐다', f => f.posChangeAllLck),
  A('callup', '도전', 'bronze', '1군 콜업', '2군에서 1군으로 올라갔다', f => f.everMain),
  A('challenger', '도전', 'silver', '챌린저', '솔로 랭크 챌린저에 올랐다', f => f.challenger),
  T('ovr80', '도전', 'bronze', '종합 80', '종합 능력치 80 달성', f => f.peakOvr, 80),
  T('ovr85', '도전', 'silver', '종합 85', '종합 능력치 85 달성', f => f.peakOvr, 85),
  T('ovr90', '도전', 'gold', '슈퍼스타', '종합 능력치 90 달성', f => f.peakOvr, 90),
  T('ovr95', '도전', 'platinum', '괴물', '종합 능력치 95 달성', f => f.peakOvr, 95),
  A('allRounder', '도전', 'gold', '올라운더', '능력치 8개가 모두 80 이상', f => f.minStat >= 80, f => [Math.min(f.minStat, 80), 80]),
  A('mono99', '도전', 'silver', '극한의 재능', '능력치 하나가 99에 닿았다', f => f.maxStat >= 99),
  T('fans100k', '도전', 'bronze', '팬 10만', '팬 10만 명', f => f.fans, 100000),
  T('fans500k', '도전', 'silver', '팬 50만', '팬 50만 명', f => f.fans, 500000),
  T('fans1m', '도전', 'gold', '팬 100만', '팬 100만 명', f => f.fans, 1000000),
  T('salary3', '도전', 'silver', '억대 연봉', '연봉 3억 원 이상', f => f.salary, 3e8),
  T('salary10', '도전', 'gold', '연봉 10억', '연봉 10억 원 이상', f => f.salary, 1e9),
  T('money10', '도전', 'silver', '자산 10억', '보유 자금 10억 원', f => f.money, 1e9),

  // ---------- 커리어 ----------
  T('years5', '커리어', 'silver', '5시즌 현역', '프로로 5시즌을 보냈다', f => f.years, 5),
  T('years10', '커리어', 'gold', '10시즌 현역', '프로로 10시즌을 보냈다', f => f.years, 10),
  T('age30', '커리어', 'silver', '서른에도 현역', '30세에도 선수로 뛴다', f => f.age, 30),
  T('age33', '커리어', 'gold', '노장의 품격', '33세에도 선수로 뛴다', f => f.age, 33),
  T('oneClub', '커리어', 'gold', '원클럽맨', '한 팀에서 5시즌을 보냈다', f => f.longestStay, 5),
  T('awards10', '커리어', 'silver', '수상 10회', '개인 수상 10회', f => f.awardCount, 10),
  A('vetTitle', '커리어', 'gold', '노장의 우승', '30세 이후 우승했다', f => f.vetTitle),
  A('vetWorlds', '커리어', 'platinum', '늦게 핀 챔피언', '30세 이후 Worlds를 우승했다', f => f.vetWorlds),
  A('hofLegend', '커리어', 'platinum', '레전드 등급', '명예의 전당 레전드 등급으로 은퇴했다', f => f.hofGrade === '레전드'),

  // ---------- 통산 순위 ----------
  ...[['kills', '킬'], ['assists', '어시스트'], ['pog', 'POG'], ['games', '출전'], ['titles', '우승']].map(([c, nm]) => A('rank10_' + c, '통산 순위', 'silver', `통산 ${nm} 10위`, `리그 통산 ${nm} 순위 10위 안`, f => (f.ranks[c] || 999) <= 10 && f[c === 'titles' ? 'total' : c] > 0, f => [Math.max(0, 11 - Math.min(11, f.ranks[c] || 11)), 10])),
  A('rank1_any', '통산 순위', 'gold', '리그 1위', '리그 통산 기록 한 부문에서 1위', f => Object.entries(f.ranks).some(([c, r]) => r === 1 && f[c === 'titles' ? 'total' : c] > 0)),
  A('rank1_three', '통산 순위', 'platinum', '기록의 사나이', '리그 통산 기록 세 부문에서 1위', f => Object.entries(f.ranks).filter(([c, r]) => r === 1 && f[c === 'titles' ? 'total' : c] > 0).length >= 3),

  // ---------- 베테랑 ----------
  T('leader50', '베테랑', 'silver', '팀의 기둥', '리더십 50 달성', f => f.leadership, 50),
  T('leader80', '베테랑', 'gold', '주장', '리더십 80 달성', f => f.leadership, 80),
  T('mentor1', '베테랑', 'bronze', '첫 후배', '후배 멘토링을 시작했다', f => f.mentorSessions, 1),
  T('mentor10', '베테랑', 'silver', '든든한 선배', '후배 멘토링 10회', f => f.mentorSessions, 10),
  T('mentor30', '베테랑', 'gold', '스승', '후배 멘토링 30회', f => f.mentorSessions, 30),
  A('mentorStar', '베테랑', 'gold', '제자의 성공', '멘토링한 신인이 종합 80 이상 정상급이 됐다', f => f.menteeBest >= CONFIG_MENTOR.stardom),
  A('mentorMega', '베테랑', 'platinum', '청출어람', '멘토링한 신인이 종합 88 이상 슈퍼스타가 됐다', f => f.menteeBest >= CONFIG_MENTOR.megaStar),
  T('rivalWin1', '베테랑', 'silver', '괴물 신인을 막다', '괴물 신인 라이벌의 팀을 상대로 승리했다', f => f.rivalWins, 1),
  T('rivalWin5', '베테랑', 'gold', '라이벌 킬러', '라이벌 신인 팀을 상대로 5승', f => f.rivalWins, 5),
];
// config 에서 멘토 기준을 읽는 자리 (data 파일이 config 를 직접 가져오지 않게 achievements.js 가 채운다)
export const CONFIG_MENTOR = { stardom: 80, megaStar: 88 };
export const TIER_KO = { bronze: '브론즈', silver: '실버', gold: '골드', platinum: '플래티넘' };
export const CATEGORIES = ['우승', '개인', '도전', '통산 순위', '커리어', '베테랑'];
