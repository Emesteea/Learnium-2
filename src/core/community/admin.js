import '../../admin.css';
import '../../admin-theme.css';
import { api, post, downloadPackage } from './api.js';
import { openDialog, closeDialog, showToast } from '../dom.js';
import { esc, enc, adminLink as link, listingPath, date, discipline, options, statusLabel, mountPreview, formDialog, toastError } from './shared.js';
import {
  arr, obj, num, fmt, utc, validDay, adminApi, adminError, hasItems, heading, empty, badge,
  field, selectField, exportButton, bindListExport,
} from './admin-utils.js';
import { statsState, loadStatistics, renderStatistics, bindStatistics, loadHealthPage, renderHealth, bindHealth } from './admin-stats.js';
import {
  loadFeedback, renderFeedback, bindFeedback, showUserFeedback,
  feedbackState, filesState, loadFiles, renderFiles, bindFiles, getFeedbackCount, updateFeedbackBadge, refreshFeedbackCount, setFeedbackCount, resetOwnerFilters,
} from './admin-owner.js';
import { selectionBox, bulkToolbar, bindBulk } from './admin-bulk.js';
import { pinAdminHeader } from './admin-sticky.js';
import { loadActivity, renderActivity, bindActivity, resetActivityFilters, showUserActivity, showActivity } from './admin-activity.js';
import { setUserLinks, clearUserLinks, userLink } from './admin-users.js';
import { shortcutsHtml, bindShortcuts } from './admin-shortcuts.js';
import { adminBellHtml, bindAdminBell } from './admin-notifications.js';
import { ADMIN_ANNOUNCEMENTS, adminAnnouncementLink } from '../announcements/content.js';
import { applyBranding, DEFAULT_BRANDING } from '../branding.js';

const initialState = () => ({
  tab: 'overview', page: 1, q: '', status: '', reports: 'open',
  userFilter: '', userRole: '', userSort: 'newest',
  audit: { q: '', type: '', from: '', to: '' },
});
let state = initialState();
let stateOwner = null;
let renderSequence = 0;
let announcementAdmin = null;

export function closeAdmin() {
  clearUserLinks();
  announcementAdmin?.closeAnnouncementAdmin();
}

function announcementRoute() {
  if (location.hash !== ADMIN_ANNOUNCEMENTS && !location.hash.startsWith(`${ADMIN_ANNOUNCEMENTS}/`)) return null;
  const [page = 'manage', id = ''] = location.hash.slice(ADMIN_ANNOUNCEMENTS.length).split('/').filter(Boolean);
  let target = '';
  try { target = decodeURIComponent(id); } catch { /* Invalid route. */ }
  if (['view', 'edit'].includes(page) && target) return { page, id: target };
  if (['new', 'moderation', 'live', 'pending'].includes(page)) return { page, id: '' };
  return { page: 'manage', id: '' };
}

const CHALLENGE_ROUTE = '#/admin/challenge/';
let challengeTab = null;
function challengeRoute() {
  if (!location.hash.startsWith(CHALLENGE_ROUTE)) return null;
  const [id = '', tab = ''] = location.hash.slice(CHALLENGE_ROUTE.length).split('/');
  let target = '';
  try { target = decodeURIComponent(id); } catch { /* Invalid route. */ }
  if (!target) return null;
  const kept = challengeTab?.hash === location.hash ? challengeTab.tab : '';
  challengeTab = null;
  return { id: target, tab: kept || (tab === 'comments' ? 'comments' : 'overview') };
}

const OWNER_TABS = ['statistics', 'feedback', 'announcements', 'files', 'health'];
const ROLES = [['owner', 'Owner'], ['administrator', 'Administrator'], ['developer', 'Developer'], ['moderator', 'Moderator'], ['user', 'User']];
const roleLabel = (role) => ROLES.find(([id]) => id === role)?.[1] || String(role || 'Unknown');

export function canModerateListing(user, listing) {
  if (!user || user.suspended) return false;
  return ['owner', 'administrator'].includes(user.role) ||
    (listing.source === 'official' ? user.role === 'developer' : user.role === 'moderator');
}

export function moderationActions(user, listing) {
  if (!canModerateListing(user, listing)) return '';
  const button = (action, label) => `<button type="button" class="button button-secondary button-small" data-moderate="${action}" data-id="${esc(listing.id)}">${label}</button>`;
  const pending = listing.status === 'pending' || listing.pendingUpdate;
  return [
    pending ? button('approve', 'Approve') + button('reject', listing.pendingUpdate ? 'Reject update' : 'Reject') : '',
    listing.status === 'published' ? button('hide', 'Hide') : '',
    ['hidden', 'rejected'].includes(listing.status) ? button('restore', 'Restore') : '',
    listing.status === 'published' ? button(listing.featured ? 'unfeature' : 'feature', listing.featured ? 'Remove featured' : 'Feature') : '',
  ].join('');
}

export function moderate(listing, action, done) {
  const labels = {
    approve: 'Approve', reject: 'Reject', hide: 'Hide challenge', restore: 'Restore',
    feature: 'Feature', unfeature: 'Remove featured',
  };
  const required = ['hide', 'reject'].includes(action);
  formDialog({
    title: labels[action],
    content: `<p class="dialog-copy"><strong>${esc(listing.title)}</strong></p>
      ${action === 'hide' ? '<p class="dialog-copy small-muted">The challenge will be removed from Community. Learners keep copies they already added. The file remains in the creator’s Google Drive.</p>' : ''}
      <label class="field"><span>${required ? 'Reason for the creator *' : action === 'unfeature' ? 'Note (optional)' : 'Note for the creator (optional)'}</span><textarea name="reason" rows="3" maxlength="1000" ${required ? 'required' : ''}></textarea></label>`,
    submit: labels[action],
    danger: required,
    onSubmit: async (data) => {
      await post(`/admin/listings/${enc(listing.id)}`, { action, reason: String(data.get('reason') || '').trim() });
      showToast('Challenge updated.');
      await done();
    },
  });
}

export function bindModeration(root, listings, done) {
  root.querySelectorAll('[data-moderate]').forEach((button) => {
    button.addEventListener('click', () => {
      const listing = arr(listings).find((item) => item.id === button.dataset.id);
      if (listing) moderate(listing, button.dataset.moderate, done);
    });
  });
}

async function preview(id, pending = false) {
  try {
    const { pack, listing } = await downloadPackage(id, { pending });
    const body = openDialog({
      title: pending ? `Pending update: ${listing.title}` : listing.title,
      wide: true,
      body: `<p class="dialog-copy community-text">${esc(pack.challenge.description)}</p><div data-preview-root></div>`,
    });
    mountPreview(body.querySelector('[data-preview-root]'), pack);
  } catch (error) { toastError(error); }
}

function actualAuthor(user, listing) {
  if (user?.role !== 'owner' || !listing?.actualAuthor) return '';
  const author = listing.actualAuthor;
  if (typeof author !== 'object') return esc(author);
  return `${userLink(author.id, author.name)}${author.id ? ` <span class="community-id">(ID: ${esc(author.id)})</span>` : ''}`;
}

function userPermissions(user, target) {
  const protectedUser = target.role === 'owner' || target.id === user.id;
  return {
    role: user.role === 'owner' && !protectedUser,
    suspend: !protectedUser && (user.role === 'owner' || (['administrator', 'moderator'].includes(user.role) && target.role === 'user')),
  };
}

function userButtons(user, target) {
  const allowed = userPermissions(user, target);
  return `${allowed.role ? `<button type="button" class="button button-secondary button-small" data-user-action="role" data-id="${esc(target.id)}">Change role</button>` : ''}
    ${allowed.suspend ? `<button type="button" class="button button-quiet button-small" data-user-action="${target.suspended ? 'unsuspend' : 'suspend'}" data-id="${esc(target.id)}">${target.suspended ? 'Restore access' : 'Suspend'}</button>` : ''}`;
}

function userAction(target, action, done) {
  formDialog({
    title: action === 'role' ? 'Change role' : action === 'suspend' ? 'Suspend user' : 'Restore access',
    content: `<p class="dialog-copy"><strong>${esc(target.displayName)}</strong></p>
      ${action === 'role' ? `<label class="field"><span>Role</span><select name="role">${options([['user', 'User'], ['administrator', 'Administrator — publish announcements and manage Community'], ['developer', 'Developer — official challenges'], ['moderator', 'Moderator — Community moderation']], target.role)}</select></label>` : ''}
      ${action === 'suspend' ? '<p class="small-muted">This user will be unable to use Community, and their publications and comments will be hidden until access is restored.</p>' : ''}
      <label class="field"><span>Reason${action === 'suspend' ? ' *' : ' (optional)'}</span><textarea name="reason" rows="3" maxlength="1000" ${action === 'suspend' ? 'required' : ''}></textarea></label>`,
    submit: action === 'role' ? 'Save role' : action === 'suspend' ? 'Suspend' : 'Restore access',
    danger: action === 'suspend',
    onSubmit: async (form) => {
      await post(`/admin/users/${enc(target.id)}`, { action, role: form.get('role') || undefined, reason: String(form.get('reason') || '').trim() });
      showToast('User updated.');
      await done();
    },
  });
}

function accountFacts(account) {
  const fact = (label, value) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`;
  const drive = account.drive;
  return `<section class="admin-detail-section" data-account-details><h3>Account</h3>
    <dl class="admin-facts">
      ${fact('User type', 'Signed-in user')}
      ${fact('Account email', account.email || 'Not recorded')}
      ${fact('Account created', utc(account.createdAt))}
      ${account.name ? fact('Google account name', account.name) : ''}
      ${fact('Google Drive', drive ? (drive.connected ? 'Connected' : 'Disconnected') : 'Not connected')}
      ${fact('Google Drive email', drive?.email || 'None')}
      ${drive ? fact('Google Drive connected on', utc(drive.connectedAt, 'Not recorded')) : ''}
      ${account.linked ? fact('Learning profiles', fmt(account.profiles)) + fact('Active sign-in sessions', fmt(account.sessions)) : ''}
      ${fact('Comments', fmt(account.comments))}
      ${fact('Feedback messages', fmt(account.feedback))}
    </dl>
    ${account.linked ? '' : '<p class="small-muted">This user has not signed in with the current Learnium account system.</p>'}
  </section>`;
}

function userCommentsAction(target, action, done) {
  const hide = action === 'hide';
  formDialog({
    title: hide ? 'Hide all comments' : 'Remove all comments',
    content: `<p class="dialog-copy"><strong>${esc(target.displayName)}</strong></p>
      <p class="small-muted">${hide ? 'Hides this user’s comments across Community and Announcements. Hidden comments can be restored.' : 'Removes this user’s comments across Community and Announcements. This cannot be undone.'}</p>
      <label class="field"><span>Reason *</span><textarea name="reason" rows="3" maxlength="1000" required></textarea></label>`,
    submit: hide ? 'Hide all comments' : 'Remove all comments',
    danger: true,
    onSubmit: async (form) => {
      const reason = String(form.get('reason') || '').trim();
      if (!reason) throw new Error('Enter a reason for this action.');
      const result = await adminApi('/admin/comments/user', { userId: target.id, action, reason });
      showToast(`${result.count} ${result.count === 1 ? 'comment' : 'comments'} updated.`);
      await done();
    },
  });
}

async function copyText(value, label) {
  try {
    await navigator.clipboard.writeText(value);
    showToast(`${label} copied.`);
  } catch {
    toastError(new Error(`Could not copy the ${label.toLowerCase()}.`));
  }
}

async function showUserDetails(user, listed, reload, active, open) {
  const body = openDialog({
    title: 'User details',
    wide: true,
    body: '<div class="admin-dialog"><div class="loading-state" role="status">Loading user details…</div></div>',
  });
  const root = body.querySelector('.admin-dialog');
  try {
    const data = await adminApi(`/admin/users/${enc(listed.id)}`, undefined, (d) => Boolean(d && d.user && typeof d.user === 'object'));
    if (!body.isConnected || !active()) return;
    const detail = data.user;
    const target = {
      ...listed,
      ...detail,
      displayName: listed.displayName || detail.displayName || 'Unnamed user',
      role: listed.role === 'owner' ? 'owner' : detail.role,
    };
    const profiles = arr(data.profiles);
    const allListings = arr(data.listings);
    const listings = user.role === 'owner' ? allListings : allListings.filter((l) => !l.anonymous);
    const comments = arr(data.comments).filter((c) => user.role === 'owner' || !c.anonymous);
    root.innerHTML = `
      <div class="admin-detail-head">
        <div><h3>${esc(target.displayName)}${target.id === user.id ? ' (you)' : ''}</h3>
          <p class="small-muted community-id">ID: ${esc(target.id)}</p>
          ${detail.displayName && detail.displayName !== target.displayName ? `<p class="small-muted">Account name: ${esc(detail.displayName)}</p>` : ''}</div>
        <div class="community-badges">${badge('Signed-in user', 'info')}${badge(roleLabel(target.role), 'info')}${badge(target.suspended ? 'Suspended' : 'Active account', target.suspended ? 'danger' : 'success')}</div>
      </div>
      <div class="community-actions admin-detail-actions">
        <button type="button" class="button button-secondary button-small" data-detail-action="activity">View activity</button>
        <button type="button" class="button button-secondary button-small" data-detail-action="comments">View comments</button>
        ${user.role === 'owner' ? '<button type="button" class="button button-secondary button-small" data-detail-action="feedback">View feedback</button>' : ''}
        <button type="button" class="button button-quiet button-small" data-detail-action="copy-id">Copy user ID</button>
        ${user.role === 'owner' && data.account?.email ? '<button type="button" class="button button-quiet button-small" data-detail-action="copy-email">Copy email</button>' : ''}
      </div>
      ${userPermissions(user, target).suspend ? `<div class="community-actions admin-detail-actions">${userButtons(user, target)}
        <button type="button" class="button button-quiet button-small" data-detail-action="hide">Hide all comments</button>
        <button type="button" class="button button-quiet button-small community-danger" data-detail-action="remove">Remove all comments</button></div>` : ''}
      ${user.role === 'owner' && data.account ? accountFacts(data.account) : ''}
      ${user.role === 'owner' && !data.account ? '<p class="community-notice" role="status">Account email and Google Drive details will be available after the Learnium service is updated.</p>' : ''}
      <dl class="admin-facts">
        <div><dt>Joined</dt><dd>${esc(utc(target.createdAt))}</dd></div>
        <div><dt>Last activity</dt><dd>${esc(utc(target.lastSeen, 'No activity recorded'))}</dd></div>
        <div><dt>Last sign-in</dt><dd>${esc(utc(target.lastSignIn, 'No sign-in recorded'))}</dd></div>
        <div><dt>Sign-ins</dt><dd>${esc(fmt(target.signIns))}</dd></div>
        ${listed.listings !== undefined ? `<div><dt>Publications</dt><dd>${esc(fmt(listed.listings))}</dd></div>` : ''}
      </dl>
      ${profiles.length ? `<p class="small-muted"><strong>Profiles:</strong> ${profiles.map((p) => esc(p.name)).join(', ')}</p>` : ''}
      <section class="admin-detail-section"><h3>Recent publications</h3>
        ${listings.length ? `<ul class="admin-detail-list">${listings.map((l) => `<li>
          <div><a href="${link(l.id)}" data-detail-link>${esc(l.title)}</a>
            <p class="small-muted">${esc(discipline(l.moduleId))} · ${esc(utc(l.createdAt))} · ${esc(fmt(l.likes))} likes · ${esc(fmt(l.additions))} added</p>
            ${l.anonymous ? '<p class="small-muted">Published anonymously</p>' : ''}</div>
          ${badge(statusLabel(l.status))}</li>`).join('')}</ul>` : '<p class="small-muted">No publications to show.</p>'}
      </section>
      <section class="admin-detail-section"><h3>Recent comments</h3>
        ${comments.length ? `<ul class="admin-detail-list">${comments.map((c) => `<li><div>
          <a href="${link(c.listingId, true)}" data-detail-link>${esc(c.title || 'Challenge')}</a>
          <p class="community-text">${esc(c.body)}</p>
          <p class="small-muted">${esc(utc(c.createdAt))}${c.anonymous ? ' · Anonymous comment' : ''}</p>
        </div></li>`).join('')}</ul>` : '<p class="small-muted">No comments to show.</p>'}
      </section>
      <p class="small-muted">Up to 20 recent publications and 20 recent comments are shown.</p>`;
    root.querySelectorAll('[data-user-action]').forEach((b) => {
      b.onclick = () => userAction(target, b.dataset.userAction, reload);
    });
    root.querySelectorAll('[data-detail-action]').forEach((b) => {
      b.onclick = () => {
        const action = b.dataset.detailAction;
        if (action === 'copy-id') return copyText(target.id, 'User ID');
        if (action === 'copy-email') return copyText(data.account.email, 'Email');
        if (action === 'hide' || action === 'remove') return userCommentsAction(target, action, reload);
        closeDialog();
        if (action === 'feedback') {
          showUserFeedback(target.id);
          return open('feedback');
        }
        showUserActivity(target.id, action === 'comments' ? 'comments' : '');
        return open('activity');
      };
    });
    root.querySelectorAll('[data-detail-link]').forEach((a) => {
      a.addEventListener('click', () => {
        body.closest('.dialog-backdrop')?.remove();
      });
    });
  } catch (error) {
    if (!body.isConnected || !active()) return;
    root.innerHTML = `<div class="empty-state" role="alert"><h3>Could not load user details</h3><p>${esc(adminError(error).message)}</p>
      <button type="button" class="button button-secondary" data-detail-retry>Try again</button></div>`;
    root.querySelector('[data-detail-retry]').onclick = () => showUserDetails(user, listed, reload, active, open);
  }
}

function sortUsers(items, sort) {
  const result = [...items];
  const time = (value) => Date.parse(value || '') || 0;
  if (sort === 'oldest') result.sort((a, b) => time(a.createdAt) - time(b.createdAt));
  else if (sort === 'name') result.sort((a, b) => String(a.displayName || '').localeCompare(String(b.displayName || '')));
  else if (sort === 'publications') result.sort((a, b) => num(b.listings) - num(a.listings));
  return result;
}

export async function renderAdmin(ctx, container, alive) {
  const user = ctx.user;
  const sequence = ++renderSequence;
  const active = () => Boolean(alive()) && sequence === renderSequence;
  if (!user || !['owner', 'administrator', 'developer', 'moderator'].includes(user.role)) {
    container.innerHTML = '<div class="empty-state"><h2>Administration is unavailable</h2><p>Your account does not have access to Community administration.</p></div>';
    return;
  }
  const identity = `${user.id}:${user.role}`;
  if (stateOwner !== identity) {
    if (stateOwner !== null) {
      state = initialState();
      resetOwnerFilters();
      resetActivityFilters();
      Object.assign(statsState, { preset: '30', from: '', to: '', chart: 'visits' });
    }
    stateOwner = identity;
    setFeedbackCount(null, null);
  }

  const developer = user.role === 'developer';
  const owner = user.role === 'owner';
  const tabs = developer
    ? [['overview', 'Overview'], ['official', 'Official challenges'], ['announcements', 'Announcements']]
    : [['overview', 'Overview'], ['activity', 'User activity'],
      ...(owner ? [['statistics', 'Statistics'], ['feedback', 'Feedback']] : []),
      ...(['owner', 'administrator'].includes(user.role) ? [['official', 'Official challenges']] : []),
      ['listings', 'Community challenges'], ['reports', 'Reports'], ['users', 'Users and team'],
      ['announcements', 'Announcements'],
      ...(owner ? [['files', 'Published files']] : []),
      ['audit', 'Activity log'], ...(owner ? [['health', 'Service health']] : []), ['settings', 'Settings']];
  closeAdmin();
  const announcementPage = announcementRoute();
  if (announcementPage) state.tab = 'announcements';
  if (!tabs.some(([id]) => id === state.tab)) { state.tab = 'overview'; state.page = 1; }
  const challengePage = challengeRoute();
  const routed = Boolean(announcementPage || challengePage);
  const reload = () => renderAdmin(ctx, container, alive);
  let tab = state.tab;
  const page = state.page;
  const publisher = ['owner', 'administrator'].includes(user.role);
  let announcementView = announcementPage?.page || 'manage';
  if ((announcementView === 'moderation' && developer) || (announcementView === 'live' && publisher)) announcementView = 'manage';

  const listingParams = () => {
    const params = { source: tab === 'official' ? 'official' : 'community' };
    if (state.status) params.status = state.status;
    if (state.q && state.status !== 'pending') params.q = state.q;
    return params;
  };
  const userParams = () => {
    const params = { q: state.q };
    if (state.userFilter) params.filter = state.userFilter;
    if (state.userSort === 'active') params.sort = 'active';
    return params;
  };
  const paramsString = (params) => new URLSearchParams(params).toString();

  let data;
  let loadError = null;
  container.setAttribute('aria-busy', 'true');
  try {
    if (OWNER_TABS.includes(tab) && !owner && tab !== 'announcements') throw new Error('Only the owner can open this section.');
    if (challengePage) {
      data = await api(listingPath(challengePage.id));
      const wanted = data.listing.source === 'official' ? 'official' : 'listings';
      if (developer && wanted !== 'official') throw new Error('Developers can manage only official challenges.');
      if (tabs.some(([id]) => id === wanted)) tab = wanted;
    } else if (tab === 'overview') {
      data = await adminApi('/admin/overview', undefined, (d) => Boolean(d && d.stats && Array.isArray(d.recent)));
    } else if (tab === 'official' || tab === 'listings') {
      data = await adminApi(`/admin/listings?${paramsString({ page: String(page), ...listingParams() })}`, undefined, hasItems);
    } else if (tab === 'reports') data = await adminApi(`/admin/reports?status=${enc(state.reports)}&page=${page}`, undefined, hasItems);
    else if (tab === 'users') data = await adminApi(`/admin/users?${paramsString({ ...userParams(), page: String(page) })}`, undefined, hasItems);
    else if (tab === 'audit') data = await adminApi(`/admin/audit?${paramsString({ ...Object.fromEntries(Object.entries(state.audit).filter(([, v]) => v)), page: String(page) })}`, undefined, hasItems);
    else if (tab === 'settings') data = await adminApi('/admin/settings', undefined, (d) => Boolean(d && d.settings && typeof d.settings === 'object'));
    else if (tab === 'statistics') data = await loadStatistics();
    else if (tab === 'feedback') data = await loadFeedback(page);
    else if (tab === 'announcements') data = {};
    else if (tab === 'activity') data = await loadActivity(page);
    else if (tab === 'files') data = await loadFiles(page);
    else if (tab === 'health') data = await loadHealthPage();
  } catch (error) {
    loadError = adminError(error);
  }
  if (!active()) {
    if (sequence === renderSequence) container.removeAttribute('aria-busy');
    return;
  }
  container.removeAttribute('aria-busy');

  const go = (next, status = '') => {
    if (!tabs.some(([id]) => id === next)) return;
    if (routed) history.replaceState(history.state, '', `${location.pathname}${location.search}#/admin`);
    state.tab = next; state.page = 1; state.q = ''; state.status = status;
    state.userFilter = ''; state.userRole = ''; state.userSort = 'newest';
    return reload();
  };
  const firstPage = () => { state.page = 1; return reload(); };
  const openFromBell = ({ tab: next, status = '', ...filters }) => {
    if (next === 'reports') state.reports = 'open';
    if (next === 'feedback') Object.assign(feedbackState, { q: '', status: 'new', topic: '', userId: '' });
    if (next === 'files') filesState.problems = true;
    if (next === 'activity') showActivity(filters);
    window.scrollTo(0, 0);
    return go(next, status);
  };
  const showUser = (target) => showUserDetails(user, target, reload, () => Boolean(alive()), go);
  setUserLinks(user, showUser);

  const navigation = () => {
    const count = getFeedbackCount(user);
    const title = developer ? 'Developer panel' : user.role === 'moderator' ? 'Moderation panel' : 'Admin panel';
    return `<header class="admin-header">
      <div class="admin-header-title"><span class="admin-header-mark" aria-hidden="true">◆</span><div><span class="admin-header-kicker">Learnium administration</span><h1>${esc(title)}</h1></div></div>
      <div class="admin-header-actions"><span class="admin-role">${esc(roleLabel(user.role))}</span>${adminBellHtml(user)}<button type="button" class="button button-secondary button-small" data-admin-exit>← Back to Learnium</button></div>
    </header>
    <div class="admin-navigation">
      <div class="admin-nav-inner">
      <p class="admin-nav-label">Sections</p>
      <div class="community-admin-tabs admin-tabs" role="tablist" aria-orientation="vertical" aria-label="Administration">${tabs.map(([id, label]) =>
        `<button type="button" role="tab" id="admin-tab-${id}" aria-controls="admin-panel" tabindex="${id === tab ? '0' : '-1'}" aria-selected="${id === tab}" class="challenge-tab ${id === tab ? 'is-active' : ''}" data-admin-tab="${id}">${esc(label)}${id === 'feedback' ? `<span class="admin-count" data-feedback-badge aria-label="${count} new feedback messages" ${count > 0 ? '' : 'hidden'}>${count > 99 ? '99+' : count}</span>` : ''}</button>`).join('')}</div>
      <label class="field admin-mobile-nav"><span>Administration section</span><select data-admin-mobile>${tabs.map(([id, label]) =>
        `<option value="${id}" ${id === tab ? 'selected' : ''}>${esc(label)}${id === 'feedback' && count > 0 ? ` (${count} new)` : ''}</option>`).join('')}</select></label>
      ${shortcutsHtml()}
      </div>
    </div>`;
  };

  const bindNavigation = () => {
    container.querySelector('[data-admin-exit]').onclick = () => ctx.goHome();
    bindShortcuts(container);
    bindAdminBell(container, user, openFromBell);
    container.querySelectorAll('[data-admin-tab]').forEach((b) => {
      b.onclick = async () => {
        await go(b.dataset.adminTab);
        const selected = container.querySelector(`[data-admin-tab="${CSS.escape(state.tab)}"]`);
        if (selected && document.activeElement === document.body) selected.focus({ preventScroll: true });
      };
      b.onkeydown = async (event) => {
        const index = tabs.findIndex(([id]) => id === b.dataset.adminTab);
        let next = -1;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = tabs.length - 1;
        if (next < 0) return;
        event.preventDefault();
        await go(tabs[next][0]);
        container.querySelector(`[data-admin-tab="${CSS.escape(tabs[next][0])}"]`)?.focus({ preventScroll: true });
      };
    });
    container.querySelector('[data-admin-mobile]').onchange = (event) => go(event.target.value);
  };

  const showError = (error) => {
    container.innerHTML = `<div class="admin-panel-root">${navigation()}
      <div id="admin-panel" role="tabpanel" aria-labelledby="admin-tab-${esc(tab)}">
        <div class="empty-state admin-error" role="alert"><h2>Could not load administration</h2><p>${esc(adminError(error).message)}</p>
          <div class="community-actions community-center"><button type="button" class="button button-secondary" data-retry>Try again</button>
          ${tab !== 'overview' || challengePage ? '<button type="button" class="button button-quiet" data-admin-home>Back to overview</button>' : ''}</div></div>
      </div></div>`;
    bindNavigation();
    container.querySelector('[data-retry]').onclick = reload;
    container.querySelector('[data-admin-home]')?.addEventListener('click', () => go('overview'));
  };

  if (loadError) {
    showError(loadError);
    return;
  }

  if (challengePage) {
    container.innerHTML = `<div class="admin-panel-root">${navigation()}
      <div id="admin-panel" role="tabpanel" aria-labelledby="admin-tab-${esc(tab)}"><div class="admin-challenge" data-admin-challenge></div></div></div>`;
    bindNavigation();
    if (owner) refreshFeedbackCount(container.querySelector('.admin-panel-root'), user, active);
    await ctx.renderDetail(container.querySelector('[data-admin-challenge]'), data.listing, active, {
      tab: challengePage.tab,
      userLink,
      backLabel: tabs.find(([id]) => id === state.tab)[1],
      back: () => {
        history.replaceState(history.state, '', `${location.pathname}${location.search}#/admin`);
        window.scrollTo(0, 0);
        return reload();
      },
      reload: (detailTab) => {
        challengeTab = { hash: location.hash, tab: detailTab };
        return reload();
      },
    });
    return;
  }

  try {
    if (Array.isArray(data.items)) data.items = arr(data.items);
    if (tab === 'overview') data.recent = arr(data.recent);

    const listings = tab === 'overview' ? data.recent : ['official', 'listings'].includes(tab) ? data.items : [];
    const bulkListings = ['official', 'listings'].includes(tab)
      ? listings.filter((l) => canModerateListing(user, l) && ['published', 'pending', 'hidden', 'rejected'].includes(l.status))
      : [];
    const bulkReports = tab === 'reports' ? data.items.filter((r) => r.status === 'open') : [];

    const listingRows = (items, selectable = false) => items.length ? `<div class="community-admin-list">${items.map((l) => `
      <article class="community-admin-row">
        <div class="community-admin-info">
          ${selectable && bulkListings.includes(l) ? selectionBox(l.id, l.title) : ''}
          <div class="community-badges"><span class="community-badge">${esc(discipline(l.moduleId))}</span><span class="community-badge status-${esc(l.status)}">${esc(statusLabel(l.status))}</span>${l.pendingUpdate ? '<span class="community-badge status-pending">Update awaiting review</span>' : ''}${l.featured ? '<span class="community-badge">Featured</span>' : ''}${l.source === 'official' ? '<span class="community-badge official">Official</span>' : ''}${l.anonymous ? '<span class="community-badge">Anonymous</span>' : ''}</div>
          <h3><a href="${link(l.id)}">${esc(l.title)}</a></h3>
          <p class="small-muted">By ${l.anonymous || l.source === 'official' ? esc(obj(l.creator).name || 'Deleted user') : userLink(obj(l.creator).id, obj(l.creator).name)}${l.publisher?.id ? ` (${userLink(l.publisher.id, l.publisher.name)})` : ''} · ${esc(l.likes ?? 0)} likes · ${esc(l.additions ?? 0)} added · ${esc(date(l.updatedAt))}</p>
          ${actualAuthor(user, l) ? `<p class="small-muted admin-actual-author">Actual author: ${actualAuthor(user, l)}</p>` : ''}
          ${l.moderationReason ? `<p class="small-muted">Reason: ${esc(l.moderationReason)}</p>` : ''}</div>
          <div class="community-actions">
            <button type="button" class="button button-quiet button-small" data-admin-preview="${esc(l.id)}">Preview</button>
            ${l.pendingUpdate ? `<button type="button" class="button button-quiet button-small" data-admin-preview="${esc(l.id)}" data-pending="1">Preview update</button>` : ''}
            ${l.source === 'official' && (['owner', 'administrator'].includes(user.role) || developer) ? `<button type="button" class="button button-quiet button-small" data-admin-edit="${esc(l.id)}">Edit details</button>` : ''}
            ${moderationActions(user, l)}
            ${user.role === 'owner' ? `<button type="button" class="button button-quiet button-small community-danger" data-admin-delete="${esc(l.id)}">Delete</button>` : ''}
          </div>
        </article>`).join('')}</div>` : '<div class="empty-state compact-empty"><h3>No challenges found</h3></div>';

    let content = '';
    if (tab === 'overview') {
      const s = obj(data.stats);
      const stats = [
        ['Published challenges', s.published], ['Awaiting review', s.pending], ['Hidden challenges', s.hidden],
        ['Additions', s.additions],
        ...(!developer ? [['Open reports', s.openReports], ['Community users', s.users], ['Comments', s.comments]] : []),
      ];
      content = `${heading('Overview', developer ? 'Manage official challenges published by Learnium.' : 'Review Community activity and manage publications.',
        `${['owner', 'administrator', 'developer'].includes(user.role) ? '<button type="button" class="button button-primary" data-official>＋ Publish official challenge</button>' : ''}
          <a class="button ${developer || publisher ? 'button-secondary' : 'button-primary'}" href="${adminAnnouncementLink('new')}" data-new-announcement>＋ Announcement</a>`)}
        <div class="community-stats">${stats.map(([label, value]) => `<div><strong>${esc(fmt(value))}</strong><span>${esc(label)}</span></div>`).join('')}</div>
        ${developer ? '' : `<div class="community-actions community-section-actions">
          <button type="button" class="button button-secondary" data-go="reports">Review reports</button><button type="button" class="button button-secondary" data-go="pending">Review submissions</button>
          ${owner ? '<button type="button" class="button button-secondary" data-go="statistics">View statistics</button><button type="button" class="button button-secondary" data-go="feedback">Read feedback</button>' : ''}
        </div>`}
        <h2>Recent publications</h2>${listingRows(data.recent)}`;
    } else if (tab === 'official' || tab === 'listings') {
      content = `${heading(tab === 'official' ? 'Official challenges' : 'Community challenges',
        tab === 'official' ? 'Publish and manage challenges from Learnium.' : 'Review submissions and manage challenges shared by learners.',
        `${exportButton()}${tab === 'official' ? '<button type="button" class="button button-primary" data-official>＋ Publish official challenge</button>' : ''}`)}
        <form class="community-admin-filters admin-filters">
          <label class="field"><span>Search</span><input name="q" type="search" maxlength="200" value="${esc(state.q)}" ${state.status === 'pending' ? 'disabled' : ''}></label>
          <label class="field"><span>Status</span><select name="status">${options([['', 'All statuses'], ['published', 'Published'], ['pending', 'Awaiting review'], ['hidden', 'Hidden'], ['rejected', 'Not approved'], ['unpublished', 'Unpublished']], state.status)}</select></label>
          <button class="button button-secondary" type="submit">Apply</button>
        </form>
        ${data.total !== undefined ? `<p class="small-muted admin-result-count">${esc(fmt(data.total))} ${num(data.total) === 1 ? 'challenge' : 'challenges'}</p>` : ''}
        ${bulkListings.length ? bulkToolbar('listings') : ''}${listingRows(data.items, true)}`;
    } else if (tab === 'reports') {
      content = `${heading('Reports', 'Review content reported by the Community.')}
        <div class="community-admin-filters admin-filters"><label class="field"><span>Show</span><select data-report-status>${options([['open', 'Open reports'], ['resolved', 'Resolved reports']], state.reports)}</select></label></div>
        ${bulkReports.length ? bulkToolbar('reports') : ''}
        ${data.items.length ? `<div class="community-admin-list">${data.items.map((r) => {
          const target = obj(r.target);
          return `<article class="community-admin-row"><div class="community-admin-info">
            ${r.status === 'open' ? selectionBox(r.id, `report about ${target.title || 'deleted challenge'}`) : ''}
            <div class="community-badges"><span class="community-badge">${r.targetType === 'comment' ? 'Comment' : 'Challenge'}</span><span class="community-badge">${esc(r.reason)}</span></div>
            <h3><a href="${link(r.listingId, r.targetType === 'comment')}">${esc(target.title || 'Deleted challenge')}</a></h3>
            ${target.body ? `<blockquote class="community-text">${esc(target.body)}</blockquote>` : ''}
            ${r.details ? `<p class="community-text">${esc(r.details)}</p>` : ''}
            <p class="small-muted">Reported by ${userLink(obj(r.reporter).id, obj(r.reporter).name)} · ${esc(date(r.createdAt))}</p></div>
            ${r.status === 'open' ? `<div class="community-actions"><button type="button" class="button button-secondary button-small" data-report-action="dismiss" data-id="${esc(r.id)}">Dismiss</button><button type="button" class="button button-danger button-small" data-report-action="remove" data-id="${esc(r.id)}">${r.targetType === 'comment' ? 'Delete comment' : 'Hide challenge'}</button></div>` : ''}
          </article>`;
        }).join('')}</div>` : '<div class="empty-state compact-empty"><h3>No reports here</h3></div>'}`;
    } else if (tab === 'users') {
      const legacy = data.items.some((u) => !Object.prototype.hasOwnProperty.call(u, 'lastSeen'));
      const local = Boolean(state.userRole) || ['oldest', 'name', 'publications'].includes(state.userSort);
      const users = sortUsers(data.items.filter((u) => !state.userRole || u.role === state.userRole), state.userSort);
      content = `${heading('Users and team', 'Developers publish and manage official challenges. Moderators review Community challenges, comments, and reports.', exportButton())}
        ${legacy ? '<div class="community-notice" role="alert">The deployed Community service is an older version. Last activity is unavailable, and additional user filters and sorting may not be applied. Update the Cloudflare Worker to enable these features.</div>' : ''}
        ${owner && data.guests ? `<section class="admin-panel admin-guests" data-guest-summary>
          <div class="community-badges">${badge('Guest users')}</div>
          <h3>Guest visits</h3>
          <p class="small-muted">Guests use Learnium without an account, so only anonymous visit counts are recorded.</p>
          <dl class="admin-user-meta">
            <div><dt>Today</dt><dd>${esc(fmt(data.guests.today))}</dd></div>
            <div><dt>Last 7 days</dt><dd>${esc(fmt(data.guests.week))}</dd></div>
            <div><dt>Last 30 days</dt><dd>${esc(fmt(data.guests.month))}</dd></div>
            <div><dt>Signed-in visits, last 30 days</dt><dd>${esc(fmt(data.guests.signedInMonth))}</dd></div>
          </dl>
          <button type="button" class="button button-quiet button-small" data-go="statistics">View statistics</button>
        </section>` : ''}
        <form class="admin-filters" data-user-filters>
          ${field(owner && data.guests ? 'Search by name, email, or user ID' : 'Search by public name or user ID', 'q', state.q, { type: 'search', max: 100 })}
          ${selectField('Show', 'filter', [['', 'All users'], ['team', 'Administration team'], ['active', 'Active in the last 30 days'], ['suspended', 'Suspended']], state.userFilter)}
          ${selectField('Role on this page', 'role', [['', 'All roles'], ...ROLES], state.userRole)}
          ${selectField('Sort by', 'sort', [
            ['newest', 'Newest joined'], ['active', 'Recently active'], ['oldest', 'Oldest joined (this page)'],
            ['name', 'Name A–Z (this page)'], ['publications', 'Most publications (this page)'],
          ], state.userSort)}
          <button type="submit" class="button button-secondary">Search</button>
          <button type="button" class="button button-quiet" data-user-reset>Clear</button>
        </form>
        ${local ? '<p class="small-muted admin-result-count">Role filtering and the additional sorting options apply to the users on this page. CSV export applies them to all exported users.</p>' : ''}
        ${users.length ? `<div class="community-admin-list">${users.map((u) => `
          <article class="community-admin-row admin-user-row">
            <div class="community-admin-info">
              <div class="community-badges">${badge('Signed-in user')}${badge(roleLabel(u.role), u.role === 'user' ? '' : 'info')}${u.suspended ? badge('Suspended', 'danger') : ''}</div>
              <h3><button type="button" class="admin-link-button" data-user-details="${esc(u.id)}">${esc(u.displayName || 'Unnamed user')}</button>${u.id === user.id ? ' <span class="small-muted">(you)</span>' : ''}</h3>
              ${owner && u.email ? `<p class="small-muted admin-user-email">${esc(u.email)}</p>` : ''}
              <dl class="admin-user-meta">
                <div><dt>Joined</dt><dd>${esc(utc(u.createdAt))}</dd></div>
                <div><dt>Last activity</dt><dd>${esc(utc(u.lastSeen, 'No activity recorded'))}</dd></div>
                <div><dt>Publications</dt><dd>${esc(fmt(u.listings))}</dd></div>
              </dl>
              <p class="small-muted community-id">ID: ${esc(u.id)}</p>
            </div>
            <div class="community-actions">
              <button type="button" class="button button-quiet button-small" data-user-details="${esc(u.id)}">Details</button>
              ${userButtons(user, u)}
            </div>
          </article>`).join('')}</div>` : empty('No users found', state.userRole ? 'No users on this page have the selected role. Try another page or clear the filters.' : 'Try a different search or clear the filters.')}`;
    } else if (tab === 'audit') {
      const a = state.audit;
      const filtered = Object.values(a).some(Boolean);
      const mismatch = filtered && data.items.some((item) => {
        const day = String(item.createdAt || '').slice(0, 10);
        return (a.type && item.targetType !== a.type) || (a.from && day < a.from) || (a.to && day > a.to);
      });
      content = `${heading('Activity log', 'Administrative actions and moderation decisions. Dates are in UTC.', exportButton())}
        <form class="admin-filters" data-audit-filters>
          ${field('Search activity', 'q', a.q, { type: 'search', placeholder: 'Action, person, reason, or ID' })}
          ${selectField('Type', 'type', [
            ['', 'All types'], ['listing', 'Challenges'], ['comment', 'Comments'], ['user', 'Users'], ['settings', 'Settings'],
            ...(owner ? [['feedback', 'Feedback'], ['announcement', 'Announcements']] : []),
          ], a.type)}
          ${field('From (UTC)', 'from', a.from, { type: 'date' })}
          ${field('To (UTC)', 'to', a.to, { type: 'date' })}
          <button type="submit" class="button button-secondary">Apply</button>
          <button type="button" class="button button-quiet" data-audit-reset>Clear</button>
          <div class="form-error admin-filter-error" data-audit-error role="alert"></div>
        </form>
        ${mismatch ? '<div class="community-notice" role="alert">The Community service returned activity outside the selected filters. It may be running an older version. Update the Cloudflare Worker to use activity filters.</div>' : ''}
        ${data.items.length ? `<div class="community-admin-list">${data.items.map((entry) => `<article class="community-admin-row"><div class="community-admin-info">
          <h3>${esc(String(entry.action || 'Activity').replaceAll('-', ' '))}</h3>
          <p class="small-muted">${userLink(obj(entry.actor).id, obj(entry.actor).name)} · ${esc(utc(entry.createdAt))} · ${esc(entry.targetType)}</p>
          ${entry.reason ? `<p class="community-text">${esc(entry.reason)}</p>` : ''}</div>
          ${entry.targetType === 'listing' ? `<a class="button button-quiet button-small" href="${link(entry.targetId)}">View challenge</a>` : ''}
          ${entry.targetType === 'user' && entry.targetId ? `<button type="button" class="button button-quiet button-small" data-admin-user="${esc(entry.targetId)}">View user</button>` : ''}</article>`).join('')}</div>`
          : empty(filtered ? 'No matching activity' : 'No activity yet', filtered ? 'Try changing or clearing the filters.' : 'Administrative actions will appear here.')}`;
    } else if (tab === 'settings') {
      const branding = data.settings.branding || DEFAULT_BRANDING;
      content = `${heading('Settings', 'Control publishing review and the website name, tagline, and logo.')}
        <form class="community-panel community-form" data-settings><h2>Publishing review</h2>
        <label class="community-check"><input type="checkbox" name="requireReview" ${data.settings.requireReview ? 'checked' : ''} ${user.role === 'owner' ? '' : 'disabled'}><span><strong>Review Community challenges before publishing</strong><small>When enabled, new Community challenges and content updates wait for a moderator. Existing published versions remain visible while an update is reviewed. Official challenges are published directly.</small></span></label>
        ${user.role === 'owner' ? '<div><button class="button button-primary">Save settings</button></div>' : '<p class="small-muted">Only the owner can change this setting.</p>'}</form>
        ${user.role === 'owner' ? `<form class="community-panel community-form" data-branding>
          <h2>Website branding</h2>
          <p>Change the name, tagline, and logo shown in the top bar and on the welcome page. Leave the logo empty to use the first letter of the website name.</p>
          <label class="field"><span>Website name</span><input name="name" maxlength="40" required value="${esc(branding.name || DEFAULT_BRANDING.name)}"></label>
          <label class="field"><span>Tagline</span><input name="tagline" maxlength="80" value="${esc(branding.tagline ?? DEFAULT_BRANDING.tagline)}"></label>
          <label class="field"><span>Logo</span><input name="logo" type="file" accept="image/png,image/jpeg,image/webp"></label>
          <div class="branding-preview" data-branding-preview>${branding.logo ? `<img src="${esc(branding.logo)}" alt="">` : `<span class="brand-mark" aria-hidden="true">${esc((branding.name || 'L').trim().charAt(0).toUpperCase() || 'L')}</span>`}<span><strong>${esc(branding.name || DEFAULT_BRANDING.name)}</strong><small>${esc(branding.tagline ?? DEFAULT_BRANDING.tagline)}</small></span></div>
          <label class="community-check"><input type="checkbox" name="removeLogo" ${branding.logo ? '' : 'disabled'}><span><strong>Remove the current logo</strong></span></label>
          <div class="form-error" data-branding-error role="alert"></div>
          <div><button class="button button-primary">Save branding</button></div>
        </form>` : ''}
        ${user.role === 'owner' ? `<form class="community-panel community-form" data-clear-statistics>
          <h2>Usage statistics</h2>
          <p>Clear visits, visitors, sign-ins, page views, and the other usage counts shown in Statistics. Users, Community challenges, comments, feedback, and account activity stay.</p>
          <label class="field"><span>Type CLEAR to confirm</span><input name="confirmation" autocomplete="off" required></label>
          <div class="form-error" data-clear-error role="alert"></div>
          <div><button type="submit" class="button button-secondary">Clear usage statistics</button></div>
        </form>` : ''}`;
    } else if (tab === 'statistics') content = renderStatistics(data);
    else if (tab === 'feedback') content = renderFeedback(data);
    else if (tab === 'announcements') {
      const sections = [['manage', publisher ? 'Manage announcements' : 'My drafts'],
        ...(publisher ? [] : [['live', 'Published announcements']]),
        ...(developer ? [] : [['moderation', 'Reported comments']])];
      const current = ['new', 'edit', 'view', 'pending'].includes(announcementView) ? 'manage' : announcementView;
      content = `${sections.length > 1 ? `<nav class="admin-categories" aria-label="Announcement administration">${sections.map(([id, label]) =>
        `<a class="admin-category ${current === id ? 'is-active' : ''}" href="${adminAnnouncementLink(id === 'manage' ? '' : id)}" ${current === id ? 'aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</nav>` : ''}
        <div class="announcements-page admin-announcements" data-announcement-admin></div>`;
    }
    else if (tab === 'activity') content = renderActivity(data, { user, moderationActions });
    else if (tab === 'files') content = renderFiles(data);
    else if (tab === 'health') content = renderHealth(data);

    const paged = ['official', 'listings', 'reports', 'users', 'audit', 'feedback', 'files', 'activity'].includes(tab);
    container.innerHTML = `<div class="admin-panel-root">${navigation()}
      <div id="admin-panel" role="tabpanel" aria-labelledby="admin-tab-${esc(tab)}">
      ${content}
      ${paged && (data.hasMore || page > 1) ? `<div class="community-pagination"><button type="button" class="button button-secondary" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Previous</button><span>Page ${page}</span><button type="button" class="button button-secondary" data-page="${page + 1}" ${data.hasMore ? '' : 'disabled'}>Next</button></div>` : ''}
      </div></div>`;

    const root = container.querySelector('.admin-panel-root');
    if (!['settings', 'health', 'announcements'].includes(tab)) pinAdminHeader(root.querySelector('#admin-panel'));
    bindNavigation();
    root.querySelectorAll('[data-go]').forEach((b) => {
      b.onclick = () => b.dataset.go === 'pending' ? go('listings', 'pending') : go(b.dataset.go);
    });
    root.querySelectorAll('[data-page]').forEach((b) => { b.onclick = () => { state.page = Number(b.dataset.page); reload(); }; });
    root.querySelectorAll('[data-official]').forEach((b) => { b.onclick = () => ctx.publish({ official: true }); });
    const filters = root.querySelector('form.community-admin-filters');
    if (filters && ['official', 'listings'].includes(tab)) {
      filters.onsubmit = (event) => {
        event.preventDefault();
        state.q = filters.elements.q?.value.trim() || '';
        if (filters.elements.status) state.status = filters.elements.status.value;
        state.page = 1;
        reload();
      };
      filters.elements.status?.addEventListener('change', () => filters.requestSubmit());
    }

    bindModeration(root, listings, reload);
    root.querySelectorAll('[data-admin-preview]').forEach((b) => {
      b.onclick = () => preview(b.dataset.adminPreview, b.dataset.pending === '1');
    });
    root.querySelectorAll('[data-admin-edit]').forEach((b) => {
      b.onclick = () => ctx.editDetails(listings.find((l) => l.id === b.dataset.adminEdit), reload);
    });
    root.querySelectorAll('[data-admin-delete]').forEach((b) => {
      b.onclick = () => ctx.deleteListing(listings.find((l) => l.id === b.dataset.adminDelete), reload);
    });
    if (bulkListings.length) bindBulk(root, 'listings', bulkListings, { user, reload, canModerate: canModerateListing });
    if (bulkReports.length) bindBulk(root, 'reports', bulkReports, { user, reload, canModerate: canModerateListing });

    root.querySelector('[data-report-status]')?.addEventListener('change', (event) => {
      state.reports = event.target.value; state.page = 1; reload();
    });
    root.querySelectorAll('[data-report-action]').forEach((b) => {
      b.onclick = () => {
        const report = data.items.find((r) => r.id === b.dataset.id);
        const remove = b.dataset.reportAction === 'remove';
        formDialog({
          title: remove ? (report.targetType === 'comment' ? 'Delete reported comment' : 'Hide reported challenge') : 'Dismiss report',
          content: `<p class="dialog-copy">${esc(obj(report.target).title)}</p><label class="field"><span>Reason${remove ? ' *' : ' (optional)'}</span><textarea name="reason" rows="3" maxlength="1000" ${remove ? 'required' : ''}></textarea></label>`,
          submit: remove ? 'Remove content' : 'Dismiss report',
          danger: remove,
          onSubmit: async (form) => {
            await post(`/admin/reports/${enc(report.id)}`, { action: remove ? 'remove' : 'dismiss', reason: String(form.get('reason') || '').trim() });
            showToast('Report resolved.');
            await reload();
          },
        });
      };
    });

    if (tab === 'users') {
      const form = root.querySelector('[data-user-filters]');
      form.onsubmit = (event) => {
        event.preventDefault();
        state.q = form.elements.q.value.trim();
        state.userFilter = form.elements.filter.value;
        state.userRole = form.elements.role.value;
        state.userSort = form.elements.sort.value;
        firstPage();
      };
      form.querySelectorAll('select').forEach((select) => select.addEventListener('change', () => form.requestSubmit()));
      root.querySelector('[data-user-reset]').onclick = () => {
        state.q = ''; state.userFilter = ''; state.userRole = ''; state.userSort = 'newest';
        firstPage();
      };
      root.querySelectorAll('[data-user-details]').forEach((b) => {
        b.onclick = () => {
          const target = data.items.find((u) => String(u.id) === b.dataset.userDetails);
          if (target) showUser(target);
        };
      });
      root.querySelectorAll('[data-user-action]').forEach((b) => {
        b.onclick = () => {
          const target = data.items.find((u) => String(u.id) === b.dataset.id);
          if (target) userAction(target, b.dataset.userAction, reload);
        };
      });

      // Export users with the same role filter and sorting as the displayed list.
      const role = state.userRole;
      const sort = state.userSort;
      const exportRoot = root;
      bindSortedUserExport(exportRoot, userParams(), role, sort);
    }

    if (tab === 'audit') {
      const form = root.querySelector('[data-audit-filters]');
      form.onsubmit = (event) => {
        event.preventDefault();
        const next = {
          q: form.elements.q.value.trim(), type: form.elements.type.value,
          from: form.elements.from.value, to: form.elements.to.value,
        };
        const error = form.querySelector('[data-audit-error]');
        if ((next.from && !validDay(next.from)) || (next.to && !validDay(next.to)) || (next.from && next.to && next.from > next.to)) {
          error.textContent = 'Choose a valid date range. The end date must be on or after the start date.';
          return;
        }
        state.audit = next;
        firstPage();
      };
      form.elements.type.addEventListener('change', () => form.requestSubmit());
      root.querySelector('[data-audit-reset]').onclick = () => {
        state.audit = { q: '', type: '', from: '', to: '' };
        firstPage();
      };
      bindListExport(root, {
        name: 'activity-log', path: '/admin/audit', params: { ...state.audit },
        columns: [
          ['Activity ID', (a) => a.id], ['Date (UTC)', (a) => a.createdAt], ['Action', (a) => a.action],
          ['Performed by', (a) => obj(a.actor).name], ['Actor ID', (a) => obj(a.actor).id],
          ['Type', (a) => a.targetType], ['Target ID', (a) => a.targetId], ['Reason', (a) => a.reason],
        ],
      });
    }

    if (tab === 'official' || tab === 'listings') {
      bindListExport(root, {
        name: tab === 'official' ? 'official-challenges' : 'community-challenges',
        path: '/admin/listings', params: listingParams(),
        columns: [
          ['Challenge ID', (l) => l.id], ['Title', (l) => l.title], ['Discipline', (l) => discipline(l.moduleId)],
          ['Source', (l) => l.source], ['Status', (l) => l.status], ['Pending update', (l) => l.pendingUpdate ? 'Yes' : 'No'],
          ['Featured', (l) => l.featured ? 'Yes' : 'No'], ['Creator', (l) => obj(l.creator).name],
          ['Anonymous', (l) => l.anonymous ? 'Yes' : 'No'],
          ...(owner ? [
            ['Actual author', (l) => obj(l.actualAuthor).name || ''],
            ['Actual author ID', (l) => obj(l.actualAuthor).id || ''],
          ] : []),
          ['Likes', (l) => num(l.likes)], ['Favourites', (l) => num(l.favourites)], ['Copies', (l) => num(l.additions)],
          ['Comments', (l) => num(l.comments)], ['Created (UTC)', (l) => l.createdAt], ['Updated (UTC)', (l) => l.updatedAt],
          ['Moderation reason', (l) => l.moderationReason || ''],
        ],
      });
    }

    const settings = root.querySelector('[data-settings]');
    if (settings) settings.onsubmit = async (event) => {
      event.preventDefault();
      if (!owner) return;
      const button = settings.querySelector('button');
      if (button) button.disabled = true;
      try {
        await post('/admin/settings', { requireReview: settings.elements.requireReview.checked });
        showToast('Community settings saved.');
      } catch (error) { toastError(error); }
      finally { if (button) button.disabled = false; }
    };

    const brandingForm = root.querySelector('[data-branding]');
    if (brandingForm) {
      let logoData = data.settings.branding?.logo || '';
      const preview = brandingForm.querySelector('[data-branding-preview]');
      const errorBox = brandingForm.querySelector('[data-branding-error]');
      const paintPreview = () => {
        const name = brandingForm.elements.name.value.trim() || DEFAULT_BRANDING.name;
        const tagline = brandingForm.elements.tagline.value.trim();
        preview.innerHTML = `${logoData ? `<img src="${esc(logoData)}" alt="">` : `<span class="brand-mark" aria-hidden="true">${esc(name.charAt(0).toUpperCase() || 'L')}</span>`}<span><strong>${esc(name)}</strong><small>${esc(tagline)}</small></span>`;
      };
      brandingForm.elements.name.addEventListener('input', paintPreview);
      brandingForm.elements.tagline.addEventListener('input', paintPreview);
      brandingForm.elements.logo.addEventListener('change', async () => {
        errorBox.textContent = '';
        const file = brandingForm.elements.logo.files[0];
        if (!file) return;
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 100000) {
          errorBox.textContent = 'Choose a PNG, JPEG, or WebP logo smaller than about 100 KB.';
          brandingForm.elements.logo.value = '';
          return;
        }
        logoData = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Could not read the logo.'));
          reader.readAsDataURL(file);
        }).catch((error) => {
          errorBox.textContent = error.message;
          return '';
        });
        if (logoData) brandingForm.elements.removeLogo.checked = false;
        brandingForm.elements.removeLogo.disabled = !logoData;
        paintPreview();
      });
      brandingForm.elements.removeLogo.addEventListener('change', () => {
        if (brandingForm.elements.removeLogo.checked) {
          logoData = '';
          brandingForm.elements.logo.value = '';
          paintPreview();
        }
      });
      brandingForm.onsubmit = async (event) => {
        event.preventDefault();
        if (!owner) return;
        const button = brandingForm.querySelector('button[type="submit"], button:not([type])') || brandingForm.querySelector('button');
        errorBox.textContent = '';
        if (button) button.disabled = true;
        try {
          const saved = await post('/admin/branding', {
            name: brandingForm.elements.name.value,
            tagline: brandingForm.elements.tagline.value,
            logo: brandingForm.elements.removeLogo.checked ? '' : logoData,
          });
          applyBranding(saved.branding);
          showToast('Website branding saved.');
        } catch (error) {
          errorBox.textContent = error?.message || String(error);
          toastError(error);
        } finally { if (button) button.disabled = false; }
      };
    }

    const clearStatistics = root.querySelector('[data-clear-statistics]');
    if (clearStatistics) clearStatistics.onsubmit = async (event) => {
      event.preventDefault();
      if (!owner) return;
      const button = clearStatistics.querySelector('button');
      const errorBox = clearStatistics.querySelector('[data-clear-error]');
      const confirmation = clearStatistics.elements.confirmation.value.trim();
      errorBox.textContent = '';
      if (confirmation !== 'CLEAR') {
        errorBox.textContent = 'Type CLEAR to confirm.';
        return;
      }
      if (button) button.disabled = true;
      try {
        await post('/admin/statistics', { action: 'clear', confirmation });
        clearStatistics.elements.confirmation.value = '';
        showToast('Usage statistics cleared.');
      } catch (error) {
        errorBox.textContent = error?.message || String(error);
        toastError(error);
      } finally { if (button) button.disabled = false; }
    };

    const env = {
      user, reload, firstPage, active, open: go, showUser,
      afterRemoval: (previous, removed) => {
        if (!active()) return;
        if (removed && state.page > 1 && arr(previous.items).length === 1) state.page -= 1;
        return reload();
      },
    };
    const activityEnv = { ...env, bindModeration, deleteListing: ctx.deleteListing };
    if (tab === 'activity') bindActivity(root, data, activityEnv);
    else if (tab === 'announcements') {
      const host = root.querySelector('[data-announcement-admin]');
      announcementAdmin ||= await import('../announcements/view.js');
      if (active() && host.isConnected) {
        await announcementAdmin.renderAnnouncementAdmin(host, {
          user, accountId: ctx.accountId, alive: active, page: announcementView, id: announcementPage?.id || '', reload, userLink,
        });
      }
    }
    if (owner) {
      if (tab === 'statistics') bindStatistics(root, data, env);
      else if (tab === 'feedback') bindFeedback(root, data, env);
      else if (tab === 'files') bindFiles(root, data, env);
      else if (tab === 'health') bindHealth(root, env);
      updateFeedbackBadge(root, user);
      if (tab !== 'feedback') refreshFeedbackCount(root, user, active);
    }
  } catch (error) {
    console.error('Could not render administration:', error);
    if (active()) showError(error instanceof Error && error.code ? error : new Error('The Community service returned data that could not be displayed. The service may need an update. Try again or open another administration section.'));
  }
}

function bindSortedUserExport(root, params, role, sort) {
  // The shared exporter collects every matching page before writing the file.
  bindListExport(root, {
    name: 'users',
    path: '/admin/users',
    params,
    filter: (u) => !role || u.role === role,
    columns: userColumns,
    sort: ['oldest', 'name', 'publications'].includes(sort) ? (items) => sortUsers(items, sort) : null,
  });
}

const userColumns = [
  ['User ID', (u) => u.id], ['Name', (u) => u.displayName], ['Role', (u) => u.role],
  ['Suspended', (u) => u.suspended ? 'Yes' : 'No'], ['Joined (UTC)', (u) => u.createdAt],
  ['Last activity (UTC)', (u) => u.lastSeen || ''], ['Sign-ins', (u) => num(u.signIns)],
  ['Publications', (u) => num(u.listings)],
];
