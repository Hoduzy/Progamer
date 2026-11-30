// 매니저(한서아) 대사·튜토리얼 검사
//   node tools/validate-manager.mjs
// - data/dialogue/*.json: 상황별 변형 5개 이상, 표정·선택지·변수·금지 표현·실존 선수 이름
// - data/tutorial.js: 단계 필드·진행 조건·대상 선택자가 실제 화면 코드에 있는지
// - 중복 방지: 같은 상황을 많이 뽑아도 최근 대사가 바로 다시 나오지 않는지
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../js/config.js';
import { MANAGER, managerImagePath } from '../data/characters/manager.js';
import { LCK_TEAMS } from '../data/teams.js';
import { TUTORIALS, TUTORIAL_ORDER } from '../data/tutorial.js';
import { ROSTER_NICKS } from '../data/rosters.js';
import { BANNED } from '../data/community/words.js';
import { RNG } from '../js/core/rng.js';
import * as MG from '../js/engine/manager.js';
import { newManagerState } from '../js/engine/manager-state.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const bad = (where, msg) => problems.push(`${where}: ${msg}`);

// ---------- 대사 읽기 ----------
const D = {};
for (const f of MG.DIALOGUE_FILES) {
  try { D[f] = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/dialogue', f + '.json'), 'utf8')); } catch (e) { bad(`data/dialogue/${f}.json`, `읽기 실패: ${e.message}`); }
}
MG.setDialogues(D);

const FACES = new Set(MANAGER.expressions);
const VARS = new Set(['nick', 'team', 'opp', 'streak', 'fatigue', 'days', 'patch', 'rating', 'champ', 'pos', 'trust', 'oppChamps', 'oppWeak', 'achName', 'achCount', 'rankCat', 'rank', 'passed', 'mentee', 'menteeOvr', 'rival', 'fromPos', 'toPos', 'ovrBefore', 'ovrAfter', 'grade', 'titles', 'years', 'mover', 'movePos', 'moveOvr', 'moveTeam', 'moveType', 'pay', 'fixed', 'money']);
const KINDS = new Set(['follow', 'sincere', 'brush', 'neutral']);
const FX = new Set(['mental', 'trust', 'fatigue', 'condition']);
const ROMANCE = ['사랑해', '연애', '애인', '남친', '여친', '키스', '데이트', '자기야', '오빠', '좋아한다', '설레', '고백', '스킨십'];
const THREAT = ['죽', '자살', '자해'];
const nicks = ROSTER_NICKS.map(n => n.toLowerCase()).filter(n => n.length >= 3);
const MIN_VARIANTS = 5;

function checkLine(where, l) {
  if (!l || typeof l.t !== 'string' || !l.t.trim()) return bad(where, '대사 문장이 비어 있음');
  if (!FACES.has(l.f)) bad(where, `표정 키가 없음: ${l.f}`);
  for (const m of l.t.matchAll(/\{(\w+)\}/g)) if (!VARS.has(m[1])) bad(where, `모르는 변수 {${m[1]}}`);
  if (/\{[^}]*$|^[^{]*\}/.test(l.t)) bad(where, '중괄호가 닫히지 않음');
  const t = l.t.toLowerCase();
  for (const n of nicks) if (t.includes(n)) bad(where, `실존 선수 이름 "${n}"이(가) 대사에 들어 있음`);
  for (const w of ROMANCE) if (l.t.includes(w)) bad(where, `연애를 연상시키는 표현 "${w}"`);
  for (const w of THREAT) if (l.t.includes(w)) bad(where, `위험한 표현 "${w}"`);
  for (const w of BANNED || []) if (typeof w === 'string' && w && l.t.includes(w)) bad(where, `금지 표현 "${w}"`);
  if (l.t.length > 110) bad(where, `한 줄이 너무 김 (${l.t.length}자)`);
}
function checkVariant(where, v, { maxLines = 4 } = {}) {
  if (!Array.isArray(v.lines) || !v.lines.length) return bad(where, 'lines 가 비어 있음');
  if (v.lines.length > maxLines) bad(where, `대사 줄이 너무 많음 (${v.lines.length} > ${maxLines})`);
  v.lines.forEach((l, i) => checkLine(`${where} 줄${i + 1}`, l));
  for (const [i, c] of (v.choices || []).entries()) {
    const w = `${where} 선택지${i + 1}`;
    if (!c.label) bad(w, '라벨 없음');
    if (!KINDS.has(c.kind)) bad(w, `kind 가 올바르지 않음: ${c.kind}`);
    for (const k of Object.keys(c.effects || {})) if (!FX.has(k)) bad(w, `모르는 effects 키: ${k}`);
    if (!c.reply || !c.reply.length) bad(w, '반응 대사 없음');
    (c.reply || []).forEach((l, j) => checkLine(`${w} 반응${j + 1}`, l));
  }
  if (v.choices && v.choices.length && v.choices.length < 2) bad(where, '선택지가 1개뿐');
}
const counts = {};
for (const f of MG.DIALOGUE_FILES) {
  for (const [k, arr] of Object.entries(D[f] || {})) {
    if (k.startsWith('_')) continue;
    if (!Array.isArray(arr)) { bad(`${f}.${k}`, '배열이 아님'); continue; }
    counts[`${f}.${k}`] = arr.length;
    if (k === 'stories') { if (arr.length < 3) bad(`${f}.${k}`, '개인 이야기는 3편 이상'); }
    else if (arr.length < MIN_VARIANTS) bad(`${f}.${k}`, `변형이 ${arr.length}개 (최소 ${MIN_VARIANTS})`);
    arr.forEach((v, i) => {
      if (k === 'stories') { if (!v.id || !v.title) bad(`${f}.${k}#${i + 1}`, 'id/title 없음'); checkVariant(`${f}.${k}#${i + 1}`, v, { maxLines: 3 }); }
      else checkVariant(`${f}.${k}#${i + 1}`, v, { maxLines: 3 });
    });
    // 같은 상황의 문장이 완전히 같으면 변형이 아님
    const texts = arr.map(v => (v.lines || []).map(l => l.t).join('|'));
    if (new Set(texts).size !== texts.length) bad(`${f}.${k}`, '똑같은 변형이 있음');
  }
}
// 필수 상황
const REQUIRED = ['briefing.injured', 'briefing.tired', 'briefing.lazy', 'briefing.lowMental', 'briefing.loseStreak', 'briefing.winStreak', 'briefing.matchTomorrow', 'briefing.matchToday', 'briefing.patch', 'briefing.normal', 'briefing.rivalSigned', 'briefing.teamTransferIn', 'briefing.teamTransferOut', 'briefing.shopIntro', 'briefing.moneyShort',
  'match.pre', 'match.win', 'match.lose', 'match.pog', 'match.penta', 'match.badRating', 'match.comfort',
  'event.callup', 'event.contract', 'event.faOffer', 'event.intl', 'event.champion', 'event.award', 'event.injury', 'event.controversy', 'event.transfer', 'event.newTeam', 'memo.memo', 'story.stories',
  'event.achievement', 'event.rank', 'event.rivalSurpass', 'event.menteeStar', 'event.menteeMega', 'event.skin', 'event.posChange', 'event.retireThought', 'event.epilogue_coach', 'event.epilogue_caster', 'event.epilogue_streamer', 'event.epilogue_none', 'event.jacket', 'event.tier30', 'event.tier50', 'event.tier70', 'event.tier90', 'event.chat', 'wardrobe.office', 'wardrobe.office_glasses', 'wardrobe.jacket', 'wardrobe.jacket_glasses'];
for (const r of REQUIRED) if (!(r in counts)) bad(r, '필수 상황이 없음');
// 브리핑 조언 표시
for (const k of ['tired', 'lazy']) (D.briefing[k] || []).forEach((v, i) => { if (!v.advice) bad(`briefing.${k}#${i + 1}`, 'advice 가 없음 (조언을 따르면 신뢰도가 오르려면 필요)'); });

// ---------- 튜토리얼 ----------
const SRC = ['js/ui', 'js/ui/screens', 'css'].flatMap(d => fs.readdirSync(path.join(ROOT, d)).filter(f => /\.(js|css)$/.test(f)).map(f => fs.readFileSync(path.join(ROOT, d, f), 'utf8'))).join('\n');
const NAVS = new Set([...SRC.matchAll(/\['(\w+)', '[^']*', '[^']*'\]/g)].map(m => m[1]));
const UNTIL = /^(tap|click|screen:\w+)$/;
const ACTIONS = new Set(['closeModal', 'go:hub', 'pauseMatch', 'resumeMatch', 'openSheet']);
const SCREENS = new Set(['hub', 'calendar', 'team', 'me', 'contract', 'standings', 'patch', 'community', 'inbox', 'records', 'settings', 'draft', 'match']);
const seen = new Set();
let stepCount = 0;
for (const name of TUTORIAL_ORDER) {
  const steps = TUTORIALS[name];
  if (!steps || !steps.length) { bad(`tutorial.${name}`, '단계가 없음'); continue; }
  for (const s of steps) {
    stepCount++;
    const w = `tutorial.${name}.${s.id}`;
    if (!s.id || seen.has(s.id)) bad(w, '단계 id 가 없거나 겹침');
    seen.add(s.id);
    if (!SCREENS.has(s.screen)) bad(w, `screen 이 올바르지 않음: ${s.screen}`);
    if (!UNTIL.test(s.until || '')) bad(w, `until 이 올바르지 않음: ${s.until}`);
    if (!['auto', 'left', 'right'].includes(s.hint || 'auto')) bad(w, `hint 가 올바르지 않음: ${s.hint}`);
    if ((s.until === 'click' || String(s.until).startsWith('screen:')) && !s.target) bad(w, '눌러야 하는 단계인데 target 이 없음');
    if (String(s.until).startsWith('screen:') && !SCREENS.has(s.until.slice(7))) bad(w, `이동할 화면이 올바르지 않음: ${s.until}`);
    for (const a of [s.before, s.after]) if (a && !ACTIONS.has(a)) bad(w, `모르는 동작: ${a}`);
    if (!s.lines || !s.lines.length) bad(w, 'lines 가 비어 있음');
    if (s.lines && s.lines.length > 3) bad(w, `튜토리얼 단계 대사가 ${s.lines.length}줄 (2~3줄로)`);
    (s.lines || []).forEach((l, i) => checkLine(`${w} 줄${i + 1}`, l));
    for (const sel of Array.isArray(s.target) ? s.target : s.target ? [s.target] : []) {
      if ((sel.match(/\[/g) || []).length !== (sel.match(/\]/g) || []).length || (sel.match(/\(/g) || []).length !== (sel.match(/\)/g) || []).length) bad(w, `선택자 괄호가 안 맞음: ${sel}`);
      for (const m of sel.matchAll(/#([\w-]+)/g)) if (!SRC.includes(`id="${m[1]}"`) && !SRC.includes(`id='${m[1]}'`) && !SRC.includes(`id = '${m[1]}'`) && !SRC.includes(`'${m[1]}'`)) bad(w, `화면 코드에 id "${m[1]}" 가 없음 (선택자 ${sel})`);
      for (const m of sel.matchAll(/\.([\w-]+)/g)) if (!SRC.includes(m[1])) bad(w, `화면 코드·CSS에 클래스 "${m[1]}" 가 없음 (선택자 ${sel})`);
      for (const m of sel.matchAll(/\[data-tut=(\w+)\]/g)) if (!SRC.includes(`data-tut="${m[1]}"`)) bad(w, `data-tut="${m[1]}" 를 단 요소가 없음`);
      for (const m of sel.matchAll(/\[data-nav=(\w+)\]/g)) if (!NAVS.has(m[1])) bad(w, `메뉴에 "${m[1]}" 가 없음`);
    }
  }
}
// 설정 화면에서 "튜토리얼 다시 보기"가 있어야 함
if (!SRC.includes('tut-replay')) bad('settings', '"튜토리얼 다시 보기" 버튼(#tut-replay)이 없음');

// ---------- 중복 방지 ----------
const rng = new RNG(20260101);
const dupRows = [];
for (const [key, n] of Object.entries(counts)) {
  const [file, k] = key.split('.');
  if (k === 'stories') continue;
  const st = { user: { manager: newManagerState() }, players: {}, date: '2026-01-02' };
  const keep = Math.min(CONFIG.manager.recentKeep, n - 1);
  const hist = [];
  let worst = 0;
  for (let i = 0; i < 300; i++) {
    const pk = MG.pickVariant(st, rng, file, k);
    const recent = hist.slice(-keep);
    if (recent.includes(pk.index)) { bad(`중복 방지 ${key}`, `최근 ${keep}개 안에서 같은 대사가 다시 나옴`); break; }
    hist.push(pk.index);
    worst = Math.max(worst, hist.slice(-keep - 1).filter(x => x === pk.index).length);
  }
  const uses = new Array(n).fill(0); hist.forEach(i => uses[i]++);
  if (Math.min(...uses) === 0) bad(`중복 방지 ${key}`, '한 번도 안 나오는 대사가 있음');
  dupRows.push(`${key}(${n})`);
}

// ---------- 신뢰도 단계·이미지 ----------
const T = CONFIG.manager.tier;
if (!(T.memo < T.comfort && T.comfort < T.negotiate && T.negotiate < T.story)) bad('config.manager.tier', '신뢰도 단계가 오름차순이 아님');
if (CONFIG.manager.trust.start < 0 || CONFIG.manager.trust.start >= T.memo) bad('config.manager.trust.start', '시작 신뢰도는 첫 보상(30) 아래여야 함');
// 옷장 이미지: 의상 2종 × 안경 2종 × (팀 11) × 표정 6. 없는 파일은 알림만 (office/manager_neutral.webp 로 대체됨)
const LK = CONFIG.manager.look;
for (const e of MANAGER.expressions) {
  const p = LK.patch[e];
  if (p === null) continue;       // 팔이 패치를 가려 로고 없음
  if (!p || !(p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1 && p.w > 0 && p.w < 0.2)) bad(`config.manager.look.patch.${e}`, '패치 위치·크기(x,y 0~1, w 0~0.2)가 올바르지 않음');
}
const TEAM_CODES = new Set(LCK_TEAMS.map(t => t.code));
for (const c of LK.jacketTeams) if (!TEAM_CODES.has(c)) bad('config.manager.look.jacketTeams', `LCK 팀이 아닌 코드 ${c}`);
if (LK.jacketTeams.length !== 10) bad('config.manager.look.jacketTeams', 'LCK 10개 팀이어야 함');
const imgRoot = path.join(ROOT, 'assets', MANAGER.imageDir);
const want = [];
for (const g of [false, true]) {
  for (const e of MANAGER.expressions) want.push(managerImagePath({ outfit: 'office', glasses: g }, e));
  for (const t of [...LK.jacketTeams, MANAGER.noTeam]) for (const e of MANAGER.expressions) want.push(managerImagePath({ outfit: 'jacket', glasses: g, team: t }, e));
}
const missing = want.filter(f => !fs.existsSync(path.join(imgRoot, f)));
const imgNote = missing.length ? `옷장 이미지 ${want.length - missing.length}/${want.length}개 있음 (없는 ${missing.length}개는 office/manager_neutral.webp → 없으면 대체 그림)` : `옷장 이미지 ${want.length}개 모두 있음`;
// 경로 함수: 파일이 없으면 기본 이미지
if (managerImagePath({ outfit: 'jacket', glasses: true, team: 'ZZZ' }, 'happy', () => false) !== MANAGER.defaultImage) bad('managerImagePath', '파일이 없을 때 기본 이미지로 대체하지 않음');

// ---------- 결과 ----------
const total = Object.values(counts).reduce((a, b) => a + b, 0);
console.log(`대사 상황 ${Object.keys(counts).length}개 · 변형 ${total}개 · 튜토리얼 ${TUTORIAL_ORDER.length}묶음 ${stepCount}단계`);
console.log(`중복 방지 점검: ${dupRows.length}개 상황 × 300회`);
console.log(imgNote);
if (problems.length) { console.log(`\n위반 ${problems.length}건`); problems.slice(0, 80).forEach(p => console.log(' - ' + p)); process.exit(1); }
console.log('\n위반 0건 · 결과: 통과 ✓');
