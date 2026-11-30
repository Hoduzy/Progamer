# LCK 프로게이머 커리어 게임 — 작업 규칙

개인용 브라우저 게임 (바닐라 ES 모듈, 빌드 없음). 화면 문구는 모두 한국어.
설계: `docs/DESIGN.md`, 경기 엔진 정합성 수정 기록: `docs/MATCH_FIX.md`, 선수 이동 시스템: `docs/MOVEMENT.md`.

## 반드시 지킬 것

- **경기 엔진(`js/engine/match.js`, `matchcore.js`, `teamai.js`, `behavior.js`, `nav.js`, `combat.js`, `world.js`, `mapgeo.js`, `choices.js`, `objScenes.js`, `commentary.js`, `data/map.js`, `data/navgraph.js`, `data/scenarios.js`, `data/sceneNeeds.js`, `data/objScenes.js`, `data/commentary.js`, `CONFIG.match`, `CONFIG.scene`)을 고칠 때마다**
  ```
  node tools/validate-match.mjs 500
  ```
  를 돌려 **위반 0건과 "결과: 통과 ✓"(경기 시간·킬·한타 분포 목표 범위)** 를 확인한 뒤에만 커밋한다.
  위반이 있으면 엔진을 고치고 다시 돌린다. 검사 항목을 느슨하게 바꿔 통과시키지 않는다.
- **결과 재생(`js/fx/playback.js`, `js/fx/stage.js`)**: 선택 결과 연출은 엔진 결과(`resolveScene`의 `kills`·`eff`·`wounds`)만으로 대본을 만든다. 재생에서 죽는 선수·나오는 선수·마지막 체력이 엔진과 다르면 안 된다 — `validate-match.mjs`가 매 장면마다 확인한다(재생 대본 검사). 장면 결과에 체력 손실을 더하면 `CONFIG.scene.wound`에만 두고 `res.wounds`로 내보낸다. 새 장면 유형·동작 조각을 추가하면 `demoCase`(디버그 "결과 재생 테스트")에도 넣는다. 설계: `docs/PLAYBACK.md`.
- 이동은 4층이다: 팀 운영(`teamai.js` 계획·임무) → 포지션별 행동(`behavior.js` goalFor) → 길찾기(`nav.js` A*·곡선) → 조향(`behavior.js` steer, 1초 단위). 위치는 이 길로만 바뀐다. 귀환·순간이동·부활만 순간 이동(`moveLog`).
  벽은 `data/navgraph.js`의 MASK(미니맵 이미지에서 만든 걸을 수 있는 격자)다. 맵 이미지가 바뀌면 `node tools/build-navgraph.mjs`로 다시 만든다.
- 엔진 구조는 **계획 → 이동 → 도착 → 판정** 순서다. 이벤트를 확률로 먼저 뽑고 위치를 나중에 맞추는 코드를 다시 넣지 않는다.
  교전·오브젝트·포탑 판정은 그 자리에 실제로 있는 선수만 대상으로 한다.
- 미니맵·문자중계·주요 장면 카드·HUD는 엔진 상태와 이벤트(`ev.pos`, `ev.parts`, `ev.region`)만 읽는다. 화면 쪽에서 위치를 따로 만들지 않는다.
- 주요 장면 설명에 사실(체력, 점멸, 근처의 적, 오브젝트 진행)을 쓰면 `data/sceneNeeds.js`에 그 조건을 넣는다.
- 수치 상수는 `js/config.js`에만 둔다.
- 추천 루틴(`js/routine-advisor.js`)은 활동 결과를 따로 계산하지 않고 `engine/daily.js`·`players.js`·`stats.js`의 같은 함수(`conditionOf`, `staminaMult`, `masteryGainOf`, `growStat`, `ovrExact`)와 `CONFIG.daily`를 쓴다. 활동 공식을 바꾸면 `daily.js`와 advisor의 `dayStep`을 같이 고치고, 예상 vs 실제 평균(`docs/ROUTINE_ADVISOR.md`)을 다시 확인한다.
- **OVR 계산·능력치 생성은 `js/stats.js` 하나로만** 한다 (`ovr`/`ovrOf`, `genStats`, `academyTarget`, `userStartTarget`). 내 선수·AI·1군·2군·신인·해외·FA 모두 같은 공식·같은 생성기·같은 능력치 범위(`CONFIG.statRange`).
  선수 생성 기준(`CONFIG.tierOvr`, `CONFIG.academy`, `CONFIG.userStart`, `CONFIG.playstyles`, `CONFIG.stars`)을 바꾸면 `node tools/sim-season.mjs`의 시작 점검(난이도별 새 캐릭터 100명·2군 분포)과 `node tools/stats-report.mjs`로 내 선수와 2군이 같은 기준인지 확인한다. 기준을 바꾼 뒤 옛 세이브의 내 선수가 어긋나면 `state.js` 변환(`migrateStats`처럼 시작 기준 차이만 보정)을 추가한다. 자세한 기록: `docs/STATS_FIX.md`.
- LCK 1군 선수 이름은 `data/rosters.js`의 실제 로스터 영문 표기(대소문자 그대로)를 쓴다. 화면 어디서나 영문 표기, 커뮤니티 글·댓글에서만 한글 표기(예: 페이커)를 섞는다.
  그 밖의 선수(2군·신인·해외·FA)는 `data/names.js` 생성기의 영문 스타일 가상 이름이고, 차단 목록으로 실존 선수 이름을 피한다.
- 세이브 형식이 바뀌면 `state.js`의 변환(`migrateNames` 같은)으로 옛 세이브를 고치고, 고치기 전 원본을 백업 슬롯에 남긴다.
- **커뮤니티(`js/engine/community.js`, `data/community/`, `CONFIG.community`)를 고치면** `node tools/validate-community.mjs`로 위반 0건을 확인한 뒤 커밋한다.
  욕은 플레이·경기력·판단·운영에 대한 것만. 혐오(성별·지역·장애·국적), 가족 욕, 성적인 내용, 살해·자해 협박은 넣지 않는다 (`data/community/words.js`의 BANNED).
  실존 선수(로스터)는 변수(`{다른선수}` `{라이벌}` `{상대선수}` `{슈퍼스타}`)로만 등장하고 템플릿 원문에 실명을 쓰지 않는다. 센 욕(ㅅㅂ 등) 문장·`curse` 댓글에는 실존 선수를 넣지 않는다.

- **매니저 한서아(`js/engine/manager.js`, `js/ui/manager-overlay.js`, `manager-flow.js`, `data/dialogue/*.json`, `data/tutorial.js`, `data/characters/manager.js`, `CONFIG.manager`)를 고치면** `node tools/validate-manager.mjs`로 위반 0건을 확인한 뒤 커밋한다.
  대사는 상황마다 5개 이상, 표정 키는 `neutral happy surprised worried annoyed proud`, 실존 선수 이름·연애 표현 금지. 튜토리얼 대상 선택자는 화면 코드에 실제로 있는 요소여야 한다 (검사가 확인).
  연출·튜토리얼 화면을 고치면 3해상도(1180×820, 폰 세로 390×664, 폰 가로 760×340)에서 `docs/MANAGER.md`의 검증 절차(구멍 정합·가림·클릭 차단)를 다시 돌린다.
  매니저 대사는 화면을 막는 연출(튜토리얼·큰 이벤트)과 토스트·메시지함으로 나뉜다. 새 대사를 부를 때 `flow.announce`/`bigEvent`를 쓰고 `BLOCKING`에 없는 키는 토스트가 된다. 대사·튜토리얼 단계는 3줄 이하. 규칙은 `docs/MANAGER.md`.
  매니저 이미지(`assets/characters/manager/`)가 없으면 코드로 그린 도트 그림을 쓰므로, 이미지를 넣거나 바꾸면 `node tools/build-pages.mjs`로 목록을 갱신한다.

- **성장 공식·에이징·업적·통산 기록·베테랑 콘텐츠(`js/engine/aging.js`, `veteran.js`, `records.js`, `achievements.js`, `afterCareer.js`, `longterm-state.js`, `data/achievements.js`, `CONFIG.aging`/`form`/`leadership`/`longterm`, `players.js growStat`)를 고치면** `node tools/validate-longterm.mjs`로 위반 0건을 확인하고, `node tools/sim-career.mjs --curve 200`으로 나이별 OVR 곡선(정점 22~25세, 28세부터 하락, 32~34세 은퇴 고민)과 그랜드슬램 달성률(5~15%)이 목표 안인지 본 뒤 커밋한다. 성장 감소·하락 수치는 `CONFIG.aging`에만 둔다. 설계·결과는 `docs/LONGTERM.md`.
  세이브에 필드를 더하면 `longterm-state.js`의 `migrateLongterm`(또는 `manager-state.js`)에 변환을 넣고 `save.js MIGRATIONS`에 백업을 등록한다. 에이징 커브는 옛 세이브의 첫 시즌 하락 폭을 절반(`aging.legacyHalf`)으로 한다.

- **이적시장(`js/engine/market.js`, `js/ui/screens/market.js`, `CONFIG.market`, `career.js`의 시장 부분)을 고치면** `node tools/validate-market.mjs 12`로 위반 0건을 확인한 뒤 커밋한다 (LCK 이동 15~30건·날짜 분포·IN/OUT=로스터·같은 날 이중 이동·실제 선수 루머). 커뮤니티 이적 글을 고치면 `validate-community.mjs`(오래 걸림, 백그라운드)도. 설계: `docs/MARKET.md`.

- **상점(`js/engine/shop.js`, `js/ui/screens/shop.js`, `CONFIG.shop`)·돈 흐름을 고치면** `node tools/sim-shop.mjs`로 위반 0건(신인은 숙소+일반 스태프, 주전은 표준 묶음, 슈퍼스타도 최고 묶음이 월 수입의 25% 이상)을 확인한다. 상점 효과(트레이너·상담사·분석가·영양사·주거)를 바꾸면 `daily.js`와 `routine-advisor.js`의 `P.fx`를 같이 고친다. 세이브 필드는 `migrateShop`. 설계: `docs/SHOP.md`.

- **중계 모드·미니게임(`js/ui/broadcast.js`, `js/minigames/`, `data/minigame-map.js`, `js/fx/sfx.js`, `CONFIG.minigame`)을 고치면** 미니게임은 엔진을 건드리지 않고 `resolveScene`의 `pBonus`로 확률만 보정한다(엔진 RNG 사용 금지). 고친 뒤 `node tools/sim-minigame.mjs 300`(자동 모드 승률·평점 ±5% 이내)을 돌리고, 디버그 "미니게임 테스트"로 12종 시작→결과가 6초 이내인지, 폰 세로(390×664)·가로(760×340)에서 조작 줄이 겹치지 않는지 확인한다. 설계: `docs/MINIGAME.md`.

## 배포 (GitHub Pages)

- `main`에 push하면 `.github/workflows/pages.yml`이 배포한다. 주소: https://hoduzy.github.io/Progamer/
- 모든 경로는 상대 경로(`/`로 시작 금지), 파일 이름 대소문자 일치. `node tools/build-pages.mjs`가 검사하고 `js/assetList.js`·`sw.js` 캐시 목록·버전을 갱신한다. 파일을 추가·삭제했으면 커밋 전에 실행한다.
- 화면은 태블릿·PC(1180×820 배율)와 폰(`html.ph` + 세로 `.pt` / 가로 `.pl`) 두 모드. 화면을 고치면 폰 세로(390×664)·가로(760×340)도 확인한다.

## 자주 쓰는 도구

- `node tools/validate-match.mjs [판 수] [--no-scenes] [--verbose] [--max N]` — 경기 정합성 검사 (기본 500판)
- `node tools/replay-bug.mjs bug-reports/<파일>.json` — 경기 화면 "🐞 버그 신고" 파일을 그대로 재현하고 검사·타임라인 출력
- `node tools/sim-season.mjs [시즌 수] [--chain]` — 시즌 전체 시뮬레이션 통계
- `node tools/sim-choices.mjs [반복]` — 선택 장면 확률·우월 선택지 검사
- `node tools/sim-career.mjs [시드 수] [--mult N]` — 일상 활동 비교(예전 하루 3칸 vs 하루 1개): 능력치 성장·피로 누적·수입 ±10%. `CONFIG.daily`를 고치면 돌린다
- `node tools/validate-community.mjs [설정 수] [--show N]` — 커뮤니티 템플릿·중복·금지 표현 검사
- `node tools/validate-manager.mjs` — 매니저 대사(상황별 5개 이상·표정·변수·금지 표현)·튜토리얼 단계·중복 방지 검사
- `node tools/validate-market.mjs [시장 수=3]` — 이적시장 검사: LCK 이동 건수·날짜 분포·팀별 IN/OUT↔로스터·이중 이동·루머
- `node tools/sim-shop.mjs` — 상점 가격 점검(연봉 구간별 감당 가능한 월 고정 지출·장비 풀세트 개월 수·자동 해지)
- `node tools/validate-longterm.mjs` — 에이징 커브·상한 감소·폼·숙련도 하락·업적 60개 이상·통산 순위·명예의 전당·멘토링·라이벌·전향·옛 세이브 변환 검사
- `node tools/sim-career.mjs --curve [횟수=200] [--legacy]` — 커리어 곡선: 나이별 평균 OVR·정점·은퇴 고민 나이·능력치별 곡선·업적 분포·그랜드슬램 달성률 (`--legacy`는 예전 성장 공식)
- `node tools/sim-minigame.mjs [판 수=300]` — 미니게임 자동 모드 도입 전후 승률·평균 평점 비교(±5% 이내)
- `node tools/build-pages.mjs [--check]` — 배포 준비·경로 검사
- `node tools/render-minimap.mjs [시드] [--out 폴더] [--tag 이름] [--trail 초] [--nav]` — 경기를 돌려 0~3분·8~12분·20~25분 미니맵을 `frames/`에 캡처하고 4×4 시트로 묶음 (이동이 자연스러운지 눈으로 확인)
- `node tools/build-navgraph.mjs` — 미니맵 이미지(map11.png)에서 걸을 수 있는 격자·이동 그래프(`data/navgraph.js`) 생성
- `node tools/stats-report.mjs [세이브.json] [--diff normal] [--style 캐리형] [--pos MID]` — LCK 1군·2군·내 선수 OVR 분포와 능력치 8개 평균표 (세이브 없으면 새 월드)
- `node tools/sim-career.mjs [시드 수] --advisor [--only base,balance,growth,condition] [--save f] [--load f1,f2]` — 추천 루틴 3종을 시즌 내내 쓴 경우 비교 (OVR·부상·1군 출전·평점 안정성). `CONFIG.advisor`·`CONFIG.daily`를 고치면 돌린다. 프로세스를 나눠 돌린 결과는 `--load`로 합침
- `node tools/sim-callup.mjs [시드 수] [--days 160]` — 2군 입단부터 콜업·첫 1군 출전까지 기간 (난이도별·옛 세이브 보정 후). 목표: 보통 첫 1군 출전 6~10주
- 브라우저 확인: `python3 -m http.server 8080` 후 `http://localhost:8080` (iPad 가로 1180×820 기준)
