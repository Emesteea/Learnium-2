import { api, post, downloadPackage } from './api.js';
import { openDialog, showToast } from '../dom.js';
import { esc, enc, link, date, discipline, options, statusLabel, mountPreview, formDialog, toastError } from './shared.js';

const state = { tab: 'overview', page: 1, q: '', status: '', reports: 'open' };

export function canModerateListing(user, listing) {
  if (!user || user.suspended) return false;
  return user.role === 'owner' ||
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
      ${action === 'hide' ? '<p class="small-muted">The challenge will be removed from Community. Learners keep copies they already added. The file remains in the creator’s Google Drive.</p>' : ''}
      <label class="field"><span>${required ? 'Reason for the creator *' : 'Note (optional)'}</span><textarea name="reason" rows="3" maxlength="1000" ${required ? 'required' : ''}></textarea></label>`,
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
      const listing = listings.find((item) => item.id === button.dataset.id);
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

export async function renderAdmin(ctx, container, alive) {
  const user = ctx.user;
  if (!user || !['owner', 'developer', 'moderator'].includes(user.role)) {
    container.innerHTML = '<div class="empty-state"><h2>Administration is unavailable</h2><p>Your account does not have access to Community administration.</p></div>';
    return;
  }
  const developer = user.role === 'developer';
  const tabs = developer
    ? [['overview', 'Overview'], ['official', 'Official challenges']]
    : [['overview', 'Overview'], ...(user.role === 'owner' ? [['official', 'Official challenges']] : []),
      ['listings', 'Community challenges'], ['reports', 'Reports'], ['users', 'Users and team'], ['audit', 'Activity log'], ['settings', 'Settings']];
  if (!tabs.some(([id]) => id === state.tab)) { state.tab = 'overview'; state.page = 1; }
  const reload = () => renderAdmin(ctx, container, alive);
  const tab = state.tab;
  const page = state.page;
  let data;
  try {
    if (tab === 'overview') data = await api('/admin/overview');
    else if (tab === 'official' || tab === 'listings') {
      const params = new URLSearchParams({ page: String(page) });
      if (tab === 'official') params.set('source', 'official');
      else params.set('source', 'community');
      if (state.status) params.set('status', state.status);
      if (state.q && state.status !== 'pending') params.set('q', state.q);
      data = await api(`/admin/listings?${params}`);
    } else if (tab === 'reports') data = await api(`/admin/reports?status=${enc(state.reports)}&page=${page}`);
    else if (tab === 'users') data = await api(`/admin/users?q=${enc(state.q)}&page=${page}`);
    else if (tab === 'audit') data = await api(`/admin/audit?page=${page}`);
    else if (tab === 'settings') data = await api('/admin/settings');
  } catch (error) {
    if (!alive()) return;
    container.innerHTML = `<div class="empty-state"><h2>Could not load administration</h2><p>${esc(error.message)}</p><button class="button button-secondary" data-retry>Try again</button></div>`;
    container.querySelector('[data-retry]').onclick = reload;
    return;
  }
  if (!alive()) return;

  const listingRows = (items) => items.length ? `<div class="community-admin-list">${items.map((l) => `
    <article class="community-admin-row">
      <div class="community-admin-info"><div class="community-badges"><span class="community-badge">${esc(discipline(l.moduleId))}</span><span class="community-badge status-${esc(l.status)}">${esc(statusLabel(l.status))}</span>${l.pendingUpdate ? '<span class="community-badge status-pending">Update awaiting review</span>' : ''}${l.featured ? '<span class="community-badge">Featured</span>' : ''}${l.source === 'official' ? '<span class="community-badge official">Official</span>' : ''}</div>
      <h3><a href="${link(l.id)}">${esc(l.title)}</a></h3>
      <p class="small-muted">By ${esc(l.creator.name)} · ${l.likes} likes · ${l.additions} added · ${esc(date(l.updatedAt))}</p>
      ${l.moderationReason ? `<p class="small-muted">Reason: ${esc(l.moderationReason)}</p>` : ''}</div>
      <div class="community-actions">
        <button type="button" class="button button-quiet button-small" data-admin-preview="${esc(l.id)}">Preview</button>
        ${l.pendingUpdate ? `<button type="button" class="button button-quiet button-small" data-admin-preview="${esc(l.id)}" data-pending="1">Preview update</button>` : ''}
        ${l.source === 'official' && (user.role === 'owner' || developer) ? `<button type="button" class="button button-quiet button-small" data-admin-edit="${esc(l.id)}">Edit details</button>` : ''}
        ${moderationActions(user, l)}
        ${user.role === 'owner' ? `<button type="button" class="button button-quiet button-small community-danger" data-admin-delete="${esc(l.id)}">Delete</button>` : ''}
      </div>
    </article>`).join('')}</div>` : '<div class="empty-state compact-empty"><h3>No challenges found</h3></div>';

  let content = '';
  if (tab === 'overview') {
    const s = data.stats;
    const stats = [
      ['Published challenges', s.published], ['Awaiting review', s.pending], ['Hidden challenges', s.hidden],
      ['Additions', s.additions],
      ...(!developer ? [['Open reports', s.openReports], ['Community users', s.users], ['Comments', s.comments]] : []),
    ];
    content = `<div class="community-stats">${stats.map(([label, value]) => `<div><strong>${Number(value) || 0}</strong><span>${esc(label)}</span></div>`).join('')}</div>
      <div class="community-actions community-section-actions">
        ${!developer ? '<button type="button" class="button button-secondary" data-go="reports">Review reports</button><button type="button" class="button button-secondary" data-go="pending">Review submissions</button>' : ''}
        ${['owner', 'developer'].includes(user.role) ? '<button type="button" class="button button-primary" data-official>＋ Publish official challenge</button>' : ''}
      </div>
      <h2>Recent publications</h2>${listingRows(data.recent)}`;
  } else if (tab === 'official' || tab === 'listings') {
    content = `<form class="community-admin-filters">
      <label class="field"><span>Search</span><input name="q" type="search" maxlength="200" value="${esc(state.q)}" ${state.status === 'pending' ? 'disabled' : ''}></label>
      <label class="field"><span>Status</span><select name="status">${options([['', 'All statuses'], ['published', 'Published'], ['pending', 'Awaiting review'], ['hidden', 'Hidden'], ['rejected', 'Not approved'], ['unpublished', 'Unpublished']], state.status)}</select></label>
      <button class="button button-secondary" type="submit">Apply</button>
      ${tab === 'official' ? '<button type="button" class="button button-primary" data-official>＋ Publish official challenge</button>' : ''}
    </form>${listingRows(data.items)}`;
  } else if (tab === 'reports') {
    content = `<div class="community-admin-filters"><label class="field"><span>Show</span><select data-report-status>${options([['open', 'Open reports'], ['resolved', 'Resolved reports']], state.reports)}</select></label></div>
      ${data.items.length ? `<div class="community-admin-list">${data.items.map((r) => `<article class="community-admin-row"><div class="community-admin-info">
        <div class="community-badges"><span class="community-badge">${r.targetType === 'comment' ? 'Comment' : 'Challenge'}</span><span class="community-badge">${esc(r.reason)}</span></div>
        <h3><a href="${link(r.listingId)}">${esc(r.target.title)}</a></h3>
        ${r.target.body ? `<blockquote class="community-text">${esc(r.target.body)}</blockquote>` : ''}
        ${r.details ? `<p class="community-text">${esc(r.details)}</p>` : ''}
        <p class="small-muted">Reported by ${esc(r.reporter.name)} · ${esc(date(r.createdAt))}</p></div>
        ${r.status === 'open' ? `<div class="community-actions"><button type="button" class="button button-secondary button-small" data-report-action="dismiss" data-id="${esc(r.id)}">Dismiss</button><button type="button" class="button button-danger button-small" data-report-action="remove" data-id="${esc(r.id)}">${r.targetType === 'comment' ? 'Delete comment' : 'Hide challenge'}</button></div>` : ''}
      </article>`).join('')}</div>` : '<div class="empty-state compact-empty"><h3>No reports here</h3></div>'}`;
  } else if (tab === 'users') {
    content = `<form class="community-admin-filters"><label class="field"><span>Search by public name or user ID</span><input name="q" type="search" maxlength="100" value="${esc(state.q)}"></label><button class="button button-secondary">Search</button></form>
      <p class="small-muted">Developers publish and manage official challenges. Moderators review Community challenges, comments, and reports.</p>
      ${data.items.length ? `<div class="community-admin-list">${data.items.map((u) => {
        const protectedUser = u.role === 'owner' || u.id === user.id;
        const canSuspend = !protectedUser && (user.role === 'owner' || u.role === 'user');
        return `<article class="community-admin-row"><div class="community-admin-info"><h3>${esc(u.displayName)}${u.id === user.id ? ' (you)' : ''}</h3>
          <p class="small-muted">${esc(u.role[0].toUpperCase() + u.role.slice(1))} · ${u.listings} publications · Joined ${esc(date(u.createdAt))}${u.suspended ? ' · <strong>Suspended</strong>' : ''}</p>
          <p class="small-muted community-id">ID: ${esc(u.id)}</p></div>
          <div class="community-actions">
          ${user.role === 'owner' && !protectedUser ? `<button type="button" class="button button-secondary button-small" data-user-action="role" data-id="${esc(u.id)}">Change role</button>` : ''}
          ${canSuspend ? `<button type="button" class="button button-quiet button-small" data-user-action="${u.suspended ? 'unsuspend' : 'suspend'}" data-id="${esc(u.id)}">${u.suspended ? 'Restore access' : 'Suspend'}</button>` : ''}
          </div></article>`;
      }).join('')}</div>` : '<div class="empty-state compact-empty"><h3>No users found</h3></div>'}`;
  } else if (tab === 'audit') {
    content = data.items.length ? `<div class="community-admin-list">${data.items.map((a) => `<article class="community-admin-row"><div class="community-admin-info"><h3>${esc(a.action.replaceAll('-', ' '))}</h3><p class="small-muted">${esc(a.actor.name)} · ${esc(date(a.createdAt))} · ${esc(a.targetType)}</p>${a.reason ? `<p class="community-text">${esc(a.reason)}</p>` : ''}</div>${a.targetType === 'listing' ? `<a class="button button-quiet button-small" href="${link(a.targetId)}">View challenge</a>` : ''}</article>`).join('')}</div>` : '<div class="empty-state compact-empty"><h3>No activity yet</h3></div>';
  } else if (tab === 'settings') {
    content = `<form class="community-panel community-form" data-settings><h2>Publishing review</h2>
      <label class="community-check"><input type="checkbox" name="requireReview" ${data.settings.requireReview ? 'checked' : ''} ${user.role === 'owner' ? '' : 'disabled'}><span><strong>Review Community challenges before publishing</strong><small>When enabled, new Community challenges and content updates wait for a moderator. Existing published versions remain visible while an update is reviewed. Official challenges are published directly.</small></span></label>
      ${user.role === 'owner' ? '<div><button class="button button-primary">Save settings</button></div>' : '<p class="small-muted">Only the owner can change this setting.</p>'}</form>`;
  }

  container.innerHTML = `<div class="community-admin-tabs" role="tablist" aria-label="Administration">${tabs.map(([id, label]) => `<button type="button" role="tab" aria-selected="${id === tab}" class="challenge-tab ${id === tab ? 'is-active' : ''}" data-admin-tab="${id}">${label}</button>`).join('')}</div>
    ${content}
    ${data.hasMore || page > 1 ? `<div class="community-pagination"><button type="button" class="button button-secondary" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Previous</button><span>Page ${page}</span><button type="button" class="button button-secondary" data-page="${page + 1}" ${data.hasMore ? '' : 'disabled'}>Next</button></div>` : ''}`;

  const go = (next, status = '') => {
    state.tab = next; state.page = 1; state.q = ''; state.status = status;
    reload();
  };
  container.querySelectorAll('[data-admin-tab]').forEach((b) => { b.onclick = () => go(b.dataset.adminTab); });
  container.querySelectorAll('[data-go]').forEach((b) => {
    b.onclick = () => b.dataset.go === 'pending' ? go('listings', 'pending') : go(b.dataset.go);
  });
  container.querySelectorAll('[data-page]').forEach((b) => { b.onclick = () => { state.page = Number(b.dataset.page); reload(); }; });
  container.querySelectorAll('[data-official]').forEach((b) => { b.onclick = () => ctx.publish({ official: true }); });
  const filters = container.querySelector('form.community-admin-filters');
  if (filters) filters.onsubmit = (event) => {
    event.preventDefault();
    state.q = filters.elements.q?.value.trim() || '';
    if (filters.elements.status) state.status = filters.elements.status.value;
    state.page = 1;
    reload();
  };
  filters?.elements.status?.addEventListener('change', () => filters.requestSubmit());

  const listings = tab === 'overview' ? data.recent : ['official', 'listings'].includes(tab) ? data.items : [];
  bindModeration(container, listings, reload);
  container.querySelectorAll('[data-admin-preview]').forEach((b) => {
    b.onclick = () => preview(b.dataset.adminPreview, b.dataset.pending === '1');
  });
  container.querySelectorAll('[data-admin-edit]').forEach((b) => {
    b.onclick = () => ctx.editDetails(listings.find((l) => l.id === b.dataset.adminEdit), reload);
  });
  container.querySelectorAll('[data-admin-delete]').forEach((b) => {
    b.onclick = () => ctx.deleteListing(listings.find((l) => l.id === b.dataset.adminDelete), reload);
  });
  container.querySelector('[data-report-status]')?.addEventListener('change', (event) => {
    state.reports = event.target.value; state.page = 1; reload();
  });
  container.querySelectorAll('[data-report-action]').forEach((b) => {
    b.onclick = () => {
      const report = data.items.find((r) => r.id === b.dataset.id);
      const remove = b.dataset.reportAction === 'remove';
      formDialog({
        title: remove ? (report.targetType === 'comment' ? 'Delete reported comment' : 'Hide reported challenge') : 'Dismiss report',
        content: `<p class="dialog-copy">${esc(report.target.title)}</p><label class="field"><span>Reason${remove ? ' *' : ' (optional)'}</span><textarea name="reason" rows="3" maxlength="1000" ${remove ? 'required' : ''}></textarea></label>`,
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
  container.querySelectorAll('[data-user-action]').forEach((b) => {
    b.onclick = () => {
      const target = data.items.find((u) => u.id === b.dataset.id);
      const action = b.dataset.userAction;
      formDialog({
        title: action === 'role' ? 'Change role' : action === 'suspend' ? 'Suspend user' : 'Restore access',
        content: `<p class="dialog-copy"><strong>${esc(target.displayName)}</strong></p>
          ${action === 'role' ? `<label class="field"><span>Role</span><select name="role">${options([['user', 'User'], ['developer', 'Developer — official challenges'], ['moderator', 'Moderator — Community moderation']], target.role)}</select></label>` : ''}
          ${action === 'suspend' ? '<p class="small-muted">This user will be unable to use Community, and their publications and comments will be hidden until access is restored.</p>' : ''}
          <label class="field"><span>Reason${action === 'suspend' ? ' *' : ' (optional)'}</span><textarea name="reason" rows="3" maxlength="1000" ${action === 'suspend' ? 'required' : ''}></textarea></label>`,
        submit: action === 'role' ? 'Save role' : action === 'suspend' ? 'Suspend' : 'Restore access',
        danger: action === 'suspend',
        onSubmit: async (form) => {
          await post(`/admin/users/${enc(target.id)}`, { action, role: form.get('role') || undefined, reason: String(form.get('reason') || '').trim() });
          showToast('User updated.');
          await reload();
        },
      });
    };
  });
  const settings = container.querySelector('[data-settings]');
  if (settings) settings.onsubmit = async (event) => {
    event.preventDefault();
    const button = settings.querySelector('button');
    if (button) button.disabled = true;
    try {
      await post('/admin/settings', { requireReview: settings.elements.requireReview.checked });
      showToast('Community settings saved.');
    } catch (error) { toastError(error); }
    finally { if (button) button.disabled = false; }
  };
}
