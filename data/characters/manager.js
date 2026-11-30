// 구단 매니저 — 한서아. 설정·표정 이미지 이름은 여기서 고친다.
// 이미지 (512×512 WebP, 표정 6개씩):
//   characters/manager/office/manager_<표정>.webp                 오피스룩
//   characters/manager/office_glasses/manager_<표정>.webp         오피스룩 + 둥근 안경
//   characters/manager/jacket/<팀코드>/manager_<표정>.webp        팀 재킷 (팀코드 = 10개 팀 + GRAY)
//   characters/manager/jacket_glasses/<팀코드>/manager_<표정>.webp 팀 재킷 + 안경
// 파일이 없으면 office/manager_neutral.webp, 그것도 없으면 코드로 그린 도트 그림을 쓴다.
export const MANAGER = {
  id: 'hanseoa',
  name: '한서아',
  age: 26,
  // 소속 구단에서는 선수 관리 매니저, 선수가 이적·FA가 되면 "에이전트 겸 개인 매니저"로 계속 따라온다
  roleClub: '구단 선수 관리 매니저',
  roleAgent: '에이전트 겸 개인 매니저',
  personality: '밝고 다정한 누나형. 선수를 진심으로 챙기고 응원하지만 무리하거나 게으르면 똑부러지게 잔소리한다. 부드러운 존댓말(~해요, ~죠?)에 가끔 장난.',
  expressions: ['neutral', 'happy', 'surprised', 'worried', 'annoyed', 'proud'],
  imageDir: 'characters/manager/',
  defaultImage: 'office/manager_neutral.webp',
  outfits: { office: '오피스룩', jacket: '팀 재킷' },
  noTeam: 'GRAY',
};

// 이미지 경로 하나로 모은다: look = { outfit: 'office'|'jacket', glasses: bool, team: 팀코드|'GRAY' }
// 반환: imageDir 아래 상대 경로 (존재 여부는 호출하는 쪽이 ASSET_FILES 로 확인)
export function managerImagePath(look, expr, exists = null) {
  const e = MANAGER.expressions.includes(expr) ? expr : 'neutral';
  const lk = look || {};
  const glasses = !!lk.glasses;
  let dir;
  if (lk.outfit === 'jacket') dir = `${glasses ? 'jacket_glasses' : 'jacket'}/${lk.team || MANAGER.noTeam}`;
  else dir = glasses ? 'office_glasses' : 'office';
  const path = `${dir}/manager_${e}.webp`;
  if (exists && !exists(MANAGER.imageDir + path)) return MANAGER.defaultImage;
  return path;
}
