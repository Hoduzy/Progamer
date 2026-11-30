// 장기 목표·베테랑 콘텐츠를 게임 흐름에 연결: 업적·통산 순위·멘토링 성과·라이벌·우승 스킨 (연출은 매니저)
import { App, modal, toast } from './app.js';
import { esc } from '../core/util.js';
import { checkAchievements } from '../engine/achievements.js';
import { checkRankChanges, BOARD_CATS } from '../engine/records.js';
import { checkMentee, checkRival, worldsChampsUsed, grantSkin } from '../engine/veteran.js';
import { ACHIEVEMENTS } from '../../data/achievements.js';
import { bigEvent } from './manager-flow.js';
import { saveTo } from './save.js';
import { champIcon } from './assets.js';
import { champName } from '../../data/champions.js';

const save = () => { try { saveTo('auto', App.state, App.rng); } catch (e) { console.error(e); } };
const rank = a => ['bronze', 'silver', 'gold', 'platinum'].indexOf(a.tier);

// 하루 끝·경기 뒤: 업적, 통산 순위 상승, 멘토링 후배 성장, 라이벌 신인
export async function longtermChecks() {
  const st = App.state;
  const u = st.players[st.user.pid];
  if (u.squad === 'main') st.user.everMain = true;
  const fresh = checkAchievements(st);
  const ranks = checkRankChanges(st);
  const mentee = checkMentee(st);
  const rival = checkRival(st);
  // 순위: 가장 큰 상승 하나만 매니저, 나머지는 뉴스
  for (const r of ranks) {
    const cat = BOARD_CATS[r.cat];
    st.news.unshift({ date: st.date, text: `📈 통산 ${cat.name} 순위 ${r.from}위 → ${r.to}위${r.passed.length ? ` (${r.passed.join('·')} 선수를 넘어섰습니다)` : ''}`, kind: 'award' });
  }
  if (ranks.length) {
    const top = ranks.slice().sort((a, b) => (a.to - b.to) || (b.from - a.from))[0];
    await bigEvent('rank', { rankCat: BOARD_CATS[top.cat].name, rank: top.to, passed: top.passed[0] || '앞선 선수' });
  }
  if (fresh.length) {
    const best = fresh.slice().sort((a, b) => rank(b) - rank(a))[0];
    toast(`🎖 업적 달성: ${esc(best.name)}${fresh.length > 1 ? ` 외 ${fresh.length - 1}개` : ''}`, 3500);
    if (rank(best) >= 1) await bigEvent('achievement', { achName: best.name, achCount: fresh.length });
  }
  for (const m of mentee) await bigEvent(m.kind === 'mega' ? 'menteeMega' : 'menteeStar', { mentee: m.nick, menteeOvr: m.ovr });
  if (rival) await bigEvent('rivalSurpass', { rival: rival.nick });
  if (fresh.length || ranks.length || mentee.length || rival) save();
  return { fresh, ranks, mentee, rival };
}

// 월즈 우승: 그 대회에서 쓴 챔피언 중 하나를 우승 기념 스킨으로
export async function offerSkin() {
  const st = App.state;
  const champs = worldsChampsUsed(st);
  if (!champs.length) return null;
  const idx = await modal({
    title: '🏆 우승 기념 스킨',
    body: `월즈 우승을 기념하는 스킨을 하나 고르세요. 그 챔피언으로 경기하면 경기 화면에서 <b class="gold">금색 테두리</b>로 보입니다.
      <div class="pick-grid" style="margin-top:10px">${champs.map((c, i) => `<button class="btn" data-sk="${i}" style="display:flex;gap:8px;align-items:center">${champIcon(c, 36)}<b>${esc(champName(c))}</b></button>`).join('')}</div>`,
    buttons: [{ label: '나중에', value: null }],
    onOpen: (bg, close) => bg.querySelectorAll('[data-sk]').forEach(b => b.addEventListener('click', () => close(Number(b.dataset.sk)))),
  });
  if (idx === null || idx === undefined) return null;
  const champ = champs[idx];
  grantSkin(st, champ);
  save();
  await bigEvent('skin', { champ: champName(champ) });
  return champ;
}
