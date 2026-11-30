// 챔피언 스킬 아이콘 데이터 (Data Dragon 챔피언 상세 JSON의 spells·passive 이미지 파일 이름)
//   https://ddragon.leagueoflegends.com/cdn/<버전>/data/ko_KR/champion/<챔피언id>.json
//   스킬 이미지: /cdn/<버전>/img/spell/<파일>, 패시브: /cdn/<버전>/img/passive/<파일>
// 버전별로 한 덩어리를 localStorage 에 캐시한다. 실패하면 아이콘 대신 키 글자(Q·W·E·R·P)를 쓴다.
import { CONFIG } from '../config.js';

const KEY = CONFIG.storagePrefix + '.skills';
export const SLOTS = ['P', 'Q', 'W', 'E', 'R'];
let store = null;
function load() {
  if (store) return store;
  try { store = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { store = null; }
  if (!store || !store.data) store = { ver: null, data: {} };
  return store;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* 용량 초과 무시 */ } }
export function skillRec(champ) { return load().data[champ] || null; }
export const skillsVersion = () => load().ver;
// 슬롯 → { kind: 'spell' | 'passive', file, name }
export function skillImg(champ, slot) {
  const r = skillRec(champ);
  if (!r) return null;
  if (slot === 'P') return r.p ? { kind: 'passive', file: r.p.f, name: r.p.n } : null;
  const i = SLOTS.indexOf(slot) - 1, s = r.s && r.s[i];
  return s ? { kind: 'spell', file: s.f, name: s.n } : null;
}
export const skillName = (champ, slot) => (skillImg(champ, slot) || {}).name || '';
// 챔피언 목록의 스킬 정보를 미리 받는다 (이미 있으면 건너뜀)
export async function loadSkills(cdn, ver, ids) {
  const st = load();
  if (st.ver !== ver) { st.ver = ver; st.data = {}; }
  const need = ids.filter(id => id && !st.data[id]);
  await Promise.all(need.map(async id => {
    try {
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = setTimeout(() => ctl && ctl.abort(), 6000);
      const r = await fetch(`${cdn}/cdn/${ver}/data/ko_KR/champion/${id}.json`, ctl ? { signal: ctl.signal } : {});
      clearTimeout(timer);
      if (!r.ok) throw new Error(r.status);
      const j = await r.json(), c = j.data && (j.data[id] || Object.values(j.data)[0]);
      if (!c) return;
      st.data[id] = { p: c.passive && c.passive.image ? { f: c.passive.image.full, n: c.passive.name } : null, s: (c.spells || []).slice(0, 4).map(s => ({ f: s.image.full, n: s.name })) };
    } catch { /* 실패하면 키 글자로 대체 */ }
  }));
  if (need.length) save();
}
