import { pinAdminHeader } from '../community/admin-sticky.js';
import '../../announcements.css';
import { getCommunityConnection } from '../session.js';
import { api, post, assertAccount } from '../community/api.js';
import { esc, enc, options, formDialog, askSignIn, toastError } from '../community/shared.js';
import { identityFields, bindIdentity, readIdentity, applyIdentity } from '../community/identity.js';
import { confirmAction, showToast, closeDialog } from '../dom.js';
import {
  BASE, BLOCKS, KINDS, announcementLink, adminAnnouncementLink, dateTime, badges, blockHtml, pollHtml, reactionsHtml, createMediaLoader,
} from './content.js';
import { formatOf, formatLabel, isDismissible, homeOnly, noteHtml, formattedHtml, announcementLabel } from './format.js';
import { pageTitle } from '../branding.js';
import {
  isOutdated, legacyAnnouncements, isUnread, markAnnouncementsRead, refreshAnnouncementNotifications, unreadAnnouncementCount,
} from './notifications.js';

let host = null;
let root = null;
let generation = 0;
let user = null;
let accountId = null;
let legacy = false;
let media = null;
let cleanups = [];
let filters = { q: '', kind: '' };

const team = () => Boolean(user && !user.suspended && ['owner', 'administrator', 'developer', 'moderator'].includes(user.role));
const publisher = () => Boolean(user && !user.suspended && ['owner', 'administrator'].includes(user.role));
const moderator = () => Boolean(user && !user.suspended && ['owner', 'administrator', 'moderator'].includes(user.role));

function parseRoute() {
  const parts = location.hash.replace(/^#\/announcements\/?/, '').split('/');
  let id = '';
  try { id = decodeURIComponent(parts[1] || ''); } catch { /* Invalid route. */ }
  if (['view', 'edit'].includes(parts[0]) && id) return { page: parts[0], id };
  if (['new', 'manage', 'moderation'].includes(parts[0])) return { page: parts[0] };
  return { page: 'feed' };
}

function cleanup() {
  generation += 1;
  media?.dispose();
  media = null;
  for (const fn of cleanups) fn();
  cleanups = [];
}

export function closeAnnouncements() {
  if (root) closeDialog();
  cleanup();
  root = null;
}

export async function announcementsAccountChanged() {
  if (!root?.isConnected) return;
  const connection = await getCommunityConnection().catch(() => null);
  if ((connection?.account?.id || null) !== accountId) {
    closeDialog();
    await renderAnnouncements(host);
  }
}

function read(path, extra = {}) {
  return api(path, { ...extra, anonymous: !user });
}

function signIn() {
  askSignIn('Sign in with Google to react, comment, vote in polls, and ask questions.');
}

function canInteract(a) {
  return Boolean(a.available && !a.legacy && !legacy);
}

function requireInteraction() {
  if (user) return true;
  signIn();
  return false;
}

function pagination(data) {
  if (data.page <= 1 && !data.hasMore) return '';
  return `<div class="community-pagination">
    <button type="button" class="button button-secondary button-small" data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}>Previous</button>
    <span>Page ${data.page}</span>
    <button type="button" class="button button-secondary button-small" data-page="${data.page + 1}" ${data.hasMore ? '' : 'disabled'}>Next</button>
  </div>`;
}

function shell(container, route) {
  container.innerHTML = `
    ${route.page === 'feed' ? '<div class="page-sticky announcements-sticky"><div class="page-heading-row"><h1>Announcements</h1></div></div>' : ''}
    ${legacy ? '<div class="community-notice" role="status">Showing existing announcements. Media, interactions, and new publishing options will be available after the Learnium service is updated.</div>' : ''}
    <div data-announcement-content></div>
    <footer class="site-footer"><nav aria-label="Help and policies"><a href="${import.meta.env.BASE_URL}about.html" target="_blank" rel="noopener">Help &amp; About</a><a href="${import.meta.env.BASE_URL}privacy.html" target="_blank" rel="noopener">Privacy Policy</a><a href="${import.meta.env.BASE_URL}terms.html" target="_blank" rel="noopener">Terms of Service</a></nav></footer>`;
  return container.querySelector('[data-announcement-content]');
}

export async function renderAnnouncements(optionsHost = host) {
  host = optionsHost;
  cleanup();
  const token = generation;
  const app = host.root;
  app.innerHTML = '<section class="home-page community-page announcements-page"><div class="community-loading" role="status">Loading Announcements…</div></section>';
  root = app.querySelector('.announcements-page');
  const container = root;
  const alive = () => token === generation && container.isConnected;
  const route = parseRoute();
  document.title = pageTitle('Announcements');
  try {
    const connection = await getCommunityConnection().catch(() => null);
    if (!alive()) return;
    accountId = connection?.account?.id || null;
    user = null;
    legacy = false;
    let warning = '';
    if (connection) {
      try {
        const result = await api('/me');
        if (!alive()) return;
        user = result.user || null;
      } catch (error) {
        if (error.code === 'connection_changed') throw error;
        warning = error.message;
      }
    }
    if (!alive()) return;
    if (user?.suspended) {
      warning = 'Your Community account is suspended. You can still read public announcements.';
      user = null;
    }
    media = createMediaLoader({ anonymous: !user });
    const ctx = { user, accountId, alive, media, cleanup: (fn) => cleanups.push(fn) };

    // Detect an older service before opening team-only pages.
    if (route.page !== 'feed' && route.page !== 'view') {
      try {
        await read(`${BASE}/summary`);
      } catch (error) {
        if (!await isOutdated(error)) throw error;
        legacy = true;
      }
      if (!alive()) return;
    }

    if (route.page === 'feed') {
      let data;
      try {
        data = await loadFeed(1);
      } catch (error) {
        if (!await isOutdated(error)) throw error;
        legacy = true;
        data = await loadFeed(1);
      }
      if (!alive()) return;
      const content = shell(container, route);
      renderFeed(content, data, ctx);
    } else if (route.page === 'view') {
      let a;
      try {
        const data = await read(`${BASE}/${enc(route.id)}`);
        if (!data?.announcement) throw Object.assign(new Error('This announcement is no longer available.'), { status: 404 });
        a = data.announcement;
      } catch (error) {
        if (!await isOutdated(error)) throw error;
        legacy = true;
        const data = await api('/announcements', { anonymous: true });
        a = legacyAnnouncements(data, Boolean(user)).find((item) => item.id === route.id);
        if (!a) throw new Error('This announcement is no longer available.');
      }
      if (!alive()) return;
      if (team() && (!a.available || a.audience === 'signed-out')) {
        // Only the team can read this announcement, so it opens in the Admin Panel.
        location.replace(adminAnnouncementLink('view', a.id));
        return;
      }
      const content = shell(container, route);
      renderDetail(content, a, ctx);
    } else if (legacy) {
      const content = shell(container, route);
      content.innerHTML = '<div class="empty-state"><h1>Announcements need a service update</h1><p>You can still read existing announcements.</p><a class="button button-primary" href="#/announcements">View announcements</a></div>';
    } else {
      const content = shell(container, route);
      if (!team()) {
        content.innerHTML = `<div class="empty-state"><h1>Learnium team access required</h1><p>Only authorised team members can open this page.</p><a class="button button-primary" href="#/announcements">View announcements</a></div>`;
      } else {
        // Announcement administration now lives in the Admin Panel.
        location.replace(adminAnnouncementLink(route.page === 'manage' ? '' : route.page, route.id));
        return;
      }
    }
    if (alive() && warning) {
      container.insertAdjacentHTML('afterbegin', `<div class="community-notice" role="status">${esc(warning)}</div>`);
    }
  } catch (error) {
    if (!alive()) return;
    container.innerHTML = `<div class="empty-state"><h1>Could not open Announcements</h1><p>${esc(error.message || 'Please try again.')}</p>
      <div class="community-actions community-center"><button type="button" class="button button-primary" data-retry>Try again</button><a class="button button-secondary" href="#/announcements">All announcements</a></div></div>`;
    container.querySelector('[data-retry]').onclick = () => renderAnnouncements(host);
  }
}

async function loadFeed(page) {
  if (legacy) {
    const data = await api('/announcements', { anonymous: true });
    const q = filters.q.toLowerCase();
    const items = legacyAnnouncements(data, Boolean(user)).filter((a) =>
      (!filters.kind || a.kind === filters.kind) && (!q || `${a.title} ${a.body}`.toLowerCase().includes(q)));
    return { items: items.slice((page - 1) * 10, page * 10), page, hasMore: items.length > page * 10 };
  }
  const params = new URLSearchParams({ page: String(page) });
  if (filters.q) params.set('q', filters.q);
  if (filters.kind) params.set('kind', filters.kind);
  const data = await read(`${BASE}?${params}`);
  if (!Array.isArray(data?.items)) throw Object.assign(new Error('Announcements need a service update.'), { code: 'service_outdated' });
  return data;
}

function markReadButton(a) {
  return `<button type="button" class="button button-quiet button-small" data-mark-read="${esc(a.id)}" aria-label="Mark as read: ${esc(announcementLabel(a))}" ${isUnread(a.id) ? '' : 'hidden'}>Mark as read</button>`;
}

function feedCard(a) {
  if (formatOf(a) === 'note') {
    return `<article class="announcement-card announcement-note-card is-${esc(a.kind)}" data-announcement="${esc(a.id)}" data-note>
      <div class="announcement-note">${noteHtml(a)}</div>
      <div class="announcement-meta"><time datetime="${esc(a.startsAt)}">${esc(dateTime(a.startsAt))}</time><span class="community-badges">${isUnread(a.id) ? '<span class="community-badge announcement-new">New</span>' : ''}</span>${markReadButton(a)}</div>
    </article>`;
  }
  const text = a.body || a.blocks?.find((b) => b.type === 'text' || b.type === 'callout')?.text
    || (!a.title && !a.blocks?.some((b) => b.type === 'image' && b.media)
      ? (a.blocks || []).map((b) => b.caption || b.question || b.label || b.prompt || b.media?.name || '').find(Boolean) || ''
      : '');
  const excerpt = text.length > 420 ? `${text.slice(0, 417).trimEnd()}…` : text;
  const image = a.blocks?.find((b) => b.type === 'image' && b.media);
  const types = [...new Set((a.blocks || []).map((b) => BLOCKS[b.type]).filter(Boolean))];
  const interactive = canInteract(a);
  return `<article class="announcement-card ${a.pinned ? 'is-pinned' : ''}" data-announcement="${esc(a.id)}">
    ${badges(a, { unread: isUnread(a.id) })}
    ${a.title ? `<h2><a href="${announcementLink(a.id)}">${esc(a.title)}</a></h2>` : ''}
    <div class="announcement-meta"><time datetime="${esc(a.startsAt)}">${esc(dateTime(a.startsAt))}</time>${a.endsAt ? `<span>Available until ${esc(dateTime(a.endsAt))}</span>` : ''}</div>
    ${excerpt ? `<p class="community-text announcement-excerpt">${esc(excerpt)}</p>` : ''}
    ${image ? `<a class="announcement-feed-image" href="${announcementLink(a.id)}" aria-label="Read ${esc(announcementLabel(a))}"><figure class="announcement-media"><div class="announcement-media-frame" data-media="${esc(image.media.id)}" data-media-type="image"><span class="small-muted">Loading image…</span></div>${image.caption ? `<figcaption>${formattedHtml(image.captionFormatting, image.caption)}</figcaption>` : ''}</figure></a>` : ''}
    ${types.length ? `<div class="community-tags">${types.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
    <div class="announcement-card-footer">
      ${interactive ? `<div data-reactions="${esc(a.id)}">${reactionsHtml(a, true)}</div>` : '<span></span>'}
      <div class="community-actions">
        ${interactive && a.commentsEnabled ? `<a href="${announcementLink(a.id)}">${Number(a.comments || 0)} ${a.comments === 1 ? 'comment' : 'comments'}</a>` : ''}
        ${markReadButton(a)}
        <a class="button button-secondary button-small" href="${announcementLink(a.id)}">Read announcement</a>
      </div>
    </div>
  </article>`;
}

function bindReactions(container, items, ctx, onChange) {
  container.querySelectorAll('[data-reaction]').forEach((button) => {
    button.onclick = async () => {
      if (!requireInteraction()) return;
      const a = items.find((item) => item.id === button.dataset.reactionAnnouncement);
      if (!a) return;
      const group = button.closest('.announcement-reactions');
      group.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try {
        await assertAccount(accountId);
        const result = await post(`${BASE}/${enc(a.id)}/reaction`, {
          reaction: button.dataset.selected === '1' ? null : button.dataset.reaction,
        });
        if (!ctx.alive()) return;
        Object.assign(a, result.announcement);
        const wrapper = group.parentElement;
        wrapper.innerHTML = reactionsHtml(a, true);
        bindReactions(wrapper, items, ctx, onChange);
        onChange?.(a);
      } catch (error) {
        toastError(error);
        if (group.isConnected) group.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      }
    };
  });
}

function renderFeed(content, initial, ctx) {
  content.innerHTML = `<div class="announcement-toolbar">
    <form class="announcement-search" data-search role="search">
      <input type="search" name="q" maxlength="200" value="${esc(filters.q)}" placeholder="Search announcements" aria-label="Search announcements">
      <select name="kind" aria-label="Announcement type">${options([['', 'All types'], ...KINDS], filters.kind)}</select>
      <button type="submit" class="button button-secondary">Search</button>
    </form>
    <button type="button" class="button button-quiet" data-read-all>Mark all as read</button>
  </div><div class="announcement-feed" data-feed></div><div data-pagination></div>`;
  const feed = content.querySelector('[data-feed]');
  const pages = content.querySelector('[data-pagination]');
  const all = content.querySelector('[data-read-all]');
  const form = content.querySelector('[data-search]');
  content.parentElement.querySelector(':scope > .page-sticky > .page-heading-row')?.append(form.parentElement);
  let request = 0;

  const syncRead = () => {
    if (!ctx.alive()) return;
    all.hidden = unreadAnnouncementCount() === 0;
    feed.querySelectorAll('[data-announcement]').forEach((card) => {
      const existing = card.querySelector('.announcement-new');
      const unread = isUnread(card.dataset.announcement);
      const mark = card.querySelector('[data-mark-read]');
      if (mark) mark.hidden = !unread;
      if (!unread) existing?.remove();
      else if (!existing) card.querySelector('.community-badges')?.insertAdjacentHTML('beforeend', '<span class="community-badge announcement-new">New</span>');
    });
  };
  window.addEventListener('learnium-announcement-reads', syncRead);
  ctx.cleanup(() => window.removeEventListener('learnium-announcement-reads', syncRead));

  const draw = (data) => {
    feed.innerHTML = data.items.length ? data.items.map(feedCard).join('')
      : `<div class="empty-state"><h2>${filters.q || filters.kind ? 'No matching announcements' : 'No announcements yet'}</h2><p>${filters.q || filters.kind ? 'Try a different search or announcement type.' : 'News and updates from the Learnium team will appear here.'}</p></div>`;
    pages.innerHTML = pagination(data);
    ctx.media.mount(feed, data.items.flatMap((a) => (a.blocks || []).filter((b) => b.type === 'image').map((b) => b.media)));
    bindReactions(feed, data.items, ctx);
    pages.querySelectorAll('[data-page]').forEach((button) => {
      button.onclick = () => load(Number(button.dataset.page), true);
    });
    feed.querySelectorAll('[data-mark-read]').forEach((button) => {
      button.onclick = async () => {
        button.disabled = true;
        try { await markAnnouncementsRead([button.dataset.markRead], { source: data.items }); }
        catch (error) { toastError(error); }
        finally { if (button.isConnected) button.disabled = false; }
      };
    });
    syncRead();
  };
  const load = async (page = 1, scroll = false) => {
    const token = ++request;
    feed.setAttribute('aria-busy', 'true');
    try {
      const data = await loadFeed(page);
      if (!ctx.alive() || token !== request) return;
      draw(data);
      if (scroll) content.scrollIntoView({ block: 'start' });
    } catch (error) {
      if (ctx.alive() && token === request) toastError(error);
    } finally {
      if (ctx.alive() && token === request) feed.removeAttribute('aria-busy');
    }
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    filters = { q: form.elements.q.value.trim(), kind: form.elements.kind.value };
    void load(1, window.scrollY > 0);
  };
  form.elements.kind.onchange = () => form.requestSubmit();
  all.onclick = async () => {
    all.disabled = true;
    try { await markAnnouncementsRead([], { all: true }); }
    catch (error) { toastError(error); }
    finally { if (all.isConnected) all.disabled = false; }
  };
  draw(initial);
  void refreshAnnouncementNotifications();
}

function managementActions(a) {
  if (!team() || legacy) return '';
  const button = (action, label, primary = false) =>
    `<button type="button" class="button ${primary ? 'button-primary' : 'button-secondary'} button-small ${action === 'delete' ? 'community-danger' : ''}" data-manage-action="${action}" data-id="${esc(a.id)}">${label}</button>`;
  const actions = [];
  if (a.canEdit && a.status !== 'archived') actions.push(`<a class="button button-secondary button-small" href="${adminAnnouncementLink('edit', a.id)}">Edit</a>`);
  if (a.canManage) {
    if (a.status === 'pending') actions.push(button('approve', a.scheduled && Date.parse(a.startsAt) > Date.now() ? 'Approve and schedule' : 'Approve and publish', true), button('reject', 'Return with feedback'));
    else if (['draft', 'unpublished'].includes(a.status)) actions.push(button('publish', 'Publish now', true));
    if (a.status === 'published' && a.available && a.banner !== false && isDismissible(a)) actions.push(button('notify', 'Notify again'));
    if (['published', 'scheduled', 'expired'].includes(a.status)) actions.push(button('unpublish', 'Unpublish'));
    if (a.status === 'archived') actions.push(button('restore', 'Restore as draft'));
    else actions.push(button('archive', 'Archive'));
    if (a.status === 'unpublished') actions.push(button('restore', 'Restore as draft'));
    actions.push(button('delete', 'Delete'));
  } else if (a.canEdit) {
    if (a.status === 'draft') actions.push(button('submit', 'Submit for approval', true));
    if (a.status === 'pending') actions.push(button('withdraw', 'Withdraw submission'));
    actions.push(button('delete', 'Delete'));
  }
  return actions.join('');
}

function bindManagement(container, items, ctx, done) {
  container.querySelectorAll('[data-manage-action]').forEach((button) => {
    button.onclick = async () => {
      const a = items.find((item) => item.id === button.dataset.id);
      const action = button.dataset.manageAction;
      if (!a) return;
      const run = async (reason = '') => {
        await assertAccount(accountId);
        const result = await post(`${BASE}/${enc(a.id)}/action`, { action, reason, revision: a.revision });
        window.dispatchEvent(new Event('learnium-announcements-changed'));
        const messages = {
          approve: 'Announcement approved.', reject: 'Announcement returned to its author.', publish: 'Announcement published.',
          unpublish: 'Announcement unpublished.', archive: 'Announcement archived.', restore: 'Announcement restored as a draft.',
          notify: 'Everyone will be notified about this announcement again.',
          delete: 'Announcement deleted.', submit: 'Announcement submitted for approval.', withdraw: 'Submission withdrawn.',
        };
        showToast(result.mediaWarning ? `${messages[action]} Some Google Drive files could not be made private.` : messages[action], result.mediaWarning ? 'error' : 'success');
        if (ctx.alive()) await done(action);
      };
      if (action === 'reject') {
        formDialog({
          title: 'Return announcement with feedback',
          content: '<label class="field"><span>Feedback for the author *</span><textarea name="reason" rows="4" maxlength="1000" required></textarea></label>',
          submit: 'Return to draft',
          onSubmit: (data) => run(String(data.get('reason') || '').trim()),
        });
        return;
      }
      if (action === 'notify') {
        const ok = await confirmAction({
          title: 'Notify again',
          message: `Show the banner for “${announcementLabel(a)}” again to everyone who closed it and mark the announcement as unread for everyone?`,
          confirmText: 'Notify again',
          danger: false,
        });
        if (!ok) return;
      }
      if (action === 'delete') {
        const ok = await confirmAction({
          title: 'Delete announcement',
          message: `Delete “${announcementLabel(a)}” and its comments, reactions, and poll votes? This cannot be undone.`,
          confirmText: 'Delete announcement',
        });
        if (!ok) return;
      }
      button.disabled = true;
      try { await run(); }
      catch (error) { toastError(error); }
      finally { if (button.isConnected) button.disabled = false; }
    };
  });
}

function personName(ctx, id, name) {
  return ctx.userLink && id ? ctx.userLink(id, name) : esc(name);
}

function adminSummary(a) {
  const banner = a.banner ? `Banner · ${isDismissible(a) ? 'Closable' : 'Cannot be closed'}${homeOnly(a) ? ' · Home page only' : ''}` : 'No banner';
  return `<span>${esc(formatLabel(a))}</span><span>${esc(banner)}</span>`;
}

function renderDetail(content, a, ctx) {
  const interactive = canInteract(a);
  const note = formatOf(a) === 'note';
  if (!ctx.admin) document.title = pageTitle(announcementLabel(a));
  const manage = ctx.admin ? managementActions(a) : '';
  const teamView = Boolean(ctx.admin && a.canEdit);
  content.innerHTML = `<div class="announcement-detail">
    ${ctx.admin ? (!publisher() && !a.canEdit ? `<a class="community-back" href="${adminAnnouncementLink('live')}">← Published announcements</a>`
      : `<a class="community-back" href="${adminAnnouncementLink()}">← ${publisher() ? 'Manage announcements' : 'My drafts'}</a>`) : '<a class="community-back" href="#/announcements">← All announcements</a>'}
    ${manage ? `<div class="community-manage">${manage}</div>` : ''}
    <article class="announcement-card announcement-article" data-announcement="${esc(a.id)}">
      ${badges(a, { manage: teamView })}
      ${a.title ? `<h1>${esc(a.title)}</h1>` : ctx.admin ? `<h1 class="announcement-untitled">${esc(formatLabel(a))}</h1>` : ''}
      <div class="announcement-meta"><time datetime="${esc(a.startsAt)}">${esc(dateTime(a.startsAt))}</time>
        ${a.endsAt ? `<span>Available until ${esc(dateTime(a.endsAt))}</span>` : ''}
        ${a.author && teamView ? `<span>By ${personName(ctx, a.author.id, a.author.name)}</span>` : ''}</div>
      ${teamView && !a.available ? `<div class="community-notice">This announcement is ${esc(a.status === 'pending' ? 'awaiting approval' : a.status)} and is not currently visible to readers.</div>` : ''}
      ${teamView && a.reviewNote ? `<div class="community-notice"><strong>Review note:</strong> ${esc(a.reviewNote)}</div>` : ''}
      ${ctx.admin ? `<div class="announcement-meta">${adminSummary(a)}</div>` : ''}
      ${note ? `<div class="announcement-note announcement-note-detail">${noteHtml(a)}</div>` : a.body ? `<div class="community-text announcement-body">${formattedHtml(a.formatting, a.body)}</div>` : ''}
      ${(a.blocks || []).map((b) => blockHtml(b, { interactive })).join('')}
      <div class="announcement-card-footer">
        ${interactive ? `<div data-reactions="${esc(a.id)}">${reactionsHtml(a, true)}</div>` : '<span></span>'}
        ${a.available ? '<button type="button" class="button button-quiet button-small" data-copy-link>Copy link</button>' : ''}
      </div>
    </article>
    ${interactive && !user && !note ? '<div class="community-notice announcement-signin"><span>Sign in to react, comment, vote, and ask questions.</span><button type="button" class="button button-secondary button-small" data-signin>Sign in</button></div>' : ''}
    ${interactive && !note ? `<section class="announcement-panel announcement-comments"><h2>Comments</h2><div data-thread="comment" data-enabled="${a.commentsEnabled ? '1' : '0'}"></div></section>` : ''}
  </div>`;
  ctx.media.mount(content, (a.blocks || []).map((b) => b.media));
  bindReactions(content, [a], ctx);
  if (ctx.admin) {
    pinAdminHeader(content.parentElement);
    bindManagement(content, [a], ctx, async (action) => {
      if (action === 'delete') location.hash = adminAnnouncementLink();
      else await ctx.reload();
    });
  }
  content.querySelector('[data-signin]')?.addEventListener('click', signIn);
  content.querySelector('[data-copy-link]')?.addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}${announcementLink(a.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Link copied.');
    } catch {
      formDialog({
        title: 'Announcement link', submit: 'Done',
        content: `<label class="field"><span>Copy this link</span><input readonly value="${esc(url)}"></label>`,
        onSubmit: async () => {},
      });
    }
  });

  const bindVotes = (scope) => {
    scope.querySelectorAll('[data-vote-block]').forEach((button) => {
      button.onclick = async () => {
        if (!requireInteraction()) return;
        const poll = button.closest('[data-poll]');
        poll.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        try {
          await assertAccount(accountId);
          const result = await post(`${BASE}/${enc(a.id)}/vote`, { blockId: button.dataset.voteBlock, optionId: button.dataset.voteOption });
          if (!ctx.alive()) return;
          Object.assign(a, result.announcement);
          const b = a.blocks.find((item) => item.id === poll.dataset.poll);
          poll.outerHTML = pollHtml(b, true);
          const updated = [...content.querySelectorAll('[data-poll]')].find((node) => node.dataset.poll === b.id);
          if (updated) bindVotes(updated);
        } catch (error) {
          toastError(error);
          if (poll.isConnected) poll.querySelectorAll('button').forEach((b) => { b.disabled = false; });
        }
      };
    });
  };
  bindVotes(content);
  content.querySelectorAll('[data-thread]').forEach((node) => void renderThread(node, a, ctx));
  if (a.available && (!user || !a.read)) {
    void (async () => {
      try {
        await ensureNotifications();
        if (ctx.alive()) await markAnnouncementsRead([a.id]);
      } catch { /* Reading remains available if the read state cannot be saved. */ }
    })();
  }
}

async function ensureNotifications() {
  await refreshAnnouncementNotifications();
}

async function renderThread(node, a, ctx) {
  const kind = node.dataset.thread;
  const block = node.dataset.block || '';
  const enabled = node.dataset.enabled === '1';
  const question = kind === 'question';
  let page = 1;
  let sequence = 0;
  node.innerHTML = `
    ${enabled ? user ? `<form class="community-form announcement-comment-form">
      <label class="field"><span>${question ? 'Ask a question' : 'Add a comment'}</span><textarea name="body" rows="3" maxlength="2000" required placeholder="${question ? 'Write your question for the Learnium team…' : 'Share your thoughts…'}"></textarea></label>
      <details class="announcement-identity"><summary>Choose how your name is shown</summary>${identityFields(user)}</details>
      <div class="form-error" data-error role="alert"></div>
      <div><button type="submit" class="button button-primary button-small">${question ? 'Ask question' : 'Post comment'}</button></div>
    </form>` : `<p><button type="button" class="button button-secondary button-small" data-thread-signin>Sign in to ${question ? 'ask a question' : 'comment'}</button></p>`
      : `<p class="small-muted">${question ? 'New questions are turned off.' : 'Comments are turned off for this announcement.'}</p>`}
    <div class="announcement-thread" data-thread-list><p class="small-muted">Loading…</p></div>`;
  const list = node.querySelector('[data-thread-list]');
  node.querySelector('[data-thread-signin]')?.addEventListener('click', signIn);
  const form = node.querySelector('form');
  if (form) {
    bindIdentity(form);
    form.onsubmit = async (event) => {
      event.preventDefault();
      const button = form.querySelector('[type=submit]');
      if (button.disabled) return;
      const errorBox = form.querySelector('[data-error]');
      errorBox.textContent = '';
      try {
        const body = form.elements.body.value.trim();
        if (!body) throw new Error(question ? 'Write a question.' : 'Write a comment.');
        let identity;
        try { identity = readIdentity(form); }
        catch (error) {
          form.querySelector('details').open = true;
          throw error;
        }
        button.disabled = true;
        await assertAccount(accountId);
        await post(`${BASE}/${enc(a.id)}/comments`, { kind, blockId: block || undefined, body, identity });
        await applyIdentity(identity);
        if (!ctx.alive()) return;
        form.elements.body.value = '';
        page = 1;
        await load();
      } catch (error) {
        if (ctx.alive()) errorBox.textContent = error.message;
      } finally {
        if (button.isConnected) button.disabled = false;
      }
    };
  }

  async function load() {
    const token = ++sequence;
    try {
      const params = new URLSearchParams({ kind, page: String(page) });
      if (block) params.set('block', block);
      const data = await read(`${BASE}/${enc(a.id)}/comments?${params}`);
      if (!ctx.alive() || !node.isConnected || token !== sequence) return;
      if (!data.items.length && page > 1) {
        page -= 1;
        return load();
      }
      list.innerHTML = (data.items.length ? data.items.map((c) => `<article class="announcement-comment" data-comment="${esc(c.id)}">
        <div class="announcement-meta"><strong>${personName(ctx, c.authorId, c.author || 'Learner')}</strong><time datetime="${esc(c.createdAt)}">${esc(dateTime(c.createdAt))}</time></div>
        <p class="community-text">${esc(c.body)}</p>
        ${c.answer ? `<div class="announcement-team-answer"><strong>✓ Learnium team</strong><p class="community-text">${esc(c.answer)}</p></div>` : ''}
        <div class="community-actions">
          ${question && ctx.admin && team() ? `<button type="button" class="text-button" data-comment-action="answer">${c.answer ? 'Edit answer' : 'Answer'}</button>` : ''}
          ${c.isMine && enabled ? '<button type="button" class="text-button" data-comment-action="edit">Edit</button>' : ''}
          ${c.canDelete && (c.isMine || ctx.admin) ? `<button type="button" class="text-button" data-comment-action="delete">${c.isMine ? 'Delete' : 'Remove'}</button>` : ''}
          ${!c.isMine ? '<button type="button" class="text-button" data-comment-action="report">Report</button>' : ''}
        </div></article>`).join('') : `<p class="small-muted">${question ? 'No questions yet.' : 'No comments yet.'}</p>`) + pagination(data);
      list.querySelectorAll('[data-page]').forEach((button) => {
        button.onclick = () => { page = Number(button.dataset.page); void load(); };
      });
      list.querySelectorAll('[data-comment-action]').forEach((button) => {
        button.onclick = async () => {
          if (!requireInteraction()) return;
          const c = data.items.find((item) => item.id === button.closest('[data-comment]').dataset.comment);
          const action = button.dataset.commentAction;
          const send = async (body = {}) => {
            await assertAccount(accountId);
            await post(`${BASE}/comments/${enc(c.id)}/${action}`, body);
            if (ctx.alive()) await load();
          };
          if (action === 'delete') {
            const ok = await confirmAction({
              title: question ? 'Delete question' : 'Delete comment',
              message: 'This message will be removed for everyone.',
              confirmText: 'Delete',
            });
            if (ok) await send().catch(toastError);
          } else if (action === 'edit' || action === 'answer') {
            const answer = action === 'answer';
            formDialog({
              title: answer ? 'Answer question' : question ? 'Edit question' : 'Edit comment',
              content: `${answer ? `<p class="dialog-copy community-text">${esc(c.body)}</p>` : ''}<label class="field"><span>${answer ? 'Team answer' : 'Message'}</span><textarea name="text" rows="4" maxlength="2000" ${answer ? '' : 'required'}>${esc(answer ? c.answer || '' : c.body)}</textarea></label>`,
              submit: answer ? 'Publish answer' : 'Save',
              onSubmit: (data) => send(answer ? { answer: String(data.get('text') || '').trim() } : { body: String(data.get('text') || '').trim() }),
            });
          } else if (action === 'report') {
            formDialog({
              title: 'Report message',
              content: `<label class="field"><span>Reason</span><select name="reason">${options([['spam', 'Spam'], ['inappropriate', 'Inappropriate content'], ['privacy', 'Personal information'], ['other', 'Other']], 'spam')}</select></label>
                <label class="field"><span>Details (optional)</span><textarea name="details" rows="3" maxlength="1000"></textarea></label>`,
              submit: 'Send report',
              onSubmit: async (data) => {
                await send({ reason: data.get('reason'), details: String(data.get('details') || '').trim() });
                showToast('Report sent to the moderators.');
              },
            });
          }
        };
      });
    } catch (error) {
      if (ctx.alive() && node.isConnected && token === sequence) {
        list.innerHTML = `<p class="form-error" role="alert">${esc(error.message)}</p><button type="button" class="button button-secondary button-small" data-thread-retry>Try again</button>`;
        list.querySelector('[data-thread-retry]').onclick = () => load();
      }
    }
  }
  await load();
}

async function renderManage(content, ctx, status = '', page = 1) {
  const params = new URLSearchParams({ page: String(page) });
  if (status) params.set('status', status);
  const data = await api(`${BASE}/manage?${params}`);
  if (!ctx.alive()) return;
  content.innerHTML = `
    <div class="page-heading-row"><div><h1>${publisher() ? 'Manage announcements' : 'My drafts'}</h1>
      <p class="page-lede">${publisher() ? 'Publish announcements and review drafts from the Learnium team.' : 'Prepare announcements and submit them to the owner or an administrator for approval.'}</p></div>
      <a class="button button-primary" href="${adminAnnouncementLink('new')}">＋ ${publisher() ? 'New announcement' : 'New draft'}</a></div>
    <div class="announcement-toolbar"><label class="field"><span>Status</span><select data-status>${options([
      ['', 'All'], ['pending', 'Awaiting approval'], ['draft', 'Drafts'],
      ...(publisher() ? [['published', 'Published and scheduled'], ['unpublished', 'Unpublished'], ['archived', 'Archived']] : []),
    ], status)}</select></label></div>
    ${user.role === 'owner' ? `<section class="announcement-panel announcement-storage">
      <label class="community-check"><input type="checkbox" data-owner-storage ${data.storage.ownerDriveEnabled ? 'checked' : ''}><span><strong>Store new announcement media in my Google Drive</strong>
      <small>${data.storage.ownerDrive ? 'Your Google Drive is connected. Files are saved in the Learnium Announcements folder.' : data.storage.ownerDriveEnabled ? 'Connect Google Drive with publishing permission to store official media here. Until then, publishers can use their own Google Drive.' : 'Publishers store new files in their own Google Drive.'}</small></span></label>
      ${data.storage.ownerDriveEnabled && !data.storage.ownerDrive ? '<div><button type="button" class="button button-secondary button-small" data-connect-drive>Connect Google Drive</button></div>' : ''}
    </section>` : ''}
    <div class="announcement-feed">${data.items.length ? data.items.map((a) => `<article class="announcement-card announcement-manage-card" data-announcement="${esc(a.id)}">
      ${badges(a, { manage: true })}
      <h2><a href="${adminAnnouncementLink('view', a.id)}">${esc(announcementLabel(a))}</a></h2>
      <div class="announcement-meta">${adminSummary(a)}<span>${esc(dateTime(a.startsAt))}</span>${a.endsAt ? `<span>Expires ${esc(dateTime(a.endsAt))}</span>` : '<span>Permanent</span>'}${a.author ? `<span>By ${personName(ctx, a.author.id, a.author.name)}</span>` : ''}</div>
      ${a.reviewNote ? `<p class="community-notice"><strong>Review note:</strong> ${esc(a.reviewNote)}</p>` : ''}
      <div class="community-actions">${managementActions(a)}</div>
    </article>`).join('') : '<div class="empty-state"><h2>No announcements here</h2><p>Create an announcement to share news with learners.</p></div>'}</div>
    ${pagination(data)}`;
  if (ctx.admin) pinAdminHeader(content.parentElement);
  const reload = (nextStatus = status, nextPage = page) => renderManage(content, ctx, nextStatus, nextPage).catch(toastError);
  content.querySelector('[data-status]').onchange = (event) => reload(event.target.value, 1);
  content.querySelectorAll('[data-page]').forEach((button) => {
    button.onclick = () => reload(status, Number(button.dataset.page));
  });
  bindManagement(content, data.items, ctx, () => reload(status, 1));
  content.querySelector('[data-owner-storage]')?.addEventListener('change', async (event) => {
    const input = event.target;
    input.disabled = true;
    try {
      await assertAccount(accountId);
      await post(`${BASE}/settings`, { ownerDriveEnabled: input.checked });
      if (ctx.alive()) await reload();
    } catch (error) {
      input.checked = !input.checked;
      input.disabled = false;
      toastError(error);
    }
  });
  content.querySelector('[data-connect-drive]')?.addEventListener('click', async () => {
    try {
      const { getConnection, beginConnection } = await import('../sync/auth.js');
      await beginConnection(await getConnection() ? { publishing: true } : { publishScope: true });
    } catch (error) { toastError(error); }
  });
}

async function renderModeration(content, ctx, page = 1) {
  if (!moderator()) throw new Error('Only moderators, administrators, and the owner can review reports.');
  const data = await api(`${BASE}/moderation?page=${page}`);
  if (!ctx.alive()) return;
  const reasons = { spam: 'Spam', inappropriate: 'Inappropriate content', privacy: 'Personal information', other: 'Other' };
  content.innerHTML = `<div class="page-heading-row"><div><h1>Reported comments</h1><p class="page-lede">Review comments and questions reported by learners.</p></div></div>
    <div class="announcement-feed">${data.items.length ? data.items.map((r) => `<article class="announcement-card" data-report="${esc(r.id)}">
      <div class="announcement-meta"><span class="community-badge">${esc(reasons[r.reason] || r.reason)}</span><span>${esc(dateTime(r.createdAt))}</span></div>
      <h2><a href="${adminAnnouncementLink('view', r.announcementId)}">${esc(r.title)}</a></h2>
      <blockquote class="announcement-comment community-text"><strong>${personName(ctx, r.comment?.authorId, r.comment?.author || 'Learner')}</strong><p>${esc(r.comment?.body || 'This message is no longer available.')}</p></blockquote>
      ${r.details ? `<p class="community-text"><strong>Report details:</strong> ${esc(r.details)}</p>` : ''}
      <div class="community-actions"><button type="button" class="button button-secondary button-small community-danger" data-report-action="remove" data-id="${esc(r.id)}">Remove message</button>
      <button type="button" class="button button-quiet button-small" data-report-action="dismiss" data-id="${esc(r.id)}">Dismiss report</button></div>
    </article>`).join('') : '<div class="empty-state"><h2>No open reports</h2><p>Reported announcement comments and questions will appear here.</p></div>'}</div>
    ${pagination(data)}`;
  if (ctx.admin) pinAdminHeader(content.parentElement);
  content.querySelectorAll('[data-page]').forEach((button) => {
    button.onclick = () => renderModeration(content, ctx, Number(button.dataset.page)).catch(toastError);
  });
  content.querySelectorAll('[data-report-action]').forEach((button) => {
    button.onclick = async () => {
      button.disabled = true;
      try {
        await assertAccount(accountId);
        await post(`${BASE}/moderation/${enc(button.dataset.id)}`, { action: button.dataset.reportAction });
        showToast(button.dataset.reportAction === 'remove' ? 'Message removed.' : 'Report dismissed.');
        if (ctx.alive()) await renderModeration(content, ctx, page);
      } catch (error) {
        toastError(error);
        if (button.isConnected) button.disabled = false;
      }
    };
  });
}

// Developers and moderators answer questions and moderate comments on live announcements here.
async function renderLive(content, ctx, page = 1) {
  const data = await api(`${BASE}?page=${page}`);
  if (!ctx.alive()) return;
  content.innerHTML = `<div class="page-heading-row"><div><h1>Published announcements</h1><p class="page-lede">${moderator() ? 'Open an announcement to answer questions and remove comments.' : 'Open an announcement to answer questions from learners.'}</p></div></div>
    <div class="announcement-feed">${data.items.length ? data.items.map((a) => `<article class="announcement-card announcement-manage-card" data-announcement="${esc(a.id)}">
      ${badges(a, { manage: true })}
      <h2><a href="${adminAnnouncementLink('view', a.id)}">${esc(announcementLabel(a))}</a></h2>
      <div class="announcement-meta">${adminSummary(a)}<span>${esc(dateTime(a.startsAt))}</span><span>${Number(a.comments || 0)} ${a.comments === 1 ? 'comment' : 'comments'}</span></div>
      <div class="community-actions"><a class="button button-secondary button-small" href="${adminAnnouncementLink('view', a.id)}">Open</a></div>
    </article>`).join('') : '<div class="empty-state"><h2>No published announcements</h2><p>Announcements that learners can read will appear here.</p></div>'}</div>
    ${pagination(data)}`;
  if (ctx.admin) pinAdminHeader(content.parentElement);
  content.querySelectorAll('[data-page]').forEach((button) => {
    button.onclick = () => renderLive(content, ctx, Number(button.dataset.page)).catch(toastError);
  });
}

// Render announcement administration inside the Admin Panel.
export function closeAnnouncementAdmin() {
  cleanup();
}

export async function renderAnnouncementAdmin(content, { user: admin, accountId: account, alive: parentAlive, page = 'manage', id = '', reload, userLink }) {
  cleanup();
  const token = generation;
  user = admin;
  accountId = account;
  legacy = false;
  const alive = () => token === generation && content.isConnected && parentAlive();
  media = createMediaLoader({ anonymous: false });
  const ctx = { user, accountId, alive, media, admin: true, reload, userLink, cleanup: (fn) => cleanups.push(fn) };
  content.innerHTML = '<div class="community-loading" role="status">Loading announcements…</div>';
  try {
    if (page === 'moderation') await renderModeration(content, ctx);
    else if (page === 'live') await renderLive(content, ctx);
    else if (page === 'view') {
      const { announcement } = await api(`${BASE}/${enc(id)}`);
      if (alive()) renderDetail(content, announcement, ctx);
    } else if (page === 'new' || page === 'edit') {
      const existing = page === 'edit' ? (await api(`${BASE}/${enc(id)}`)).announcement : null;
      const { renderComposer } = await import('./composer.js');
      if (alive()) await renderComposer(content, ctx, existing);
    } else await renderManage(content, ctx, page === 'pending' ? 'pending' : '');
  } catch (error) {
    if (!alive()) return;
    const outdated = await isOutdated(error).catch(() => false);
    if (!alive()) return;
    content.innerHTML = outdated
      ? '<div class="community-notice" role="status">New announcement publishing options will be available after the Learnium service is updated.</div>'
      : `<div class="empty-state compact-empty" role="alert"><h3>Could not open announcements</h3><p>${esc(error.message || 'Please try again.')}</p>
        <div class="community-actions community-center"><button type="button" class="button button-secondary" data-announcement-retry>Try again</button>
        ${page !== 'manage' ? `<a class="button button-quiet" href="${adminAnnouncementLink()}">Back to announcements</a>` : ''}</div></div>`;
    content.querySelector('[data-announcement-retry]')?.addEventListener('click', () => reload());
  }
}
