import { currentAccountSession, getCommunityConnection } from '../session.js';

const GUEST_KEY = 'learnium2-read-announcements';
const DISMISSED_KEY = 'learnium2-dismissed-announcements';
const memoryDismissals = new Set();
const readKey = (a) => a.notifiedAt ? `${a.id}:${a.notifiedAt}` : a.id;
const dismissedKey = () => {
  const account = currentAccountSession()?.user?.id;
  return account ? `${DISMISSED_KEY}:${account}` : DISMISSED_KEY;
};
const dismissalOf = (a) => `${a.id}:${a.updatedAt}`;

function localDismissals() {
  try {
    const value = JSON.parse(localStorage.getItem(dismissedKey()) || '[]');
    return new Set(Array.isArray(value) ? value : []);
  } catch { return new Set(); }
}

export function isBannerDismissed(a) {
  const key = dismissalOf(a);
  if (memoryDismissals.has(`${dismissedKey()}|${key}`) || localDismissals().has(key)) return true;
  const account = currentAccountSession()?.user?.id;
  return Boolean(account && account === accountId && items.some((item) => item.id === a.id && item.dismissed === a.updatedAt));
}

export async function dismissBanner(a) {
  const key = dismissalOf(a);
  memoryDismissals.add(`${dismissedKey()}|${key}`);
  try {
    const next = [...localDismissals(), key].slice(-200);
    localStorage.setItem(dismissedKey(), JSON.stringify(next));
  } catch { /* The banner stays closed for this visit. */ }
  const account = currentAccountSession()?.user?.id;
  if (!account || legacy) return;
  if (account === accountId) items = items.map((item) => item.id === a.id ? { ...item, dismissed: a.updatedAt } : item);
  try {
    const { post } = await import('../community/api.js');
    await post('/announcement-feed/dismiss', { id: a.id, version: a.updatedAt });
  } catch { /* This browser keeps the banner closed. */ }
}

let items = [];
let accountId = null;
let legacy = false;
let sequence = 0;
let loaded = false;

export function isAnnouncementHash(hash = location.hash) {
  return hash === '#/announcements' || hash.startsWith('#/announcements/');
}

function guestRead() {
  try {
    const value = JSON.parse(localStorage.getItem(GUEST_KEY) || '[]');
    return new Set(Array.isArray(value) ? value : []);
  } catch { return new Set(); }
}

export function legacyAnnouncements(data, signedIn = Boolean(accountId)) {
  const time = Date.now();
  return (Array.isArray(data?.items) ? data.items : []).filter((a) => {
    if (a.enabled === false || Date.parse(a.startsAt) > time || (a.endsAt && Date.parse(a.endsAt) <= time)) return false;
    if (a.audience === 'signed-in' && !signedIn) return false;
    if (a.audience === 'signed-out' && signedIn) return false;
    return true;
  }).map((a) => ({ ...a, blocks: [], reactions: {}, comments: 0, commentsEnabled: false, legacy: true, status: 'published', available: true }));
}

export async function isOutdated(error) {
  if (error?.code === 'service_outdated') return true;
  // Older Workers require sign-in for addresses they do not recognise.
  if (![401, 403, 404, 405].includes(error?.status) && error?.code !== 'not_configured') return false;
  try {
    const { api } = await import('../community/api.js');
    const health = await api('/health', { anonymous: true });
    return Boolean(health?.ok && !health.announcements);
  } catch {
    return false;
  }
}

export async function publicAnnouncementRequest(path, options = {}) {
  const { api } = await import('../community/api.js');
  try {
    return await api(path, options);
  } catch (error) {
    if (!options.anonymous && (error.status === 401 || ['unauthorized', 'session_expired', 'sign_in_required', 'suspended'].includes(error.code))) {
      return api(path, { ...options, anonymous: true });
    }
    throw error;
  }
}

export function isUnread(id) {
  const item = items.find((a) => a.id === id);
  return Boolean(item && !item.read);
}

function draw() {
  const link = document.getElementById('nav-announcements');
  if (!link) return;
  const time = Date.now();
  // Short notes are already visible as banners, so they are left out of the badge.
  const count = items.filter((a) => !a.read && a.format !== 'note' && (!a.endsAt || Date.parse(a.endsAt) > time) && (!a.startsAt || Date.parse(a.startsAt) <= time)).length;
  const badge = link.querySelector('[data-announcement-count]');
  if (badge) {
    badge.hidden = count === 0;
    badge.textContent = count > 99 ? '99+' : String(count);
  }
  link.setAttribute('aria-label', count ? `Announcements, ${count} unread` : 'Announcements');
  window.dispatchEvent(new CustomEvent('learnium-announcement-reads'));
}

export async function refreshAnnouncementNotifications() {
  if (navigator.onLine === false) return;
  const token = ++sequence;
  try {
    const connection = await getCommunityConnection().catch(() => null);
    const current = connection?.account?.id || null;
    const { api } = await import('../community/api.js');
    let next;
    let old = false;
    try {
      const data = await publicAnnouncementRequest('/announcement-feed/summary');
      if (!Array.isArray(data?.items)) throw Object.assign(new Error('Announcements need a service update.'), { code: 'service_outdated' });
      next = data.items;
    } catch (error) {
      if (!await isOutdated(error)) throw error;
      old = true;
      if (token === sequence) accountId = current;
      const data = await api('/announcements', { anonymous: true });
      next = legacyAnnouncements(data, Boolean(current));
    }
    if (token !== sequence) return;
    accountId = current;
    legacy = old;
    if (!current || old) {
      const read = guestRead();
      next = next.map((a) => ({ ...a, read: read.has(readKey(a)) || Boolean(a.read) }));
    }
    items = next;
    loaded = true;
    draw();
  } catch {
    // Keep the previous count when the service is temporarily unavailable.
  }
}

export async function markAnnouncementsRead(ids, { all = false, source = [] } = {}) {
  const connection = await getCommunityConnection().catch(() => null);
  const current = connection?.account?.id || null;
  if (current !== accountId && loaded) {
    await refreshAnnouncementNotifications();
    return;
  }
  const selected = new Set(all ? items.map((a) => a.id) : ids);
  const pending = [...selected].filter((id) => {
    const item = items.find((a) => a.id === id);
    return !item || !item.read;
  });
  if (!pending.length) return;
  if (current && !legacy) {
    const { post } = await import('../community/api.js');
    if (all) await post('/announcement-feed/read', { all: true });
    else {
      for (let i = 0; i < pending.length; i += 100) {
        await post('/announcement-feed/read', { ids: pending.slice(i, i + 100) });
      }
    }
    const after = await getCommunityConnection().catch(() => null);
    if ((after?.account?.id || null) !== current) return;
  } else {
    try {
      const read = guestRead();
      pending.forEach((id) => read.add(readKey(items.find((a) => a.id === id) || source.find((a) => a.id === id) || { id })));
      localStorage.setItem(GUEST_KEY, JSON.stringify([...read].slice(-1000)));
    } catch { /* Keep the read state in memory for this visit. */ }
  }
  items = items.map((a) => selected.has(a.id) ? { ...a, read: true } : a);
  draw();
}

export function unreadAnnouncementCount() {
  return items.filter((a) => !a.read).length;
}

export function startAnnouncementNotifications() {
  const link = document.getElementById('nav-announcements');
  if (link && !link.querySelector('[data-announcement-count]')) {
    const badge = document.createElement('span');
    badge.className = 'announcement-count';
    badge.dataset.announcementCount = '';
    badge.hidden = true;
    badge.setAttribute('aria-hidden', 'true');
    link.append(badge);
  }
  window.addEventListener('learnium-account-changed', () => {
    items = [];
    draw();
    void refreshAnnouncementNotifications();
  });
  window.addEventListener('storage', (event) => {
    if (event.key === dismissedKey()) window.dispatchEvent(new CustomEvent('learnium-announcement-reads'));
    if (event.key === GUEST_KEY && (!accountId || legacy)) {
      const read = guestRead();
      items = items.map((a) => ({ ...a, read: a.read || read.has(readKey(a)) }));
      draw();
    }
  });
  setInterval(() => { if (document.visibilityState === 'visible') draw(); }, 30000);
}
