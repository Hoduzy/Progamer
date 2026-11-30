// 매니저 탭: 큰 그림(현재 의상·안경) + 오늘의 브리핑 + 메시지함 + 신뢰도·보상·개인 스토리 + 옷장 + 상대 분석 메모
import { App, go } from '../app.js';
import { shell } from '../layout.js';
import { esc, fmtDate, POS_KO } from '../../core/util.js';
import { CONFIG } from '../../config.js';
import { MANAGER } from '../../../data/characters/manager.js';
import * as MG from '../../engine/manager.js';
import { spriteSrcAsync, preloadLook, currentLook } from '../manager-sprite.js';
import { say } from '../manager-overlay.js';
import { mountWardrobe } from '../wardrobe.js';
import { refreshBadge } from '../manager-toast.js';
import { saveTo } from '../save.js';

export function register(reg) { reg('manager', { render: managerPage }); }
const save = () => { try { saveTo('auto', App.state, App.rng); } catch (e) { console.error(e); } };
const KIND = { briefing: '브리핑', match: '경기', event: '소식', tier: '보상', story: '이야기', wardrobe: '옷장' };

function barHTML(label, v, cls) { return `<div class="statbar ${cls || ''}"><span>${label}</span><div class="bar"><i style="width:${Math.round(v)}%"></i></div><b>${Math.round(v)}</b></div>`; }

function briefCard(st) {
  const u = st.user, opp = MG.nextOpponent(st);
  const today = MG.msgsOf(st).find(m => m.kind === 'briefing' && m.date === st.date);
  const pending = today && today.choices && today.answered === null;
  const answered = today && today.choices && today.answered !== null ? today.choices[today.answered] : null;
  return `<div class="panel mg-brief"><h3>오늘의 브리핑 <span class="small muted">${fmtDate(st.date)}</span></h3>
    <div class="mg-stats">${barHTML('컨디션', u.condition, u.condition >= 70 ? 'good' : u.condition < 50 ? 'warn' : '')}${barHTML('피로', u.fatigue, u.fatigue > 60 ? 'warn' : 'blue')}</div>
    <div class="kv-row"><span>다음 경기</span><b>${opp ? `${esc(opp.info.name)} · ${opp.days === 0 ? '오늘' : `D-${opp.days}`}` : '예정 없음'}</b></div>
    <div class="mg-advice">💡 ${esc(MG.adviceLine(st))}</div>
    ${today ? `<div class="mg-say">${today.lines.map(l => `<div>“${esc(l.t)}”</div>`).join('')}</div>` : '<div class="small muted">오늘 브리핑이 아직 없습니다.</div>'}
    ${pending ? `<div class="row wrap" style="gap:6px;margin-top:6px">${today.choices.map((c, i) => `<button class="btn sm" data-ans="${today.id}:${i}">${esc(c.label)}</button>`).join('')}</div>` : ''}
    ${answered ? `<div class="mg-say dim">${answered.reply.map(l => `<div>“${esc(l.t)}”</div>`).join('')}</div>` : ''}</div>`;
}
function inboxCard(st, focus) {
  const list = MG.msgsOf(st);
  return `<div class="panel mg-inbox"><div class="row between"><h3>메시지함 <span class="small muted">안 읽음 ${MG.unreadCount(st)}</span></h3><button class="btn sm" id="mg-readall">모두 읽음</button></div>
    <div class="mg-list">${list.length ? list.map(m => `<div class="mg-msg ${m.read ? '' : 'unread'} ${m.id === focus ? 'focus' : ''}" data-msg="${m.id}">
      <div class="mg-mh"><span class="chip">${KIND[m.kind] || '소식'}</span><span class="tiny dim">${m.date.slice(5).replace('-', '/')}</span><span class="mg-mt">${esc(m.lines[0] ? m.lines[0].t : '')}</span></div>
      <div class="mg-mb" hidden>${m.lines.map(l => `<div>${esc(l.t)}</div>`).join('')}</div></div>`).join('') : '<div class="small muted">아직 메시지가 없습니다.</div>'}</div></div>`;
}
function trustCard(st) {
  const t = MG.trustOf(st), nx = MG.nextReward(st), rewards = MG.REWARDS(), stories = MG.rememberedStories(st);
  return `<div class="panel mg-trust"><h3>매니저 신뢰도 <b class="gold">${t}</b></h3>
    <div class="mg-gauge"><i style="width:${t}%"></i>${rewards.map(r => `<span class="mk" style="left:${r.need}%" title="${r.name}"></span>`).join('')}</div>
    <div class="small muted" style="margin:4px 0 6px">${nx ? `다음 보상 “${esc(nx.name)}”까지 ${nx.left} 남음` : '모든 보상을 해금했어요!'}</div>
    ${rewards.map(r => `<div class="mg-rw ${t >= r.need ? 'got' : ''}">${t >= r.need ? '✅' : '🔒'} <b>${esc(r.name)}</b> <span class="tiny dim">(${r.need}) ${esc(r.desc)}</span></div>`).join('')}
    <div class="h-sub" style="margin-top:8px">개인 스토리 다시 보기</div>
    ${stories.length ? stories.map(s => `<button class="btn sm" data-story="${s.id}">${esc(s.title)}</button>`).join(' ') : '<div class="small muted">신뢰도 90 이상에서 한 편씩 열려요.</div>'}</div>`;
}
function memoTab(st) {
  const m = MG.opponentMemo(st);
  if (!m) return '<div class="panel"><b>상대 분석 메모</b><div class="small muted" style="margin-top:6px">다음 경기 상대가 정해지면 정리해 드려요.</div></div>';
  const opp = MG.nextOpponent(st);
  return `<div class="panel"><h3>상대 분석 메모 <span class="small muted">${esc(m.opp)}${opp ? ` · ${opp.days === 0 ? '오늘' : `D-${opp.days}`}` : ''}</span></h3>
    <div class="kv-row"><span>주력 챔피언</span><b>${m.champs.map(esc).join(' · ') || '-'}</b></div>
    <div class="kv-row"><span>약점 포지션</span><b>${esc(POS_KO[m.weakPos] || '')}</b></div>
    <div class="small muted" style="margin-top:8px">경기 전날과 당일 브리핑에도 같은 내용이 붙어요.</div></div>`;
}

function managerPage(root, params = {}) {
  const st = App.state, rng = App.rng;
  const memoOpen = MG.trustOf(st) >= CONFIG.manager.tier.memo;
  let tab = params.tab || 'main';
  if (tab === 'memo' && !memoOpen) tab = 'main';
  const tabs = [['main', '메인'], ['wardrobe', '👗 옷장'], ...(memoOpen ? [['memo', '📋 상대 분석 메모']] : [])];
  const bar = `<div class="tabs">${tabs.map(([k, l]) => `<button class="btn sm ${tab === k ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>`;
  const c = shell(root, 'manager', `${bar}<div id="mg-body" class="mg-body"></div>`);
  c.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => go('manager', { tab: b.dataset.tab })));
  const body = c.querySelector('#mg-body');
  if (tab === 'wardrobe') { mountWardrobe(body); return; }
  if (tab === 'memo') { body.innerHTML = memoTab(st); return; }
  mountMain(st, rng, body, params);
}
async function mountMain(st, rng, body, params) {
  await MG.loadDialogues();
  // 브리핑 읽기 = 신뢰도 +1 (하루 한 번), 오늘 브리핑 메시지는 읽음 처리
  if (MG.readBriefingTrust(st)) save();
  const todayMsg = MG.msgsOf(st).find(m => m.kind === 'briefing' && m.date === st.date);
  if (todayMsg && !todayMsg.read && !todayMsg.choices) MG.markMsgRead(st, todayMsg.id);
  body.innerHTML = `<div class="mg-wrap">
    <div class="panel mg-left"><div class="mg-stage" id="mg-stage"><img id="mg-img" alt="한서아" draggable="false"></div>
      <div class="mg-name"><b>${MANAGER.name}</b> <span class="tiny dim">${esc(MG.roleName(st, MANAGER))}</span></div>
      <div class="mg-chat" id="mg-chat">그림을 탭하면 한마디 해 줘요 <span class="tiny dim">(오늘 ${MG.chatLeft(st)}번 남음)</span></div></div>
    <div class="mg-right" id="mg-right">${briefCard(st)}${inboxCard(st, params.msg)}${trustCard(st)}</div></div>`;
  refreshBadge();
  await preloadLook();
  const img = body.querySelector('#mg-img');
  let faceIdx = 0;
  const paint = async expr => { img.src = await spriteSrcAsync(expr, currentLook()); };
  await paint('neutral');
  body.querySelector('#mg-stage').addEventListener('click', async () => {
    const ex = MANAGER.expressions;
    faceIdx = (faceIdx + 1 + Math.floor(rng.next() * (ex.length - 1))) % ex.length;
    const chat = body.querySelector('#mg-chat');
    if (MG.chatUse(st)) {
      const d = MG.makeDialogue(st, rng, 'event', 'chat', {});
      const l = d && d.lines[0];
      await paint(l ? l.f : ex[faceIdx]);
      chat.innerHTML = `“${esc(l ? l.t : '…')}” <span class="tiny dim">(오늘 ${MG.chatLeft(st)}번 남음)</span>`;
      save();
    } else { await paint(ex[faceIdx]); chat.innerHTML = '오늘은 얘기를 많이 했어요. 내일 또 봐요! <span class="tiny dim">(잡담은 하루 3번)</span>'; }
  });
  const wire = () => {
    body.querySelectorAll('[data-msg]').forEach(el => el.addEventListener('click', () => {
      const id = Number(el.dataset.msg), open = !el.querySelector('.mg-mb').hidden;
      el.querySelector('.mg-mb').hidden = open;
      if (!open && el.classList.contains('unread')) { MG.markMsgRead(st, id); el.classList.remove('unread'); refreshBadge(); save(); body.querySelector('.mg-inbox .small.muted').textContent = `안 읽음 ${MG.unreadCount(st)}`; }
    }));
    const ra = body.querySelector('#mg-readall');
    if (ra) ra.addEventListener('click', () => { MG.markAllRead(st); save(); go('manager', { tab: 'main' }); });
    body.querySelectorAll('[data-ans]').forEach(b => b.addEventListener('click', () => {
      const [id, idx] = b.dataset.ans.split(':').map(Number);
      MG.answerMsg(st, id, idx); save(); go('manager', { tab: 'main' });
    }));
    body.querySelectorAll('[data-story]').forEach(b => b.addEventListener('click', async () => {
      const v = MG.rememberedStories(st).find(x => x.id === b.dataset.story);
      if (!v) return;
      const d = MG.buildFrom(st, v, 'story.' + v.id);
      await say(d, { onChoice: i => ({ reply: d.choices[i].reply, changes: ['(다시 보기: 반영 안 함)'] }) });
    }));
  };
  wire();
  if (params.msg) { const f = body.querySelector(`[data-msg="${params.msg}"]`); if (f) { f.querySelector('.mg-mb').hidden = false; f.scrollIntoView({ block: 'center' }); if (f.classList.contains('unread')) { MG.markMsgRead(st, params.msg); f.classList.remove('unread'); refreshBadge(); save(); } } }
}
