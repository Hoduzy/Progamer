// 튜토리얼 단계 — 순서와 대사를 여기서 고친다.
//
// 단계 필드
//   id        : 저장에 쓰는 이름 (바꾸면 그 단계는 새로 본 것으로 취급)
//   screen    : 이 단계를 보여 줄 화면 (hub, draft, match …). 다른 화면이면 그 화면에 들어올 때까지 기다린다
//   target    : 강조할 UI 요소 CSS 선택자 (문자열 또는 [후보1, 후보2]). 없으면 말풍선만
//   until     : 진행 조건
//                 'tap'          설명만 하는 단계 — 말풍선을 탭하면 다음
//                 'click'        강조된 요소를 실제로 눌러야 다음
//                 'screen:이름'   강조된 요소를 눌러 그 화면에 들어가면 다음 (예: 'screen:calendar')
//   hint      : 매니저 위치 힌트 'auto' | 'left' | 'right' (auto = 강조 요소와 겹치지 않게 자동)
//   lines     : [{ f: 표정, t: 대사 }]  표정: neutral happy surprised worried annoyed proud
//   modal     : true 이면 모달(팝업) 안의 요소를 강조하는 단계
//   intercept : true 이면 눌러도 원래 동작은 하지 않고 단계만 넘어간다 (하루가 지나가지 않게)
//   optional  : true 이면 요소가 없을 때 이 단계를 건너뛴다
//   wait      : 요소가 나타날 때까지 기다릴 최대 시간(ms). 기본 4000
//   before / after : 단계 시작 전·후에 할 일 — 'closeModal' | 'go:hub' | 'pauseMatch' | 'resumeMatch'
// 변수: {nick} 내 선수 이름, {team} 소속 팀
const L = (f, t) => ({ f, t });

export const TUTORIALS = {
  // ---------- 새 게임 처음 허브 ----------
  main: [
    { id: 'intro', screen: 'hub', target: null, until: 'tap', hint: 'auto', lines: [
      L('happy', '처음 뵙겠습니다! 저는 {team}에서 선수들을 관리하는 매니저, 한서아예요.'),
      L('neutral', '앞으로 일정이랑 컨디션, 계약까지 곁에서 도와 드릴게요. 먼저 화면부터 같이 둘러볼까요?'),
    ] },
    { id: 'me', screen: 'hub', target: '[data-tut=me]', until: 'tap', hint: 'auto', lines: [
      L('happy', '이 위쪽 줄이 {nick} 선수의 정보 카드예요. 소속 팀, 날짜, 자금과 팬 수가 한눈에 보여요.'),
    ] },
    { id: 'callup', screen: 'hub', target: '[data-tut=rival]', until: 'tap', hint: 'auto', lines: [
      L('neutral', '여기는 주전 경쟁 카드예요. 나와 경쟁자의 종합 능력치, 평점, 감독 신뢰를 비교해요.'),
      L('proud', '2군이라면 이 격차를 줄이는 게 콜업 게이지를 채우는 길이에요. 1군에서는 주전을 지키는 싸움이고요.'),
    ] },
    { id: 'acts', screen: 'hub', target: '.day-acts', until: 'click', intercept: true, optional: true, hint: 'auto', lines: [
      L('happy', '하루에는 활동을 하나 할 수 있어요. 스크림, 훈련, 솔로랭크, 휴식… 카드마다 예상 효과가 적혀 있죠.'),
      L('neutral', '아무 카드나 하나 눌러 보세요. 지금은 연습이라 하루가 지나가진 않아요.'),
    ] },
    { id: 'routineBtn', screen: 'hub', target: '#editRoutine', until: 'click', hint: 'auto', lines: [
      L('happy', '방금은 눌러 보기만 한 거예요! 진짜로 누르면 그 활동으로 하루가 지나가요.'),
      L('neutral', '요일마다 할 활동은 미리 정해 둘 수도 있어요. "주간 루틴 편집"을 눌러 보세요.'),
    ] },
    { id: 'recBtn', screen: 'hub', target: '#rec-open', until: 'tap', modal: true, after: 'closeModal', hint: 'auto', lines: [
      L('happy', '여기 "추천 루틴" 버튼이 있어요! 일정, 컨디션, 약점, 메타를 보고 균형형·성장 집중형·컨디션 관리형을 제안해 드려요.'),
      L('neutral', '마음에 드는 걸 적용하고 하루씩 고쳐도 되고, 되돌리기도 돼요. 저는 처음엔 균형형을 추천해요.'),
    ] },
    { id: 'next', screen: 'hub', target: '[data-tut=next]', until: 'tap', hint: 'auto', lines: [
      L('neutral', '다음 경기 카드예요. 상대 팀, 날짜, 대회와 내 위치가 나와요.'),
      L('worried', '경기 전날은 피로를 꼭 풀어 줘요. 컨디션이 평점에 바로 영향을 주거든요.'),
    ] },
    { id: 'calendar', screen: 'hub', target: '[data-nav=calendar]', until: 'screen:calendar', hint: 'auto', lines: [
      L('happy', '앞으로의 일정은 캘린더에서 볼 수 있어요. 눌러 보세요!'),
    ] },
    { id: 'standings', screen: 'calendar', target: '[data-nav=standings]', until: 'screen:standings', hint: 'auto', lines: [
      L('neutral', '여기는 달력이에요. 경기와 대회 일정이 쭉 보이죠?'),
      L('happy', '순위와 대진표는 "순위·대진"에서 확인해요. 눌러 볼까요?'),
    ] },
    { id: 'community', screen: 'standings', target: '[data-nav=community]', until: 'screen:community', hint: 'auto', lines: [
      L('neutral', '리그 순위와 플레이오프 대진은 여기서 볼 수 있어요.'),
      L('annoyed', '다음은 커뮤니티예요. 가끔 말이 거친 글도 있으니 너무 마음 쓰지는 마요!'),
    ] },
    { id: 'settings', screen: 'community', target: '[data-nav=settings]', until: 'screen:settings', hint: 'auto', lines: [
      L('neutral', '경기 속도, 대사 속도, 저장은 설정에서 해요. 마지막으로 눌러 볼까요?'),
    ] },
    { id: 'replay', screen: 'settings', target: '#tut-replay', until: 'tap', hint: 'auto', lines: [
      L('happy', '여기 "튜토리얼 다시 보기"가 있어요. 잊어버리면 언제든 처음부터 다시 설명해 드릴게요.'),
    ] },
    { id: 'bell', screen: 'hub', before: 'go:hub', target: '#mgr-bell', until: 'tap', hint: 'auto', lines: [
      L('happy', '홈 왼쪽 아래에서 제 얼굴이 통통 튀면 새 메시지가 있다는 뜻이에요. 눌러서 아침 브리핑을 들어 주세요.'),
      L('proud', '자, 안내는 여기까지! 이제 시즌을 시작해 봐요. 응원할게요, {nick} 선수!'),
    ] },
  ],

  // ---------- 처음 밴픽 화면 ----------
  draft: [
    { id: 'd-intro', screen: 'draft', before: 'openSheet', target: '.dr-filter', until: 'tap', optional: true, hint: 'auto', lines: [
      L('surprised', '밴픽 화면이에요! 위쪽 탭으로 포지션을 거르고, 숙련도·메타·가나다순으로 정렬해요.'),
    ] },
    { id: 'd-rec', screen: 'draft', target: '.dr-recs', until: 'tap', optional: true, wait: 90000, hint: 'auto', lines: [
      L('happy', '내 차례가 오면 감독님의 추천이 뜨는 곳이에요. 메타, 숙련도, 상성을 보고 골라 줘요.'),
    ] },
    { id: 'd-pick', screen: 'draft', target: '#grid .cc:not(.off):nth-child(-n+4)', until: 'click', optional: true, wait: 90000, hint: 'auto', lines: [
      L('neutral', '챔피언 목록이에요. 이름 아래에는 내 숙련도와 상대 챔피언과의 상성이 나와요.'),
      L('happy', '마음에 드는 챔피언을 하나 골라 보세요!'),
    ] },
    { id: 'd-lock', screen: 'draft', target: '#lock', until: 'click', optional: true, wait: 30000, hint: 'auto', lines: [
      L('proud', '정했으면 "선택 확정(락인)"을 눌러요. 락인하면 되돌릴 수 없으니 신중하게!'),
    ] },
  ],

  // ---------- 처음 경기 화면 ----------
  match: [
    { id: 'm-sb', screen: 'match', before: 'pauseMatch', target: '.sb', until: 'tap', hint: 'auto', lines: [
      L('surprised', '경기가 시작됐어요! 잠깐 멈춰 놓고 설명할게요. 위쪽은 스코어보드예요. 킬, 골드, 포탑, 드래곤이 보여요.'),
    ] },
    { id: 'm-map', screen: 'match', target: '#mmw', until: 'tap', hint: 'auto', lines: [
      L('neutral', '가운데는 미니맵이에요. 노란 테두리가 {nick} 선수예요. 선수들이 실제로 이동하고 싸워요.'),
    ] },
    { id: 'm-speed', screen: 'match', target: '.mc-left', until: 'tap', hint: 'auto', lines: [
      L('happy', '여기서 일시정지, 1·2·4배속, "다음 장면"으로 건너뛰기를 할 수 있어요.'),
    ] },
    { id: 'm-scene', screen: 'match', target: null, after: 'resumeMatch', until: 'tap', hint: 'auto', lines: [
      L('proud', '경기 중에 "주요 장면"이 뜨면 선택지가 나와요. 잘 고르면 평점과 팀에 도움이 돼요.'),
      L('happy', '그럼 시작해 볼까요? 즐기고 와요, {nick} 선수!'),
    ] },
  ],

  // ---------- 처음 주요 장면 선택지 ----------
  matchScene: [
    { id: 's-scene', screen: 'match', target: '#sopts .sopt:first-child', until: 'tap', optional: true, hint: 'auto', lines: [
      L('surprised', '주요 장면이에요! 지금 상황 설명을 읽고, 내 선택지를 골라요.'),
      L('neutral', '체력, 점멸, 근처 적을 잘 보고 판단해요. 정답은 상황마다 달라요.'),
    ] },
  ],
};

// 처음 보는 화면 → 튜토리얼 묶음 (화면에 처음 들어올 때 이어서 나온다)
export const SCREEN_TUTORIALS = { draft: 'draft', match: 'match' };
export const TUTORIAL_ORDER = ['main', 'draft', 'match', 'matchScene'];
