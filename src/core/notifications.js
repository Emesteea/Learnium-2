// Personal notifications for the signed-in account, and the panel shared with the admin bell.
import './notifications.css';
import { escapeHtml } from './utils.js';
import { showToast } from './dom.js';

const esc = (value = '') => escapeHtml(value ?? '');
const enc = encodeURIComponent;
const service = () => import('./community/api.js');

export const BELL = '<svg class="notification-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4"/></svg>';
export const countLabel = (n) => (n > 99 ? '99+' : String(n));

export function ago(value) {
  const time = Date.parse(value || '');
  if (Number.isNaN(time)) return '';
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  if (minutes < 10080) { const days = Math.floor(minutes / 1440); return `${days} ${days === 1 ? 'day' : 'days'} ago`; }
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(time);
}

let open = null;

export function closeNotificationPanel({ focus = false } = {}) {
  if (!open) return;
  const { panel, control, cleanup } = open;
  open = null;
  cleanup();
  panel.remove();
  control.setAttribute('aria-expanded', 'false');
  if (focus && control.isConnected) control.focus({ preventScroll: true });
}

// Opens a floating panel beside or below its control. Returns null when the click closes it.
export function toggleNotificationPanel(control, title, { beside = false } = {}) {
  const same = open?.control === control;
  closeNotificationPanel();
  if (same) return null;
  const panel = document.createElement('section');
  panel.className = 'notification-panel';
  panel.id = 'notification-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', title);
  panel.tabIndex = -1;
  panel.innerHTML = `<header class="notification-head"><h2>${esc(title)}</h2><div data-notification-tools></div>
    <button type="button" class="notification-close" aria-label="Close">×</button></header>
    <div class="notification-body" data-notification-body><p class="notification-empty" role="status">Loading…</p></div>`;
  (document.querySelector('#app-shell') || document.body).append(panel);
  control.setAttribute('aria-expanded', 'true');

  const place = () => {
    if (!control.isConnected || !control.getClientRects().length) return closeNotificationPanel();
    const rect = control.getBoundingClientRect();
    const width = panel.offsetWidth;
    const clamp = (x) => Math.max(8, Math.min(x, innerWidth - width - 8));
    if (beside && innerWidth > 600) {
      panel.style.left = `${clamp(rect.right + 12)}px`;
      panel.style.top = 'auto';
      panel.style.bottom = `${Math.max(8, Math.min(innerHeight - rect.bottom, innerHeight - 420))}px`;
      panel.style.maxHeight = `${Math.min(600, innerHeight - parseFloat(panel.style.bottom) - 8)}px`;
    } else {
      const top = Math.max(8, Math.min(rect.bottom + 8, innerHeight - 320));
      panel.style.left = `${clamp(rect.right - width)}px`;
      panel.style.top = `${top}px`;
      panel.style.bottom = 'auto';
      panel.style.maxHeight = `${Math.min(600, innerHeight - top - 8)}px`;
    }
  };
  const outside = (event) => {
    const path = event.composedPath();
    if (!path.includes(panel) && !path.includes(control)) closeNotificationPanel();
  };
  const key = (event) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    closeNotificationPanel({ focus: true });
  };
  const leave = () => closeNotificationPanel();
  const watcher = new MutationObserver(() => { if (!control.isConnected) closeNotificationPanel(); });
  const app = document.querySelector('#app');
  if (app?.contains(control)) watcher.observe(app, { childList: true, subtree: true });
  document.addEventListener('click', outside);
  window.addEventListener('keydown', key, true);
  window.addEventListener('resize', place);
  window.addEventListener('hashchange', leave);
  panel.querySelector('.notification-close').onclick = () => closeNotificationPanel({ focus: true });
  open = {
    panel, control,
    cleanup: () => {
      watcher.disconnect();
      document.removeEventListener('click', outside);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('hashchange', leave);
    },
  };
  place();
  panel.focus({ preventScroll: true });
  return { panel, tools: panel.querySelector('[data-notification-tools]'), body: panel.querySelector('[data-notification-body]') };
}

export function panelError(body, error, retry) {
  body.innerHTML = `<div class="notification-empty" role="alert"><p>${esc(error?.message || 'Notifications could not be loaded.')}</p>
    <button type="button" class="button button-secondary button-small">Try again</button></div>`;
  body.querySelector('button').onclick = retry;
}

const ROLES = { administrator: 'Administrator', developer: 'Developer', moderator: 'Moderator', user: 'User' };

export function describeNotification(n) {
  const title = `“${n.title}”`;
  const who = n.actor || 'Someone';
  const page = `#/community/challenge/${enc(n.targetId)}`;
  const reason = n.detail ? `${['rejected', 'update-rejected', 'hidden'].includes(n.kind) ? 'Reason' : 'Note'}: ${n.detail}` : '';
  const decision = (text) => ({ icon: ['rejected', 'update-rejected', 'hidden'].includes(n.kind) ? '!' : '✓', text, body: reason, href: page });
  switch (n.kind) {
    case 'comment': return { icon: '✎', text: `${who} commented on ${title}`, body: n.body, href: `${page}/comments` };
    case 'reply': return { icon: '↩', text: `${who} replied to your comment on ${title}`, body: n.body, href: `${page}/comments` };
    case 'like': return { icon: '♥', text: `${n.count === 1 ? '1 person' : `${n.count} people`} liked ${title}`, href: page };
    case 'answer': return { icon: '↩', text: `The Learnium team answered your question on ${title}`, body: n.body, href: `#/announcements/view/${enc(n.targetId)}` };
    case 'approved': return decision(`Your challenge ${title} was approved`);
    case 'update-approved': return decision(`Your update to ${title} was approved`);
    case 'rejected': return decision(`Your challenge ${title} was not approved`);
    case 'update-rejected': return decision(`Your update to ${title} was not approved`);
    case 'hidden': return decision(`Your challenge ${title} was hidden`);
    case 'restored': return decision(`Your challenge ${title} was restored`);
    case 'featured': return { ...decision(`Your challenge ${title} is now featured`), icon: '★' };
    case 'suspended': return { icon: '!', text: 'Your Community access was suspended', body: 'Your personal challenges still work.', href: '#/community' };
    case 'unsuspended': return { icon: '✓', text: 'Your Community access was restored', href: '#/community' };
    case 'role': return n.detail === 'user'
      ? { icon: '◆', text: 'Your Learnium team role was removed', href: '#/community' }
      : { icon: '◆', text: `You are now ${n.detail === 'administrator' ? 'an' : 'a'} ${ROLES[n.detail] || n.detail} on the Learnium team`, href: '#/admin' };
    case 'feedback': return { icon: '✉', text: `The Learnium team replied to your feedback (${n.title})`, body: n.body, feedback: true };
    default: return { icon: '•', text: 'New notification', href: '#/community' };
  }
}

let services = null;
let bell = null;
let shownFor = null;

function paint() {
  if (!bell) return;
  const state = services.notificationState();
  if (shownFor && shownFor !== state?.accountId) closeNotificationPanel();
  shownFor = state?.accountId || null;
  bell.hidden = !state;
  if (!state) return;
  const unread = Number(state.counts.unread) || 0;
  const count = bell.querySelector('.notification-count');
  count.hidden = !unread;
  count.textContent = countLabel(unread);
  const label = unread ? `Notifications, ${unread} unread` : 'Notifications';
  bell.setAttribute('aria-label', label);
  bell.title = label;
}

export async function togglePersonalNotifications(control) {
  const state = services?.notificationState();
  if (!state) return;
  const view = toggleNotificationPanel(control, 'Notifications', { beside: innerWidth > 980 });
  if (!view) return;
  const { accountId } = state;
  const { panel, tools, body } = view;
  const alive = () => panel.isConnected && services.notificationState()?.accountId === accountId;
  let items = [];
  let page = 1;
  let hasMore = false;
  let unread = 0;
  const { api, post } = await service();

  const markRead = async (request, touched) => {
    try {
      const result = await post('/notifications/read', request);
      services.updateNotificationCounts(accountId, { unread: result.unread });
      if (touched.some((n) => n.kind === 'feedback')) void services.refreshAccountServices();
      return result.unread;
    } catch (error) {
      showToast(error.message, 'error');
      return null;
    }
  };

  function draw() {
    tools.innerHTML = unread ? '<button type="button" class="text-button" data-read-all>Mark all as read</button>' : '';
    const scroll = body.scrollTop;
    body.innerHTML = items.length ? `<ul class="notification-list">${items.map((n, i) => {
      const d = describeNotification(n);
      const tag = d.href ? 'a' : 'button';
      return `<li><${tag} class="notification-item ${n.read ? '' : 'is-unread'}" data-notification="${i}" data-kind="${esc(n.kind)}" ${d.href ? `href="${esc(d.href)}"` : 'type="button"'}>
        <span class="notification-mark" aria-hidden="true">${d.icon}</span>
        <span class="notification-text"><span class="notification-title">${n.read ? '' : '<span class="notification-sr">Unread: </span>'}${esc(d.text)}</span>
        ${d.body ? `<span class="notification-detail">${esc(d.body)}</span>` : ''}<span class="notification-time">${esc(ago(n.createdAt))}</span></span></${tag}></li>`;
    }).join('')}</ul>${hasMore ? '<div class="notification-more"><button type="button" class="button button-secondary button-small" data-more>Show more</button></div>' : ''}`
      : '<p class="notification-empty">No notifications yet. Comments, likes, replies, and news about your account will appear here.</p>';
    body.scrollTop = scroll;
    tools.querySelector('[data-read-all]')?.addEventListener('click', async (event) => {
      event.currentTarget.disabled = true;
      const result = await markRead({ all: true }, items);
      if (!alive()) return;
      if (result !== null) { unread = result; items.forEach((n) => { n.read = true; }); }
      draw();
      panel.focus({ preventScroll: true });
    });
    body.querySelector('[data-more]')?.addEventListener('click', (event) => { event.currentTarget.disabled = true; void load(page + 1); });
    body.querySelectorAll('[data-notification]').forEach((node) => {
      node.onclick = async (event) => {
        const n = items[Number(node.dataset.notification)];
        const d = describeNotification(n);
        const reading = n.read ? null : markRead({ id: n.id }, [n]);
        if (event.ctrlKey || event.metaKey) return;
        closeNotificationPanel();
        if (d.feedback) {
          await reading;
          try { (await import('./community/feedback.js')).openFeedback({ showHistory: true }).catch((e) => showToast(e.message, 'error')); }
          catch (error) { showToast(error.message, 'error'); }
        } else if (location.hash === d.href) {
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        }
      };
    });
  }

  async function load(next = 1) {
    try {
      const data = await api(`/notifications?page=${next}`);
      services.updateNotificationCounts(accountId, { unread: data.unread });
      if (!alive()) return;
      items = next === 1 ? data.items : [...items, ...data.items.filter((n) => !items.some((m) => m.id === n.id))];
      ({ page, hasMore, unread } = data);
      draw();
    } catch (error) {
      if (alive()) panelError(body, error, () => load(1));
    }
  }
  await load();
}

export function startNotifications(options) {
  if (bell) return;
  services = options;
  const anchor = document.querySelector('.topbar-actions .profile-switcher') || document.querySelector('#settings-button');
  if (!anchor) return;
  bell = document.createElement('button');
  bell.type = 'button';
  bell.id = 'notifications-button';
  bell.className = 'button button-quiet notifications-button';
  bell.hidden = true;
  bell.setAttribute('aria-expanded', 'false');
  bell.setAttribute('aria-haspopup', 'dialog');
  bell.innerHTML = `${BELL}<span class="notifications-label">Notifications</span><span class="notification-count" aria-hidden="true" hidden></span>`;
  bell.onclick = () => { void togglePersonalNotifications(bell); };
  anchor.before(bell);
  window.addEventListener('learnium-services-changed', paint);
  paint();
}
