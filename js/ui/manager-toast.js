// 매니저 한 줄 토스트: 화면을 막지 않고 구석에 얼굴 아이콘과 함께 3초 떴다 사라진다. 탭하면 매니저 탭의 메시지로 이동.
import { App, go } from './app.js';
import { CONFIG } from '../config.js';
import { esc } from '../core/util.js';
import * as MG from '../engine/manager.js';
import { faceSrc } from './manager-sprite.js';

let el = null, timer = null;
export function hideToast() { clearTimeout(timer); if (el) { el.remove(); el = null; } }
export function showToast(msg) {
  if (!msg) return;
  let root = document.getElementById('mgr-toast-root');
  if (!root) { const host = document.getElementById('stage') || document.body; root = document.createElement('div'); root.id = 'mgr-toast-root'; host.appendChild(root); }
  hideToast();
  const line = msg.lines[0] || { f: 'neutral', t: '' };
  el = document.createElement('div');
  el.className = 'mgr-toast';
  el.innerHTML = `<img src="${faceSrc(line.f)}" alt="매니저"><span>${esc(line.t)}</span>`;
  el.addEventListener('click', () => { hideToast(); go('manager', { msg: msg.id }); });
  root.appendChild(el);
  timer = setTimeout(hideToast, CONFIG.manager.toast.ms);
}
// 옆 메뉴 "매니저" 항목의 안 읽은 숫자 배지
export function refreshBadge() {
  const st = App.state;
  if (!st || !st.user || !st.user.manager) return;
  const n = MG.unreadCount(st);
  for (const item of document.querySelectorAll('.nav-item[data-nav=manager]')) {
    let b = item.querySelector('.badge');
    if (!n) { if (b) b.remove(); continue; }
    if (!b) { b = document.createElement('span'); b.className = 'badge'; item.appendChild(b); }
    b.textContent = n;
  }
}
