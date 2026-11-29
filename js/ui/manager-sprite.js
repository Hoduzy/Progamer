// 매니저 한서아 스프라이트 주소
// assets/characters/manager/manager_<표정>.png 가 있으면 그것을, 없으면 manager_base.png, 그것도 없으면 코드로 그린 도트 그림을 쓴다.
import { MANAGER } from '../../data/characters/manager.js';
import { ASSET_FILES } from '../assetList.js';

const cache = {};
export function hasImage(expr) { return ASSET_FILES.has(MANAGER.imageDir + MANAGER.file(expr)); }
export function usesPlaceholder() { return !MANAGER.expressions.some(hasImage) && !ASSET_FILES.has(MANAGER.imageDir + MANAGER.baseFile); }

// 코드로 그린 대체 도트 (28×28 격자). 표정마다 눈·입·눈썹만 바뀐다.
function placeholderSVG(expr) {
  const C = { H: '#3b2a2f', h: '#5d4249', S: '#f6cfb0', s: '#e3ab8c', B: '#1d2f6b', b: '#33509c', W: '#f4f6ff', G: '#d4af37', E: '#2a1c22', R: '#c4566a', P: '#f29aa0', K: '#ffffff', D: '#4a8bff', Y: '#ffe08a' };
  const R = [];
  const px = (x, y, c, w = 1, h = 1) => R.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${C[c] || c}"/>`);
  // 뒷머리·몸
  px(7, 4, 'H', 14, 14); px(6, 8, 'H', 16, 9);
  px(5, 18, 'B', 18, 10); px(4, 21, 'B', 20, 7);
  px(11, 17, 'W', 6, 6); px(13, 19, 'G', 2, 2); px(9, 17, 'b', 2, 7); px(17, 17, 'b', 2, 7);
  px(12, 15, 's', 4, 3);
  // 얼굴
  px(9, 7, 'S', 10, 9); px(10, 16, 'S', 8, 1);
  // 앞머리
  px(8, 3, 'H', 12, 4); px(8, 6, 'H', 3, 5); px(17, 6, 'H', 3, 5); px(12, 6, 'H', 5, 1); px(10, 4, 'h', 4, 1); px(15, 5, 'h', 2, 1);
  const eyes = {
    neutral: () => { px(11, 10, 'E', 2, 2); px(16, 10, 'E', 2, 2); px(11, 10, 'K'); px(16, 10, 'K'); px(13, 14, 'R', 3, 1); },
    happy: () => { [11, 16].forEach(x => { px(x, 11, 'E'); px(x + 1, 10, 'E'); px(x + 2, 11, 'E'); }); px(12, 13, 'R', 5, 1); px(13, 14, 'R', 3, 1); px(10, 12, 'P', 2, 1); px(17, 12, 'P', 2, 1); },
    surprised: () => { px(11, 9, 'K', 2, 3); px(16, 9, 'K', 2, 3); px(12, 10, 'E', 1, 2); px(17, 10, 'E', 1, 2); px(11, 8, 'E', 2, 1); px(16, 8, 'E', 2, 1); px(13, 13, 'R', 3, 3); px(14, 14, 'E'); },
    worried: () => { px(11, 10, 'E', 2, 2); px(16, 10, 'E', 2, 2); px(11, 10, 'K'); px(16, 10, 'K'); px(10, 9, 'E', 2, 1); px(12, 8, 'E'); px(17, 9, 'E', 2, 1); px(16, 8, 'E'); px(13, 14, 'R', 3, 1); px(12, 15, 'R'); px(16, 15, 'R'); px(19, 8, 'D', 1, 2); },
    annoyed: () => { px(11, 11, 'E', 3, 1); px(16, 11, 'E', 3, 1); px(11, 9, 'E', 2, 1); px(13, 10, 'E'); px(17, 9, 'E', 2, 1); px(16, 10, 'E'); px(13, 14, 'R', 3, 1); px(19, 6, 'R', 2, 1); px(20, 5, 'R'); px(20, 7, 'R'); },
    proud: () => { px(11, 11, 'E', 3, 1); px(16, 11, 'E', 3, 1); px(12, 13, 'R', 5, 1); px(13, 14, 'R', 3, 1); px(10, 12, 'P', 2, 1); px(17, 12, 'P', 2, 1); px(22, 5, 'Y'); px(21, 6, 'Y', 3, 1); px(22, 7, 'Y'); },
  };
  (eyes[expr] || eyes.neutral)();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" shape-rendering="crispEdges">${R.join('')}</svg>`;
}

export function spriteSrc(expr) {
  const e = MANAGER.expressions.includes(expr) ? expr : 'neutral';
  if (cache[e]) return cache[e];
  let src;
  if (hasImage(e)) src = 'assets/' + MANAGER.imageDir + MANAGER.file(e);
  else if (ASSET_FILES.has(MANAGER.imageDir + MANAGER.baseFile)) src = 'assets/' + MANAGER.imageDir + MANAGER.baseFile;
  else src = 'data:image/svg+xml;utf8,' + encodeURIComponent(placeholderSVG(e));
  cache[e] = src;
  return src;
}
// 작은 얼굴 아이콘 (허브의 새 메시지 표시)
export const faceSrc = expr => spriteSrc(expr);
