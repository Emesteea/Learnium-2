import '../app-services.css';
import '../announcements.css';
import { getCommunityConnection as getConnection } from './session.js';
import { getProfile, getWorkspaceOwner, listProfiles, onProfilesChanged } from './profiles.js';
import { escapeHtml as esc } from './utils.js';
import { startAnalytics, track } from './analytics.js';
import { startAnnouncementNotifications, refreshAnnouncementNotifications, isBannerDismissed, dismissBanner } from './announcements/notifications.js';
import { startNotifications } from './notifications.js';
import { formatOf, isDismissible, homeOnly, noteHtml, formattedHtml, announcementLabel } from './announcements/format.js';

let started = false;
let state = { accountId: null, user: null };
let refreshing = null;
let refreshAgain = false;
let lastRefresh = 0;
let announcements = [];
let profileTimer = null;
let profileSignature = '';
let syncingProfiles = Promise.resolve();

const cacheKey = (accountId) => `learnium2-community-role:${accountId}`;
const legacyKey = (accountId) => `learnium2-community-admin:${accountId}`;

export function panelLabel(role) {
  if (role === 'developer') return 'Developer panel';
  if (role === 'moderator') return 'Moderation panel';
  if (role === 'owner' || role === 'administrator') return 'Admin panel';
  return '';
}

export function accountServices(accountId) {
  if (!accountId) return { role: '', unreadFeedback: 0, newFeedback: 0 };
  if (state.accountId === accountId && state.user) {
    const u = state.user;
    return {
      role: !u.suspended && panelLabel(u.role) ? u.role : '',
      unreadFeedback: Number(u.unreadFeedback) || 0,
      newFeedback: Number(u.newFeedback) || 0,
      // Older services report only new feedback.
      adminNew: u.notifications ? Number(u.notifications.adminNew) || 0 : Number(u.newFeedback) || 0,
    };
  }
  try {
    const cached = localStorage.getItem(cacheKey(accountId));
    if (cached !== null) return { role: panelLabel(cached) ? cached : '', unreadFeedback: 0, newFeedback: 0 };
    if (localStorage.getItem(legacyKey(accountId)) === '1') return { role: 'owner', unreadFeedback: 0, newFeedback: 0 };
  } catch { /* The server still controls access. */ }
  return { role: '', unreadFeedback: 0, newFeedback: 0 };
}

// Null when signed out or when the service has no notifications.
export function notificationState() {
  const { accountId, user } = state;
  if (!accountId || !user?.notifications) return null;
  return { accountId, user, counts: user.notifications };
}

export function updateNotificationCounts(accountId, counts, unreadFeedback) {
  if (state.accountId !== accountId || !state.user?.notifications) return;
  const next = { ...state.user.notifications, ...counts };
  const feedback = unreadFeedback ?? state.user.unreadFeedback;
  if (JSON.stringify(next) === JSON.stringify(state.user.notifications) && feedback === state.user.unreadFeedback) return;
  state.user.notifications = next;
  state.user.unreadFeedback = feedback;
  changed();
}

let checking = null;
export function refreshNotificationCounts() {
  checking ||= (async () => {
    const current = notificationState();
    if (!current || navigator.onLine === false) return;
    try {
      const { api } = await import('./community/api.js');
      const { role, suspended, unreadFeedback, ...counts } = await api('/notifications/count');
      if (notificationState()?.accountId !== current.accountId) return;
      if (role !== current.user.role || suspended !== Boolean(current.user.suspended)) {
        await refreshAccountServices();
        return;
      }
      updateNotificationCounts(current.accountId, counts, unreadFeedback);
    } catch { /* The next check tries again. */ }
  })().finally(() => { checking = null; });
  return checking;
}

function changed() {
  window.dispatchEvent(new Event('learnium-services-changed'));
}

export function rememberCommunityUser(accountId, user) {
  if (!accountId) return;
  if (state.accountId !== accountId) state = { accountId, user: null };
  // Older responses may omit newer fields; keep the current response as authoritative.
  state.user = user || null;
  try {
    const role = user && !user.suspended && panelLabel(user.role) ? user.role : '';
    localStorage.setItem(cacheKey(accountId), role);
    localStorage.removeItem(legacyKey(accountId));
  } catch { /* Access is still checked by the server. */ }
  changed();
}

async function loadAccount() {
  const connection = await getConnection().catch(() => null);
  const accountId = connection?.account?.id || null;
  if (state.accountId !== accountId) {
    state = { accountId, user: null };
    changed();
  }
  if (!accountId) {
    renderAnnouncements();
    return null;
  }
  try {
    const { api } = await import('./community/api.js');
    const { user } = await api('/me');
    const current = await getConnection().catch(() => null);
    if (current?.account?.id !== accountId) return null;
    lastRefresh = Date.now();
    rememberCommunityUser(accountId, user);
    await syncProfiles();
    return user;
  } catch (error) {
    if (['unauthorized', 'sign_in_required', 'suspended'].includes(error.code)) {
      const current = await getConnection().catch(() => null);
      if (current?.account?.id === accountId) rememberCommunityUser(accountId, null);
    }
    return null;
  } finally {
    renderAnnouncements();
  }
}

export function refreshAccountServices() {
  if (refreshing) {
    refreshAgain = true;
    return refreshing;
  }
  refreshing = (async () => {
    let result = null;
    do {
      refreshAgain = false;
      result = await loadAccount();
    } while (refreshAgain);
    return result;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

function signature() {
  return JSON.stringify(listProfiles({ includeDeleted: true }).map((p) => [p.id, p.name, Boolean(p.deleted)]));
}

function syncProfiles() {
  syncingProfiles = syncingProfiles.then(async () => {
    const { accountId, user } = state;
    if (!accountId || !user?.profiles?.length || user.suspended) return;
    const owner = getWorkspaceOwner();
    if (owner?.id && owner.id !== accountId) return;
    const connection = await getConnection();
    if (connection?.account?.id !== accountId) return;
    const { syncProfileNames } = await import('./community/identity.js');
    await syncProfileNames(user, accountId);
    for (const registered of user.profiles) {
      const local = getProfile(registered.id);
      if (!local || local.deleted || local.name === registered.name) continue;
      if (local.name.includes('@')) continue;
      if (!['owner', 'administrator', 'developer', 'moderator'].includes(user.role) &&
          /^(learnium|official|admin|administrator|moderator)$/i.test(local.name)) continue;
      registered.name = local.name;
    }
  }).catch(() => { /* The next startup or reconnection retries the update. */ });
  return syncingProfiles;
}

let bannerHtml = '';
let onHomePage = true;

// Dashboard and My challenges count as the home page for banners limited to it.
export function setBannerPage(home) {
  if (home === onHomePage) return;
  onHomePage = home;
  if (announcements.some(homeOnly)) renderAnnouncements();
}

function renderAnnouncements() {
  let box = document.querySelector('#app-announcements');
  const time = Date.now();
  const current = announcements.filter((a) => {
    if (Date.parse(a.startsAt) > time || (a.endsAt && Date.parse(a.endsAt) <= time)) return false;
    if (!onHomePage && homeOnly(a)) return false;
    if (a.audience === 'signed-in' && !state.accountId) return false;
    if (a.audience === 'signed-out' && state.accountId) return false;
    return !isDismissible(a) || !isBannerDismissed(a);
  });
  // Banners that cannot be closed are always shown.
  let room = 5 - current.filter((a) => !isDismissible(a)).length;
  const visible = current.filter((a) => !isDismissible(a) || room-- > 0);
  if (!visible.length) {
    box?.remove();
    return;
  }
  if (!box) {
    box = document.createElement('aside');
    box.id = 'app-announcements';
    box.className = 'app-announcements';
    box.setAttribute('aria-label', 'Announcements');
    document.querySelector('#app-shell > header')?.after(box);
    bannerHtml = '';
  }
  const html = visible.map((a) => {
    const note = formatOf(a) === 'note';
    const content = note
      ? `<div class="announcement-note">${noteHtml(a)}</div>`
      : `<div>${a.title ? `<strong>${a.kind === 'maintenance' ? 'Maintenance: ' : ''}${esc(a.title)}</strong>` : a.kind === 'maintenance' ? '<strong>Maintenance</strong>' : ''}${a.body ? `<p>${a.formatting?.length ? formattedHtml(a.formatting, a.body) : esc(a.body)}</p>` : ''}${a.extended ? `<a href="#/announcements/view/${esc(encodeURIComponent(a.id))}">Read announcement</a>` : ''}</div>`;
    return `<div class="app-announcement is-${esc(a.kind)} ${note ? 'is-note' : ''}" role="status">
    ${content}
    ${isDismissible(a) ? `<button type="button" class="icon-button" data-dismiss-announcement="${esc(a.id)}" aria-label="Dismiss announcement: ${esc(announcementLabel(a))}">×</button>` : ''}
  </div>`;
  }).join('');
  if (bannerHtml === html) return;
  bannerHtml = html;
  box.innerHTML = html;
  box.querySelectorAll('[data-dismiss-announcement]').forEach((button) => {
    button.onclick = () => {
      const item = announcements.find((a) => a.id === button.dataset.dismissAnnouncement);
      if (!item || !isDismissible(item)) return;
      void dismissBanner(item);
      renderAnnouncements();
    };
  });
}

export async function refreshAnnouncements() {
  if (navigator.onLine === false) return;
  if (started) void refreshAnnouncementNotifications();
  try {
    const { api } = await import('./community/api.js');
    const data = await api('/announcements', { anonymous: true });
    announcements = Array.isArray(data.items) ? data.items : [];
    renderAnnouncements();
  } catch { /* Announcements are optional when the service is unavailable. */ }
}

export function startAppServices() {
  if (started) return;
  started = true;
  try {
    const pending = JSON.parse(sessionStorage.getItem('learnium2-auth-events') || '[]');
    sessionStorage.removeItem('learnium2-auth-events');
    for (const event of pending) {
      if (['sign_in', 'sign_in_failed'].includes(event)) track(event);
    }
  } catch { /* Optional statistics. */ }
  startAnalytics();
  profileSignature = signature();

  window.addEventListener('learnium-account-changed', () => {
    state = { accountId: null, user: null };
    changed();
    void refreshAccountServices();
  });
  window.addEventListener('learnium:account-state', () => { void refreshAccountServices(); });
  window.addEventListener('learnium-announcements-changed', () => { void refreshAnnouncements(); });
  window.addEventListener('learnium-announcement-reads', renderAnnouncements);
  window.addEventListener('learnium-community-user', (event) => {
    if (event.detail?.accountId && event.detail.user) {
      rememberCommunityUser(event.detail.accountId, event.detail.user);
    }
  });
  onProfilesChanged(() => {
    const next = signature();
    if (next === profileSignature) return;
    profileSignature = next;
    clearTimeout(profileTimer);
    // Reload the account so profiles used publicly since startup are included.
    profileTimer = setTimeout(() => { void refreshAccountServices(); }, 500);
  });
  window.addEventListener('online', () => {
    void refreshAccountServices();
    void refreshAnnouncements();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastRefresh > 5 * 60 * 1000) {
      lastRefresh = Date.now();
      void refreshAccountServices();
      void refreshAnnouncements();
    }
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') renderAnnouncements();
  }, 30 * 1000);
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    renderAnnouncements();
    void refreshAnnouncements();
  }, 10 * 60 * 1000);

  setInterval(() => {
    if (document.visibilityState === 'visible') void refreshNotificationCounts();
  }, 3 * 60 * 1000);
  let checkTimer = null;
  window.addEventListener('learnium-notifications-changed', () => {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(() => { void refreshNotificationCounts(); }, 400);
  });
  startNotifications({ notificationState, updateNotificationCounts, refreshAccountServices });

  void refreshAccountServices();
  startAnnouncementNotifications();
  void refreshAnnouncements();
}
