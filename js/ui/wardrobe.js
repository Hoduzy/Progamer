// 매니저 옷장: 의상(오피스룩/팀 재킷)·안경 선택, 큰 미리보기(표정 탭), 디버그 패치 위치 도구
import { App, modal } from './app.js';
import { esc } from '../core/util.js';
import { CONFIG } from '../config.js';
import { MANAGER } from '../../data/characters/manager.js';
import * as MG from '../engine/manager.js';
import { playKey } from './manager-flow.js';
import { saveTo } from './save.js';
import { currentLook, spriteRaw, spriteSrcAsync, preloadLook, clearComposed, setDebugLook, getDebugLook, usesPlaceholder } from './manager-sprite.js';

const save = () => { try { saveTo('auto', App.state, App.rng); } catch (e) { console.error(e); } };
const FACE_KO = { neutral: '기본', happy: '웃음', surprised: '놀람', worried: '걱정', annoyed: '짜증', proud: '뿌듯' };
const teamName = code => code === 'GRAY' ? '소속 없음·해외 (회색)' : ((App.state.teams && Object.values(App.state.teams).find(t => t.code === code)) || {}).name || code;

export async function openWardrobe() {
  if (!App.state || !App.state.user) return;
  await MG.loadDialogues();
  const st = App.state;
  let faceIdx = 0, editing = false, busy = false;
  const debug = !!App.settings.debugMatch;
  const lk = () => currentLook();
  const body = () => {
    const w = MG.wardrobeOf(st), look = MG.lookOf(st);
    return `<div class="wd">
      <div class="wd-pv"><div class="wd-stage" id="wd-stage"><img id="wd-img" alt="한서아" draggable="false"><div class="wd-patch" id="wd-patch" hidden></div></div>
        <div class="wd-cap"><b>${MANAGER.name}</b> · 표정 <span id="wd-face">${FACE_KO[MANAGER.expressions[faceIdx]]}</span><div class="tiny muted">그림을 탭하면 다음 표정</div></div></div>
      <div class="wd-side">
        <div class="wd-h">의상</div>
        <div class="wd-cards">
          <button class="wd-card ${look.outfit === 'office' ? 'on' : ''}" data-outfit="office"><img data-thumb="office" alt=""><b>오피스룩</b><span class="tiny muted">기본 정장</span></button>
          <button class="wd-card ${look.outfit === 'jacket' ? 'on' : ''} ${w.jacketUnlocked ? '' : 'locked'}" data-outfit="jacket"><img data-thumb="jacket" alt=""><b>팀 재킷</b><span class="tiny muted">${w.jacketUnlocked ? `${esc(teamName(MG.jacketTeamOf(st)))} 색` : '🔒 처음 1군 콜업 때 해금'}</span></button>
        </div>
        <div class="wd-h">안경</div>
        <label class="wd-toggle"><input type="checkbox" id="wd-glasses" ${w.glasses ? 'checked' : ''}> 둥근 안경 쓰기</label>
        <div class="small muted">팀 재킷은 지금 소속 팀 색으로 자동으로 바뀝니다 (FA·소속 없음·해외 팀은 회색).</div>
        ${debug ? debugPanel() : ''}
      </div></div>`;
  };
  const debugPanel = () => `<div class="wd-dbg"><div class="wd-h">🛠 디버그</div>
      <div class="row wrap" style="gap:6px">재킷 팀 <select id="wd-team"><option value="">자동</option>${[...CONFIG.manager.look.jacketTeams, MANAGER.noTeam].map(c => `<option ${((getDebugLook() || {}).team === c) ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <button class="btn sm" id="wd-edit">🎯 패치 위치 맞추기</button></div>
      <div id="wd-tools" hidden><div class="small muted">패치(점선 네모)를 드래그해서 옮기고, 슬라이더로 크기를 바꿉니다. 표정마다 따로 맞춥니다.</div>
        <div class="row wrap" style="gap:6px"><span class="tiny">크기</span><input type="range" id="wd-w" min="20" max="90" step="1" style="flex:1;min-width:120px"><span class="tiny" id="wd-vals"></span></div>
        <div class="row wrap" style="gap:6px"><button class="btn sm" id="wd-all">이 표정 값을 모든 표정에</button><button class="btn sm" id="wd-pnull">로고 없음으로</button><button class="btn sm primary" id="wd-copy">📋 값 복사</button></div></div></div>`;

  const patchVals = () => CONFIG.manager.look.patch[MANAGER.expressions[faceIdx]];
  async function paint(bg) {
    const expr = MANAGER.expressions[faceIdx];
    const img = bg.querySelector('#wd-img');
    if (editing) img.src = spriteSrcNoLogo(expr); else img.src = await spriteSrcAsync(expr, lk());
    bg.querySelector('#wd-face').textContent = FACE_KO[expr];
    for (const t of bg.querySelectorAll('[data-thumb]')) {
      const l = { ...lk(), outfit: t.dataset.thumb, force: true };
      t.src = await spriteSrcAsync('neutral', l);
    }
    placePatch(bg);
  }
  // 패치 편집 중에는 로고가 합성되지 않은 그림 위에 점선 네모를 얹는다
  const spriteSrcNoLogo = expr => spriteRaw(expr, lk());
  function placePatch(bg) {
    const el = bg.querySelector('#wd-patch'); if (!el) return;
    const look = lk(), p = patchVals();
    const v = bg.querySelector('#wd-vals'), pb = bg.querySelector('#wd-pnull');
    if (pb) pb.textContent = p ? '이 표정은 로고 없음으로' : '이 표정에 로고 패치 만들기';
    el.hidden = !(editing && look.outfit === 'jacket' && p);
    if (v && !p) v.textContent = '패치 없음(null) — 팔이 패치를 가리는 표정';
    if (el.hidden) return;
    el.style.left = p.x * 100 + '%'; el.style.top = p.y * 100 + '%'; el.style.width = p.w * 100 + '%'; el.style.height = '0'; el.style.paddingBottom = p.w * 100 + '%';
    el.style.backgroundImage = look.team !== MANAGER.noTeam ? `url(assets/teams/${look.team}.png)` : 'none';
    const rng = bg.querySelector('#wd-w'); if (rng) rng.value = Math.round(p.w * 1000);
    if (v) v.textContent = `x ${p.x.toFixed(3)} · y ${p.y.toFixed(3)} · w ${p.w.toFixed(3)}`;
  }
  async function rerender(bg) {
    const mb = bg.querySelector('.modal-body');
    await preloadLook(lk());
    mb.innerHTML = body();
    wire(bg);
    await paint(bg);
  }
  async function react(bg) {
    if (busy) return; busy = true;
    try { await playKey('wardrobe', MG.wardrobeKey(lk())); } finally { busy = false; }
  }
  function wire(bg) {
    bg.querySelector('#wd-stage').addEventListener('click', e => { if (editing && e.target.id === 'wd-patch') return; faceIdx = (faceIdx + 1) % MANAGER.expressions.length; paint(bg); });
    bg.querySelectorAll('[data-outfit]').forEach(b => b.addEventListener('click', async () => {
      const w = MG.wardrobeOf(st);
      if (b.dataset.outfit === 'jacket' && !w.jacketUnlocked && !(getDebugLook() && debug)) { b.classList.add('shake'); setTimeout(() => b.classList.remove('shake'), 400); return; }
      if (MG.lookOf(st).outfit === b.dataset.outfit) return;
      if (b.dataset.outfit === 'jacket' && !w.jacketUnlocked) return;
      MG.setOutfit(st, b.dataset.outfit); save();
      await rerender(bg); react(bg);
    }));
    bg.querySelector('#wd-glasses').addEventListener('change', async e => { MG.setGlasses(st, e.target.checked); save(); await rerender(bg); react(bg); });
    if (!debug) return;
    bg.querySelector('#wd-team').addEventListener('change', async e => { const d = { ...(getDebugLook() || {}) }; if (e.target.value) { d.team = e.target.value; d.outfit = 'jacket'; } else { delete d.team; delete d.outfit; } setDebugLook(d); await rerender(bg); });
    const tools = bg.querySelector('#wd-tools');
    bg.querySelector('#wd-edit').addEventListener('click', async () => {
      editing = !editing; tools.hidden = !editing;
      if (editing && MG.lookOf(st).outfit !== 'jacket') {       // 재킷이 아니면 디버그로 재킷 T1을 강제
        setDebugLook({ ...(getDebugLook() || {}), outfit: 'jacket', team: (getDebugLook() || {}).team || CONFIG.manager.look.jacketTeams[1] });
        await rerender(bg); bg.querySelector('#wd-tools').hidden = false;
      }
      await paint(bg);
    });
    const patch = bg.querySelector('#wd-patch'), stage = bg.querySelector('#wd-stage');
    let drag = null;
    patch.addEventListener('pointerdown', e => { drag = true; patch.setPointerCapture(e.pointerId); e.preventDefault(); });
    patch.addEventListener('pointermove', e => {
      if (!drag) return;
      const r = stage.getBoundingClientRect(), p = patchVals();
      p.x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); p.y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      p.x = Math.round(p.x * 1000) / 1000; p.y = Math.round(p.y * 1000) / 1000; placePatch(bg);
    });
    patch.addEventListener('pointerup', () => { drag = null; });
    bg.querySelector('#wd-w').addEventListener('input', e => { if (!patchVals()) return; patchVals().w = Number(e.target.value) / 1000; placePatch(bg); });
    bg.querySelector('#wd-pnull').addEventListener('click', () => { const k = MANAGER.expressions[faceIdx]; CONFIG.manager.look.patch[k] = patchVals() ? null : { x: 0.67, y: 0.62, w: 0.044 }; clearComposed(); placePatch(bg); });
    bg.querySelector('#wd-all').addEventListener('click', () => { const p = patchVals(); if (!p) return; for (const k of MANAGER.expressions) CONFIG.manager.look.patch[k] = { ...p }; clearComposed(); placePatch(bg); });
    bg.querySelector('#wd-copy').addEventListener('click', async () => {
      const lines = MANAGER.expressions.map(k => { const p = CONFIG.manager.look.patch[k]; return `        ${(k + ':').padEnd(10)} ${p ? `{ x: ${p.x}, y: ${p.y}, w: ${p.w} }` : 'null'},`; });
      const txt = `      patch: {\n${lines.join('\n')}\n      },`;
      try { await navigator.clipboard.writeText(txt); bg.querySelector('#wd-vals').textContent = '복사했습니다 — js/config.js 의 look.patch 에 붙여 넣으세요'; } catch (e) { window.prompt('복사해서 js/config.js 의 look.patch 에 붙여 넣으세요', txt); }
    });
  }
  await preloadLook();
  await modal({
    title: '👗 매니저 옷장', body: body(), wide: true, buttons: [{ label: '닫기', primary: true }],
    onOpen: async bg => {
      bg.classList.add('wd-bg');
      wire(bg);
      await paint(bg);
      if (usesPlaceholder()) bg.querySelector('.wd-cap').insertAdjacentHTML('beforeend', '<div class="tiny gold">(이미지 파일이 없어 대체 그림)</div>');
    },
  });
  // 편집 중이던 디버그 강제 모습은 닫으면 풀고, 패치 값이 바뀌었으면 합성 그림을 다시 만든다
  if (editing) { setDebugLook(null); }
  clearComposed();
}
