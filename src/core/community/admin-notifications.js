// The administration bell: work that needs attention, recent activity, and service problems.
import { BELL, ago, countLabel, toggleNotificationPanel, closeNotificationPanel, panelError } from '../notifications.js';
import { notificationState, updateNotificationCounts } from '../app-services.js';
import { adminAnnouncementLink } from '../announcements/content.js';
import { esc, adminLink } from './shared.js';
import { arr, adminApi } from './admin-utils.js';

const GROUPS = [['action', 'Needs action'], ['activity', 'New activity'], ['service', 'Service problems']];
const REASONS = { spam: 'Spam', inappropriate: 'Inappropriate content', copyright: 'Copyright violation', privacy: 'Private information', other: 'Other' };
const reason = (item) => `Reported: ${REASONS[item.body] || item.body}`;

// Each kind: section label, where "View all" leads, and how one item reads and opens.
const KINDS = {
  review: { label: 'Challenges awaiting review', all: { tab: 'listings', status: 'pending' }, href: (i) => adminLink(i.targetId), body: (i) => (i.body ? 'Update awaiting review' : 'New challenge awaiting review') },
  draft: { label: 'Announcements awaiting approval', all: adminAnnouncementLink('pending'), href: (i) => adminAnnouncementLink('view', i.targetId), body: () => 'Draft submitted for approval' },
  returned: { label: 'Returned drafts', all: adminAnnouncementLink(), href: (i) => adminAnnouncementLink('view', i.targetId) },
  report: { label: 'Open reports', all: { tab: 'reports' }, tab: { tab: 'reports' }, body: reason },
  'announcement-report': { label: 'Reported announcement comments', all: adminAnnouncementLink('moderation'), href: () => adminAnnouncementLink('moderation'), body: reason },
  feedback: { label: 'New feedback', all: { tab: 'feedback' }, tab: { tab: 'feedback' } },
  question: { label: 'Unanswered questions', all: { tab: 'activity', category: 'comments', source: 'announcements', kind: 'question' }, href: (i) => adminAnnouncementLink('view', i.targetId) },
  publication: { label: 'New publications', all: { tab: 'activity', category: 'publications' }, href: (i) => adminLink(i.targetId) },
  comment: { label: 'New challenge comments', all: { tab: 'activity', category: 'comments' }, href: (i) => adminLink(i.targetId, true) },
  'announcement-comment': { label: 'New announcement comments', all: { tab: 'activity', category: 'comments', source: 'announcements' }, href: (i) => adminAnnouncementLink('view', i.targetId) },
  addition: { label: 'Challenges added', all: { tab: 'activity', category: 'additions' }, href: (i) => adminLink(i.targetId) },
  file: { label: 'Published files', all: { tab: 'files' }, tab: { tab: 'files' }, body: (i) => (i.body === 'unavailable' ? 'File unavailable' : 'Could not verify the file') },
};

let watcher = null;

export function adminBellHtml(user) {
  if (!user.notifications) return '';
  return `<button type="button" class="button button-secondary button-small admin-bell" data-admin-bell aria-expanded="false" aria-haspopup="dialog" aria-label="Admin notifications">${BELL}<span class="notification-count" aria-hidden="true" hidden></span></button>`;
}

export function bindAdminBell(root, user, openTab) {
  if (watcher) window.removeEventListener('learnium-services-changed', watcher);
  const bell = root.querySelector('[data-admin-bell]');
  if (!bell) return;
  const current = () => {
    const state = notificationState();
    return state?.user.id === user.id ? state : null;
  };
  watcher = () => {
    if (!bell.isConnected) return window.removeEventListener('learnium-services-changed', watcher);
    const total = Number((current()?.counts || user.notifications).adminOpen) || 0;
    const count = bell.querySelector('.notification-count');
    count.hidden = !total;
    count.textContent = countLabel(total);
    const label = total ? `Admin notifications, ${total} ${total === 1 ? 'item needs' : 'items need'} attention` : 'Admin notifications';
    bell.setAttribute('aria-label', label);
    bell.title = label;
  };
  window.addEventListener('learnium-services-changed', watcher);
  watcher();

  bell.onclick = async () => {
    const view = toggleNotificationPanel(bell, 'Admin notifications');
    if (!view) return;
    const { panel, body } = view;
    const targets = [];
    const control = (target, className, inner, extra = '') => {
      if (typeof target === 'string') return `<a class="${className}" href="${esc(target)}" data-inbox ${extra}>${inner}</a>`;
      targets.push(target);
      return `<button type="button" class="${className}" data-inbox="${targets.length - 1}" ${extra}>${inner}</button>`;
    };
    const allFor = (kind) => {
      const { all } = KINDS[kind];
      if (user.role !== 'developer' || all.tab !== 'activity') return all;
      return kind === 'question' ? adminAnnouncementLink('live') : { tab: 'official' };
    };
    const section = (s) => {
      const kind = KINDS[s.kind];
      return `<div class="notification-section" data-inbox-kind="${esc(s.kind)}">
        <div class="notification-section-head"><span>${esc(kind.label)} (${esc(s.total)})</span>${control(allFor(s.kind), '', 'View all', `aria-label="View all: ${esc(kind.label)}"`)}</div>
        <ul class="notification-list">${arr(s.items).map((item) => {
          const fresh = item.isNew && s.group !== 'activity';
          const detail = kind.body ? kind.body(item) : item.body;
          return `<li>${control(kind.href ? kind.href(item) : kind.tab, `notification-item ${fresh ? 'is-unread' : ''}`,
            `<span class="notification-text"><span class="notification-title">${fresh ? '<span class="notification-sr">New: </span>' : ''}${esc(item.title || 'Deleted challenge')}</span>
            ${detail ? `<span class="notification-detail">${esc(detail)}</span>` : ''}<span class="notification-time">${esc(ago(item.createdAt))}</span></span>`)}</li>`;
        }).join('')}</ul></div>`;
    };

    async function load() {
      try {
        const data = await adminApi('/admin/notifications', undefined, (d) => Array.isArray(d?.sections));
        if (!panel.isConnected) return;
        const sections = arr(data.sections).filter((s) => KINDS[s.kind]);
        targets.length = 0;
        body.innerHTML = GROUPS.map(([group, label]) => {
          const list = sections.filter((s) => s.group === group);
          if (!list.length && group === 'service') return '';
          const total = list.reduce((sum, s) => sum + s.total, 0);
          return `<section class="notification-group" data-inbox-group="${group}"><h3><span>${label}</span><span>${total}</span></h3>
            ${list.length ? list.map(section).join('') : `<p class="notification-empty">${group === 'action' ? 'Nothing needs your attention.' : 'No new activity since you last looked.'}</p>`}</section>`;
        }).join('');
        body.querySelectorAll('[data-inbox]').forEach((node) => {
          node.addEventListener('click', (event) => {
            if (event.ctrlKey || event.metaKey) return;
            closeNotificationPanel();
            if (node.dataset.inbox) openTab(targets[Number(node.dataset.inbox)]);
            else if (location.hash === node.getAttribute('href')) window.dispatchEvent(new HashChangeEvent('hashchange'));
          });
        });
        // Opening the list clears the profile dot. Unhandled items stay listed.
        const state = current();
        const counts = await adminApi('/admin/notifications/seen', { at: data.checkedAt });
        if (state) updateNotificationCounts(state.accountId, counts);
      } catch (error) {
        if (panel.isConnected && !body.querySelector('.notification-group')) panelError(body, error, load);
      }
    }
    await load();
  };
}
