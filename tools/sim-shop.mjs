// 상점 가격 점검: 2군 신인 / 1군 주전 / 슈퍼스타 연봉에서 한 달 수입 대비 감당할 수 있는 지출 수준
//   node tools/sim-shop.mjs              (또는 node tools/sim-career.mjs --shop)
// 새 월드의 실제 LCK 연봉 분포에서 대표 연봉을 뽑고, 묶음(숙소만 / 가벼움 / 표준 / 풍족 / 최고)별 월 고정 지출과 감당 여부를 출력한다.
// 목표:
//   - 2군 신인: 숙소 + 일반 스태프 1~2명까지만 (월세 단계는 잠김) — "아무것도 못 삼"이 아니어야 함
//   - 1군 주전(중앙값): 오피스텔 + 숙련 스태프 여러 명까지 가능, 펜트하우스 + 최고급 4명은 불가
//   - 슈퍼스타(상위 10%): 최고 묶음까지 가능하지만 월급의 25% 이상을 쓴다 — "돈이 남아돌아 의미 없음"이 아니어야 함
//   - 장비 풀세트(최고 단계)는 신인은 1년 넘게, 슈퍼스타는 한 달 안팎
import { newWorld } from '../js/engine/state.js';
import { createUserPlayer, signUserToTeam } from '../js/engine/state.js';
import * as SHOP from '../js/engine/shop.js';
import { CONFIG } from '../js/config.js';
import { ovr } from '../js/stats.js';
import { POS } from '../js/core/util.js';

const { state, rng } = newWorld('shop-sim');
createUserPlayer(state, rng, { nick: 'U', pos: 'MID', age: 20, style: '캐리형', mains: [] });
signUserToTeam(state, rng, 'DRX', 'academy', { salary: 4.5e7, endSeason: state.year + 3, buyout: 1e8, starter: false });
const main = [], acad = [];
for (const p of Object.values(state.players)) if (p.contract && p.region === 'LCK' && !p.isUser) (p.squad === 'main' ? main : acad).push(p.contract.salary);
const q = (a, f) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * f))];
const PROFILES = [
  ['2군 신인', 4.5e7, 5, '2군 하위~중간 연봉'],
  ['2군 에이스', q(acad, 0.9), 12, '2군 상위 10%'],
  ['1군 주전', q(main, 0.5), 25, '1군 중앙값'],
  ['1군 에이스', q(main, 0.75), 40, '1군 상위 25%'],
  ['슈퍼스타', q(main, 0.92), 60, '1군 상위 8%'],
];
const BUNDLES = [
  ['숙소만', { housing: 'dorm', staff: {} }],
  ['일반 스태프 2명', { housing: 'dorm', staff: { trainer: 0, dietitian: 0 } }],
  ['가벼움', { housing: 'studio', staff: { trainer: 0, dietitian: 0 } }],
  ['표준', { housing: 'officetel', staff: { trainer: 1, psych: 1, dietitian: 1 } }],
  ['풍족', { housing: 'officetel', staff: { trainer: 1, psych: 1, analyst: 1, dietitian: 1 } }],
  ['최고', { housing: 'penthouse', staff: { trainer: 2, psych: 2, analyst: 2, dietitian: 2 } }],
];
const won = SHOP.fmtMoney;
const me = state.players[state.user.pid];
const bad = [];
console.log('상점 가격 점검 — 월 수입 = 월급 + 광고(인기도 기준) + 방송 주 1회 / 월 고정 지출 = 월세 + 스태프(4주)');
console.log(`장비 풀세트(최고 단계) ${won(Object.values(CONFIG.shop.equip).reduce((a, d) => a + d.price.reduce((x, y) => x + y, 0), 0))} · 3단계까지 ${won(Object.values(CONFIG.shop.equip).reduce((a, d) => a + d.price[1] + d.price[2], 0))} · 캠프 ${won(CONFIG.shop.camp.price)} · 장비 최대 보너스 +${SHOP.equipMax().toFixed(2)}`);
const rows = [];
for (const [label, sal, pop, note] of PROFILES) {
  me.contract = { salary: sal, endSeason: state.year + 2, buyout: 0, starter: sal > 6e7 };
  state.user.popularity = pop;
  state.user.shop = null;
  const A = CONFIG.shop.ads;
  const adsMonthly = pop >= A.minPop ? Math.round(A.monthly * Math.pow(pop / A.popRef, A.popExp)) * Math.min(1, A.maxBy.reduce((c, [p, n]) => (pop >= p ? n : c), 0)) : 0;
  const stream = Math.round(((CONFIG.daily.streamMoney[0] + CONFIG.daily.streamMoney[1]) / 2) * (1 + pop / 40)) * 4;
  const pay = SHOP.monthlyPay(state), income = pay + adsMonthly + stream;
  console.log(`\n■ ${label} (${note}) 연봉 ${won(sal)} · 월급 ${won(pay)} + 광고 ${won(adsMonthly)} + 방송 ${won(stream)} = 월 수입 ${won(income)}`);
  const out = [];
  for (const [bl, b] of BUNDLES) {
    const f = SHOP.fixedMonthly(state, b);
    const unlocked = sal >= CONFIG.shop.housing[b.housing].unlock;
    const fits = f.total <= pay * CONFIG.shop.maxFixedShare;
    out.push({ bl, total: f.total, share: f.total / income, payShare: f.total / pay, unlocked, ok: unlocked && fits });
    console.log(`  ${bl.padEnd(10)} 월 ${won(f.total).padStart(10)}  월 수입의 ${String(Math.round(f.total / income * 100)).padStart(3)}% · 월급의 ${String(Math.round(f.total / pay * 100)).padStart(3)}%  ${!unlocked ? '🔒 주거 잠김' : fits ? '✓ 계약 가능' : '✗ 월급 초과(계약 불가)'}`);
  }
  const eq4 = Object.values(CONFIG.shop.equip).reduce((a, d) => a + d.price.reduce((x, y) => x + y, 0), 0);
  console.log(`  장비 풀세트 = 월 수입 ${(eq4 / income).toFixed(1)}개월치`);
  rows.push({ label, income, out, eqMonths: eq4 / income });
}
const R = Object.fromEntries(rows.map(r => [r.label, r]));
const B = (r, n) => r.out.find(o => o.bl === n);
const chk = (c, m) => { if (!c) bad.push(m); };
chk(B(R['2군 신인'], '숙소만').ok && B(R['2군 신인'], '일반 스태프 2명').ok, '2군 신인이 숙소 + 일반 스태프 2명도 못 감당함 ("아무것도 못 삼")');
chk(!B(R['2군 신인'], '가벼움').ok, '2군 신인이 원룸까지 열림 (숙소만 가능해야 함)');
chk(!B(R['2군 신인'], '표준').ok, '2군 신인이 표준 묶음을 감당함');
chk(B(R['1군 주전'], '가벼움').ok && B(R['1군 주전'], '표준').ok, '1군 주전이 표준 묶음을 못 감당함');
chk(!B(R['1군 주전'], '최고').ok, '1군 주전이 최고 묶음(펜트하우스+최고급 4명)을 감당함 — 너무 쌈');
chk(B(R['슈퍼스타'], '최고').ok, '슈퍼스타가 최고 묶음을 못 감당함');
chk(B(R['슈퍼스타'], '최고').share >= 0.25, `슈퍼스타의 최고 묶음이 월 수입의 ${Math.round(B(R['슈퍼스타'], '최고').share * 100)}% (25% 이상이어야 "돈이 남아돌아 의미 없음"이 아님)`);
chk(R['2군 신인'].eqMonths >= 12, `신인의 장비 풀세트가 월 수입 ${R['2군 신인'].eqMonths.toFixed(1)}개월치 (12개월 이상이어야 함)`);
chk(R['슈퍼스타'].eqMonths <= 2, `슈퍼스타의 장비 풀세트가 월 수입 ${R['슈퍼스타'].eqMonths.toFixed(1)}개월치 (2개월 이내여야 함)`);
// 1년 시뮬: 표준 묶음을 유지해도 잔고가 계속 늘어나는지 (1군 주전)
{
  me.contract = { salary: q(main, 0.5), endSeason: state.year + 2, buyout: 0, starter: true };
  state.user.popularity = 25; state.user.shop = null; state.user.money = 1e7;
  SHOP.setHousing(state, 'officetel'); for (const k of ['trainer', 'psych', 'dietitian']) SHOP.setStaff(state, k, 1);
  const hk = SHOP.housingKey(state);
  let d = '2026-01-25';
  for (let m = 0; m < 12; m++) { state.date = d; SHOP.settleMonth(state, rng); d = `2026-${String((m + 2) % 12 || 12).padStart(2, '0')}-25`; }
  console.log(`\n1군 주전 + 표준 묶음(${SHOP.housingOf(state).name}) 12개월: 잔고 ${won(1e7)} → ${won(state.user.money)} (해지 ${state.user.shop.short ? '있음' : '없음'})`);
  chk(state.user.money > 1e7 && hk === 'officetel', '1군 주전이 표준 묶음을 유지하면 잔고가 줄거나 자동 해지됨');
}
// 신인이 일반 스태프 2명을 12개월 유지: 방송 없이도 잔고가 마이너스가 되지 않는지
{
  me.contract = { salary: 4.5e7, endSeason: state.year + 2, buyout: 0, starter: false };
  state.user.popularity = 5; state.user.shop = null; state.user.money = 5e6;
  for (const k of ['trainer', 'dietitian']) SHOP.setStaff(state, k, 0);
  let d = '2026-01-25';
  for (let m = 0; m < 12; m++) { state.date = d; SHOP.settleMonth(state, rng); d = `2026-${String((m + 2) % 12 || 12).padStart(2, '0')}-25`; }
  console.log(`2군 신인 + 일반 스태프 2명 12개월(월급만): 잔고 ${won(5e6)} → ${won(state.user.money)}`);
  chk(state.user.money > 5e6, '2군 신인이 일반 스태프 2명을 월급만으로 유지하면 잔고가 줄어듦');
}
// 마이너스 → 자동 해지
{
  me.contract = { salary: 4.5e7, endSeason: state.year + 2, buyout: 0, starter: false };
  state.user.shop = null; state.user.money = 0;
  SHOP.shopOf(state).housing = 'penthouse'; for (const k of ['trainer', 'psych', 'analyst', 'dietitian']) SHOP.shopOf(state).staff[k] = 2;
  state.date = '2026-02-25';
  const r = SHOP.settleMonth(state, rng);
  console.log(`잔고 부족 시험: 월세·급여 정산 뒤 잔고 ${won(r.rec.money)} · 자동 해지 ${r.cancelled.join(', ') || '(없음)'} · 정산 뒤 고정 지출 ${won(SHOP.fixedMonthly(state).total)}`);
  chk(r.cancelled.length > 0 && SHOP.fixedMonthly(state).total <= SHOP.monthlyPay(state) * CONFIG.shop.maxFixedShare, '잔고가 마이너스인데 고정 지출이 월급 이하로 해지되지 않음');
}
if (bad.length) { console.log(`\n위반 ${bad.length}건`); bad.forEach(b => console.log(' - ' + b)); process.exit(1); }
console.log('\n위반 0건 · 결과: 통과 ✓');
