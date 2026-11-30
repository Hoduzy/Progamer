// 상점: 주거 / 스태프 / 장비 / 이벤트 / 기타 — 구매 전 효과 미리보기와 월 지출 변화
import { App, go, toast } from '../app.js';
import { shell } from '../layout.js';
import { esc, fmtDate } from '../../core/util.js';
import { CONFIG } from '../../config.js';
import * as SHOP from '../../engine/shop.js';
import * as MG from '../../engine/manager.js';
import { communityReact, generateLuxuryPost } from '../../engine/community.js';
import { saveTo } from '../save.js';

export function register(reg) { reg('shop', { render: shopPage }); }
const SH = () => CONFIG.shop;
const $m = SHOP.fmtMoney;
const pct = v => `${Math.round(v * 100)}%`;
const save = () => { try { saveTo('auto', App.state, App.rng); } catch (e) { console.error(e); } };

// 월 고정 지출 변화 미리보기: 지금 → 바꾼 뒤 (월급 대비)
function fixedPreview(st, over) {
  const cur = SHOP.fixedMonthly(st), nxt = SHOP.fixedMonthly(st, over), pay = SHOP.monthlyPay(st);
  const d = nxt.total - cur.total;
  const share = pay ? nxt.total / pay : 0;
  const cls = share > SH().maxFixedShare ? 'neg' : share > 0.6 ? 'gold' : 'pos';
  return `<div class="tiny shop-prev">월 고정 지출 ${$m(cur.total)} → <b>${$m(nxt.total)}</b> <span class="${d > 0 ? 'neg' : d < 0 ? 'pos' : 'dim'}">(${d > 0 ? '+' : ''}${$m(d).replace(/^-/, '-')})</span> · 월급의 <b class="${cls}">${pct(share)}</b></div>`;
}
const effectLines = {
  housing: H => [H.rest ? `휴식 효과 +${pct(H.rest)}` : '', H.mentalRegen ? `멘탈 회복 +${(H.mentalRegen * 100).toFixed(1)}%p` : '', H.popDaily ? '인기도가 서서히 오름' : ''].filter(Boolean),
  trainer: (D, g) => [`쌓이는 피로 -${pct(D.fatigueCut[g])}`, `부상 확률 -${pct(1 - D.injuryMult[g])}`],
  psych: (D, g) => [`멘탈 하락 폭 -${pct(D.mentalLossCut[g])}`, `슬럼프(폼 하락) 회복 +${(D.formRegen[g] * 1000).toFixed(0)}%`],
  analyst: (D, g) => [`리플레이 분석 효과 +${pct(D.replayBonus[g])}`, '경기 전 상대 정보 제공'],
  dietitian: (D, g) => [`컨디션 하한선 ${D.condFloor[g]}`],
};

function housingTab(st) {
  const cur = SHOP.housingKey(st), sal = SHOP.annualSalary(st);
  return `<div class="shop-grid">${Object.entries(SH().housing).map(([k, H]) => {
    const locked = sal < H.unlock, on = cur === k;
    return `<div class="panel shop-card ${on ? 'on' : ''} ${locked ? 'locked' : ''}"><div class="sc-h"><span class="sc-ic">${H.icon}</span><b>${esc(H.name)}</b>${on ? '<span class="chip gold">이용 중</span>' : ''}</div>
      <div class="small muted">${esc(H.desc)}</div>
      <div class="sc-fx">${effectLines.housing(H).map(l => `<span class="chip">${l}</span>`).join('') || '<span class="chip">기본</span>'}</div>
      <div class="sc-price">${H.rent ? `월 ${$m(H.rent)}` : '무료'}</div>
      ${locked ? `<div class="tiny neg">🔒 연봉 ${$m(H.unlock)} 이상부터 (지금 ${$m(sal)})</div>` : fixedPreview(st, { housing: k })}
      <button class="btn sm ${on ? '' : 'primary'}" data-house="${k}" ${on || locked ? 'disabled' : ''}>${on ? '이용 중' : '이사하기'}</button></div>`;
  }).join('')}</div>
  <div class="small muted" style="margin-top:8px">2군 신인은 숙소만 쓸 수 있고, 연봉이 오르면 단계가 열립니다. 월세는 매달 ${SH().settleDay}일에 자동으로 나갑니다.</div>`;
}
function staffTab(st) {
  return `<div class="shop-grid">${Object.entries(SH().staff).map(([k, D]) => {
    const cur = SHOP.staffGrade(st, k);
    return `<div class="panel shop-card ${cur >= 0 ? 'on' : ''}"><div class="sc-h"><span class="sc-ic">${D.icon}</span><b>${esc(D.name)}</b>${cur >= 0 ? `<span class="chip gold">${SHOP.GRADE()[cur]}</span>` : ''}</div>
      <div class="small muted">${esc(D.desc)}</div>
      ${SHOP.GRADE().map((gn, g) => `<div class="sc-row ${cur === g ? 'cur' : ''}"><div><b>${gn}</b> <span class="tiny dim">${effectLines[k](D, g).join(' · ')}</span></div>
        <div class="row" style="gap:6px"><span class="tiny">주 ${$m(D.week[g])} · 월 ${$m(SHOP.staffMonthly(k, g))}</span><button class="btn sm ${cur === g ? '' : 'primary'}" data-staff="${k}:${g}" ${cur === g ? 'disabled' : ''}>${cur === g ? '계약 중' : cur >= 0 ? (g > cur ? '승급' : '변경') : '고용'}</button></div></div>`).join('')}
      ${cur >= 0 ? `<button class="btn sm" data-staff="${k}:-1">계약 해지</button>` : ''}
    </div>`;
  }).join('')}</div><div class="small muted" style="margin-top:8px">주급은 한 달(4주) 분이 매달 ${SH().settleDay}일 정산에 빠져나갑니다. 월급 대비 고정 지출이 ${pct(SH().maxFixedShare)}를 넘으면 계약할 수 없습니다.</div>`;
}
function equipTab(st) {
  const bonus = SHOP.equipBonus(st), max = SHOP.equipMax();
  return `<div class="panel" style="margin-bottom:10px"><b>경기력 보너스 +${bonus.toFixed(2)}</b> <span class="small muted">/ 최대 +${max.toFixed(2)} (OVR 체감 점수)</span> <div class="small muted">장비는 시간이 지나면 낡아서 보너스가 줄어듭니다. 낡으면 새 제품으로 교체하세요.</div></div>
  <div class="shop-grid">${Object.entries(SH().equip).map(([k, D]) => {
    const it = SHOP.shopOf(st).equip[k], w = SHOP.equipWear(st, k), q = SHOP.equipPrice(st, k);
    return `<div class="panel shop-card ${it.tier ? 'on' : ''}"><div class="sc-h"><span class="sc-ic">${D.icon}</span><b>${esc(D.name)}</b><span class="chip ${it.tier ? 'gold' : ''}">${D.tiers[it.tier]}</span>${it.tier ? `<span class="chip ${w < 0.65 ? 'red' : ''}">${SHOP.wearLabel(w)}</span>` : ''}</div>
      <div class="small muted">현재 보너스 +${(D.perf * it.tier * w).toFixed(2)} (단계당 +${D.perf})</div>
      ${q ? `<div class="sc-price">${q.replace ? `교체: ${D.tiers[q.tier]}` : `다음: ${D.tiers[q.tier]}`} · ${$m(q.price)}</div><div class="tiny muted">${q.replace ? '같은 단계 새 제품으로 교체 (보너스 회복)' : `보너스 +${D.perf} 추가`}</div><button class="btn sm primary" data-equip="${k}">${q.replace ? '교체' : '구매'}</button>` : '<div class="tiny pos">최고 단계 · 새것</div>'}</div>`;
  }).join('')}</div>`;
}
function eventTab(st) {
  const u = st.user, C = SH().camp, off = !(st.season && st.season.phase === 'season');
  const ev = Object.entries(SH().events).map(([k, E]) => {
    const left = SHOP.coolLeft(st, 'ev:' + k, E.cooldown), locked = u.fans < E.minFans;
    return `<div class="panel shop-card"><div class="sc-h"><span class="sc-ic">${E.icon}</span><b>${esc(E.name)}</b></div><div class="small muted">${esc(E.desc)}</div>
      <div class="sc-fx"><span class="chip">팬 +${Math.round(E.fans * (1 + u.popularity / 50)).toLocaleString()}</span><span class="chip">인기도 +${E.pop}</span></div>
      <div class="sc-price">${$m(E.price)}</div>${locked ? `<div class="tiny neg">🔒 팬 ${E.minFans.toLocaleString()}명 이상 (지금 ${u.fans.toLocaleString()})</div>` : left ? `<div class="tiny dim">${left}일 뒤 가능</div>` : ''}
      <button class="btn sm primary" data-event="${k}" ${locked || left ? 'disabled' : ''}>진행</button></div>`;
  }).join('');
  const camp = SHOP.campActive(st);
  return `<div class="shop-grid"><div class="panel shop-card ${camp ? 'on' : ''}"><div class="sc-h"><span class="sc-ic">${C.icon}</span><b>${esc(C.name)}</b>${camp ? '<span class="chip gold">진행 중</span>' : ''}</div><div class="small muted">${esc(C.desc)}</div>
    <div class="sc-fx"><span class="chip">${C.days}일 · 훈련 효과 ×${C.gainMult}</span></div><div class="sc-price">${$m(C.price)}</div>
    ${camp ? `<div class="tiny gold">${fmtDate(SHOP.shopOf(st).campUntil)}까지</div>` : off ? '' : '<div class="tiny neg">시즌 중에는 갈 수 없습니다</div>'}
    <button class="btn sm primary" data-camp="1" ${camp || !off ? 'disabled' : ''}>출발</button></div>${ev}</div>`;
}
function etcTab(st) {
  const lux = Object.entries(SH().luxury).filter(([, v]) => v && v.price).map(([k, L]) => `<div class="panel shop-card"><div class="sc-h"><span class="sc-ic">${L.icon}</span><b>${esc(L.name)}</b></div><div class="sc-fx"><span class="chip">인기도 +${L.pop}</span></div><div class="sc-price">${$m(L.price)}</div><button class="btn sm" data-lux="${k}">구매</button></div>`).join('');
  const dn = Object.entries(SH().donate).filter(([, v]) => v && v.price).map(([k, D]) => { const left = SHOP.coolLeft(st, 'donate', SH().donate.cooldown); return `<div class="panel shop-card"><div class="sc-h"><span class="sc-ic">${D.icon}</span><b>${esc(D.name)}</b></div><div class="sc-fx"><span class="chip">인기도 +${D.pop}</span><span class="chip">커뮤니티 호감 ↑</span><span class="chip">매니저 신뢰 +${D.trust}</span></div><div class="sc-price">${$m(D.price)}</div>${left ? `<div class="tiny dim">${left}일 뒤 가능</div>` : ''}<button class="btn sm primary" data-donate="${k}" ${left ? 'disabled' : ''}>기부</button></div>`; }).join('');
  const s = SHOP.shopOf(st);
  const ads = s.ads.length ? s.ads.map(a => `<div class="kv-row"><span>${esc(a.brand)}</span><b>월 ${$m(a.monthly)} <span class="tiny dim">~${fmtDate(a.until)}</span></b></div>`).join('') : `<div class="small muted">광고 계약 없음 — 인기도 ${SH().ads.minPop} 이상이 되면 제안이 들어옵니다.</div>`;
  const led = s.ledger.slice(0, 6).map(r => `<tr><td>${r.date.slice(0, 7)}</td><td class="pos">+${$m(Object.values(r.income).reduce((a, b) => a + b, 0))}</td><td class="neg">-${$m(Object.values(r.expense).reduce((a, b) => a + b, 0))}</td><td><b>${r.net >= 0 ? '+' : ''}${$m(r.net)}</b></td><td class="dim">${$m(r.money)}</td></tr>`).join('');
  return `<div class="h-sub">사치품 <span class="small muted">— 인기도가 조금 오르지만, 너무 자주 사면 커뮤니티가 가만있지 않습니다</span></div><div class="shop-grid">${lux}</div>
    <div class="h-sub" style="margin-top:12px">기부</div><div class="shop-grid">${dn}</div>
    <div class="row wrap" style="gap:12px;margin-top:12px;align-items:flex-start"><div class="panel grow"><h3>광고 계약</h3>${ads}</div>
    <div class="panel grow"><h3>월별 정산 기록</h3>${led ? `<table class="tbl"><tr><th>월</th><th>수입</th><th>지출</th><th>순</th><th>잔고</th></tr>${led}</table>` : '<div class="small muted">아직 정산 기록이 없습니다. 매달 25일에 정산됩니다.</div>'}</div></div>`;
}

function summaryPanel(st) {
  const m = SHOP.monthSummary(st), next = SHOP.nextSettleDate(st);
  const row = (l, v, cls = '') => `<div class="kv-row"><span>${l}</span><b class="${cls}">${v}</b></div>`;
  return `<div class="shop-sum">
    <div class="panel grow"><h3>💰 보유 자금 ${$m(st.user.money)}</h3><div class="small muted">다음 정산 ${fmtDate(next)} · 월급 ${$m(m.pay)}</div></div>
    <div class="panel grow"><h3>이번 달 수입</h3>${row('월급', $m(m.pay))}${m.ads ? row('광고', $m(m.ads)) : ''}${m.stream ? row('방송(누적)', $m(m.stream)) : ''}${m.prize ? row('상금·보너스', $m(m.prize)) : ''}</div>
    <div class="panel grow"><h3>이번 달 지출</h3>${row('주거', $m(m.rent))}${row('스태프', $m(m.staff))}${m.once ? row('구매(누적)', $m(m.once)) : ''}${row('고정 지출 / 월급', pct(m.afford), m.afford > 0.6 ? 'neg' : 'pos')}</div></div>`;
}

function shopPage(root, params = {}) {
  const st = App.state;
  const tab = params.tab || 'housing';
  const tabs = [['housing', '🏠 주거'], ['staff', '👥 스태프'], ['equip', '🖥 장비'], ['event', '🎉 이벤트'], ['etc', '🎁 기타']];
  const body = { housing: housingTab, staff: staffTab, equip: equipTab, event: eventTab, etc: etcTab }[tab](st);
  const c = shell(root, 'shop', `<div class="tabs">${tabs.map(([k, l]) => `<button class="btn sm ${tab === k ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>${summaryPanel(st)}<div id="shop-body">${body}</div>`);
  const again = () => go('shop', { tab });
  const done = r => { if (!r.ok) { toast(r.reason); return false; } toast(r.msg); save(); again(); return true; };
  c.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => go('shop', { tab: b.dataset.tab })));
  c.querySelectorAll('[data-house]').forEach(b => b.addEventListener('click', () => done(SHOP.setHousing(st, b.dataset.house))));
  c.querySelectorAll('[data-staff]').forEach(b => b.addEventListener('click', () => { const [k, g] = b.dataset.staff.split(':'); done(SHOP.setStaff(st, k, Number(g))); }));
  c.querySelectorAll('[data-equip]').forEach(b => b.addEventListener('click', () => done(SHOP.buyEquip(st, b.dataset.equip))));
  c.querySelectorAll('[data-event]').forEach(b => b.addEventListener('click', () => done(SHOP.buyEvent(st, b.dataset.event))));
  c.querySelectorAll('[data-camp]').forEach(b => b.addEventListener('click', () => done(SHOP.buyCamp(st))));
  c.querySelectorAll('[data-lux]').forEach(b => b.addEventListener('click', () => {
    const r = SHOP.buyLuxury(st, b.dataset.lux);
    if (r.ok && r.post) { try { generateLuxuryPost(st, App.rng); r.msg += ' · 커뮤니티에 글이 올라왔습니다'; } catch (e) { console.error(e); } }
    done(r);
  }));
  c.querySelectorAll('[data-donate]').forEach(b => b.addEventListener('click', () => {
    const r = SHOP.donate(st, b.dataset.donate);
    if (r.ok) { MG.trustAdd(st, r.trust, '기부'); if (r.favor) communityReact(st, 'humble'); }
    done(r);
  }));
}
