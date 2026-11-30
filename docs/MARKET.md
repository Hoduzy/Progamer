# 이적시장 (FA·이적 소식)

월즈가 끝난 다음 날(`S.faStart`)부터 12월 말까지, 누가 어디로 갔는지를 **날짜별로** 보여 준다.
구현: `js/engine/market.js`(엔진) · `js/ui/screens/market.js`(현황판·로스터 총정리·오피셜 카드) · 검사: `node tools/validate-market.mjs [시장 수]`.

## 흐름
1. `startFA` → `startMarket`: 재계약·FA 선언·은퇴를 시장 기간에 날짜를 나눠 대기열(`M.queue`)에 넣고, 팀별 1군 스냅샷(`M.snapshot`)과 연봉 등급 기준(백분위)을 만든다.
2. 매일 `marketDay`(`seasonTick` 안): 오늘 날짜 대기열 실행 → FA 영입(확률, 대형 FA는 초중반) → 이적료 이적 → 방출 → 루머 → 마지막 주 정리(콜업·신인 영입) → 마지막 날 마감(`closed`).
3. 이벤트는 `state.records.transfers[연도]`에 저장(시즌별 기록실 열람), 뉴스(`[이적]`·`[속보]`·`[루머]`), 매니저 메모(`mgrTransfers`), 커뮤니티 글(`generateTransferPosts`)로 퍼진다.
4. 같은 선수는 하루에 한 번만 이동한다(`touched`). 실제 로스터 선수는 확정된 이동만 소식으로 나가고, 루머는 내 선수·가상 선수만.

## 이벤트 종류
재계약(resign)·FA 선언(fa_enter)·FA 이적(fa)·이적료 이적(trade)·해외 진출(overseas)·복귀(return)·1군 콜업(promote)·2군 강등(demote)·은퇴(retire)·신인 영입(rookie)·방출(release)·이적설(rumor).
연봉은 "일반/준수한/대형/역대급 계약" 등급으로만 보이고, 정확한 금액은 내 계약만.
FA였던 선수가 원래 팀에 다시 남으면 `resign`(RE-SIGNED)으로 낸다.

## 화면
- 오피셜 카드(`.ocard`, 팀 색): WELCOME / THANK YOU / RE-SIGNED / THANK YOU FOR EVERYTHING. 내 소식은 노란 띠(`.mine-ev`, "내 소식" 배지).
- 홈 상단 속보 띠(`.ticker`), 뉴스 말머리, 이적시장 현황판(타임라인·팀별 IN/OUT·아직 FA·로스터 총정리, 포지션/리그 필터), 시장 마감 시 "다음 시즌 로스터 총정리".
- 매니저 브리핑: 우리 팀 영입/이탈, 내 포지션 라이벌 영입(걱정 표정) — `rivalSigned`·`teamTransferIn`·`teamTransferOut`.

## 튜닝 (`CONFIG.market`)
LCK 관련 이동(FA·이적료·해외·복귀) 시즌당 15~30건이 목표.
조정 지렛대: `hazard.normal`, `upgradesLck`, `upgradeMargin`, `trade.perDay/max`. 남은 FA 풀이 약해서(OVR 60대) 포화되면 이동이 더 안 늘어난다.

## 검증 결과 (`validate-market.mjs 20`)
위반 0건: LCK 이동 15~29건, 소식이 있는 날 40~52일/56일, 팀별 IN/OUT 재현 = 마감 로스터, 같은 날 이중 이동 0, 한 선수 두 팀 0, 실제 선수 루머 0.
화면은 PC 1180×820·폰 세로 390×664·가로 760×340에서 카드·타임라인·필터·노란 강조를 확인했다.

## 알려진 한계
- 옛 세이브가 이적시장 도중이면 `state.market`이 없어 시장을 건너뛴다(변환 없음, 다음 시즌부터 적용).
- 재계약/FA 선언은 모두 AI 확률이다. 내 선수의 협상은 기존 계약·오퍼 화면 그대로.
