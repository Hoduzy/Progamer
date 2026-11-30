// 주요 장면 선택지 → 미니게임 연결 (직접 고칠 수 있다)
//   미니게임 id: smite(강타 스틸) tp(텔레포트 합류) shield(쉴드·보호) skillshot(스킬샷) ult(궁극기 진입) standoff(대치 눈치싸움)
//                dodge(점멸 회피) combo(스킬 콤보) dive(포탑 다이브) kite(카이팅) run(추격·도주) route(갱킹 동선)
// 연결 순서: 1) MINIGAME_BY_OPTION (장면 id:선택지 번호) → 2) 생성 장면(바론·드래곤·장로)의 선택지 종류 OBJ_OPTION
//            → 3) 선택지 문구 키워드 KEYWORDS → 4) 선택지 태그(궁극기·점멸) → 5) 포지션별 자주 나오는 것 POS_POOL
// 같은 미니게임이 한 경기에서 CONFIG.minigame.noRepeat 번 연속하면 다음엔 다른 것으로 바꾼다.
export const MINIGAME_BY_OPTION = {
  // 'mid_solo:0': 'combo',
  // 'jgl_baron_smite:0': 'smite',
};
// 바론·드래곤·장로 생성 장면의 선택지 종류
export const OBJ_OPTION = { steal: 'smite', engage: 'ult', flank: 'route', take: 'kite', trade: 'tp', retreat: 'dodge', poke: 'skillshot', ward: 'standoff', split: 'tp' };
// 선택지 문구에 이 말이 있으면 (위에서부터 먼저 맞는 것)
export const KEYWORDS = [
  [/스틸|강타/, 'smite'],
  [/텔레포트|TP/i, 'tp'],
  [/쉴드|보호|지키|막아|peel/i, 'shield'],
  [/그랩|스킬샷|견제|포킹|맞추|사거리/, 'skillshot'],
  [/이니시|진입|궁극|한타|합류 한타/, 'ult'],
  [/대치|기다|지켜|눈치|버티|시야/, 'standoff'],
  [/점멸|빠지|후퇴|도망|회피|피하|물러/, 'dodge'],
  [/콤보|딜교|올인|마무리|솔로킬|킬각|맞딜/, 'combo'],
  [/다이브|백도어|포탑|타워|공성/, 'dive'],
  [/카이팅|평타|원거리|딜 넣/, 'kite'],
  [/추격|쫓|따라|끝까지/, 'run'],
  [/로밍|갱|동선|돌아|플랭크|합류|매복|침투|우회/, 'route'],
];
export const TAG_GAME = { ult: 'ult', flash: 'dodge' };
// 포지션별로 자주 나오는 미니게임
export const POS_POOL = {
  TOP: ['tp', 'dive', 'dodge', 'combo', 'ult'],
  JGL: ['smite', 'route', 'standoff', 'dodge', 'run'],
  MID: ['combo', 'ult', 'route', 'skillshot', 'dodge'],
  ADC: ['kite', 'skillshot', 'dodge', 'run', 'combo'],
  SUP: ['skillshot', 'shield', 'ult', 'standoff', 'route'],
};
