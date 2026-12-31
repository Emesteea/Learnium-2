import { getAll } from '../db.js';
import { bindDetails, bindViewSwitcher, detailsButton, detailsPanel, isExpanded, viewOf, viewSwitcher, viewTableHead } from '../views.js';
import { getModule, listModules } from '../modules.js';
import { bindSelection, countBy, fillSide, quickOpen, selectButton, sideFacts, sideHead, withSide } from '../selection.js';
import { getCommunityConnection as getConnection } from '../session.js';
import { getCurrentProfile, getCurrentProfileId, getProfile, listProfiles, validateProfileName } from '../profiles.js';
import { identityFields, bindIdentity, readIdentity, applyIdentity, defaultProfileName } from './identity.js';
import { track, deleteVisitorStatistics } from '../analytics.js';
import { callProfile } from '../profile-bridge.js';
import { confirmAction, openDialog, closeDialog, showToast } from '../dom.js';
import { api, post, downloadPackage, assertAccount, CATEGORIES, DIFFICULTIES } from './api.js';
import { savePackage } from './package.js';
import { challengeTileAttributes, moduleIcon } from '../module-colors.js';
import { startPublishing, takePublishDraft, revokeFiles } from './publish.js';
import { canAuthor, requireAuthor } from '../mobile-mode.js';
import { renderAdmin, closeAdmin, bindModeration, moderationActions } from './admin.js';
import {
  esc, enc, link, adminLink, listingPath, discipline, date, size, difficulty, statusLabel, options,
  toastError, requireSignIn, mountPreview, formDialog, detailFields, readDetails, LANGUAGES,
} from './shared.js';

let host = null;
let root = null;
let generation = 0;
let user = null;
let accountId = null;
let localChallenges = [];
let filtersVisible = false;
const emptyFilters = () => ({ q: '', module: '', difficulty: '', category: '', language: '', source: '', tag: '', sort: 'newest' });
let filters = emptyFilters();
const browsePaths = { discover: '#/community', official: '#/community/official', challenges: '#/community/challenges' };
let lastBrowse = 'discover';

export function isCommunityHash(hash = location.hash) {
  return hash === '#/community' || hash.startsWith('#/community/');
}

function parseRoute() {
  if (location.hash === '#/admin' || location.hash.startsWith('#/admin/')) return { page: 'admin' };
  const parts = location.hash.replace(/^#\/community\/?/, '').split('/');
  let id = '';
  try { id = decodeURIComponent(parts[1] || ''); } catch { /* Invalid route. */ }
  if (parts[0] === 'challenge' && id) return { page: 'detail', id, comments: parts[2] === 'comments' };
  if (parts[0] === 'publish' && id) return { page: 'publish', id };
  if (['official', 'challenges', 'favourites', 'published'].includes(parts[0])) return { page: parts[0] };
  return { page: 'discover' };
}

function navigate(hash) {
  if (location.hash === hash) return renderCommunity();
  location.hash = hash;
}

export function closeCommunity() {
  generation += 1;
  closeAdmin();
  root = null;
}

export function initCommunity(options) {
  host = options;
}

async function refreshLocal() {
  localChallenges = (await getAll('challenges')).filter((c) => !c.deletedAt);
}

const copiesOf = (id) => localChallenges.filter((c) => c.community?.listingId === id);
const staff = () => Boolean(user && !user.suspended && ['owner', 'administrator', 'developer', 'moderator'].includes(user.role));

function announceUser() {
  window.dispatchEvent(new CustomEvent('learnium-community-user', { detail: { admin: staff(), role: user?.role || '', accountId, user } }));
}

const ctx = {
  get user() { return user; },
  get accountId() { return accountId; },
  goHome: () => host.goHome(),
  publish: (options = {}) => startPublishing(ctx, options),
  openListing: (id) => navigate(link(id)),
  localChanged: async () => {
    await refreshLocal();
    await host?.localChanged();
  },
  editDetails: (listing, done) => editDetails(listing, done),
  deleteListing: (listing, done) => deleteListing(listing, done),
};
// Team controls appear only inside the Admin Panel.
const adminCtx = Object.create(ctx, Object.getOwnPropertyDescriptors({
  admin: true,
  publish: (options = {}) => startPublishing(adminCtx, options),
  openListing: (id) => navigate(adminLink(id)),
  renderDetail: (container, listing, alive, admin) => renderDetail(listing.id, container, alive, '', admin.tab, { ...admin, listing }),
}));

// Outside the Admin Panel, team members see a challenge as any other learner would.
function publicListing(listing) {
  if (!listing) return listing;
  const { actualAuthor, publisher, ...rest } = listing;
  if (!rest.isMine) {
    delete rest.moderationReason;
    delete rest.pendingUpdate;
  }
  return rest;
}
function publicComment(comment, listing) {
  const { actualAuthor, ...rest } = comment;
  return { ...rest, canDelete: Boolean(rest.canDelete && (rest.isMine || listing.isMine)) };
}

function footer() {
  return `<footer class="site-footer"><nav aria-label="Help and policies"><a href="${import.meta.env.BASE_URL}about.html" target="_blank" rel="noopener">Help &amp; About</a><a href="${import.meta.env.BASE_URL}privacy.html" target="_blank" rel="noopener">Privacy Policy</a><a href="${import.meta.env.BASE_URL}terms.html" target="_blank" rel="noopener">Terms of Service</a></nav></footer>`;
}

function tabs(active) {
  const items = [
    ['discover', '#/community', 'Discover'],
    ['official', '#/community/official', 'Official Challenges'],
    ['challenges', '#/community/challenges', 'Community challenges'],
    ['favourites', '#/community/favourites', 'Favourites'],
    ['published', '#/community/published', 'My published'],
  ];
  return `<nav class="community-tabs" aria-label="Community sections">${items.map(([id, href, label]) =>
    `<a href="${href}" class="challenge-tab ${active === id ? 'is-active' : ''}" ${active === id ? 'aria-current="page"' : ''}>${label}</a>`).join('')}
    ${user ? `<button type="button" class="text-button community-name" data-profile>Profile: ${esc(getCurrentProfile().name)}</button>` : '<button type="button" class="text-button community-name" data-signin>Sign in</button>'}
  </nav>`;
}

function bindShell(container) {
  // On phones the tabs scroll sideways, so bring the current one into view.
  const strip = container.querySelector('.community-tabs');
  const current = strip?.querySelector('.is-active');
  if (current && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = current.getBoundingClientRect().left - strip.getBoundingClientRect().left - 40;
  container.querySelector('[data-profile]')?.addEventListener('click', showCommunityProfile);
  container.querySelector('[data-signin]')?.addEventListener('click', () => requireSignIn());
  container.querySelectorAll('[data-publish]').forEach((button) => { button.onclick = () => { if (requireAuthor('Switch to Prepare to publish a challenge.')) ctx.publish(); }; });
}

export async function renderCommunity() {
  const token = ++generation;
  closeAdmin();
  const alive = () => token === generation && root?.isConnected;
  const route = parseRoute();
  const app = host.root;
  // Keep the administration layout while moving between administration pages.
  const stayInAdmin = route.page === 'admin' && Boolean(app.querySelector('.admin-shell'));
  app.innerHTML = stayInAdmin
    ? '<section class="home-page community-page admin-shell"><div class="community-loading" role="status">Loading administration…</div></section>'
    : `<section class="home-page community-page"><div class="community-loading" role="status">${route.page === 'admin' ? 'Loading administration…' : 'Loading Community…'}</div></section>`;
  root = app.querySelector('.community-page');
  const container = root;
  try {
    const connection = await getConnection().catch(() => null);
    accountId = connection?.account?.id || null;
    user = null;
    await refreshLocal();
    let authWarning = '';
    if (connection) {
      try {
        user = (await api('/me')).user;
      } catch (error) {
        if (['not_configured', 'network_error'].includes(error.code)) throw error;
        if (error.code === 'connection_changed') throw error;
        authWarning = error.message;
      }
    }
    if (!alive()) return;
    announceUser();
    if (stayInAdmin && !staff()) container.classList.remove('admin-shell');
    if (user?.suspended) {
      container.innerHTML = `<div class="empty-state"><h1>Community access suspended</h1><p>Your Community account is suspended. Your personal challenges and copies you added are still available.</p><button type="button" class="button button-primary" data-home>Go to My challenges</button></div>`;
      container.querySelector('[data-home]').onclick = () => host.goHome();
      return;
    }
    if (route.page === 'detail') {
      await renderDetail(route.id, container, alive, authWarning, route.comments ? 'comments' : 'overview');
    } else if (route.page === 'admin' && staff()) {
      container.classList.add('admin-shell');
      container.innerHTML = '<div data-community-content></div>';
      await renderAdmin(adminCtx, container.querySelector('[data-community-content]'), alive);
    } else if (route.page === 'admin') {
      container.innerHTML = `<div class="empty-state"><h1>Administration is unavailable</h1>
        <p>${esc(authWarning || (user ? 'Your account does not have access to administration.' : 'Sign in with an authorised account to open administration.'))}</p>
        <div class="community-actions community-center">${user ? '' : '<button type="button" class="button button-primary" data-admin-signin>Sign in</button>'}<button type="button" class="button button-secondary" data-home>Go to My challenges</button></div></div>`;
      container.querySelector('[data-admin-signin]')?.addEventListener('click', reconnect);
      container.querySelector('[data-home]').onclick = () => host.goHome();
    } else {
      container.innerHTML = `
        <div class="page-sticky community-sticky">
        <div class="page-heading-row"><h1>Community</h1>${tabs(route.page === 'publish' ? 'published' : route.page)}${canAuthor() ? '<button type="button" class="button button-primary" data-publish>＋ Publish a challenge</button>' : ''}</div>
        </div>
        ${authWarning ? `<div class="community-notice" role="status">${esc(authWarning)} <button type="button" class="text-button" data-reconnect>Sign in again</button></div>` : ''}
        <div data-community-content></div>${footer()}`;
      bindShell(container);
      container.querySelector('[data-reconnect]')?.addEventListener('click', reconnect);
      const content = container.querySelector('[data-community-content]');
      if (route.page === 'favourites') await renderFavourites(content, alive);
      else if (route.page === 'published' || route.page === 'publish') await renderPublished(content, alive);
      else {
        lastBrowse = route.page;
        const fixed = route.page === 'official' ? 'official' : route.page === 'challenges' ? 'community' : '';
        if (fixed && filters.source && filters.source !== fixed) filters.source = '';
        await renderDiscover(content, alive, route.page);
      }
    }
    if (!alive()) return;
    const draft = user ? takePublishDraft() : null;
    if (draft && canAuthor()) {
      const fromAdmin = staff() && (draft.fromAdmin ?? draft.official);
      await startPublishing(fromAdmin ? adminCtx : ctx, { challengeId: draft.challengeId, listingId: draft.listingId, official: draft.official, draft });
    } else if (route.page === 'publish') {
      if (!canAuthor()) {
        history.replaceState(history.state, '', `${location.pathname}${location.search}#/community`);
        showToast('Switch to Prepare to publish a challenge.', 'info');
      } else {
        history.replaceState(history.state, '', `${location.pathname}${location.search}#/community/published`);
        await startPublishing(ctx, { challengeId: route.id });
      }
    }
  } catch (error) {
    if (!alive()) return;
    container.classList.remove('admin-shell');
    container.innerHTML = `<div class="empty-state"><h1>${error.code === 'not_configured' ? 'Community is not available yet' : 'Could not open Community'}</h1>
      <p>${esc(error.code === 'not_configured' ? 'Community hasn’t been enabled yet. Your personal challenges still work.' : error.message)}</p>
      <div class="community-actions community-center"><button type="button" class="button button-primary" data-retry>Try again</button>${route.page === 'detail' ? '<a class="button button-secondary" href="#/community">Back to Community</a>' : ''}<button type="button" class="button button-quiet" data-home>Go to My challenges</button></div></div>`;
    container.querySelector('[data-retry]').onclick = () => renderCommunity();
    container.querySelector('[data-home]').onclick = () => host.goHome();
  }
}

async function reconnect() {
  try {
    const { signInWithGoogle } = await import('../account-ui.js');
    await signInWithGoogle();
  } catch (error) { toastError(error); }
}

// Public browsing remains available if the saved sign-in has expired.
function read(path) {
  return api(path, { anonymous: !user });
}

const tableHead = () => viewTableHead(['Challenge', 'Creator and level', 'Category', 'Activity']);

function addViewSwitcher(content, place) {
  content.dataset.view = viewOf('community');
  if (!place) return;
  place.querySelector(':scope > .view-switcher')?.remove();
  place.insertAdjacentHTML('beforeend', viewSwitcher('community'));
  bindViewSwitcher(place.lastElementChild, 'community', (view) => { content.dataset.view = view; });
}

function card(l) {
  const key = `community:${l.id}`;
  const entries = `${l.entryCount} ${l.entryCount === 1 ? 'entry' : 'entries'}`;
  const more = detailsPanel(key, esc(l.description || 'Open this challenge to preview its content.'), [
    ['Creator', esc(l.creator.name)],
    ['Category', esc(l.category || '')],
    ['Level', esc(difficulty(l.difficulty))],
    ['Language', esc(l.language || '')],
    ['Contents', esc(entries)],
    ['Updated', l.updatedAt ? esc(date(l.updatedAt)) : ''],
    ['Activity', esc(`${l.likes} likes · Added by ${l.additions}${l.comments === undefined ? '' : ` · ${l.comments} comments`}`)],
    ['Tags', (l.tags || []).map((tag) => `#${esc(tag)}`).join(' ')],
  ], `<a class="button button-primary button-small" href="${link(l.id)}">Open challenge →</a>`);
  const copied = copiesOf(l.id).length > 0;
  const official = l.source === 'official';
  return `<article class="community-card ${official ? 'community-card-official' : ''}${isExpanded(key) ? ' is-expanded' : ''}" data-card="${esc(l.id)}" ${challengeTileAttributes(l.moduleId, official ? 'official' : 'community')}>
    <div class="community-card-top"><span class="eyebrow">${moduleIcon(l.moduleId)} ${esc(discipline(l.moduleId))}</span><span class="community-badges">${official ? '<span class="community-badge official">✓ Official · Learnium team</span>' : '<span class="community-badge is-community">Community</span>'}${l.featured ? '<span class="community-badge">Featured</span>' : ''}</span></div>
    <a class="community-card-open" href="${link(l.id)}"><h3>${esc(l.title)}</h3><p>${esc(l.description || 'Open this challenge to preview its content.')}</p></a>
    <p class="community-card-by">By ${esc(l.creator.name)} · ${esc(difficulty(l.difficulty))} · ${l.entryCount} ${l.entryCount === 1 ? 'entry' : 'entries'}</p>
    <span class="view-cell">${esc(l.category || '—')}</span>
    ${l.tags?.length ? `<div class="community-tags">${l.tags.slice(0, 4).map((tag) => `<span>#${esc(tag)}</span>`).join('')}</div>` : ''}
    <div class="community-card-footer"><span>♡ ${l.likes} · Added by ${l.additions}</span>
      <span class="community-card-tools">${quickOpen(l.title, link(l.id))}<button type="button" class="community-favourite ${l.favourited ? 'is-active' : ''}" data-favourite="${esc(l.id)}" aria-pressed="${Boolean(l.favourited)}" aria-label="${l.favourited ? 'Remove from favourites' : 'Add to favourites'}: ${esc(l.title)}">${l.favourited ? '★ Saved' : '☆ Save'}</button>${detailsButton(key, l.title)}</span>
    </div>
    ${copied ? '<div class="community-copied">✓ In this profile</div>' : ''}
    ${more}
  </article>`;
}

function bindCards(container, items, changed) {
  bindDetails(container, '.community-card');
  container.querySelectorAll('[data-favourite]').forEach((button) => {
    button.onclick = async () => {
      const listing = items.find((item) => item.id === button.dataset.favourite);
      if (!listing) return;
      if (!user) return requireSignIn('Sign in with Google to save favourite challenges.');
      button.disabled = true;
      try {
        const result = await post(`${listingPath(listing.id)}/favourite`, { active: !listing.favourited });
        listing.favourited = !listing.favourited;
        if (result.listing) Object.assign(listing, result.listing);
        button.classList.toggle('is-active', listing.favourited);
        button.setAttribute('aria-pressed', String(listing.favourited));
        button.textContent = listing.favourited ? '★ Saved' : '☆ Save';
        button.setAttribute('aria-label', `${listing.favourited ? 'Remove from favourites' : 'Add to favourites'}: ${listing.title}`);
        changed?.(listing);
      } catch (error) { toastError(error); }
      finally { button.disabled = false; }
    };
  });
}

function bindCardSelection(container, items, { key, title, removeMany }) {
  const main = container.querySelector('.page-main');
  if (!main) return null;
  const side = container.querySelector('.syllabus-side');
  const find = (id) => items.find((item) => item.id === id);
  const cardOf = (id) => [...main.querySelectorAll('[data-card]')].find((node) => node.dataset.card === id);
  const favourite = (id) => cardOf(id)?.querySelector('[data-favourite]')?.click();
  const groups = (rows) => `<h3>Disciplines</h3>${sideFacts(countBy(rows, (l) => discipline(l.moduleId)).map(([name, n]) => [name, String(n)]))}
    <h3>Levels</h3>${sideFacts(countBy(rows, (l) => difficulty(l.difficulty)).map(([name, n]) => [name, String(n)]))}`;
  const selection = bindSelection({
    key: `community:${key}`, root: main, toolbar: container, item: '[data-card]', id: (el) => el.dataset.card, handle: '.community-card-open',
    title: (el) => find(el.dataset.card)?.title,
   
    grid: () => viewOf('community') === 'grid',
    open: (id) => navigate(link(id)),
    menu: (id) => {
      const l = find(id);
      return [
        { label: 'Open', key: 'Enter', run: () => selection.open(id) },
        { label: 'Open in new tab', run: () => { window.open(link(id), '_blank', 'noopener'); } },
        { label: 'Copy link', run: async () => { await navigator.clipboard.writeText(new URL(link(id), location.href).href); showToast('Link copied.'); } },
        '-',
        { label: l.favourited ? 'Remove from favourites' : 'Add to favourites', run: () => favourite(id) },
      ];
    },
    bulk: removeMany && ((ids) => [{ id: 'remove', label: 'Remove from favourites', key: 'Delete', danger: true, run: () => removeMany(ids) }]),
    remove: removeMany,
    changed(ids) {
      const chosen = ids.map(find).filter(Boolean);
      if (chosen.length === 1) {
        const l = chosen[0];
        fillSide(side, `${sideHead(`${moduleIcon(l.moduleId)} ${esc(discipline(l.moduleId))}`)}<h2>${esc(l.title)}</h2>
          ${l.description ? `<p class="side-text">${esc(l.description)}</p>` : ''}
          ${sideFacts([
            ['Creator', l.creator.name], ['Source', l.source === 'official' ? 'Official' : 'Community'], ['Category', l.category],
            ['Level', difficulty(l.difficulty)], ['Language', l.language], ['Entries', String(l.entryCount ?? 0)],
            ['Likes', String(l.likes ?? 0)], ['Added by', String(l.additions ?? 0)], ['Comments', l.comments === undefined ? '' : String(l.comments)],
            ['Updated', l.updatedAt ? date(l.updatedAt) : ''], ['In this profile', copiesOf(l.id).length ? 'Yes' : ''],
            ['Tags', (l.tags || []).map((tag) => `#${tag}`).join(' ')],
          ])}
          <div class="side-actions"><button type="button" class="button button-primary button-small" data-side="open">Open</button><button type="button" class="button button-secondary button-small" data-side="save">${l.favourited ? '★ Saved' : '☆ Save'}</button></div>`,
        { open: () => selection.open(l.id), save: () => favourite(l.id) });
      } else if (chosen.length > 1) {
        fillSide(side, `${sideHead('Selection')}<h2>${chosen.length} favourites selected</h2>${groups(chosen)}`);
      } else {
        const official = items.filter((l) => l.source === 'official').length;
        fillSide(side, `<h2>${esc(title)}</h2><p>${items.length} ${items.length === 1 ? 'challenge' : 'challenges'} shown</p>${sideFacts([['Official', official ? String(official) : ''], ['In this profile', String(items.filter((l) => copiesOf(l.id).length).length)]])}${groups(items)}`);
      }
    },
  });
  return selection;
}

function hasFilters() {
  return Boolean(filters.q || filters.module || filters.difficulty || filters.category || filters.language || filters.source || filters.tag);
}

async function renderDiscover(content, alive, section = 'discover') {
  const fixed = section === 'official' ? 'official' : section === 'challenges' ? 'community' : '';
  content.innerHTML = `
    <form class="community-search${filtersVisible ? ' is-open' : ''}" role="search">
      <div class="community-search-row"><input type="search" name="q" maxlength="200" aria-label="Search challenges" placeholder="Search challenges" title="Search challenges, topics, or creators" value="${esc(filters.q)}"><button type="submit" class="button button-primary">Search</button><button type="button" class="button button-secondary" data-toggle-filters aria-expanded="${filtersVisible}" aria-controls="community-filters">Filters</button></div>
      <div class="community-filter-row" id="community-filters">
        <label class="field"><span class="community-sr">Discipline</span><select name="module" aria-label="Discipline">${options([['', 'All disciplines'], ...listModules().map((m) => [m.id, m.name])], filters.module)}</select></label>
        <label class="field"><span class="community-sr">Level</span><select name="difficulty" aria-label="Level">${options([['', 'All levels'], ...DIFFICULTIES.filter(([id]) => id !== 'all')], filters.difficulty)}</select></label>
        <label class="field"><span class="community-sr">Category</span><select name="category" aria-label="Category">${options([['', 'All categories'], ...CATEGORIES], filters.category)}</select></label>
        <label class="field"><span class="community-sr">Language</span><input name="language" aria-label="Language" list="community-filter-languages" maxlength="40" placeholder="All languages" value="${esc(filters.language)}"><datalist id="community-filter-languages">${LANGUAGES.map((l) => `<option value="${esc(l)}"></option>`).join('')}</datalist></label>
        <label class="field" ${fixed ? 'hidden' : ''}><span class="community-sr">Source</span><select name="source" aria-label="Source">${options([['', 'All sources'], ['official', 'Official'], ['community', 'Community']], filters.source)}</select></label>
        <label class="sort-control community-sort"><span class="community-sr">Sort</span><select name="sort" aria-label="Sort challenges" title="Sort">${options([['newest', 'Newest'], ['updated', 'Recently updated'], ['liked', 'Most liked'], ['added', 'Most added'], ['title', 'Title A–Z']], filters.sort)}</select></label>
        <button type="button" class="button button-quiet" data-clear hidden>Clear filters</button>
      </div>
    </form>
    <div data-active-tag></div>
    <div data-results aria-live="polite"></div>`;
  const form = content.querySelector('form');
  content.parentElement.querySelector(':scope > .page-sticky')?.append(form);
  addViewSwitcher(content, form.querySelector('.community-search-row'));
  const results = content.querySelector('[data-results]');
  let request = 0;
  let timer;

  const collect = () => {
    for (const key of ['q', 'module', 'difficulty', 'category', 'language', 'source', 'sort']) {
      filters[key] = String(form.elements[key].value || '').trim();
    }
  };

  const count = (n) => `${n} ${n === 1 ? 'challenge' : 'challenges'}`;

  async function load() {
    clearTimeout(timer);
    const current = ++request;
    const valid = () => alive() && current === request;
    const filtered = hasFilters();
    const tagBox = content.querySelector('[data-active-tag]');
    tagBox.innerHTML = filters.tag ? `<div class="community-actions"><span class="community-badge">#${esc(filters.tag)}</span><button type="button" class="text-button" data-remove-tag>Remove tag</button></div>` : '';
    tagBox.querySelector('[data-remove-tag]')?.addEventListener('click', () => { filters.tag = ''; load(); });
    const extra = [filters.module, filters.difficulty, filters.category, filters.language, fixed ? '' : filters.source].filter(Boolean).length;
    form.querySelector('[data-toggle-filters]').textContent = extra ? `Filters (${extra})` : 'Filters';
    form.querySelector('[data-clear]').hidden = !filtered;
    // Show the new results from their start when the header is in use further down the page.
    if (window.scrollY > 0) window.scrollTo(0, 0);
    results.innerHTML = '<div class="community-loading" role="status">Loading challenges…</div>';

    const query = (page, source) => {
      const params = new URLSearchParams({ page: String(page), sort: filters.sort });
      for (const [key, value] of Object.entries(filters)) {
        if (key !== 'sort' && value) params.set(key, value);
      }
      params.set('source', source);
      return `/listings?${params}`;
    };
    try {
      const selected = fixed || filters.source;
      const [official, community] = await Promise.all([
        selected === 'community' ? Promise.resolve(null) : read(query(1, 'official')),
        selected === 'official' ? Promise.resolve(null) : read(query(1, 'community')),
      ]);
      if (!valid()) return;
      const total = (official?.items.length || 0) + (community?.items.length || 0);
      if (filters.q) {
        const term = filters.q.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 60);
        // Avoid recording email addresses or phone numbers entered into search.
        const safe = term.includes('@') || /\d[\d\s()+-]{6,}\d/.test(term) ? '' : term;
        track('search', safe);
        if (!total) track('search_empty', safe);
      }

      let html = '';
      let items = [];
      let pagedSource = '';
      let paged = null;
      const empty = (source) => {
        if (filtered) return '<div class="empty-state compact-empty"><h3>No challenges match your search</h3><p>Try another search or clear some filters.</p><button type="button" class="button button-secondary" data-reset>Clear filters</button></div>';
        if (source === 'official') return '<div class="empty-state compact-empty"><h3>No official challenges yet</h3><p>Challenges published by the Learnium team will appear here.</p></div>';
        return `<div class="empty-state compact-empty"><h3>No Community challenges yet</h3><p>Be the first to share a learning challenge with others.</p>${canAuthor() ? '<button type="button" class="button button-primary" data-publish>Publish a challenge</button>' : ''}</div>`;
      };
      const moreButton = '<div class="community-pagination"><button type="button" class="button button-secondary" data-more>Load more</button></div>';
      const officialHeading = (more) => `<div class="community-section-heading"><div><div class="eyebrow">From the Learnium team</div><h2>Official challenges</h2><p class="community-official-intro">Learning programmes prepared and published by Learnium.</p></div>${more}</div>`;

      if (fixed) {
        paged = fixed === 'official' ? official : community;
        pagedSource = fixed;
        items = [...paged.items];
        const body = `${items.length ? `<div class="community-grid" data-main-grid>${tableHead()}${items.map(card).join('')}</div>` : empty(fixed)}${paged.hasMore ? moreButton : ''}`;
        html = fixed === 'official'
          ? `<section class="community-section community-official-section" data-browse-section="official">${officialHeading(`<span class="small-muted">${count(paged.total)}</span>`)}${body}</section>`
          : `<section class="community-section" data-browse-section="community"><div class="community-section-heading"><h2>Community challenges</h2><span class="small-muted">${count(paged.total)}</span></div>${body}</section>`;
      } else if (filtered && !total) {
        html = `<section class="community-section"><div class="community-section-heading"><h2>Search results</h2></div>${empty('')}</section>`;
      } else {
        const officialItems = (official?.items || []).slice(0, 3);
        const communityItems = (community?.items || []).slice(0, 6);
        items = [...officialItems, ...communityItems];
        if (officialItems.length) {
          html += `<section class="community-section community-official-section" data-browse-section="official">${officialHeading('<a href="#/community/official">View all official →</a>')}<div class="community-grid">${tableHead()}${officialItems.map(card).join('')}</div></section>`;
        }
        if (community && (communityItems.length || !filtered)) {
          html += `<section class="community-section" data-browse-section="community"><div class="community-section-heading"><h2>Community challenges</h2><div class="community-actions"><span class="small-muted">${count(community.total)}</span>${community.total > communityItems.length ? '<a href="#/community/challenges">View all community challenges →</a>' : ''}</div></div>
            ${communityItems.length ? `<div class="community-grid" data-main-grid>${tableHead()}${communityItems.map(card).join('')}</div>` : empty('community')}</section>`;
        }
      }
      results.innerHTML = items.length ? withSide(html) : html;
      const selection = bindCardSelection(results, items, { key: section, title: filtered ? 'Search results' : fixed === 'official' ? 'Official challenges' : fixed ? 'Community challenges' : 'Discover' });
      const refreshed = () => selection?.refresh();
      bindCards(results, items, refreshed);
      results.querySelector('[data-publish]')?.addEventListener('click', () => ctx.publish());
      results.querySelector('[data-reset]')?.addEventListener('click', reset);
      let page = 1;
      const more = results.querySelector('[data-more]');
      if (more) more.onclick = async () => {
        more.disabled = true;
        try {
          const next = await read(query(page + 1, pagedSource));
          if (!valid()) return;
          page += 1;
          const fresh = next.items.filter((item) => !items.some((existing) => existing.id === item.id));
          items.push(...fresh);
          const grid = results.querySelector('[data-main-grid]');
          const template = document.createElement('template');
          template.innerHTML = fresh.map(card).join('');
          const fragment = template.content;
          bindCards(fragment, items, refreshed);
          grid.append(fragment);
          refreshed();
          if (!next.hasMore) more.parentElement.remove();
        } catch (error) { toastError(error); }
        finally { more.disabled = false; }
      };
    } catch (error) {
      if (!valid()) return;
      results.innerHTML = `<div class="empty-state compact-empty"><h3>Could not load challenges</h3><p>${esc(error.message)}</p><button type="button" class="button button-secondary" data-retry>Try again</button></div>`;
      results.querySelector('[data-retry]').onclick = load;
    }
  }

  function reset() {
    const sort = filters.sort;
    filters = { ...emptyFilters(), sort };
    for (const key of ['q', 'module', 'difficulty', 'category', 'language', 'source']) {
      form.elements[key].value = '';
    }
    load();
  }

  form.addEventListener('submit', (event) => { event.preventDefault(); collect(); load(); });
  form.querySelectorAll('select').forEach((select) => select.addEventListener('change', () => { collect(); load(); }));
  form.elements.language.addEventListener('change', () => { collect(); load(); });
  form.elements.q.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (alive()) { collect(); load(); } }, 350);
  });
  form.querySelector('[data-toggle-filters]').onclick = (event) => {
    filtersVisible = !filtersVisible;
    form.classList.toggle('is-open', filtersVisible);
    event.currentTarget.setAttribute('aria-expanded', String(filtersVisible));
  };
  form.querySelector('[data-clear]').onclick = reset;
  await load();
}

function signInPanel(content, title, message) {
  content.innerHTML = `<div class="empty-state"><h2>${esc(title)}</h2><p>${esc(message)}</p><button type="button" class="button button-primary" data-signin-panel>Sign in with Google</button></div>`;
  content.querySelector('[data-signin-panel]').onclick = () => requireSignIn(message);
}

async function renderFavourites(content, alive) {
  if (!user) return signInPanel(content, 'Your favourite challenges', 'Sign in with Google to save challenges and see your favourites on other devices.');
  const { items } = await api('/favourites');
  if (!alive()) return;
  if (!items.length) {
    content.innerHTML = '<div class="empty-state"><h2>No favourites yet</h2><p>Save challenges you want to try later. Your favourites are private to your account.</p><a class="button button-primary" href="#/community">Discover challenges</a></div>';
    return;
  }
  const available = items.filter((item) => item.available !== false);
  const unavailable = items.filter((item) => item.available === false);
  content.innerHTML = `<p class="small-muted">Your favourites are private to your Google account.</p>
    ${available.length ? withSide(`<div class="community-grid">${tableHead()}${available.map(card).join('')}</div>`) : '<div class="community-grid"></div>'}
    ${unavailable.length ? `<section class="community-section"><h2>No longer available</h2><div class="community-admin-list">${unavailable.map((item) => `<article class="community-admin-row"><div class="community-admin-info"><h3>Challenge no longer available</h3><p class="small-muted">The creator or a moderator removed this challenge. Any copy you added is still in your challenges.</p></div><button type="button" class="button button-secondary button-small" data-remove-favourite="${esc(item.id)}">Remove favourite</button></article>`).join('')}</div></section>` : ''}`;
  if (available.length) {
    addViewSwitcher(content, content.firstElementChild);
    const tools = document.createElement('span');
    tools.className = 'list-tools';
    tools.innerHTML = selectButton();
    tools.append(content.firstElementChild.querySelector('.view-switcher'));
    content.firstElementChild.append(tools);
  }
  const selection = bindCardSelection(content, available, {
    key: 'favourites', title: 'Favourites',
    async removeMany(ids) {
      const what = ids.length === 1 ? 'this favourite' : `${ids.length} favourites`;
      if (!(await confirmAction({ title: `Remove ${what}?`, message: 'Any copies you added stay in your challenges.', confirmText: 'Remove' }))) return;
      let removed = 0;
      try {
        for (const id of ids) { await post(`${listingPath(id)}/favourite`, { active: false }); removed += 1; }
        showToast(`${removed} ${removed === 1 ? 'favourite' : 'favourites'} removed.`);
      } catch (error) { toastError(error); }
      if (alive()) await renderFavourites(content, alive);
    },
  });
  bindCards(content, available, (listing) => {
    if (!listing.favourited) renderFavourites(content, alive).catch(toastError);
    else selection?.refresh();
  });
  content.querySelectorAll('[data-remove-favourite]').forEach((button) => {
    button.onclick = async () => {
      button.disabled = true;
      try {
        await post(`${listingPath(button.dataset.removeFavourite)}/favourite`, { active: false });
        await renderFavourites(content, alive);
      } catch (error) { toastError(error); button.disabled = false; }
    };
  });
}

async function renderPublished(content, alive) {
  if (!user) return signInPanel(content, 'Share your challenges', 'Sign in with Google to publish challenges and manage what you have shared.');
  const { items } = await api('/mine');
  if (!alive()) return;
  content.innerHTML = `<p class="small-muted">Changes to your personal challenges stay private until you publish an update. Published files are stored in the Learnium Published Challenges folder in your Google Drive.</p>
    ${items.length ? `<div class="community-admin-list">${items.map((l) => `<article class="community-admin-row" data-publication="${esc(l.id)}">
      <div class="community-admin-info"><div class="community-badges"><span class="community-badge">${esc(discipline(l.moduleId))}</span><span class="community-badge status-${esc(l.status)}">${esc(statusLabel(l.status))}</span>${l.pendingUpdate ? '<span class="community-badge status-pending">Update awaiting review</span>' : ''}${l.source === 'official' ? '<span class="community-badge official">Official</span>' : ''}</div>
      <h3><a href="${link(l.id)}">${esc(l.title)}</a></h3>
      <p class="small-muted">Version ${l.version} · ${l.likes} likes · ${l.additions} added · ${l.comments} comments · Updated ${esc(date(l.updatedAt))}</p>
      ${l.moderationReason ? `<p class="community-text">Moderator: ${esc(l.moderationReason)}</p>` : ''}</div>
      <div class="community-actions">${manageButtons(l)}</div></article>`).join('')}</div>`
      : `<div class="empty-state"><h2>You haven’t published any challenges</h2><p>Share one of your challenges so other learners can use it.</p>${canAuthor() ? '<button type="button" class="button button-primary" data-publish-empty>Publish a challenge</button>' : '<p class="small-muted">Switch to Prepare to publish a challenge.</p>'}</div>`}`;
  content.querySelector('[data-publish-empty]')?.addEventListener('click', () => { if (requireAuthor('Switch to Prepare to publish a challenge.')) ctx.publish(); });
  for (const listing of items) {
    const row = [...content.querySelectorAll('[data-publication]')].find((node) => node.dataset.publication === listing.id);
    bindManage(row, listing, () => renderPublished(content, alive));
  }
}

function manageButtons(l) {
  if (!l.isMine) return '';
  const b = (action, label, extra = '') => `<button type="button" class="button ${extra || 'button-secondary'} button-small" data-manage="${action}">${label}</button>`;
  return [
    l.status !== 'hidden' ? b('update', ['unpublished', 'rejected'].includes(l.status) ? 'Republish' : 'Publish update') : '',
    b('edit', 'Edit details'),
    ['published', 'pending'].includes(l.status) ? b('unpublish', 'Unpublish') : '',
    b('delete', 'Delete', 'button-quiet community-danger'),
  ].join('');
}

function bindManage(container, listing, done, context = ctx) {
  if (!container) return;
  container.querySelectorAll('[data-manage]').forEach((button) => {
    button.onclick = async () => {
      const action = button.dataset.manage;
      if (action === 'update') return context.publish({ listingId: listing.id });
      if (action === 'edit') return editDetails(listing, done);
      if (action === 'delete') return deleteListing(listing, done);
      if (action === 'unpublish') {
        const ok = await confirmAction({
          title: 'Unpublish this challenge?',
          message: `“${listing.title}” will be removed from Community and its Google Drive files will be made private. Learners who already added it keep their copies. You can republish it later.`,
          confirmText: 'Unpublish', danger: false,
        });
        if (!ok) return;
        try {
          const owner = accountId;
          await assertAccount(owner);
          const result = await post(`${listingPath(listing.id)}/unpublish`);
          const privateFiles = await revokeFiles(result.driveFileIds, owner);
          if (privateFiles) showToast('Challenge unpublished.');
          await done();
        } catch (error) { toastError(error); }
      }
    };
  });
}

function editDetails(listing, done) {
  const owner = accountId;
  const canChangeName = Boolean(listing.isMine && listing.source !== 'official');
  const body = formDialog({
    title: 'Edit published details',
    wide: true,
    content: `<p class="dialog-copy">These details describe your publication. Existing copies in learners’ profiles will not change.</p>${detailFields(listing)}
      ${canChangeName ? identityFields(user, { anonymous: Boolean(listing.anonymous), profileId: listing.authorProfileId || '' }) : ''}`,
    submit: 'Save details',
    onSubmit: async (_, form) => {
      const identity = readIdentity(form);
      await assertAccount(owner);
      await post(`${listingPath(listing.id)}/details`, { ...readDetails(form), ...(identity ? { identity } : {}) });
      await applyIdentity(identity);
      showToast('Details saved.');
      await done();
    },
  });
  bindIdentity(body);
}

async function deleteListing(listing, done) {
  const ok = await confirmAction({
    title: 'Delete this publication?',
    message: `“${listing.title}” and its comments will no longer be available in Community. ${listing.isMine ? 'Its files in your Google Drive will be made private.' : ''} Your personal challenge and copies already added by learners will remain. This cannot be undone.`,
    confirmText: 'Delete publication',
  });
  if (!ok) return;
  try {
    const owner = accountId;
    await assertAccount(owner);
    const result = await post(`${listingPath(listing.id)}/delete`);
    const privateFiles = await revokeFiles(result.driveFileIds, owner);
    if (privateFiles) showToast('Publication deleted.');
    await done();
  } catch (error) { toastError(error); }
}

function showCommunityProfile() {
  if (!user) return;
  const owner = accountId;
  const profile = getCurrentProfile();
  const body = formDialog({
    title: 'Community profile',
    content: `<p class="dialog-copy">Your profile name is used for challenges, comments, and feedback unless you choose an anonymous name.</p>
      <label class="field"><span>Profile name</span><input name="displayName" required maxlength="40" value="${esc(defaultProfileName(user))}" placeholder="Enter your name"><small>Changing this name updates content previously shared with this profile. Your email address is never shown.</small></label>
      ${user.legacyName ? `<label class="community-check"><input type="checkbox" name="migrateLegacy"><span><strong>Update earlier content</strong><small>Some of your earlier challenges or comments use the previous Community name “${esc(user.legacyName)}”. Select this to use your profile name for them.</small></span></label>` : ''}
      <div class="community-actions"><button type="button" class="button button-secondary button-small" data-community-feedback>My feedback${user.unreadFeedback ? ` (${user.unreadFeedback} new)` : ''}</button></div>
      <p class="small-muted community-id">Community user ID: ${esc(user.id)}</p>
      ${user.role !== 'owner' ? '<div class="community-profile-delete"><button type="button" class="button button-quiet community-danger" data-delete-community>Delete my Community data</button></div>' : ''}`,
    submit: 'Save name',
    onSubmit: async (data) => {
      const name = validateProfileName(String(data.get('displayName') || ''), profile.id, listProfiles());
      if (name.toLowerCase() === 'my profile') throw new Error('Choose a name for your profile.');
      if (name.includes('@')) throw new Error('Choose a profile name without an email address.');
      await assertAccount(owner);
      if (data.get('migrateLegacy')) {
        await post('/me/legacy-content', { profileId: profile.id, name });
      }
      await applyIdentity({ anonymous: false, profileId: profile.id, name });
      if ((user.profiles || []).some((p) => p.id === profile.id)) {
        await post('/me/profiles', { profiles: [{ id: profile.id, name }] });
      }
      showToast('Profile saved.');
      window.dispatchEvent(new Event('learnium:account-state'));
      setTimeout(() => { if (root?.isConnected) renderCommunity(); }, 0);
    },
  });
  body.querySelector('[data-community-feedback]')?.addEventListener('click', async () => {
    try {
      const { showFeedbackDialog } = await import('../account-ui.js');
      await showFeedbackDialog();
    } catch (error) { toastError(error); }
  });
  body.querySelector('[data-delete-community]')?.addEventListener('click', () => {
    formDialog({
      title: 'Delete my Community data',
      content: '<p class="dialog-copy">This removes all your publications, comments, likes, favourites, and feedback from Community, along with the usage statistics identifier in this browser, and makes your published Google Drive files private. Your personal challenges remain. Other learners keep copies they already added.</p><label class="field"><span>Type DELETE to confirm</span><input name="confirm" required pattern="DELETE" autocomplete="off"></label>',
      submit: 'Delete Community data',
      danger: true,
      onSubmit: async () => {
        const owner = accountId;
        await assertAccount(owner);
        const result = await post('/me/delete');
        await deleteVisitorStatistics();
        window.dispatchEvent(new Event('learnium:account-state'));
        const ok = await revokeFiles(result.driveFileIds, owner);
        if (ok) showToast('Your Community data was deleted.');
        setTimeout(() => navigate('#/community'), 0);
      },
    });
  });
}

function report(type, id) {
  if (!user) return requireSignIn('Sign in with Google to report content.');
  formDialog({
    title: type === 'comment' ? 'Report comment' : 'Report challenge',
    content: `<label class="field"><span>Reason</span><select name="reason">${options([['spam', 'Spam'], ['inappropriate', 'Inappropriate content'], ['copyright', 'Copyright violation'], ['privacy', 'Private information'], ['other', 'Other']], 'spam')}</select></label>
      <label class="field"><span>Details (optional)</span><textarea name="details" rows="4" maxlength="1000"></textarea></label>`,
    submit: 'Send report',
    onSubmit: async (data) => {
      await post('/reports', { targetType: type, targetId: id, reason: data.get('reason'), details: String(data.get('details') || '') });
      showToast('Report sent to the moderators.');
    },
  });
}

async function copiesIn(profileId, listingId) {
  if (profileId === getCurrentProfileId()) {
    await refreshLocal();
    return copiesOf(listingId);
  }
  return callProfile(profileId, 'communityCopies', listingId);
}

async function addChallenge(listing, { another = false, done } = {}) {
  if (!requireAuthor('Switch to Prepare to add this challenge.')) return;
  const profiles = listProfiles();
  const destination = getCurrentProfileId();
  const owner = accountId;

  async function perform(profileId, allowDuplicate) {
    await assertAccount(owner);
    const { pack, listing: current } = await downloadPackage(listing.id);
    await assertAccount(owner);
    const target = getProfile(profileId);
    if (!target || target.deleted) throw new Error('The selected profile no longer exists. Nothing was added.');
    let challenge;
    if (profileId === getCurrentProfileId()) {
      challenge = await savePackage(pack, current, { allowDuplicate });
      await ctx.localChanged();
    } else {
      challenge = await callProfile(profileId, 'addCommunityChallenge', pack, current, allowDuplicate);
    }
    if (user) post(`${listingPath(listing.id)}/added`).catch(() => {});
    return challenge;
  }

  function success(challenge, profileId) {
    const profile = getProfile(profileId);
    const body = openDialog({
      title: 'Challenge added',
      body: `<p class="dialog-copy"><strong>${esc(challenge.title)}</strong> was added to ${profileId === getCurrentProfileId() ? 'your challenges' : `the profile <strong>${esc(profile?.name || '')}</strong>`}. This is your own copy, and it works offline.</p>
        <div class="dialog-actions"><button type="button" class="button button-quiet" data-close-added>Continue browsing</button>${profileId === getCurrentProfileId() ? '<button type="button" class="button button-primary" data-open-added>Open challenge</button>' : '<button type="button" class="button button-primary" data-switch-added>Switch to this profile</button>'}</div>`,
    });
    body.querySelector('[data-close-added]').onclick = closeDialog;
    body.querySelector('[data-open-added]')?.addEventListener('click', () => { closeDialog(); host.openChallenge(challenge.id); });
    body.querySelector('[data-switch-added]')?.addEventListener('click', async () => {
      try {
        const { switchProfile } = await import('../profile-ui.js');
        closeDialog();
        await switchProfile(profileId);
      } catch (error) { toastError(error); }
    });
  }

  if (profiles.length <= 1 && !another) {
    const challenge = await perform(destination, false);
    await done?.();
    success(challenge, destination);
    return;
  }

  const body = openDialog({
    title: 'Add to my challenges',
    body: `<form class="community-form"><p class="dialog-copy">Add an independent copy of <strong>${esc(listing.title)}</strong>. Your progress will be saved in the selected profile.</p>
      <label class="field"><span>Profile</span><select name="profile">${options(profiles.map((p) => [p.id, `${p.name}${p.id === destination ? ' (current)' : ''}`]), destination)}</select></label>
      <p class="community-notice" data-duplicate hidden></p>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-primary" disabled>Add challenge</button></div></form>`,
  });
  const form = body.querySelector('form');
  const submit = form.querySelector('[type=submit]');
  const notice = form.querySelector('[data-duplicate]');
  let duplicate = false;
  let check = 0;
  let busy = false;
  async function checkDuplicate() {
    const current = ++check;
    submit.disabled = true;
    notice.hidden = true;
    try {
      const copies = await copiesIn(form.elements.profile.value, listing.id);
      if (current !== check || !body.isConnected) return;
      duplicate = copies.length > 0;
      notice.hidden = !duplicate;
      notice.textContent = duplicate ? 'This profile already has this challenge. Adding it again creates a separate copy with fresh progress. Your existing copy stays unchanged.' : '';
      submit.textContent = duplicate ? 'Add another copy' : 'Add challenge';
      submit.disabled = false;
    } catch (error) {
      if (current === check && body.isConnected) form.querySelector('[data-error]').textContent = error.message;
    }
  }
  form.elements.profile.onchange = checkDuplicate;
  body.querySelector('[data-cancel]').onclick = closeDialog;
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    submit.disabled = true;
    form.elements.profile.disabled = true;
    submit.textContent = 'Adding…';
    form.querySelector('[data-error]').textContent = '';
    const profileId = form.elements.profile.value;
    try {
      const challenge = await perform(profileId, duplicate);
      await done?.();
      if (body.isConnected) success(challenge, profileId);
      else showToast('Challenge added.');
    } catch (error) {
      if (body.isConnected) {
        form.querySelector('[data-error]').textContent = error.message;
        submit.disabled = false;
        form.elements.profile.disabled = false;
        submit.textContent = duplicate ? 'Add another copy' : 'Add challenge';
      } else toastError(error);
    } finally { busy = false; }
  };
  await checkDuplicate();
}

async function renderDetail(id, container, alive, authWarning = '', initialTab = 'overview', admin = null) {
  const shape = (value) => (admin ? value : publicListing(value));
  let listing = shape(admin ? admin.listing : (await read(listingPath(id))).listing);
  if (!alive()) return;
  if (!admin && !listing.isMine && listing.status !== 'published') {
    throw Object.assign(new Error('This challenge is no longer available.'), { code: 'not_found', status: 404 });
  }
  await refreshLocal();
  if (!alive()) return;
  let downloaded = null;
  let activeTab = 'overview';
  const reload = async () => {
    if (!alive()) return;
    const scroll = window.scrollY;
    if (admin) await admin.reload(activeTab);
    else await renderCommunity();
    window.scrollTo(0, scroll);
  };
  const published = listing.status === 'published';
  const copies = copiesOf(listing.id);
  const latest = copies.reduce((best, copy) => !best || (copy.community.version || 0) > (best.community.version || 0) ? copy : best, null);
  const update = Boolean(latest && published && listing.version > (latest.community.version || 0));
  const supported = Boolean(getModule(listing.moduleId)?.community);
  const canEdit = listing.isMine || (admin && (['owner', 'administrator'].includes(user?.role) || (listing.source === 'official' && user?.role === 'developer')));
  const manage = admin ? [
    manageButtons(listing),
    !listing.isMine && canEdit ? '<button type="button" class="button button-secondary button-small" data-edit-other>Edit details</button>' : '',
    moderationActions(user, listing),
    !listing.isMine && user?.role === 'owner' ? '<button type="button" class="button button-quiet button-small community-danger" data-delete-other>Delete</button>' : '',
  ].join('') : manageButtons(listing);
  const creator = admin && !listing.anonymous && listing.source !== 'official' ? admin.userLink(listing.creator.id, listing.creator.name) : esc(listing.creator.name);

  container.innerHTML = `
    ${admin ? `<button type="button" class="text-button community-back" data-admin-back>← ${esc(admin.backLabel)}</button>`
    : `<a class="community-back" href="${browsePaths[lastBrowse]}">← ${lastBrowse === 'official' ? 'Official Challenges' : lastBrowse === 'challenges' ? 'Community challenges' : 'Community'}</a>`}
    ${authWarning ? `<div class="community-notice" role="status">${esc(authWarning)}</div>` : ''}
    <article class="community-detail ${listing.source === 'official' ? 'community-detail-official' : ''}">
      <div class="community-card-top"><span class="eyebrow">${esc(discipline(listing.moduleId))}</span><span class="community-badges">${listing.source === 'official' ? '<span class="community-badge official">✓ Official · Learnium team</span>' : ''}${listing.featured ? '<span class="community-badge">Featured</span>' : ''}${!published ? `<span class="community-badge status-${esc(listing.status)}">${esc(statusLabel(listing.status))}</span>` : ''}</span></div>
      <h1>${esc(listing.title)}</h1>
      <p class="community-detail-meta">By ${creator}${listing.anonymous ? ' (anonymous)' : ''}${listing.publisher?.id ? ` (${admin.userLink(listing.publisher.id, listing.publisher.name)})` : ''} · ${esc(difficulty(listing.difficulty))} · ${esc(listing.language)} · Updated ${esc(date(listing.updatedAt))}</p>
      ${listing.actualAuthor ? `<p class="small-muted">Anonymous publication by ${admin.userLink(listing.actualAuthor.id, listing.actualAuthor.name)} · User ID: ${esc(listing.actualAuthor.id)}</p>` : ''}
      ${listing.moderationReason ? `<div class="community-notice">Moderator: ${esc(listing.moderationReason)}</div>` : ''}
      ${listing.pendingUpdate ? '<div class="community-notice">An update is awaiting review. The current published version remains available.</div>' : ''}
      ${update && canAuthor() ? `<div class="community-notice">A newer version is available. You can add it as a separate copy and keep your existing progress. <button type="button" class="text-button" data-another>Add new version</button></div>` : ''}
      <div class="community-actions community-detail-actions">
        ${latest ? `<button type="button" class="button button-primary" data-open-copy="${esc(latest.id)}">Open my challenge</button>${published && supported && canAuthor() ? '<button type="button" class="button button-secondary" data-another>Add another copy</button>' : ''}`
          : published && canAuthor() ? `<button type="button" class="button button-primary" data-add ${supported ? '' : 'disabled'}>Add to my challenges</button>` : published ? `<p class="small-muted">Switch to Prepare to add this challenge.</p>` : ''}
        ${published || listing.favourited ? `<button type="button" class="button button-secondary" data-reaction="favourite" aria-pressed="${listing.favourited}">${listing.favourited ? '★ Favourited' : '☆ Favourite'}</button>` : ''}
        ${published ? `<button type="button" class="button button-secondary" data-reaction="like" aria-pressed="${listing.liked}">${listing.liked ? '♥ Liked' : '♡ Like'} <span>${listing.likes}</span></button><button type="button" class="button button-quiet" data-share>Share</button>` : ''}
        ${admin && published ? `<a class="button button-quiet" href="${link(listing.id)}">View public page</a>` : ''}
      </div>
      ${!supported ? '<div class="community-notice">This discipline is not available in your version of Learnium.</div>' : ''}
      ${manage ? `<div class="community-manage"><span class="small-muted">Manage</span><div class="community-actions">${manage}</div></div>` : ''}
      <div class="community-tabs" role="tablist" aria-label="Challenge details">
        ${[['overview', 'Overview'], ['syllabus', `Syllabus (${listing.entryCount})`], ['comments', `Comments (${listing.comments})`]].map(([key, label]) => `<button type="button" role="tab" class="challenge-tab ${key === activeTab ? 'is-active' : ''}" aria-selected="${key === activeTab}" data-detail-tab="${key}">${label}</button>`).join('')}
      </div>
      <div data-detail-panel role="tabpanel"></div>
    </article>${admin ? '' : footer()}`;
  container.querySelector('[data-admin-back]')?.addEventListener('click', () => admin.back());

  const panel = container.querySelector('[data-detail-panel]');
  const add = async (another, button) => {
    if (button) button.disabled = true;
    try {
      await addChallenge(listing, {
        another,
        done: async () => {
          await refreshLocal();
          if (alive()) updateAddedControls();
        },
      });
    } catch (error) {
      if (error.code === 'duplicate') {
        await refreshLocal();
        if (alive()) updateAddedControls();
      }
      toastError(error);
    } finally {
      if (button?.isConnected) button.disabled = false;
    }
  };

  function updateAddedControls() {
    const current = copiesOf(listing.id);
    if (!current.length) return;
    const newest = current.reduce((best, copy) => (copy.community.version || 0) >= (best.community.version || 0) ? copy : best);
    const actions = container.querySelector('.community-detail-actions');
    actions.querySelectorAll('[data-add], [data-open-copy], [data-another]').forEach((node) => node.remove());
    actions.insertAdjacentHTML('afterbegin', `<button type="button" class="button button-primary" data-open-copy="${esc(newest.id)}">Open my challenge</button>${published && supported && canAuthor() ? '<button type="button" class="button button-secondary" data-another>Add another copy</button>' : ''}`);
    bindAdd();
  }

  function bindAdd() {
    container.querySelectorAll('[data-add]').forEach((b) => { b.onclick = () => add(false, b); });
    container.querySelectorAll('[data-another]').forEach((b) => { b.onclick = () => add(true, b); });
    container.querySelectorAll('[data-open-copy]').forEach((b) => { b.onclick = () => host.openChallenge(b.dataset.openCopy); });
  }
  bindAdd();

  container.querySelectorAll('[data-reaction]').forEach((button) => {
    button.onclick = async () => {
      const kind = button.dataset.reaction;
      if (!user) return requireSignIn();
      button.disabled = true;
      try {
        const active = kind === 'like' ? !listing.liked : !listing.favourited;
        const result = await post(`${listingPath(listing.id)}/${kind}`, { active });
        if (result.listing) listing = shape(result.listing);
        else listing = { ...listing, [kind === 'like' ? 'liked' : 'favourited']: active };
        button.setAttribute('aria-pressed', String(active));
        if (kind === 'like') button.innerHTML = `${active ? '♥ Liked' : '♡ Like'} <span>${listing.likes}</span>`;
        else button.textContent = active ? '★ Favourited' : '☆ Favourite';
      } catch (error) { toastError(error); }
      finally { button.disabled = false; }
    };
  });
  container.querySelector('[data-share]')?.addEventListener('click', async () => {
    const url = new URL(import.meta.env.BASE_URL, location.origin);
    url.hash = link(listing.id);
    try {
      await navigator.clipboard.writeText(url.href);
      showToast('Link copied.');
    } catch {
      const body = openDialog({ title: 'Share challenge', body: `<label class="field"><span>Copy this link</span><input readonly value="${esc(url.href)}"></label>` });
      body.querySelector('input').select();
    }
  });
  bindManage(container.querySelector('.community-manage'), listing, () => {
    if (alive()) return admin ? reload() : renderCommunity();
  }, admin ? adminCtx : ctx);
  // Deleting a publication should return to the list.
  container.querySelectorAll('[data-manage="delete"], [data-delete-other]').forEach((button) => {
    button.onclick = () => deleteListing(listing, () => (admin ? admin.back() : navigate('#/community/published')));
  });
  if (admin) {
    container.querySelector('[data-edit-other]')?.addEventListener('click', () => editDetails(listing, reload));
    bindModeration(container, [listing], reload);
  }

  let panelVersion = 0;
  async function showTab(tab) {
    activeTab = tab;
    const version = ++panelVersion;
    const valid = () => alive() && version === panelVersion;
    container.querySelectorAll('[data-detail-tab]').forEach((button) => {
      const selected = button.dataset.detailTab === tab;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-selected', String(selected));
    });
    if (tab === 'overview') {
      panel.innerHTML = `<div class="community-overview">
        <p class="community-text community-description">${esc(listing.description || 'The creator did not add a description.')}</p>
        <dl class="community-facts">
          <div><dt>Discipline</dt><dd>${esc(discipline(listing.moduleId))}</dd></div>
          <div><dt>Category</dt><dd>${esc(listing.category)}</dd></div>
          <div><dt>Level</dt><dd>${esc(difficulty(listing.difficulty))}</dd></div>
          <div><dt>Content</dt><dd>${listing.entryCount} entries · ${size(listing.size)}</dd></div>
          <div><dt>Added by</dt><dd>${listing.additions} ${listing.additions === 1 ? 'learner' : 'learners'}</dd></div>
          <div><dt>Version</dt><dd>${listing.version}</dd></div>
        </dl>
        ${listing.tags.length ? `<div class="community-tags">${listing.tags.map((tag) => `<button type="button" class="community-tag" data-tag="${esc(tag)}">#${esc(tag)}</button>`).join('')}</div>` : ''}
        ${listing.attribution ? `<p class="small-muted">Based on <a href="${admin ? adminLink(listing.attribution.listingId) : link(listing.attribution.listingId)}">${esc(listing.attribution.title)}</a> by ${esc(listing.attribution.creatorName)}.</p>` : ''}
        <p class="small-muted">Free to add. You receive an independent copy that you keep even if the creator removes this challenge. ${listing.allowRepublish ? 'The creator allows you to republish your copy with credit.' : 'Shared copies are for personal learning and cannot be republished to Community.'}</p>
        <div class="community-actions"><button type="button" class="button button-secondary" data-view-syllabus>Preview syllabus</button>${listing.pendingUpdate ? '<button type="button" class="button button-secondary" data-pending-preview>Preview pending update</button>' : ''}<button type="button" class="text-button" data-report>Report challenge</button></div>
      </div>`;
      panel.querySelector('[data-view-syllabus]').onclick = () => showTab('syllabus');
      panel.querySelector('[data-report]').onclick = () => report('listing', listing.id);
      panel.querySelector('[data-pending-preview]')?.addEventListener('click', async () => {
        try {
          const result = await downloadPackage(listing.id, { pending: true });
          const body = openDialog({ title: 'Pending update', wide: true, body: '<div data-preview-root></div>' });
          mountPreview(body.querySelector('[data-preview-root]'), result.pack);
        } catch (error) { toastError(error); }
      });
      panel.querySelectorAll('[data-tag]').forEach((button) => {
        button.onclick = () => {
          filters = { ...emptyFilters(), tag: button.dataset.tag };
          navigate('#/community');
        };
      });
    } else if (tab === 'syllabus') {
      panel.innerHTML = '<div class="community-loading" role="status">Loading syllabus…</div>';
      try {
        if (!downloaded) {
          downloaded = await downloadPackage(listing.id);
          if (!admin) track('community_preview', listing.moduleId);
        }
        if (!valid()) return;
        panel.innerHTML = '<div data-preview-root></div>';
        mountPreview(panel.querySelector('[data-preview-root]'), downloaded.pack);
      } catch (error) {
        if (!valid()) return;
        panel.innerHTML = `<div class="empty-state compact-empty"><h3>Could not load the syllabus</h3><p>${esc(error.message)}</p><button type="button" class="button button-secondary" data-retry>Try again</button></div>`;
        panel.querySelector('[data-retry]').onclick = () => showTab('syllabus');
      }
    } else {
      await renderComments(panel, listing, valid, (count) => {
        const button = container.querySelector('[data-detail-tab="comments"]');
        if (button) button.textContent = `Comments (${count})`;
      }, admin);
    }
  }
  container.querySelectorAll('[data-detail-tab]').forEach((button) => {
    button.onclick = () => showTab(button.dataset.detailTab);
  });
  await showTab(initialTab);
}

async function renderComments(panel, listing, valid, updateCount, admin = null) {
  const shape = (items) => (admin ? items : items.map((c) => publicComment(c, listing)));
  panel.innerHTML = '<div class="community-loading" role="status">Loading comments…</div>';
  let comments = [];
  let page = 1;
  let hasMore = false;
  try {
    const data = await read(`${listingPath(listing.id)}/comments`);
    comments = shape(data.items);
    hasMore = data.hasMore;
  } catch (error) {
    if (!valid()) return;
    panel.innerHTML = `<div class="empty-state compact-empty"><p>${esc(error.message)}</p><button type="button" class="button button-secondary" data-retry>Try again</button></div>`;
    panel.querySelector('[data-retry]').onclick = () => renderComments(panel, listing, valid, updateCount);
    return;
  }
  if (!valid()) return;

  const canReply = Boolean(user && (listing.isMine || (admin && (['owner', 'administrator', 'moderator'].includes(user.role) || (listing.source === 'official' && user.role === 'developer')))));
  const open = listing.commentsEnabled && listing.status === 'published';

  async function refresh() {
    const data = await read(`${listingPath(listing.id)}/comments`);
    if (!valid()) return;
    comments = shape(data.items);
    hasMore = data.hasMore;
    page = 1;
    draw();
    try {
      const result = await read(listingPath(listing.id));
      if (valid()) updateCount(result.listing.comments);
    } catch { /* The comment count will update on the next visit. */ }
  }

  function commentHtml(c) {
    return `<article class="community-comment ${c.parentId ? 'is-reply' : ''}" data-comment="${esc(c.id)}">
      <header><strong>${admin && !c.anonymous ? admin.userLink(c.author.id, c.author.name) : esc(c.author.name)}</strong>${c.anonymous ? '<span class="community-badge">Anonymous</span>' : ''}${c.actualAuthor ? `<span class="small-muted" title="User ID: ${esc(c.actualAuthor.id)}">Account: ${admin.userLink(c.actualAuthor.id, c.actualAuthor.name)} (${esc(c.actualAuthor.id)})</span>` : ''}${c.isCreator ? '<span class="community-badge official">Creator</span>' : ''}<span class="small-muted">${esc(date(c.createdAt))}${c.updatedAt !== c.createdAt ? ' · edited' : ''}</span></header>
      <p class="community-text">${esc(c.body)}</p>
      <div class="community-comment-actions">
        ${canReply && open && !c.parentId ? '<button type="button" class="text-button" data-comment-action="reply">Reply</button>' : ''}
        ${c.isMine && open ? '<button type="button" class="text-button" data-comment-action="edit">Edit</button>' : ''}
        ${c.canDelete ? '<button type="button" class="text-button" data-comment-action="delete">Delete</button>' : ''}
        ${!c.isMine ? '<button type="button" class="text-button" data-comment-action="report">Report</button>' : ''}
      </div></article>`;
  }

  function draw() {
    panel.innerHTML = `<section class="community-comments">
      ${open ? (user ? `<form class="community-form" data-comment-form><label class="field"><span>Add a comment</span><textarea name="body" rows="3" maxlength="2000" required placeholder="Ask a question or share your experience"></textarea></label>${identityFields(user)}<div class="form-error" data-comment-error role="alert"></div><div class="community-comment-submit"><span></span><button class="button button-primary" type="submit">Post comment</button></div></form>`
        : '<div class="community-notice">Sign in with Google to join the discussion. <button type="button" class="text-button" data-comment-signin>Sign in</button></div>')
        : '<p class="small-muted">Comments are turned off for this challenge.</p>'}
      <div class="community-comment-list">${comments.length ? comments.map(commentHtml).join('') : '<p class="small-muted">No comments yet.</p>'}</div>
      ${hasMore ? '<div class="community-pagination"><button type="button" class="button button-secondary" data-more-comments>Load more comments</button></div>' : ''}
    </section>`;
    panel.querySelector('[data-comment-signin]')?.addEventListener('click', () => requireSignIn());
    const form = panel.querySelector('[data-comment-form]');
    if (form) {
      bindIdentity(form);
      form.onsubmit = async (event) => {
        event.preventDefault();
        const button = form.querySelector('[type=submit]');
        const text = form.elements.body.value.trim();
        if (!text || button.disabled) return;
        button.disabled = true;
        form.querySelector('[data-comment-error]').textContent = '';
        try {
          const identity = readIdentity(form);
          await assertAccount(accountId);
          await post(`${listingPath(listing.id)}/comments`, { body: text, identity });
          await applyIdentity(identity);
          if (identity && !identity.anonymous) {
            const label = root?.querySelector('[data-profile]');
            if (label) label.textContent = `Profile: ${getCurrentProfile().name}`;
          }
          await refresh();
        } catch (error) {
          if (form.isConnected) form.querySelector('[data-comment-error]').textContent = error.message;
          else toastError(error);
          button.disabled = false;
        }
      };
    }
    panel.querySelectorAll('[data-comment-action]').forEach((button) => {
      button.onclick = async () => {
        const id = button.closest('[data-comment]').dataset.comment;
        const comment = comments.find((c) => c.id === id);
        const action = button.dataset.commentAction;
        if (action === 'report') return report('comment', id);
        if (action === 'delete') {
          const ok = await confirmAction({ title: 'Delete comment?', message: comment.parentId ? 'This reply will be deleted.' : 'This comment and its replies will be removed from the discussion.', confirmText: 'Delete' });
          if (!ok) return;
          try {
            await post(`/comments/${enc(id)}/delete`);
            await refresh();
          } catch (error) { toastError(error); }
          return;
        }
        const owner = accountId;
        const dialog = formDialog({
          title: action === 'edit' ? 'Edit comment' : 'Reply to comment',
          content: `${action === 'reply' ? `<blockquote class="community-text">${esc(comment.body)}</blockquote>` : ''}<label class="field"><span>${action === 'edit' ? 'Comment' : 'Reply'}</span><textarea name="body" rows="4" maxlength="2000" required>${action === 'edit' ? esc(comment.body) : ''}</textarea></label>${action === 'reply' ? identityFields(user) : ''}`,
          submit: action === 'edit' ? 'Save comment' : 'Post reply',
          onSubmit: async (data, dialogForm) => {
            const body = String(data.get('body') || '').trim();
            if (!body) throw new Error('Write a comment first.');
            await assertAccount(owner);
            if (action === 'edit') await post(`/comments/${enc(id)}/edit`, { body });
            else {
              const identity = readIdentity(dialogForm);
              await post(`${listingPath(listing.id)}/comments`, { body, parentId: id, identity });
              await applyIdentity(identity);
            }
            await refresh();
          },
        });
        bindIdentity(dialog);
      };
    });
    panel.querySelector('[data-more-comments]')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const data = await read(`${listingPath(listing.id)}/comments?page=${page + 1}`);
        if (!valid()) return;
        const draft = panel.querySelector('[data-comment-form] textarea')?.value || '';
        const draftIdentity = panel.querySelector('[data-comment-form] [data-identity]');
        const savedAnonymous = draftIdentity?.querySelector('[name=anonymous]').checked || false;
        const savedName = draftIdentity?.querySelector('[name=identityName]').value;
        page += 1;
        comments.push(...shape(data.items).filter((c) => !comments.some((existing) => existing.id === c.id)));
        hasMore = data.hasMore;
        draw();
        const textarea = panel.querySelector('[data-comment-form] textarea');
        if (textarea) textarea.value = draft;
        const restored = panel.querySelector('[data-comment-form] [data-identity]');
        if (restored) {
          const toggle = restored.querySelector('[name=anonymous]');
          toggle.checked = savedAnonymous;
          toggle.dispatchEvent(new Event('change'));
          if (savedName !== undefined) restored.querySelector('[name=identityName]').value = savedName;
        }
      } catch (error) { toastError(error); button.disabled = false; }
    });
  }
  draw();
}

export async function communityAccountChanged() {
  if (!root?.isConnected) return;
  const connection = await getConnection().catch(() => null);
  if ((connection?.account?.id || null) !== accountId) await renderCommunity();
}

