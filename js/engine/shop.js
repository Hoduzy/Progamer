// 상점(돈 쓸 곳): 주거·개인 스태프(매달 고정 지출), 장비·캠프·이벤트·사치품·기부(일회성), 광고·상금(수입), 월 정산
// 수치는 모두 CONFIG.shop. 다른 엔진 모듈(manager·community)을 가져오지 않는다 — 신뢰도·커뮤니티 반응은 화면 쪽이 hooks 로 이어 준다.
import { CONFIG } from '../config.js';
import { clamp, dateAdd, dateDiff } from '../core/util.js';

const SH = () => CONFIG.shop;
export const GRADE = () => SH().gradeNames;

export function newShop() {
  return {
    housing: 'dorm',
    staff: {},                    // { trainer: 0|1|2, ... }
    equip: Object.fromEntries(Object.keys(CONFIG.shop.equip).map(k => [k, { tier: 0, since: null }])),
    ads: [],                      // { brand, monthly, until }
    month: { since: null, income: {}, expense: {} },
    ledger: [],                   // 최근 정산 기록 (최신이 앞)
    cool: {},                     // 이벤트·기부 마지막 날짜
    campUntil: null,
    luxury: [],                   // 사치품 산 날짜
    introSeen: false,             // 첫 달 지출 안내(매니저)를 봤는지
    short: null,                  // 잔고 부족으로 해지된 항목 { date, cancelled[] } — 매니저가 알려 주면 지운다
    spent: 0,                     // 통산 사용 금액
  };
}
export const needsShopMigration = state => !!state && !!state.user && !state.user.shop;
// 옛 세이브: 지금까지 쌓인 돈은 그대로, 기본값(숙소·스태프 없음·장비 기본)으로 시작한다 (필드만 더한다)
export function migrateShop(state) {
  if (!needsShopMigration(state)) return false;
  state.user.shop = newShop();
  return true;
}
export function shopOf(state) {
  const u = state.user;
  if (!u.shop) u.shop = newShop();
  const s = u.shop;
  for (const k of Object.keys(CONFIG.shop.equip)) if (!s.equip[k]) s.equip[k] = { tier: 0, since: null };
  return s;
}

// ---------- 돈 흐름 ----------
export function earn(state, kind, amt) {
  const s = shopOf(state); amt = Math.round(amt);
  state.user.money += amt;
  s.month.income[kind] = (s.month.income[kind] || 0) + amt;
  return amt;
}
export function spend(state, kind, amt) {
  const s = shopOf(state); amt = Math.round(amt);
  state.user.money -= amt; s.spent += amt;
  s.month.expense[kind] = (s.month.expense[kind] || 0) + amt;
  return amt;
}
const contractOf = state => { const p = state.players[state.user.pid]; return p && p.contract ? p.contract : null; };
export const annualSalary = state => { const c = contractOf(state); return c ? c.salary : 0; };
export const monthlyPay = state => Math.round(annualSalary(state) / 12 / 10000) * 10000;
export const adIncome = state => shopOf(state).ads.reduce((a, x) => a + x.monthly, 0);

// ---------- 고정 지출 ----------
export const housingKey = state => (SH().housing[shopOf(state).housing] ? shopOf(state).housing : 'dorm');
export const housingOf = state => SH().housing[housingKey(state)];
export const staffGrade = (state, key) => { const g = shopOf(state).staff[key]; return g === undefined || g === null ? -1 : g; };
export const staffMonthly = (key, grade) => SH().staff[key].week[grade] * SH().weeksPerMonth;
// over: { housing: 키, staff: { 키: 등급|-1 } } 로 바꿨을 때의 월 고정 지출
export function fixedMonthly(state, over = {}) {
  const s = shopOf(state), parts = [];
  const hk = over.housing || housingKey(state);
  if (SH().housing[hk].rent) parts.push({ key: 'rent', label: `${SH().housing[hk].name} 월세`, amt: SH().housing[hk].rent });
  for (const k of Object.keys(SH().staff)) {
    const g = over.staff && k in over.staff ? over.staff[k] : staffGrade(state, k);
    if (g >= 0) parts.push({ key: 'staff:' + k, label: `${SH().staff[k].name}(${GRADE()[g]})`, amt: staffMonthly(k, g) });
  }
  return { parts, total: parts.reduce((a, p) => a + p.amt, 0), rent: SH().housing[hk].rent };
}
const maxFixed = state => Math.round(monthlyPay(state) * SH().maxFixedShare);

// ---------- 효과 (daily·match 가 읽는다) ----------
export const restBonus = state => housingOf(state).rest;
export const popDaily = state => housingOf(state).popDaily;
const stf = (state, key, field) => { const g = staffGrade(state, key); return g < 0 ? 0 : SH().staff[key][field][g]; };
export const fatigueCut = state => stf(state, 'trainer', 'fatigueCut');
export const injuryMult = state => { const g = staffGrade(state, 'trainer'); return g < 0 ? 1 : SH().staff.trainer.injuryMult[g]; };
export const mentalLossCut = state => stf(state, 'psych', 'mentalLossCut');
export const mentalRegen = state => housingOf(state).mentalRegen + stf(state, 'psych', 'regen');
export const formRegen = state => stf(state, 'psych', 'formRegen');
export const replayBonus = state => stf(state, 'analyst', 'replayBonus');
export const hasAnalyst = state => staffGrade(state, 'analyst') >= 0;
export const condFloor = state => { const g = staffGrade(state, 'dietitian'); return g < 0 ? 0 : SH().staff.dietitian.condFloor[g]; };
export function campActive(state) { const s = shopOf(state); return !!s.campUntil && state.date <= s.campUntil; }
export const campMult = state => (campActive(state) ? SH().camp.gainMult : 1);
// 장비: 낡을수록 보너스가 줄어든다
export function equipWear(state, key) {
  const it = shopOf(state).equip[key];
  if (!it || it.tier <= 0 || !it.since) return 1;
  const life = SH().equipLife[it.tier], age = dateDiff(it.since, state.date);
  if (age <= life) return 1;
  return clamp(1 - (age - life) / life * (1 - SH().equipWornFloor), SH().equipWornFloor, 1);
}
export const wearLabel = w => (w >= 0.999 ? '새것' : w >= 0.65 ? '쓸 만함' : '낡음');
export function equipBonus(state) {
  let b = 0;
  for (const [k, def] of Object.entries(SH().equip)) { const it = shopOf(state).equip[k]; b += def.perf * (it ? it.tier : 0) * equipWear(state, k); }
  return Math.round(b * 100) / 100;
}
export const equipMax = () => Object.values(SH().equip).reduce((a, d) => a + d.perf * (d.price.length - 1), 0);

// ---------- 구매 ----------
const fail = reason => ({ ok: false, reason });
const won = n => (n >= 1e8 ? `${(n / 1e8).toFixed(n % 1e8 ? 1 : 0)}억 원` : `${Math.round(n / 1e4).toLocaleString()}만 원`);
export const fmtMoney = won;
export function setHousing(state, key) {
  const H = SH().housing[key];
  if (!H) return fail('없는 주거');
  if (housingKey(state) === key) return fail('이미 살고 있습니다');
  if (annualSalary(state) < H.unlock) return fail(`연봉 ${won(H.unlock)} 이상부터 열립니다`);
  const f = fixedMonthly(state, { housing: key });
  if (H.rent > SH().housing[housingKey(state)].rent) {
    if (f.total > maxFixed(state)) return fail('월급에 비해 고정 지출이 너무 큽니다');
    if (state.user.money < H.rent) return fail('보증금(한 달 월세)이 부족합니다');
  }
  shopOf(state).housing = key;
  return { ok: true, msg: `${H.name}(으)로 이사했습니다.` };
}
export function setStaff(state, key, grade) {       // grade -1 = 해지
  const D = SH().staff[key];
  if (!D) return fail('없는 스태프');
  const s = shopOf(state), cur = staffGrade(state, key);
  if (grade === cur) return fail('이미 같은 등급입니다');
  if (grade < 0) { delete s.staff[key]; return { ok: true, msg: `${D.name}와(과) 계약을 해지했습니다.` }; }
  const f = fixedMonthly(state, { staff: { [key]: grade } });
  if (staffMonthly(key, grade) > (cur >= 0 ? staffMonthly(key, cur) : 0)) {
    if (f.total > maxFixed(state)) return fail('월급에 비해 고정 지출이 너무 큽니다');
    if (state.user.money < staffMonthly(key, grade)) return fail('첫 달 급여가 부족합니다');
  }
  s.staff[key] = grade;
  return { ok: true, msg: `${D.name}(${GRADE()[grade]})와(과) 계약했습니다.` };
}
export function equipPrice(state, key) {
  const D = SH().equip[key], it = shopOf(state).equip[key];
  const next = it.tier + 1, worn = equipWear(state, key) < 0.999;
  if (next >= D.price.length && !worn) return null;                                   // 최고 단계 새것
  if (worn || next >= D.price.length) return { tier: it.tier, price: Math.round(D.price[it.tier] * SH().equipRepurchase), replace: true };
  return { tier: next, price: D.price[next], replace: false };
}
export function buyEquip(state, key) {
  const q = equipPrice(state, key);
  if (!q) return fail('이미 최고 단계입니다');
  if (state.user.money < q.price) return fail('자금이 부족합니다');
  spend(state, 'equip', q.price);
  shopOf(state).equip[key] = { tier: q.tier, since: state.date };
  return { ok: true, msg: `${SH().equip[key].name} ${SH().equip[key].tiers[q.tier]}${q.replace ? ' 교체' : ' 구매'} 완료`, price: q.price };
}
const coolOk = (state, kind, days) => { const d = shopOf(state).cool[kind]; return !d || dateDiff(d, state.date) >= days; };
export const coolLeft = (state, kind, days) => { const d = shopOf(state).cool[kind]; return d ? Math.max(0, days - dateDiff(d, state.date)) : 0; };
export function buyCamp(state) {
  const C = SH().camp, s = shopOf(state);
  if (state.season && state.season.phase === 'season') return fail('시즌 오프에만 갈 수 있습니다');
  if (campActive(state)) return fail('이미 캠프 중입니다');
  if (state.user.money < C.price) return fail('자금이 부족합니다');
  spend(state, 'camp', C.price);
  s.campUntil = dateAdd(state.date, C.days - 1);
  return { ok: true, msg: `${C.name} 출발! ${C.days}일 동안 훈련 효과가 ${C.gainMult}배입니다.` };
}
export function buyEvent(state, key) {
  const E = SH().events[key], u = state.user;
  if (u.fans < E.minFans) return fail(`팬 ${E.minFans.toLocaleString()}명 이상부터 열립니다`);
  if (!coolOk(state, 'ev:' + key, E.cooldown)) return fail(`${coolLeft(state, 'ev:' + key, E.cooldown)}일 뒤에 다시 할 수 있습니다`);
  if (u.money < E.price) return fail('자금이 부족합니다');
  spend(state, 'event', E.price);
  const fans = Math.round(E.fans * (1 + u.popularity / 50));
  u.fans += fans; u.popularity = clamp(u.popularity + E.pop, 0, 100);
  shopOf(state).cool['ev:' + key] = state.date;
  return { ok: true, msg: `${E.name} 완료! 팬 +${fans.toLocaleString()} · 인기도 +${E.pop}` };
}
export function buyLuxury(state, key) {
  const L = SH().luxury[key], u = state.user, s = shopOf(state);
  if (u.money < L.price) return fail('자금이 부족합니다');
  spend(state, 'luxury', L.price);
  u.popularity = clamp(u.popularity + L.pop, 0, 100);
  s.luxury.push(state.date);
  s.luxury = s.luxury.filter(d => dateDiff(d, state.date) <= 365).slice(-20);
  const recent = s.luxury.filter(d => dateDiff(d, state.date) <= SH().luxury.postDays).length;
  return { ok: true, msg: `${L.name} 구매! 인기도 +${L.pop}`, post: recent >= SH().luxury.postRecent };
}
export function donate(state, key) {
  const D = SH().donate[key], u = state.user;
  if (!coolOk(state, 'donate', SH().donate.cooldown)) return fail(`${coolLeft(state, 'donate', SH().donate.cooldown)}일 뒤에 다시 할 수 있습니다`);
  if (u.money < D.price) return fail('자금이 부족합니다');
  spend(state, 'donate', D.price);
  u.popularity = clamp(u.popularity + D.pop, 0, 100);
  shopOf(state).cool.donate = state.date;
  return { ok: true, msg: `${D.name} 완료! 인기도 +${D.pop}`, trust: D.trust, favor: D.favor };
}

// ---------- 수입 ----------
// 대회 상금 배분: 팀 순위에 따른 상금 × 선수 몫, 우승하면 보너스
export function prizeShare(state, comp, rank, played) {
  const P = SH().prize, pool = P.team[comp.id];
  if (!pool) return null;
  const amt = Math.round(pool * (P.rank[rank - 1] || P.rank[P.rank.length - 1] * 0.5) * (played ? P.cut.played : P.cut.bench) / 10000) * 10000;
  let bonus = 0;
  if (rank === 1 && played) bonus = Math.round(annualSalary(state) * P.championBonus / 10000) * 10000;
  if (amt) earn(state, 'prize', amt);
  if (bonus) earn(state, 'prize', bonus);
  return { prize: amt, bonus };
}
function adOffers(state, rng, notes) {
  const A = SH().ads, u = state.user, s = shopOf(state);
  s.ads = s.ads.filter(a => a.until >= state.date);
  const cap = A.maxBy.reduce((c, [pop, n]) => (u.popularity >= pop ? n : c), 0);
  if (u.popularity < A.minPop || s.ads.length >= cap || !rng.chance(A.chance)) return;
  const months = rng.int(...A.months);
  const monthly = Math.round(A.monthly * Math.pow(u.popularity / A.popRef, A.popExp) * rng.float(0.85, 1.2) / 10000) * 10000;
  const used = new Set(s.ads.map(a => a.brand));
  const brand = rng.pick(A.brands.filter(b => !used.has(b)).concat(A.brands.length ? [] : A.brands)) || A.brands[0];
  s.ads.push({ brand, monthly, until: dateAdd(state.date, months * 30) });
  notes.push(`광고 제안 수락: ${brand} · 월 ${won(monthly)} (${months}개월)`);
}

// ---------- 월 정산 (매달 25일) ----------
// 월급·광고 수입 → 월세·스태프 급여 차감. 잔고가 마이너스면 가장 비싼 고정 지출부터 자동 해지한다.
export function settleMonth(state, rng) {
  const u = state.user, s = shopOf(state), notes = [], cancelled = [];
  const pay = monthlyPay(state);
  if (pay) earn(state, 'salary', pay);
  adOffers(state, rng, notes);
  const ads = adIncome(state);
  if (ads) earn(state, 'ads', ads);
  const fx = fixedMonthly(state);
  for (const p of fx.parts) spend(state, p.key.startsWith('rent') ? 'rent' : 'staff', p.amt);
  if (u.money < 0) {
    // 월급+광고로 감당할 수 있을 때까지 비싼 것부터 해지
    const income = pay + adIncome(state);
    let guard = 0;
    while (fixedMonthly(state).total > income * SH().maxFixedShare && guard++ < 10) {
      const parts = fixedMonthly(state).parts.slice().sort((a, b) => b.amt - a.amt);
      if (!parts.length) break;
      const top = parts[0];
      if (top.key === 'rent') { s.housing = 'dorm'; cancelled.push(`${top.label}(숙소로 복귀)`); }
      else { delete s.staff[top.key.slice(6)]; cancelled.push(top.label); }
    }
    s.short = { date: state.date, cancelled, money: u.money };
    notes.push(`⚠ 잔고가 마이너스입니다. 고정 지출을 해지했습니다: ${cancelled.join(', ') || '(해지할 항목 없음)'}`);
  }
  const rec = { date: state.date, income: { ...s.month.income }, expense: { ...s.month.expense }, money: u.money };
  rec.net = Object.values(rec.income).reduce((a, b) => a + b, 0) - Object.values(rec.expense).reduce((a, b) => a + b, 0);
  s.ledger.unshift(rec); s.ledger = s.ledger.slice(0, SH().keep);
  s.month = { since: state.date, income: {}, expense: {} };
  return { rec, notes, cancelled };
}

// 이번 달 요약 (허브·상점 화면): 정산 때 들어올 돈·나갈 돈 + 지금까지 쌓인 방송·상금·구매
export function monthSummary(state) {
  const s = shopOf(state), pay = monthlyPay(state), ads = adIncome(state), fx = fixedMonthly(state);
  const inc = s.month.income, exp = s.month.expense;
  const extraIn = (inc.stream || 0) + (inc.prize || 0);
  const once = Object.entries(exp).filter(([k]) => !['rent', 'staff'].includes(k)).reduce((a, [, v]) => a + v, 0);
  const incomeTotal = pay + ads + extraIn, outTotal = fx.total + once;
  return { pay, ads, stream: inc.stream || 0, prize: inc.prize || 0, income: incomeTotal, rent: fx.rent, staff: fx.total - fx.rent, once, expense: outTotal, net: incomeTotal - outTotal, fixed: fx.total, afford: pay ? fx.total / pay : 0 };
}
export function nextSettleDate(state) {
  const d = state.date, day = SH().settleDay;
  const [y, m] = d.split('-');
  let cand = `${y}-${m}-${day}`;
  if (cand <= d) { const nm = Number(m) === 12 ? [Number(y) + 1, '01'] : [y, String(Number(m) + 1).padStart(2, '0')]; cand = `${nm[0]}-${nm[1]}-${day}`; }
  return cand;
}
export const shopIntroNeeded = state => !shopOf(state).introSeen;
export const shopShortNeeded = state => !!shopOf(state).short;
