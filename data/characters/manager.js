// 구단 매니저 — 한서아. 설정·표정 이미지 이름은 여기서 고친다.
// 이미지: assets/characters/manager/manager_<표정>.png (512×512 투명 PNG). 파일이 없으면 코드로 그린 도트 그림을 쓴다.
export const MANAGER = {
  id: 'hanseoa',
  name: '한서아',
  age: 26,
  // 소속 구단에서는 선수 관리 매니저, 선수가 이적·FA가 되면 "에이전트 겸 개인 매니저"로 계속 따라온다
  roleClub: '구단 선수 관리 매니저',
  roleAgent: '에이전트 겸 개인 매니저',
  personality: '밝고 다정한 누나형. 선수를 진심으로 챙기고 응원하지만 무리하거나 게으르면 똑부러지게 잔소리한다. 부드러운 존댓말(~해요, ~죠?)에 가끔 장난.',
  // 표정 키 → 파일 이름. base는 표정 없는 기본 그림(대체용)
  expressions: ['neutral', 'happy', 'surprised', 'worried', 'annoyed', 'proud'],
  imageDir: 'characters/manager/',
  file: key => `manager_${key}.png`,
  baseFile: 'manager_base.png',
};
