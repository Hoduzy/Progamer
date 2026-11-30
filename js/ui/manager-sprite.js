// 매니저 한서아 스프라이트 주소 (옷장: 의상·안경·팀 재킷)
// 이미지 경로는 data/characters/manager.js 의 managerImagePath 하나로 만든다. 파일이 없으면 office/manager_neutral.webp,
// 그것도 없으면 코드로 그린 도트 그림을 쓴다.
// 팀 재킷은 왼쪽 가슴 패치에 팀 로고를 도트처럼 작게 줄여 얹은 그림을 캔버스로 합성해서 쓴다.
import { MANAGER, managerImagePath } from '../../data/characters/manager.js';
import { CONFIG } from '../config.js';
import { ASSET_FILES } from '../assetList.js';
import { App } from './app.js';
import * as MG from '../engine/manager.js';

const has = f => ASSET_FILES.has(f);
const newSet = () => has(MANAGER.imageDir + MANAGER.defaultImage);
export const hasImage = () => newSet();
export const usesPlaceholder = () => !newSet();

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


// ---------- 지금 입은 옷 ----------
// 디버그: 대사 테스트·옷장에서 의상·안경·팀을 강제로 바꿔 본다 (세이브에는 저장되지 않음)
let DEBUG_LOOK = null;
export const setDebugLook = o => { DEBUG_LOOK = o && Object.keys(o).length ? o : null; };
export const getDebugLook = () => DEBUG_LOOK;
export function currentLook(override = null) {
  const o = override || (DEBUG_LOOK ? { ...DEBUG_LOOK, force: true } : null);
  if (App && App.state && App.state.user && App.state.user.manager) return MG.lookOf(App.state, o);
  return { outfit: 'office', glasses: false, team: MANAGER.noTeam, ...(o || {}) };
}
const keyOf = (look, expr) => `${look.outfit}|${look.glasses ? 1 : 0}|${look.outfit === 'jacket' ? look.team : '-'}|${expr}`;
const urlOf = (look, expr) => 'assets/' + MANAGER.imageDir + managerImagePath(look, expr, has);
const wantsPatch = (look, expr) => look.outfit === 'jacket' && !!patchOf(expr) && look.team !== MANAGER.noTeam && has(MANAGER.imageDir + managerImagePath(look, expr)) && has(`teams/${look.team}.png`);

// ---------- 패치 로고 합성 ----------
const imgs = {};
function loadImg(src) {
  if (!imgs[src]) imgs[src] = new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  return imgs[src];
}
const done = {};          // 합성한 그림 주소 (패치 값이 바뀌면 키가 바뀐다)
const pendingC = {};
const patchOf = expr => CONFIG.manager.look.patch[expr] || null;       // null: 팔이 패치를 가려서 로고 없음
const ckey = (look, expr) => { const p = patchOf(expr); return `${keyOf(look, expr)}|${p ? `${p.x},${p.y},${p.w}` : '-'}`; };
export async function composeSprite(look, expr) {
  const k = ckey(look, expr);
  if (done[k]) return done[k];
  if (pendingC[k]) return pendingC[k];
  pendingC[k] = (async () => {
    const [base, logo] = await Promise.all([loadImg(urlOf(look, expr)), loadImg(`assets/teams/${look.team}.png`)]);
    if (!base || !logo) return urlOf(look, expr);
    const W = base.naturalWidth || 512, H = base.naturalHeight || 512;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.drawImage(base, 0, 0, W, H);
    const P = patchOf(expr), n = CONFIG.manager.look.logoPx;
    const small = document.createElement('canvas'); small.width = n; small.height = n;
    const sg = small.getContext('2d'); sg.imageSmoothingQuality = 'high';
    const r = Math.min(n / logo.naturalWidth, n / logo.naturalHeight);
    const lw = logo.naturalWidth * r, lh = logo.naturalHeight * r;
    sg.drawImage(logo, (n - lw) / 2, (n - lh) / 2, lw, lh);
    g.imageSmoothingEnabled = false;                      // 도트 느낌: 작은 격자를 그대로 키운다
    const size = P.w * W;
    g.drawImage(small, P.x * W - size / 2, P.y * H - size / 2, size, size);
    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    const url = blob ? URL.createObjectURL(blob) : urlOf(look, expr);
    done[k] = url;
    return url;
  })();
  try { return await pendingC[k]; } finally { delete pendingC[k]; }
}
export function clearComposed() { for (const k of Object.keys(done)) { try { URL.revokeObjectURL(done[k]); } catch (e) { /* 무시 */ } delete done[k]; } }

// ---------- 주소 ----------
export function spriteSrc(expr, lookOverride = null) {
  const e = MANAGER.expressions.includes(expr) ? expr : 'neutral';
  if (!newSet()) {
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(placeholderSVG(e));
  }
  const look = lookOverride || currentLook();
  if (wantsPatch(look, e)) {
    const k = ckey(look, e);
    if (done[k]) return done[k];
    composeSprite(look, e);                               // 만들어 두면 다음 번에는 로고가 얹힌 그림이 나온다
  }
  return urlOf(look, e);
}
// 로고를 얹지 않은 원본 그림 주소 (패치 위치 맞추기 도구용)
export const spriteRaw = (expr, look) => newSet() ? urlOf(look || currentLook(), expr) : spriteSrc(expr);
// 지금 세트의 표정 6장만 미리 불러온다 (나머지는 바꿀 때)
export function preloadLook(lookOverride = null) {
  if (!newSet()) return Promise.resolve();
  const look = lookOverride || currentLook();
  return Promise.all(MANAGER.expressions.map(e => wantsPatch(look, e) ? composeSprite(look, e) : loadImg(urlOf(look, e))));
}
// 로고까지 얹힌 최종 그림 (옷장 미리보기용)
export async function spriteSrcAsync(expr, lookOverride = null) {
  const look = lookOverride || currentLook();
  if (newSet() && wantsPatch(look, expr)) return composeSprite(look, expr);
  return spriteSrc(expr, look);
}
// 작은 얼굴 아이콘 (허브의 새 메시지 표시)
export const faceSrc = expr => spriteSrc(expr);
