import './challenge-filters.css';
import './dashboard.css';
import { deleteRecord, getAll, getSetting, put, putMany } from './db.js';
import { scheduleAutomaticBackup, setBackupStatusListener, connectBackupFolder, getBackupSummary } from './backup.js';
import { startProfileUI, showManageProfiles } from './profile-ui.js';
import { setProfileBackupHooks, startProfileExport, startProfileRestore } from './profile-backup-ui.js';
import { startAccountStatus } from './account-status.js';
import { getSignedInUser, setAccountLeaveHandler, showAccountDialog, showFeedbackDialog } from './account-ui.js';
import { getCurrentProfile, getCurrentProfileId, listProfiles } from './profiles.js';
import { waitForLocalWrites } from './sync/tracking.js';
import { active, autoScrollDuringDrag, dateNow, escapeHtml, formatDate, formatDuration, naturalCompare, nextOrder, uid } from './utils.js';
import { appRoot, closeDialog, confirmAction, openDialog, setAppContent, showToast } from './dom.js';
import { showCreateChallengeForm } from './challenges.js';
import {
  bindCategoryField, challengeCategory, challengeClassificationFields, disciplineName, challengeFilterMarkup, difficultyLabel, emptyChallengeFilters,
  filterChallenges, groupedChallengesMarkup, hasChallengeFilters, manageCategoriesButton,
} from './challenge-filters.js';
import { keepCategories, listCategories, savedCategories } from './categories.js';
import { showCategoryManager } from './category-manager.js';
import { bindDetails, bindViewSwitcher, detailsButton, detailsPanel, isExpanded, loadViews, viewOf, viewSwitcher, viewTableHead } from './views.js';
import { globalDashboard, getChallengeProgress } from './dashboard.js';
import { challengeOrigin, challengeTileAttributes, moduleIcon } from './module-colors.js';
import { importChallengeFile } from './challenge-import.js';
import { registerModules, listDisciplines, getModule, getChallengeModuleId, unavailableDisciplineMessage } from './modules.js';
import { createModuleStorage } from './module-data.js';
import { cleanLocalSharedTools } from './syllabus/data/storage.js';
import { prepareSync, startSync, showSyncDialog, showUpdateBanner, hideUpdateBanner } from './sync/ui.js';
import { track, statisticsEnabled, setStatisticsEnabled } from './analytics.js';
import { startAppServices, setBannerPage } from './app-services.js';
import { measurePage } from './page-measure.js';
import { startStickyNav } from './sticky-nav.js';
import { finishProfileSwitch } from './profile-transition.js';
import { closeExplorerAtHome, escapeExplorer, refreshExplorer, startExplorer } from './explorer/index.js';
import { bindSelection, countBy, currentSelection, fillSide, quickOpen, selectButton, showMenu, showShortcuts, sideFacts, sideHead, sideProgress, startSelection, withSide } from './selection.js';
import { canAuthor, isStudyMode, onMobileModeChange, requireAuthor, setMobileMode, startMobileMode } from './mobile-mode.js';

const state = {
  view: 'home',
  challengeId: null,
  parentId: null,
  entryId: null,
  challengeSort: 'manual',
  challengeTab: 'active',
  challengeFilters: emptyChallengeFilters(),
  challengeGroup: '',
  showAllModules: false,
  showAllChallenges: false,
  homePage: 'challenges',
  controlsOpen: false,
  listSort: 'manual',
  expandedItems: new Set(),
  nestedListSorts: {},
  appData: { challenges: [], entries: [], sessions: [], annotations: [], categories: [] },
};

function directChildren(challengeId, parentId) {
  return state.appData.entries.filter((entry) => entry.challengeId === challengeId && (entry.parentId || null) === (parentId || null) && !entry.deletedAt);
}

function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? '' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
function compareCompletionDate(a, b, newestFirst = true) {
  const aTime = Date.parse(a.completedAt || '') || 0;
  const bTime = Date.parse(b.completedAt || '') || 0;
  if (!aTime && bTime) return 1;
  if (aTime && !bTime) return -1;
  if (aTime !== bTime) return newestFirst ? bTime - aTime : aTime - bTime;
  return naturalCompare(a.title, b.title);
}
function challengeCard(challenge) {
  const module = getModule(getChallengeModuleId(challenge));
  const cardLabel = module?.cardLabel || `${module?.name || listDisciplines().find((item) => item.id === getChallengeModuleId(challenge))?.name || getChallengeModuleId(challenge)} challenge`;
  const cardDescription = module?.cardDescription || 'A personal learning programme.';
  const details = module?.getCardDetails?.(challenge, state.appData) || {
    progress: `${Math.round(getChallengeProgress(challenge, state.appData) * 100)}% complete`,
    activity: challenge.completed ? 'Completed' : 'Active',
  };
  const range = [challenge.startDate ? `Starts ${formatDate(challenge.startDate)}` : '', challenge.targetDate ? `Target ${formatDate(challenge.targetDate)}` : ''].filter(Boolean).join(' · ');
  const moduleId = getChallengeModuleId(challenge);
  const origin = challengeOrigin(challenge);
  const originLabel = origin === 'official' ? '<span class="community-badge official">✓ Official</span>' : origin === 'community' ? '<span class="community-badge is-community">Community</span>' : '';
  const completionLabel = challenge.completed ? `<span class="challenge-completed-badge">✓ Completed</span>` : '';
  const completionDate = challenge.completed ? `<span class="challenge-completed-date">${challenge.completedAt ? `Completed ${escapeHtml(formatDateTime(challenge.completedAt))}` : 'Completion date not recorded'}</span>` : '';
  const badges = `${originLabel}${challenge.pinned ? `<span class="challenge-pin-badge" title="Pinned challenge">${PIN_ICON}<span>Pinned</span></span>` : ''}${completionLabel}`;
  const percent = Math.round(getChallengeProgress(challenge, state.appData) * 100);
  const key = `challenge:${challenge.id}`;
  const source = challenge.community?.listingId ? `From Community · <a href="#/community/challenge/${escapeHtml(encodeURIComponent(challenge.community.listingId))}">${escapeHtml(challenge.community.creatorName || 'Original challenge')}</a>` : '';
  const category = escapeHtml(challenge.category || '');
  const level = escapeHtml(difficultyLabel(challenge.difficulty));
  const target = escapeHtml(formatDate(challenge.targetDate));
  const more = detailsPanel(key, escapeHtml(challenge.description || challenge.objective || cardDescription), [
    ['Objective', challenge.description ? escapeHtml(challenge.objective || '') : ''],
    ['Category', category || 'Uncategorised'],
    ['Difficulty', level || 'Not specified'],
    ['Start date', escapeHtml(formatDate(challenge.startDate))],
    ['Target date', target],
    ['Progress', escapeHtml(details.progress)],
    ['Activity', escapeHtml(details.activity)],
    ['Completed', challenge.completed ? escapeHtml(formatDateTime(challenge.completedAt) || 'Date not recorded') : ''],
    ['Source', source],
  ], `<button type="button" class="button button-primary button-small" data-open-challenge="${challenge.id}">Open challenge →</button>`);
  return `<article class="challenge-card ${challenge.completed ? 'is-completed' : ''}${challenge.pinned ? ' is-pinned' : ''}${isExpanded(key) ? ' is-expanded' : ''}" data-challenge="${challenge.id}" ${challengeTileAttributes(moduleId, origin)}>
    <div class="challenge-card-main">
      <div class="challenge-card-top"><span class="eyebrow">${moduleIcon(moduleId)} ${escapeHtml(cardLabel)}</span>${badges ? `<span class="card-badges">${badges}</span>` : ''}</div>
      <button type="button" class="challenge-card-open" data-open-challenge="${challenge.id}"><h2>${escapeHtml(challenge.title)}</h2><p>${escapeHtml(challenge.description || challenge.objective || cardDescription)}</p></button>
    ${challenge.community?.listingId ? `<div class="challenge-community-source">From Community · <a href="#/community/challenge/${escapeHtml(encodeURIComponent(challenge.community.listingId))}">${escapeHtml(challenge.community.creatorName || 'Original challenge')}</a></div>` : ''}
    ${challenge.category || challenge.difficulty ? `<div class="challenge-classification">${challenge.category ? `<span>${escapeHtml(challenge.category)}</span>` : ''}${challenge.difficulty ? `<span>${escapeHtml(difficultyLabel(challenge.difficulty))}</span>` : ''}</div>` : ''}
    </div>
    <span class="view-cell">${category || '—'}</span><span class="view-cell">${level || '—'}</span><span class="view-cell">${target || '—'}</span>
    <div class="challenge-card-meta"><span class="progress-pill">${escapeHtml(details.progress)}</span><span class="challenge-card-track" aria-hidden="true"><i style="width:${percent}%"></i></span>${completionDate}${range ? `<span>${escapeHtml(range)}</span>` : ''}</div>
    <div class="challenge-card-footer"><span>${escapeHtml(details.activity)}</span>${quickOpen(challenge.title)}</div>
    <div class="card-top-actions">${quickOpen(challenge.title)}${detailsButton(key, challenge.title)}${canAuthor() && state.challengeSort === 'manual' && !state.challengeGroup ? `<button type="button" class="drag-handle" draggable="true" data-challenge-drag="${challenge.id}" title="Drag to reorder" aria-label="Drag to reorder">⠿</button>` : ''}<button type="button" class="icon-button" data-challenge-menu="${challenge.id}" aria-label="Challenge actions">•••</button></div>
    ${more}
  </article>`;
}

const PIN_ICON = '<svg class="pin-icon" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M9.8 1.3a1 1 0 0 1 1.4 0l3.5 3.5a1 1 0 0 1 0 1.4l-1.2 1.2-1-.6-2.3 2.3.2 2.6-1.1 1.1-2.6-2.6-3.4 3.4-1-1 3.4-3.4-2.6-2.6 1.1-1.1 2.6.2 2.3-2.3-.6-1z"/></svg>';

let communityModule = null;
let announcementsModule = null;
let modulesGuide = null;
let communityNavigation = 0;

function announcementHash(hash = location.hash) {
  return hash === '#/announcements' || hash.startsWith('#/announcements/');
}

function modulesHash(hash = location.hash) {
  return hash === '#/modules' || hash.startsWith('#/modules/');
}

function adminHash(hash = location.hash) {
  return hash === '#/admin' || hash.startsWith('#/admin/');
}

function communityHash(hash = location.hash) {
  return hash === '#/community' || hash.startsWith('#/community/') || announcementHash(hash) || modulesHash(hash) || adminHash(hash);
}

function updateMainNavigation() {
  const announcements = state.view === 'community' && announcementHash();
  const admin = state.view === 'community' && adminHash();
  const modules = state.view === 'community' && modulesHash();
  const community = state.view === 'community' && !announcements && !admin && !modules;
  const dashboard = state.view === 'home' && state.homePage === 'dashboard';
  for (const [id, selected] of [['nav-dashboard', dashboard], ['nav-my-challenges', !dashboard && !community && !announcements && !admin && !modules], ['nav-modules', modules], ['nav-community', community], ['nav-announcements', announcements]]) {
    const link = document.getElementById(id);
    if (!link) continue;
    link.classList.toggle('is-active', selected);
    if (selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  setBannerPage(state.view === 'home');
  refreshExplorer();
}

function clearCommunityHash() {
  communityNavigation += 1;
  communityModule?.closeCommunity();
  announcementsModule?.closeAnnouncements();
  modulesGuide?.closeModules();
  if (communityHash()) history.replaceState(history.state, '', `${location.pathname}${location.search}`);
}

async function enterCommunity() {
  if (location.hash === '#/community/admin' || location.hash.startsWith('#/community/admin/')) {
    history.replaceState(history.state, '', `${location.pathname}${location.search}#/admin${location.hash.slice('#/community/admin'.length)}`);
  }
  const navigation = ++communityNavigation;
  try {
    if (state.view !== 'community') {
      if (activeModule?.flush && await activeModule.flush() === false) {
        throw new Error('Save your current changes before continuing.');
      }
      await waitForLocalWrites();
    }
    const announcements = announcementHash();
    const modules = modulesHash();
    if (announcements) announcementsModule ||= await import('./announcements/view.js');
    else if (modules) modulesGuide ||= await import('./module-guide/view.js');
    else communityModule ||= await import('./community/view.js');
    if (navigation !== communityNavigation || !communityHash()) return;
    if (announcements || modules) communityModule?.closeCommunity();
    if (!announcements) announcementsModule?.closeAnnouncements();
    if (!modules) modulesGuide?.closeModules();
    if (state.view !== 'community') leaveModule();
    state.view = 'community';
    state.challengeId = null;
    state.parentId = null;
    state.entryId = null;
    hideUpdateBanner();
    if (announcements) {
      updateMainNavigation();
      await announcementsModule.renderAnnouncements({ root: appRoot, goHome });
      return;
    }
    if (modules) {
      updateMainNavigation();
      modulesGuide.renderModules({
        root: appRoot,
        openChallenge,
        reviewImport: reviewChallengeImport,
        localChanged: async () => { state.appData = await loadData(); },
      });
      return;
    }
    communityModule.initCommunity({
      root: appRoot,
      goHome,
      openChallenge,
      localChanged: async () => { state.appData = await loadData(); },
    });
    updateMainNavigation();
    const communityPage = adminHash() ? 'admin' : location.hash.split('/')[2] || 'discover';
    track('page', `community-${['discover', 'challenge', 'publish', 'favourites', 'published', 'admin'].includes(communityPage) ? communityPage : 'discover'}`);
    await communityModule.renderCommunity();
  } catch (error) {
    showToast(error.message || (announcementHash() ? 'Could not open Announcements.' : modulesHash() ? 'Could not open Modules.' : adminHash() ? 'Could not open the Admin Panel.' : 'Could not open Community.'), 'error');
    if (navigation === communityNavigation && state.view !== 'community') {
      // Keep the current challenge open if its changes could not be saved.
      clearCommunityHash();
      if (!activeModule) goHome();
    }
  }
}

// The browser tab remembers which of the two home pages was chosen, so a reload stays there.
const HOME_PAGE_KEY = 'learnium2-home-page';
function chooseHomePage(page) {
  state.homePage = page;
  try { sessionStorage.setItem(HOME_PAGE_KEY, page); } catch { /* Storage may be unavailable. */ }
}
function startingHomePage() {
  let saved = null;
  try { saved = sessionStorage.getItem(HOME_PAGE_KEY); } catch { /* Storage may be unavailable. */ }
  if (saved === 'dashboard' || saved === 'challenges') return saved;
  return active(state.appData.challenges).length ? 'dashboard' : 'challenges';
}

const siteFooter = () => `<footer class="site-footer"><nav aria-label="Help and policies"><a href="${import.meta.env.BASE_URL}about.html" target="_blank" rel="noopener">Help &amp; About</a><a href="${import.meta.env.BASE_URL}privacy.html" target="_blank" rel="noopener">Privacy Policy</a><a href="${import.meta.env.BASE_URL}terms.html" target="_blank" rel="noopener">Terms of Service</a></nav></footer>`;

function renderDashboard(challenges) {
  const content = globalDashboard(challenges, state.appData, { showAll: state.showAllModules, showAllChallenges: state.showAllChallenges });
  setAppContent(`<section class="home-page">
    <div class="page-sticky"><div class="page-heading-row home-heading"><h1>Dashboard</h1>${content ? '<div class="home-heading-actions"><button type="button" class="button button-secondary" data-show-challenges>View my challenges</button></div>' : ''}</div></div>
    ${content || (isStudyMode()
      ? '<div class="empty-state"><div class="empty-icon">＋</div><h2>No progress to show yet</h2><p>Switch to Prepare to create or import a challenge, then return here to study.</p><button type="button" class="button button-primary" data-switch-prepare>Switch to Prepare</button></div>'
      : '<div class="empty-state"><div class="empty-icon">＋</div><h2>No progress to show yet</h2><p>Create a learning challenge to see your progress and practice here.</p><button type="button" class="button button-primary" data-dashboard-create>Create your first challenge</button></div>')}
    ${siteFooter()}
  </section>`);
  appRoot.querySelector('[data-show-challenges]')?.addEventListener('click', () => showHomePage('challenges'));
  appRoot.querySelector('[data-dashboard-create]')?.addEventListener('click', createChallenge);
  appRoot.querySelector('[data-switch-prepare]')?.addEventListener('click', () => setMobileMode('prepare'));
  for (const [id, key] of [['dashboard-show-all', 'showAllModules'], ['dashboard-show-all-challenges', 'showAllChallenges']]) {
    appRoot.querySelector(`#${id}`)?.addEventListener('click', () => {
      const scroll = window.scrollY;
      state[key] = !state[key];
      renderHome();
      document.getElementById(id)?.focus({ preventScroll: true });
      window.scrollTo(0, scroll);
    });
  }
  appRoot.querySelector('.dashboard-page')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-dashboard-open]');
    if (button) openChallenge(button.dataset.dashboardOpen, button.dataset.dashboardEntry || null);
  });
  const table = appRoot.querySelector('.dashboard-table tbody');
  if (table) bindSelection({
    key: 'dashboard', root: table, item: '[data-dashboard-row]', id: (el) => el.dataset.dashboardRow, handle: '[data-dashboard-open]',
    open: (id) => openChallenge(id),
    menu: (id) => [{ label: 'Open', key: 'Enter', run: () => currentSelection()?.open(id) }, '-', ...challengeActions(id)],
    edit: canAuthor() ? editChallenge : undefined, remove: canAuthor() ? deleteChallenges : undefined,
  });
}

const challengesText = (n) => `${n} challenge${n === 1 ? '' : 's'}`;
const averageProgress = (rows) => (rows.length ? Math.round((rows.reduce((sum, row) => sum + getChallengeProgress(row, state.appData), 0) / rows.length) * 100) : 0);

function challengeTotals(rows) {
  const ids = new Set(rows.map((row) => row.id));
  const entries = state.appData.entries.filter((entry) => ids.has(entry.challengeId) && !entry.deletedAt);
  const sessions = state.appData.sessions.filter((session) => ids.has(session.challengeId));
  const seconds = sessions.reduce((sum, session) => sum + (session.durationSeconds || 0), 0);
  return [
    ['Entries complete', `${entries.filter((entry) => entry.completed).length}/${entries.length}`],
    ['Practice sessions', String(sessions.length)],
    ['Practice time', seconds ? formatDuration(seconds) : ''],
  ];
}

function challengeGroups(rows) {
  const group = (title, pairs) => `<h3>${title}</h3>${sideFacts(pairs.map(([name, n]) => [name, String(n)]))}`;
  const categories = new Map();
  for (const row of rows) { const name = challengeCategory(row) || 'Uncategorised'; if (!categories.has(name.toLocaleLowerCase())) categories.set(name.toLocaleLowerCase(), name); }
  return group('Disciplines', countBy(rows, (row) => disciplineName(getChallengeModuleId(row))))
    + group('Categories', countBy(rows, (row) => categories.get((challengeCategory(row) || 'Uncategorised').toLocaleLowerCase())));
}

function challengesOverview(rows, total, filtering) {
  const today = new Date();
  const stamp = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const overdue = rows.filter((row) => !row.completed && row.targetDate && row.targetDate < stamp).length;
  const upcoming = rows.filter((row) => !row.completed && row.targetDate >= stamp).map((row) => row.targetDate).sort()[0];
  const pinned = rows.filter((row) => row.pinned).length;
  return `<h2>${filtering ? 'Filtered challenges' : state.challengeTab === 'completed' ? 'Completed challenges' : 'Active challenges'}</h2>
    ${filtering ? `<p class="small-muted">Showing ${rows.length} of ${challengesText(total)}.</p>` : ''}
    ${sideProgress(averageProgress(rows), `average progress of ${challengesText(rows.length)}`)}
    ${sideFacts([...challengeTotals(rows), ['Pinned', pinned ? String(pinned) : ''], ['Past target date', overdue ? String(overdue) : ''], ['Next target date', upcoming ? formatDate(upcoming) : '']])}
    ${challengeGroups(rows)}
    <p class="side-hint">Click to preview, double-click to open. <button type="button" class="text-button" data-side="help">Shortcuts</button></p>`;
}

function challengePreview(challenge) {
  const moduleId = getChallengeModuleId(challenge);
  const details = getModule(moduleId)?.getCardDetails?.(challenge, state.appData) || {};
  const kids = directChildren(challenge.id, null).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  const intro = challenge.description || challenge.objective || '';
  return `${sideHead(`${moduleIcon(moduleId)} ${escapeHtml(disciplineName(moduleId))}`)}<h2>${escapeHtml(challenge.title)}</h2>
    ${intro ? `<p class="side-text">${escapeHtml(intro)}</p>` : ''}
    ${sideProgress(averageProgress([challenge]), details.progress || 'complete')}
    ${sideFacts([
      ['Status', challenge.completed ? `Completed${challenge.completedAt ? ` ${formatDateTime(challenge.completedAt)}` : ''}` : 'Active'],
      ['Objective', challenge.description ? challenge.objective : ''],
      ['Category', challengeCategory(challenge) || 'Uncategorised'],
      ['Difficulty', difficultyLabel(challenge.difficulty)],
      ['Starts', formatDate(challenge.startDate)],
      ['Target', formatDate(challenge.targetDate)],
      ...challengeTotals([challenge]),
      ['Source', challenge.community?.listingId ? `Community · ${challenge.community.creatorName || 'Original challenge'}` : ''],
    ])}
    ${kids.length ? `<h3>Contents</h3><ul class="side-kids">${kids.slice(0, 6).map((kid) => `<li><button type="button" data-side="entry" data-side-id="${escapeHtml(kid.id)}">${escapeHtml(kid.title)}${kid.completed ? ' ✓' : ''}</button></li>`).join('')}</ul>${kids.length > 6 ? `<p class="small-muted">and ${kids.length - 6} more</p>` : ''}` : ''}
    <div class="side-actions"><button type="button" class="button button-primary button-small" data-side="open">Open</button><button type="button" class="button button-secondary button-small" data-side="edit">Edit</button></div>`;
}

function bindChallengeSelection(rows, total, filtering) {
  const main = appRoot.querySelector('.page-main');
  if (!main) return;
  const side = appRoot.querySelector('.syllabus-side');
  const selection = bindSelection({
    key: `challenges:${state.challengeTab}`, root: main, item: '[data-challenge]', id: (el) => el.dataset.challenge, handle: '.challenge-card-open',
    title: (el) => getChallengeFrom(el.dataset.challenge)?.title,
    refocus: true,
    grid: () => viewOf('challenges') === 'grid',
    open: (id) => openChallenge(id),
    menu: (id) => [{ label: 'Open', key: 'Enter', run: () => selection.open(id) }, '-', ...challengeActions(id)],
    bulk: canAuthor() ? challengeBulkActions : undefined,
    edit: canAuthor() ? editChallenge : undefined, remove: canAuthor() ? deleteChallenges : undefined,
    changed(ids) {
      const chosen = ids.map(getChallengeFrom).filter(Boolean);
      if (chosen.length === 1) {
        const id = chosen[0].id;
        fillSide(side, challengePreview(chosen[0]), {
          open: () => selection.open(id), edit: () => editChallenge(id),
          entry: (entryId) => { selection.remember(); return openChallenge(id, entryId); },
        });
      } else if (chosen.length > 1) {
        fillSide(side, `${sideHead('Selection')}<h2>${challengesText(chosen.length)} selected</h2>${sideProgress(averageProgress(chosen), 'average progress')}${sideFacts(challengeTotals(chosen))}${challengeGroups(chosen)}`);
      } else fillSide(side, challengesOverview(rows, total, filtering), { help: showShortcuts });
    },
  });
}

async function saveChallenges(rows, message, names = [], entries = []) {
  if (!rows.length) return;
  const settings = keepCategories(state.appData.categories, names);
  await putMany({ challenges: rows, settings, ...(entries.length ? { entries } : {}) });
  state.appData.categories = [...(state.appData.categories || []), ...settings];
  const merge = (list, changed) => { const byId = new Map(changed.map((row) => [row.id, row])); return list.map((row) => byId.get(row.id) || row); };
  state.appData.challenges = merge(state.appData.challenges, rows);
  if (entries.length) state.appData.entries = merge(state.appData.entries, entries);
  scheduleAutomaticBackup();
  showToast(message);
  render();
}

function challengeBulkActions(ids) {
  const rows = ids.map(getChallengeFrom).filter(Boolean);
  const bump = (row) => ({ ...row, version: (row.version || 1) + 1 });
  const complete = (value) => {
    const now = dateNow();
    const changed = rows.filter((row) => Boolean(row.completed) !== value).map((row) => ({ ...row, completed: value, ...(value ? { completedAt: now } : {}), updatedAt: now }));
    return saveChallenges(changed, `${challengesText(changed.length)} ${value ? 'marked complete' : 'reopened'}.`);
  };
  const done = rows.length ? rows.every((row) => row.completed) : state.challengeTab === 'completed';
  return [
    (!rows.length || rows.some((row) => !row.pinned)) && { id: 'pin', label: 'Pin', run: () => { const changed = rows.filter((row) => !row.pinned).map((row) => ({ ...bump(row), pinned: true })); return saveChallenges(changed, `${challengesText(changed.length)} pinned.`); } },
    rows.some((row) => row.pinned) && { id: 'unpin', label: 'Unpin', run: () => { const changed = rows.filter((row) => row.pinned).map((row) => { const next = bump(row); delete next.pinned; return next; }); return saveChallenges(changed, `${challengesText(changed.length)} unpinned.`); } },
    { id: 'category', label: 'Category…', run: () => changeChallengesCategory(rows) },
    { id: 'duplicate', label: 'Duplicate', run: () => duplicateChallengeRows(ids) },
    done ? { id: 'reopen', label: 'Reopen', run: () => complete(false) } : { id: 'complete', label: 'Mark complete', run: () => complete(true) },
    { id: 'delete', label: 'Delete', key: 'Delete', danger: true, run: () => deleteChallenges(ids) },
  ];
}

function changeChallengesCategory(rows) {
  const categories = currentCategories();
  const shared = rows.every((row) => challengeCategory(row).toLocaleLowerCase() === challengeCategory(rows[0]).toLocaleLowerCase()) ? rows[0] : {};
  const body = openDialog({ title: 'Change category', body: `<form class="challenge-form"><p class="dialog-copy">Choose a category for ${challengesText(rows.length)}.</p>${challengeClassificationFields(shared, categories)}<div class="form-error" data-error></div><div class="dialog-actions"><button class="button button-quiet" type="button" data-cancel>Cancel</button><button class="button button-primary">Save</button></div></form>` });
  const form = body.querySelector('form');
  form.elements.difficulty.closest('label').remove();
  const readCategory = bindCategoryField(form, categories);
  body.querySelector('[data-cancel]').addEventListener('click', closeDialog);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const category = readCategory();
      const now = dateNow();
      const changed = rows.map((row) => ({ ...row, category, updatedAt: now, version: (row.version || 1) + 1 }));
      closeDialog();
      await saveChallenges(changed, `Category changed for ${challengesText(rows.length)}.`, [...rows.map((row) => row.category), category]);
    } catch (error) {
      if (body.isConnected) body.querySelector('[data-error]').textContent = error.message;
      else showToast(error.message, 'error');
    }
  });
}

async function deleteChallenges(ids) {
  if (ids.length === 1) return deleteChallenge(ids[0]);
  const rows = ids.map(getChallengeFrom).filter(Boolean);
  if (!rows.length) return;
  const chosen = new Set(rows.map((row) => row.id));
  const children = state.appData.entries.filter((item) => chosen.has(item.challengeId) && !item.deletedAt);
  const published = rows.some((row) => row.communityPublication?.listingId) ? ' Published versions will remain available until you unpublish or delete them in Community → My published.' : '';
  const ok = await confirmAction({ title: `Delete ${challengesText(rows.length)} and their contents?`, message: `This will remove ${challengesText(rows.length)} and all ${children.length} content entries from your active lists. Past training history will be retained.${published}` });
  if (!ok) return;
  const now = dateNow();
  const gone = (row) => ({ ...row, deletedAt: now, updatedAt: now });
  await saveChallenges(rows.map(gone), `${challengesText(rows.length)} deleted. Training history was retained.`, rows.map((row) => row.category), children.map(gone));
}

function renderHome() {
  clearCommunityHash();
  updateMainNavigation();
  const challenges = active(state.appData.challenges);
  if (state.homePage === 'dashboard') {
    renderDashboard(challenges);
    return;
  }
  const challengeSort = state.challengeSort;
  const visibleChallenges = challenges.filter((challenge) => state.challengeTab === 'completed' ? challenge.completed : !challenge.completed);
  const filtering = hasChallengeFilters(state.challengeFilters);
  let ordered = filterChallenges(visibleChallenges, state.challengeFilters);
  if (challengeSort === 'title-asc') ordered.sort((a, b) => naturalCompare(a.title, b.title));
  else if (challengeSort === 'title-desc') ordered.sort((a, b) => naturalCompare(b.title, a.title));
  else if (challengeSort === 'modified-newest') ordered.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  else if (challengeSort === 'modified-oldest') ordered.sort((a, b) => (a.updatedAt || '').localeCompare(b.updatedAt || ''));
  else if (challengeSort === 'completed-newest') ordered.sort((a, b) => compareCompletionDate(a, b, true));
  else if (challengeSort === 'completed-oldest') ordered.sort((a, b) => compareCompletionDate(a, b, false));
  else if (challengeSort === 'original') ordered.sort((a, b) => {
    const createdDiff = (Date.parse(a.createdAt || '') || 0) - (Date.parse(b.createdAt || '') || 0);
    return createdDiff || (a.originalOrder ?? a.sortOrder ?? 0) - (b.originalOrder ?? b.sortOrder ?? 0) || naturalCompare(a.title, b.title);
  });
  else ordered.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  ordered = [...ordered.filter((item) => item.pinned), ...ordered.filter((item) => !item.pinned)];
  const completedChallenges = challenges.filter((item) => item.completed).length;
  const controlCount = ['module', 'category', 'difficulty', 'dates'].filter((key) => state.challengeFilters[key]).length + (state.challengeGroup ? 1 : 0);
  setAppContent(`<section class="home-page" data-view="${viewOf('challenges')}">
    <div class="home-sticky">
    <div class="page-heading-row home-heading"><h1>Challenges</h1><div class="home-heading-actions">${canAuthor() ? `${challenges.length ? '' : manageCategoriesButton('Categories')}<button type="button" class="button button-secondary" id="import-challenge">Import challenge</button><button type="button" class="button button-primary" id="new-challenge">＋ New Challenge</button>` : ''}</div></div>
    <div class="challenge-controls${state.controlsOpen ? ' is-open' : ''}">
      <div class="challenge-tabs" role="tablist" aria-label="Challenge status"><button type="button" class="challenge-tab ${state.challengeTab === 'active' ? 'is-active' : ''}" data-challenge-tab="active" role="tab" aria-selected="${state.challengeTab === 'active'}">Active <span>${challenges.length - completedChallenges}</span></button><button type="button" class="challenge-tab ${state.challengeTab === 'completed' ? 'is-active' : ''}" data-challenge-tab="completed" role="tab" aria-selected="${state.challengeTab === 'completed'}">Completed <span>${completedChallenges}</span></button></div>
      ${challenges.length ? challengeFilterMarkup(challenges, state.challengeFilters, state.challengeGroup, state.appData.categories) : ''}
      <div class="list-toolbar"><div class="section-title"><h2 class="visually-hidden">${state.challengeTab === 'completed' ? 'Completed challenges' : 'Active challenges'}</h2><span aria-live="polite"${filtering ? '' : ' class="visually-hidden"'}>${filtering ? `${ordered.length} of ${visibleChallenges.length}` : visibleChallenges.length}</span></div><label class="sort-control"><span class="visually-hidden">Sort</span><select id="challenge-sort"><option value="manual">Manual order</option><option value="original">Original order</option><option value="title-asc">Title A–Z</option><option value="title-desc">Title Z–A</option><option value="modified-newest">Recently modified</option><option value="modified-oldest">Oldest modified</option><option value="completed-newest">Completion date: newest</option><option value="completed-oldest">Completion date: oldest</option></select></label>${ordered.length ? selectButton() : ''}${challenges.length ? viewSwitcher('challenges') : ''}</div>
      ${challenges.length ? `<button type="button" class="button button-secondary challenge-controls-toggle" id="challenge-controls-toggle" aria-expanded="${state.controlsOpen}">Filters${controlCount ? ` (${controlCount})` : ''}</button>` : ''}
    </div>
    </div>
    <input id="import-challenge-file" type="file" accept="application/json,.json" hidden>
    ${ordered.length ? withSide(groupedChallengesMarkup(ordered, state.challengeGroup, challengeCard, viewTableHead(['Challenge', 'Category', 'Difficulty', 'Target date', 'Progress', 'Activity', '']))) : filtering && visibleChallenges.length ? `<div class="empty-state compact-empty"><h3>No matching challenges</h3><p>Try another search or clear the filters.</p><button type="button" class="button button-secondary" data-clear-challenge-filters>Clear filters</button></div>` : state.challengeTab === 'completed' ? `<div class="empty-state compact-empty"><div class="empty-icon">✓</div><h2>No completed challenges yet</h2><p>When you mark a challenge complete, it will be kept here with its completion date.</p></div>` : challenges.length ? `<div class="empty-state compact-empty"><div class="empty-icon">✓</div><h2>All challenges are completed</h2><p>Your completed challenges are in the Completed tab.</p><button type="button" class="button button-secondary" data-challenge-tab="completed">View completed challenges</button></div>` : isStudyMode() ? `<div class="empty-state"><div class="empty-icon">＋</div><h2>Start with a challenge</h2><p>Switch to Prepare to create or import a challenge, then study it here.</p><button type="button" class="button button-primary" data-switch-prepare>Switch to Prepare</button></div>` : `<div class="empty-state"><div class="empty-icon">＋</div><h2>Start with a challenge</h2><p>Create a learning challenge and add content to organise your studies and track your progress.</p><button type="button" class="button button-primary" id="empty-new-challenge">Create your first challenge</button></div>`}
    ${siteFooter()}
  </section>`);
  bindViewSwitcher(appRoot, 'challenges', (view) => { appRoot.firstElementChild.dataset.view = view; });
  bindDetails(appRoot, '.challenge-card');
  const sort = appRoot.querySelector('#challenge-sort');
  sort.value = challengeSort;
  sort.addEventListener('change', async () => { state.challengeSort = sort.value; await put('settings', { key: 'challenge-sort', value: state.challengeSort }); scheduleAutomaticBackup(); renderHome(); });
  appRoot.querySelectorAll('[data-challenge-tab]').forEach((button) => button.addEventListener('click', () => { state.challengeTab = button.dataset.challengeTab; renderHome(); }));
  const refreshFilters = (id) => {
    const previous = document.activeElement;
    const start = previous?.selectionStart;
    const end = previous?.selectionEnd;
    const scroll = window.scrollY;
    renderHome();
    const next = id ? document.getElementById(id) : null;
    if (next) {
      next.focus({ preventScroll: true });
      if (next.type === 'search' && start != null) next.setSelectionRange(start, end);
    }
    window.scrollTo(0, scroll);
  };
  appRoot.querySelectorAll('[data-challenge-filter]').forEach((control) => {
    const key = control.dataset.challengeFilter;
    control.addEventListener(key === 'search' ? 'input' : 'change', (event) => {
      if (event.isComposing) return;
      state.challengeFilters[key] = control.value;
      refreshFilters(control.id);
    });
    if (key === 'search') control.addEventListener('compositionend', () => {
      state.challengeFilters[key] = control.value;
      refreshFilters(control.id);
    });
  });
  appRoot.querySelector('[data-challenge-group]')?.addEventListener('change', (event) => {
    state.challengeGroup = event.target.value;
    refreshFilters('challenge-group');
  });
  appRoot.querySelector('#challenge-controls-toggle')?.addEventListener('click', (event) => {
    state.controlsOpen = !state.controlsOpen;
    appRoot.querySelector('.challenge-controls').classList.toggle('is-open', state.controlsOpen);
    event.currentTarget.setAttribute('aria-expanded', String(state.controlsOpen));
  });
  appRoot.querySelector('#manage-categories')?.addEventListener('click', () => showCategoryManager({
    saved: state.appData.categories,
    challenges: state.appData.challenges,
    onChange: (categories, moved, move) => {
      state.appData.categories = categories;
      state.appData.challenges = state.appData.challenges.map((item) => moved.find((row) => row.id === item.id) || item);
      if (move && state.challengeFilters.category === `category:${move.from}`) state.challengeFilters.category = move.to ? `category:${move.to}` : '';
      scheduleAutomaticBackup();
      const scroll = window.scrollY;
      renderHome();
      window.scrollTo(0, scroll);
    },
  }));
  appRoot.querySelectorAll('[data-clear-challenge-filters]').forEach((button) => button.addEventListener('click', () => {
    state.challengeFilters = emptyChallengeFilters();
    refreshFilters('challenge-filter-search');
  }));
  appRoot.querySelector('#new-challenge')?.addEventListener('click', createChallenge);
  appRoot.querySelector('#empty-new-challenge')?.addEventListener('click', createChallenge);
  appRoot.querySelector('[data-switch-prepare]')?.addEventListener('click', () => setMobileMode('prepare'));
  const importButton = appRoot.querySelector('#import-challenge');
  const importFile = appRoot.querySelector('#import-challenge-file');
  importButton?.addEventListener('click', () => { if (requireAuthor()) importFile?.click(); });
  importFile?.addEventListener('change', async () => {
    const file = importFile.files?.[0];
    importFile.value = '';
    if (!file || !requireAuthor()) return;
    importButton.disabled = true;
    chooseHomePage('challenges');
    try {
      const result = await importChallengeFile(file);
      if (result.kind === 'review') {
        await reviewChallengeImport(result.prepared, (challenge) => { showToast(`Imported ${challenge.title}.`); renderHome(); });
      }
      else if (result.restored || result.copied) showToast(`Imported ${result.restored + result.copied} challenge${result.restored + result.copied === 1 ? '' : 's'}.`);
      else showToast(result.skipped ? 'Those challenges are already in this profile.' : 'No challenges were imported.');
    } catch (error) {
      showToast(error.message || 'Could not import that challenge.', 'error');
    } finally {
      importButton.disabled = false;
    }
  });
  appRoot.querySelectorAll('[data-open-challenge]').forEach((button) => button.addEventListener('click', () => openChallenge(button.dataset.openChallenge)));
  appRoot.querySelectorAll('[data-challenge-menu]').forEach((button) => button.addEventListener('click', (event) => { event.stopPropagation(); showChallengeMenu(button.dataset.challengeMenu, button); }));
  if (challengeSort === 'manual' && !state.challengeGroup) bindChallengeOrdering(ordered);
  bindChallengeSelection(ordered, visibleChallenges.length, filtering);
}

function bindChallengeOrdering(challenges) {
  let draggedId = null;
  const onDragOver = (event) => { if (draggedId) autoScrollDuringDrag(event); };
  const stopAutoScroll = () => window.removeEventListener('dragover', onDragOver);
  appRoot.querySelectorAll('[data-challenge-drag]').forEach((handle) => {
    handle.addEventListener('dragstart', (event) => { draggedId = handle.dataset.challengeDrag; event.dataTransfer.effectAllowed = 'move'; window.addEventListener('dragover', onDragOver); });
    handle.addEventListener('dragend', stopAutoScroll);
  });
  appRoot.querySelectorAll('[data-challenge]').forEach((card) => {
    card.addEventListener('dragover', (event) => { if (draggedId) { event.preventDefault(); card.classList.add('drop-target'); } });
    card.addEventListener('dragleave', () => card.classList.remove('drop-target'));
    card.addEventListener('drop', async (event) => {
      event.preventDefault();
      card.classList.remove('drop-target');
      if (!draggedId || draggedId === card.dataset.challenge) return;
      const ordered = [...challenges];
      const from = ordered.findIndex((item) => item.id === draggedId);
      const to = ordered.findIndex((item) => item.id === card.dataset.challenge);
      if (from < 0 || to < 0) return;
      if (Boolean(ordered[from].pinned) !== Boolean(ordered[to].pinned)) {
        showToast('Pinned challenges stay at the top. Reorder within the same group.');
        return;
      }
      const [moving] = ordered.splice(from, 1);
      ordered.splice(to, 0, moving);
      const now = dateNow();
      const sortSlots = ordered.map((item, index) => item.sortOrder ?? index).sort((a, b) => a - b);
      const updated = ordered.map((item, index) => ({ ...item, sortOrder: sortSlots[index], updatedAt: now }));
      await putMany({ challenges: updated });
      stopAutoScroll();
      state.appData.challenges = state.appData.challenges.map((item) => updated.find((row) => row.id === item.id) || item);
      scheduleAutomaticBackup();
      renderHome();
    });
  });
}

async function createChallenge() {
  if (!requireAuthor()) return;
  showCreateChallengeForm(async (fields) => {
    const moduleId = fields.moduleId;
    if (!getModule(moduleId)) throw new Error(unavailableDisciplineMessage(moduleId));
    const now = dateNow();
    const siblings = active(state.appData.challenges);
    const challenge = { id: uid(), moduleId, title: fields.title, description: String(fields.description || '').trim(), objective: String(fields.objective || '').trim(), startDate: fields.startDate || '', targetDate: fields.targetDate || '', completed: false, completedAt: null, sortOrder: nextOrder(siblings, 'sortOrder'), originalOrder: nextOrder(siblings, 'originalOrder'), createdAt: now, updatedAt: now, version: 1,
      ...(String(fields.category || '').trim() ? { category: String(fields.category).trim() } : {}),
      ...(fields.difficulty ? { difficulty: String(fields.difficulty) } : {}) };
    await saveWithCategories(challenge, [challenge.category]);
    track('challenge_created', moduleId);
    state.appData.challenges.push(challenge);
    scheduleAutomaticBackup();
    showToast('Challenge created.');
    leaveModule();
    chooseHomePage('challenges');
    state.view = 'home';
    state.challengeId = null;
    state.parentId = null;
    state.entryId = null;
    state.challengeTab = 'active';
    if (!filterChallenges([challenge], state.challengeFilters).length) state.challengeFilters = emptyChallengeFilters();
    renderHome();
  }, currentCategories());
}

async function reviewChallengeImport(prepared, done) {
  const [{ saveChallengeImport, withChallengeDetails }, { guideTools }, { outlineMarkup }] = await Promise.all([
    import('./module-guide/import.js'), import('./module-guide/template.js'), import('./module-guide/panel.js'),
  ]);
  const values = prepared.data.challenges[0];
  const labels = new Map(guideTools(getModule(values.moduleId)).map((tool) => [tool.id, tool.label]));
  showCreateChallengeForm(async (fields) => {
    const final = withChallengeDetails(prepared, fields);
    const saved = await saveChallengeImport(final);
    const kept = keepCategories(state.appData.categories, [saved.category]);
    if (kept.length) await putMany({ settings: kept }).catch(() => {});
    state.appData = await loadData();
    done(saved);
  }, currentCategories(), {
    values,
    notice: prepared.warnings?.length ? `<p class="import-warning">Check these details, which were missing or invalid: ${escapeHtml(prepared.warnings.join(', '))}.</p>` : '',
    contents: `<details class="import-contents"><summary><strong>Contents</strong> <span class="small-muted">${prepared.counts.map((item) => `${escapeHtml(item.label)}: ${item.count}`).join(' · ')}</span></summary>${outlineMarkup(prepared.data.entries, (type) => labels.get(type) || type)}</details>`,
  });
}

function currentCategories() {
  return listCategories(state.appData.categories, state.appData.challenges);
}

async function saveWithCategories(challenge, names, others = {}) {
  const settings = keepCategories(state.appData.categories, names);
  await putMany({ ...others, challenges: [challenge], settings });
  state.appData.categories = [...(state.appData.categories || []), ...settings];
}

function challengeActions(id) {
  const challenge = getChallengeFrom(id);
  if (!challenge) return [];
  if (!canAuthor()) {
    return [
      { attr: 'data-complete', icon: challenge.completed ? '↻' : '✓', label: challenge.completed ? 'Reopen challenge' : 'Mark complete', run: () => toggleChallengeComplete(id) },
    ];
  }
  return [
    { attr: 'data-pin', icon: PIN_ICON, label: challenge.pinned ? 'Unpin challenge' : 'Pin challenge', run: () => toggleChallengePin(id) },
    { attr: 'data-edit', icon: '✎', label: 'Edit challenge', key: 'F2', run: () => editChallenge(id) },
    { attr: 'data-settings', icon: '⚙', label: 'Challenge settings', run: () => showChallengeSettings(id) },
    { attr: 'data-duplicate', icon: '⧉', label: 'Duplicate challenge', run: () => duplicateChallengeRows([id]) },
    { attr: 'data-export', icon: '⤓', label: 'Export challenge', run: async () => {
      const { exportChallenge } = await import('./storage-manager.js');
      await exportChallenge(getChallengeFrom(id) || challenge);
      showToast('Challenge exported.');
    } },
    { attr: 'data-complete', icon: challenge.completed ? '↻' : '✓', label: challenge.completed ? 'Reopen challenge' : 'Mark complete', run: () => toggleChallengeComplete(id) },
    getModule(getChallengeModuleId(challenge))?.community && { attr: 'data-publish-community', icon: '↗', label: 'Publish to Community', run: () => { location.hash = `#/community/publish/${encodeURIComponent(id)}`; } },
    { attr: 'data-delete', icon: '⌫', label: 'Delete challenge', key: 'Delete', danger: true, run: () => deleteChallenge(id) },
  ];
}

function showChallengeMenu(id, anchor) {
  const actions = challengeActions(id);
  showMenu(currentSelection()?.withSelect(actions, id) || actions, anchor, { label: 'Challenge actions' });
}

async function reloadData() {
  const fresh = await loadData();
  const open = activeContext?.challenge;
  if (open) fresh.challenges = fresh.challenges.map((item) => (item.id === open.id ? Object.assign(open, item) : item));
  state.appData = fresh;
}

async function duplicateChallengeRows(ids) {
  if (activeModule?.flush && (await activeModule.flush()) === false) return;
  const { duplicateChallenges } = await import('./syllabus/features/transfer-ui.js');
  const fromCompleted = ids.some((id) => getChallengeFrom(id)?.completed);
  const { created } = await duplicateChallenges(ids);
  await reloadData();
  if (state.view !== 'home') { refreshExplorer(); return; }
  // Duplicates start incomplete, so they are listed under Active.
  if (fromCompleted) state.challengeTab = 'active';
  renderHome();
  const selection = currentSelection();
  if (selection && state.homePage === 'challenges') { selection.set(created); selection.show(created[0]); }
}

function getChallengeFrom(id) { return state.appData.challenges.find((item) => item.id === id); }

function editChallenge(id) {
  if (!requireAuthor()) return;
  const challenge = getChallengeFrom(id);
  if (!challenge) return;
  const categories = currentCategories();
  const body = openDialog({ title: 'Edit challenge', body: `<form class="challenge-form"><div class="form-grid">
    <label class="field"><span>Challenge name *</span><input name="title" required value="${escapeHtml(challenge.title)}"></label>
    <label class="field"><span>Main objective</span><input name="objective" value="${escapeHtml(challenge.objective || '')}"></label>
    <label class="field"><span>Start date</span><input type="date" name="startDate" value="${escapeHtml(challenge.startDate || '')}"></label>
    <label class="field"><span>Target date</span><input type="date" name="targetDate" value="${escapeHtml(challenge.targetDate || '')}"></label>
    ${challengeClassificationFields(challenge, categories)}
    <div class="full-width"><label class="field"><span>Description</span><textarea name="description" rows="3">${escapeHtml(challenge.description || '')}</textarea></label></div>
    </div><div class="form-error" data-error></div><div class="dialog-actions"><button class="button button-quiet" type="button" data-cancel>Cancel</button><button class="button button-primary">Save changes</button></div></form>` });
  const form = body.querySelector('form');
  const readCategory = bindCategoryField(form, categories);
  body.querySelector('[data-cancel]').addEventListener('click', closeDialog);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    let category;
    try { category = readCategory(); } catch (error) { body.querySelector('[data-error]').textContent = error.message; return; }
    const previousCategory = challenge.category;
    challenge.title = String(data.get('title') || '').trim();
    challenge.objective = String(data.get('objective') || '').trim();
    challenge.startDate = String(data.get('startDate') || '');
    challenge.targetDate = String(data.get('targetDate') || '');
    challenge.description = String(data.get('description') || '').trim();
    const difficulty = String(data.get('difficulty') || '');
    if (category || challenge.category) challenge.category = category;
    if (difficulty || challenge.difficulty) challenge.difficulty = difficulty;
    challenge.updatedAt = dateNow();
    challenge.version = (challenge.version || 1) + 1;
    await saveWithCategories(challenge, [previousCategory, category]);
    scheduleAutomaticBackup();
    closeDialog();
    showToast('Challenge saved.');
    render();
  });
}

async function toggleChallengePin(id) {
  const challenge = getChallengeFrom(id);
  if (!challenge) return;
  const next = { ...challenge, version: (challenge.version || 1) + 1 };
  if (challenge.pinned) delete next.pinned;
  else next.pinned = true;
  await put('challenges', next);
  state.appData.challenges = state.appData.challenges.map((item) => item.id === id ? next : item);
  scheduleAutomaticBackup();
  showToast(next.pinned ? 'Challenge pinned.' : 'Challenge unpinned.');
  render();
}

async function toggleChallengeComplete(id) {
  const challenge = getChallengeFrom(id);
  if (!challenge) return;
  const now = dateNow();
  challenge.completed = !challenge.completed;
  if (challenge.completed) challenge.completedAt = now;
  challenge.updatedAt = now;
  await put('challenges', challenge);
  scheduleAutomaticBackup();
  showToast(challenge.completed ? 'Challenge marked complete.' : 'Challenge reopened.');
  render();
}

async function deleteChallenge(id) {
  if (!requireAuthor()) return;
  const challenge = getChallengeFrom(id);
  if (!challenge) return;
  const children = state.appData.entries.filter((item) => item.challengeId === id && !item.deletedAt);
  const published = challenge.communityPublication?.listingId ? ' This challenge was published to Community. Its public version will remain available until you unpublish or delete it in Community → My published.' : '';
  const ok = await confirmAction({ title: 'Delete challenge and its contents?', message: `This will remove “${challenge.title}” and all ${children.length} content entries from your active lists. Past training history will be retained.${published}` });
  if (!ok) return;
  const now = dateNow();
  challenge.deletedAt = now;
  challenge.updatedAt = now;
  const entries = children.map((item) => ({ ...item, deletedAt: now, updatedAt: now }));
  await saveWithCategories(challenge, [challenge.category], { entries });
  state.appData.entries = state.appData.entries.map((item) => item.challengeId === id ? { ...item, deletedAt: now, updatedAt: now } : item);
  scheduleAutomaticBackup();
  showToast('Challenge and its contents deleted. Training history was retained.');
  leaveModule();
  state.view = 'home';
  state.challengeId = null;
  render();
}

let activeModule = null;
let activeContext = null;

function leaveModule() {
  if (activeModule?.close) activeModule.close();
  activeModule = null;
  activeContext = null;
  hideUpdateBanner();
}

function moduleContext(challenge, module, startEntryId = null) {
  return {
    challenge,
    startEntryId,
    root: appRoot,
    goHome,
    showChallengeSettings: () => showChallengeSettings(challenge.id),
    toggleChallengeComplete: () => toggleWorkspaceChallengeComplete(challenge),
    storage: createModuleStorage(module.id, challenge.id, (key, value) => {
      state.appData.moduleData = { ...state.appData.moduleData, [key]: value };
    }),
    ui: { setAppContent, openDialog, closeDialog, confirmAction, showToast },
    // The original Chess workspace shares Core's existing in-memory records.
    shared: { state, directChildren, render, renderHome },
    refreshData: async () => {
      const fresh = await loadData();
      fresh.challenges = fresh.challenges.map((item) => (item.id === challenge.id ? Object.assign(challenge, item) : item));
      state.appData = fresh;
      if (activeModule?.render && state.challengeId === challenge.id) await activeModule.render();
    },
  };
}

async function toggleWorkspaceChallengeComplete(challenge) {
  const now = dateNow();
  challenge.completed = !challenge.completed;
  if (challenge.completed) challenge.completedAt = now;
  challenge.updatedAt = now;
  await put('challenges', challenge);
  scheduleAutomaticBackup();
}

function showModuleError(message) {
  setAppContent(`<section class="contents-page"><div class="empty-state"><h2>Unable to open challenge</h2><p>${escapeHtml(message)}</p><button type="button" class="button button-primary" data-module-home>Back to challenges</button></div></section>`);
  appRoot.querySelector('[data-module-home]').addEventListener('click', goHome);
}

async function openChallenge(id, entryId = null) {
  const fromCommunity = state.view === 'community';
  clearCommunityHash();
  if (fromCommunity) {
    state.appData = await loadData();
    pendingViewRefresh = false;
  }
  if (pendingViewRefresh) {
    state.appData = await loadData();
    pendingViewRefresh = false;
    hideUpdateBanner();
  }
  const challenge = state.appData.challenges.find((item) => item.id === id && !item.deletedAt);
  const moduleId = getChallengeModuleId(challenge);
  const module = getModule(moduleId);
  if (!module) {
    leaveModule();
    state.view = 'unavailable';
    state.challengeId = id;
    updateMainNavigation();
    showModuleError(`The discipline “${moduleId}” is not available in this application. Your challenge data has been preserved.`);
    return;
  }
  leaveModule();
  activeModule = module;
  state.challengeId = id;
  state.view = 'module';
  updateMainNavigation();
  track('page', 'challenge');
  track('discipline_open', moduleId);
  try {
    activeContext = moduleContext(challenge, module, entryId);
    await module.open(activeContext);
  } catch (error) {
    track('error', `open-${moduleId}`);
    showModuleError(error.message || 'The discipline could not be loaded.');
  }
}

let systemThemeQuery;
function applyTheme(theme) {
  if (systemThemeQuery) systemThemeQuery.removeEventListener?.('change', systemThemeQuery.listener);
  const selected = ['light', 'dark', 'system'].includes(theme) ? theme : 'light';
  try { localStorage.setItem('learnium2-device-theme', selected); } catch { /* Optional appearance preference. */ }
  const update = () => { document.documentElement.dataset.theme = selected === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : selected === 'dark' ? 'dark' : 'light'; };
  update();
  if (selected === 'system') {
    systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
    systemThemeQuery.listener = update;
    systemThemeQuery.addEventListener?.('change', update);
  }
}

async function prepareToLeave({ keepOpen = false } = {}) {
  if (activeModule?.flush) {
    const saved = await activeModule.flush();
    if (saved === false) throw new Error('Save your current changes before continuing.');
  }
  await waitForLocalWrites();
  if (!keepOpen) {
    leaveModule();
    await waitForLocalWrites();
  }
}

async function showSettingsDialog() {
  const theme = await getSetting('appearance-theme') || 'light';
  const user = await getSignedInUser().catch(() => null);
  const reset = await import('./account-reset.js');
  const body = openDialog({ title: 'Settings', body: `<section class="settings-section"><div><h3>Google account</h3><p>${user ? `Signed in as ${escapeHtml(user.name || user.email || 'Google user')}${user.name && user.email ? ` (${escapeHtml(user.email)})` : ''}.` : 'Sign in or create an account with Google. Learnium also works without an account.'}</p></div><button type="button" class="button button-secondary" data-account-settings>${user ? 'Manage account' : 'Sign in with Google'}</button></section>
    <section class="settings-section"><div><h3>Profiles</h3><p>Current profile: ${escapeHtml(getCurrentProfile().name)}. Create, rename, or delete profiles.</p></div><button type="button" class="button button-secondary" data-profile-settings>Manage profiles</button></section>
    <section class="settings-section"><div><h3>Appearance</h3><p>Choose how Learnium 2 looks on this device.</p></div><label class="field"><span>Theme</span><select data-theme><option value="light">Light</option><option value="dark">Dark</option><option value="system">Use device setting</option></select></label></section>
    <section class="settings-section"><div><h3>Google Drive</h3><p>Synchronise your learning data across your devices.</p></div><button type="button" class="button button-secondary" data-sync-settings>Open Google Drive</button></section>
    <section class="settings-section"><div><h3>Backup & data</h3><p>Download, restore, or connect an automatic backup folder.</p></div><button type="button" class="button button-secondary" data-backup-settings>Open Backup & data</button></section>
    <section class="settings-section"><div><h3>Usage statistics</h3><p>Share general usage statistics to help improve Learnium 2. Your challenges, notes, and personal learning content are not included. This setting applies to this browser.</p></div><label class="settings-toggle"><input type="checkbox" data-statistics-settings ${statisticsEnabled() ? 'checked' : ''}> Share usage statistics</label></section>
    <section class="settings-section"><div><h3>Help &amp; About</h3><p>Get help and read the <a href="${import.meta.env.BASE_URL}privacy.html" target="_blank" rel="noopener">Privacy Policy</a> and <a href="${import.meta.env.BASE_URL}terms.html" target="_blank" rel="noopener">Terms of Service</a>.</p></div><a class="button button-secondary help-link" href="${import.meta.env.BASE_URL}about.html" target="_blank" rel="noopener">Open Help &amp; About</a></section>
    <section class="settings-section"><div><h3>Keyboard shortcuts</h3><p>Press ? on most pages to see shortcuts for selecting and moving around.</p></div><button type="button" class="button button-secondary" data-shortcut-settings>View shortcuts</button></section>
    <section class="settings-section"><div><h3>Feedback</h3><p>${user ? 'Send a suggestion, report a problem, or ask a question, and read replies from the Learnium team.' : 'Sign in with Google to send feedback.'}</p></div><button type="button" class="button button-secondary" data-feedback-settings>Send feedback</button></section>
    <section class="settings-section settings-section-danger"><div><h3>Progress records</h3><p>These actions preserve your challenges and study content.</p></div><div class="settings-actions"><button type="button" class="button button-secondary" data-reset-all-completion>Reset all completion marks</button><button type="button" class="button button-quiet" data-clear-all-history>Clear all practice history</button></div></section>${reset.resetSettingsMarkup()}` });
  reset.bindResetSettings(body);
  const themeSelect = body.querySelector('[data-theme]');
  themeSelect.value = theme;
  themeSelect.addEventListener('change', async () => {
    applyTheme(themeSelect.value);
    await put('settings', { key: 'appearance-theme', value: themeSelect.value });
    scheduleAutomaticBackup();
  });
  body.querySelector('[data-statistics-settings]').addEventListener('change', (event) => {
    setStatisticsEnabled(event.target.checked);
    showToast(event.target.checked ? 'Usage statistics are turned on.' : 'Usage statistics are turned off.');
  });
  body.querySelector('[data-account-settings]').addEventListener('click', () => showAccountDialog().catch((error) => showToast(error.message, 'error')));
  body.querySelector('[data-shortcut-settings]').addEventListener('click', showShortcuts);
  body.querySelector('[data-profile-settings]').addEventListener('click', showManageProfiles);
  body.querySelector('[data-feedback-settings]').addEventListener('click', () => showFeedbackDialog().catch((error) => showToast(error.message, 'error')));
  body.querySelector('[data-backup-settings]').addEventListener('click', () => showBackupDialog());
  body.querySelector('[data-sync-settings]').addEventListener('click', () => showSyncDialog().catch((error) => showToast(error.message, 'error')));
  body.querySelector('[data-reset-all-completion]').addEventListener('click', resetAllCompletionMarks);
  body.querySelector('[data-clear-all-history]').addEventListener('click', clearAllPracticeHistory);
}

async function resetAllCompletionMarks() {
  const ok = await confirmAction({ title: 'Reset all completion marks?', message: 'All challenges and content entries will be marked incomplete. Your study content and practice history will be kept.' , confirmText: 'Reset completion', danger: false });
  if (!ok) return;
  const now = dateNow();
  const challenges = state.appData.challenges.filter((item) => item.completed && !item.deletedAt).map((item) => ({ ...item, completed: false, completedAt: null, updatedAt: now }));
  const entries = state.appData.entries.filter((item) => item.completed && !item.deletedAt).map((item) => ({ ...item, completed: false, updatedAt: now }));
  if (challenges.length || entries.length) await putMany({ ...(challenges.length ? { challenges } : {}), ...(entries.length ? { entries } : {}) });
  state.appData.challenges = state.appData.challenges.map((item) => challenges.find((change) => change.id === item.id) || item);
  state.appData.entries = state.appData.entries.map((item) => entries.find((change) => change.id === item.id) || item);
  state.challengeTab = 'active';
  scheduleAutomaticBackup();
  closeDialog();
  showToast('All completion marks were reset.');
  render();
}

async function clearAllPracticeHistory() {
  const sessions = state.appData.sessions;
  const ok = await confirmAction({ title: 'Clear all practice history?', message: `This permanently removes ${sessions.length} saved practice session${sessions.length === 1 ? '' : 's'} from every challenge. Your challenges, content, and completion marks will be kept.`, confirmText: 'Clear history' });
  if (!ok) return;
  await Promise.all(sessions.map((session) => deleteRecord('sessions', session.id)));
  state.appData.sessions = [];
  scheduleAutomaticBackup();
  closeDialog();
  showToast('All practice history was cleared.');
  render();
}

function showChallengeSettings(id) {
  if (!requireAuthor('Switch to Prepare to change challenge settings.')) return;
  const challenge = getChallengeFrom(id);
  if (!challenge) return;
  const sessions = state.appData.sessions.filter((session) => session.challengeId === id);
  const totalTime = sessions.reduce((sum, session) => sum + (session.durationSeconds || 0), 0);
  const entries = state.appData.entries.filter((entry) => entry.challengeId === id && !entry.deletedAt);
  const body = openDialog({ title: 'Challenge settings', body: `<p class="dialog-copy"><strong>${escapeHtml(challenge.title)}</strong> · These actions affect only this challenge.</p>
    <div class="challenge-settings-stats"><div><strong>${sessions.length}</strong><span>practice sessions</span></div><div><strong>${formatDuration(totalTime)}</strong><span>time spent practising</span></div><div><strong>${entries.filter((entry) => entry.completed).length}/${entries.length}</strong><span>entries complete</span></div></div>
    <section class="settings-section settings-section-danger"><div><h3>Reset this challenge</h3><p>Choose which records to clear. Study content remains in place.</p></div><div class="settings-actions"><button type="button" class="button button-secondary" data-reset-challenge-completion>Reset completion marks</button><button type="button" class="button button-quiet" data-clear-challenge-history>Clear practice history</button></div></section>` });
  body.querySelector('[data-reset-challenge-completion]').addEventListener('click', async () => {
    const ok = await confirmAction({ title: 'Reset this challenge’s completion marks?', message: `“${challenge.title}” and all of its entries will be marked incomplete. Practice history will be kept.`, confirmText: 'Reset completion', danger: false });
    if (!ok) return;
    const now = dateNow();
    challenge.completed = false;
    challenge.completedAt = null;
    challenge.updatedAt = now;
    const changedEntries = entries.map((entry) => ({ ...entry, completed: false, updatedAt: now }));
    await putMany({ challenges: [challenge], ...(changedEntries.length ? { entries: changedEntries } : {}) });
    state.appData.challenges = state.appData.challenges.map((item) => item.id === challenge.id ? challenge : item);
    state.appData.entries = state.appData.entries.map((item) => changedEntries.find((change) => change.id === item.id) || item);
    state.challengeTab = 'active';
    scheduleAutomaticBackup();
    closeDialog();
    showToast('This challenge’s completion marks were reset.');
    render();
  });
  body.querySelector('[data-clear-challenge-history]').addEventListener('click', async () => {
    const challengeSessions = state.appData.sessions.filter((session) => session.challengeId === id);
    const ok = await confirmAction({ title: 'Clear this challenge’s practice history?', message: `This permanently removes ${challengeSessions.length} saved session${challengeSessions.length === 1 ? '' : 's'} for “${challenge.title}”. Other challenges and completion marks will be kept.`, confirmText: 'Clear history' });
    if (!ok) return;
    await Promise.all(challengeSessions.map((session) => deleteRecord('sessions', session.id)));
    state.appData.sessions = state.appData.sessions.filter((session) => session.challengeId !== id);
    scheduleAutomaticBackup();
    closeDialog();
    showToast('This challenge’s practice history was cleared.');
    render();
  });
}

async function showBackupDialog() {
  const summary = await getBackupSummary();
  const body = openDialog({ title: 'Backup & data', body: `<p class="dialog-copy">Your challenges, content, comments, and practice history are stored on this device.${listProfiles().length > 1 ? ` Current profile: <strong>${escapeHtml(getCurrentProfile().name)}</strong>.` : ''}</p>
    <div class="backup-status-card"><strong>${summary.connected ? 'Automatic backups connected' : summary.name ? 'Backup folder needs permission' : 'No backup folder connected'}</strong><span>${summary.name ? escapeHtml(summary.name) : 'Automatic folder backups are optional; downloadable backups always work.'}</span><small>${summary.lastAutomaticBackupAt ? `Last automatic backup: ${new Date(summary.lastAutomaticBackupAt).toLocaleString()}` : 'No automatic backup has completed yet.'}</small></div>
    <div class="backup-actions"><button type="button" class="button button-primary" data-download-backup>Download full backup</button><button type="button" class="button button-secondary" data-connect-folder>${summary.name ? 'Connect / reconnect folder' : 'Choose backup folder'}</button><label class="button button-quiet file-button">Restore from backup<input type="file" accept="application/json,.json" data-restore></label></div>
    <div class="backup-actions"><button type="button" class="button button-secondary" data-manage-storage>Export, delete, or restore selected challenges</button></div>
    <p class="small-muted">${listProfiles().length > 1 ? 'Automatic folder backups include all profiles in this account. ' : ''}Automatic folder backups keep the latest five verified versions when supported by your browser. Manual downloads are never rotated.</p>` });
  body.querySelector('[data-download-backup]').addEventListener('click', () => startProfileExport().catch((error) => showToast(error.message, 'error')));
  body.querySelector('[data-manage-storage]').addEventListener('click', () => {
    import('./storage-manager.js').then(({ showStorageManager }) => showStorageManager()).catch((error) => showToast(error.message, 'error'));
  });
  body.querySelector('[data-connect-folder]').addEventListener('click', async () => {
    try { const name = await connectBackupFolder(); showToast(`Backups will be saved to ${name}.`); closeDialog(); showBackupDialog(); }
    catch (error) { showToast(error.message || 'Could not connect the folder.', 'error'); }
  });
  body.querySelector('[data-restore]').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try { await startProfileRestore(file); }
    catch (error) { showToast(error.message || 'Restore failed.', 'error'); }
  });
}

function goHome() { showHomePage('challenges'); }

function showHomePage(page) {
  if (state.view !== 'home') track('page', 'home');
  const moved = state.view === 'home' && state.homePage !== page;
  chooseHomePage(page);
  if (moved) window.scrollTo(0, 0);
  clearCommunityHash();
  leaveModule();
  state.view = 'home';
  state.challengeId = null;
  state.parentId = null;
  hideUpdateBanner();
  if (pendingViewRefresh) {
    pendingViewRefresh = false;
    loadData().then((loaded) => {
      state.appData = loaded;
      if (state.view === 'home') render();
    }).catch((error) => showToast(error.message, 'error'));
    return;
  }
  render();
}

function render() {
  if (state.view === 'community') return;
  if (state.view === 'home') renderHome();
  else if (activeModule) {
    const challenge = getChallengeFrom(state.challengeId);
    if (activeModule.render) activeModule.render();
    else activeModule.open(moduleContext(challenge, activeModule));
  }
}

async function loadData() {
  const [storedChallenges, storedEntries, storedSessions, annotations, settings] = await Promise.all([getAll('challenges'), getAll('entries'), getAll('sessions'), getAll('annotations'), getAll('settings')]);
  const { challenges, entries, sessions } = await cleanLocalSharedTools({ challenges: storedChallenges, entries: storedEntries, sessions: storedSessions });
  const moduleData = Object.fromEntries(settings.filter((item) => item.key.startsWith('module:')).map((item) => [item.key, item.value]));
  loadViews(settings);
  return { challenges, entries, sessions, annotations, moduleData, categories: savedCategories(settings) };
}

let pendingViewRefresh = false;
let appStarted = false;

async function refreshSyncedView() {
  state.appData = await loadData();
  state.challengeSort = await getSetting('challenge-sort') || 'manual';
  applyTheme(await getSetting('appearance-theme') || 'light');
  pendingViewRefresh = false;
  hideUpdateBanner();
  if (state.view === 'home') {
    renderHome();
    return;
  }
  if (state.view === 'community') return;
  const challenge = getChallengeFrom(state.challengeId);
  if (!challenge || challenge.deletedAt) {
    goHome();
    showToast('This challenge was deleted on another device.', 'info');
    return;
  }
  if (activeModule?.render) {
    // Keep the module context's challenge current while preserving the open view.
    if (activeContext) {
      for (const key of Object.keys(activeContext.challenge)) delete activeContext.challenge[key];
      Object.assign(activeContext.challenge, challenge);
      state.appData.challenges = state.appData.challenges.map((item) => item.id === challenge.id ? activeContext.challenge : item);
    }
    await activeModule.render();
  }
}

let changedDuringStartup = false;

async function receiveSyncedData(options = {}) {
  if (!appStarted) {
    changedDuringStartup = true;
    return;
  }
  const loaded = await loadData();
  state.appData = loaded;
  state.challengeSort = await getSetting('challenge-sort') || 'manual';
  applyTheme(await getSetting('appearance-theme') || 'light');
  pendingViewRefresh = true;
  if (state.view === 'home') {
    if (!document.querySelector('#modal-root .dialog')) {
      const scroll = window.scrollY;
      const focused = document.activeElement;
      const filterId = focused?.matches?.('[data-challenge-filter], [data-challenge-group]') ? focused.id : '';
      const start = filterId && focused.type === 'search' ? focused.selectionStart : null;
      const end = filterId && focused.type === 'search' ? focused.selectionEnd : null;
      pendingViewRefresh = false;
      renderHome();
      if (filterId) {
        const next = document.getElementById(filterId);
        next?.focus({ preventScroll: true });
        if (next && start != null) next.setSelectionRange(start, end);
      }
      window.scrollTo(0, scroll);
    }
    return;
  }
  if (state.view === 'community') {
    pendingViewRefresh = false;
    return;
  }
  if (options.force) {
    await refreshSyncedView();
    return;
  }
  showUpdateBanner(refreshSyncedView);
}

export async function startApp(modules = []) {
  try {
    registerModules(modules);
    try {
      await prepareSync({ onDataChanged: receiveSyncedData });
    } catch (error) {
      console.warn('Could not start Google Drive synchronisation:', error);
    }
    state.appData = await loadData();
    state.homePage = startingHomePage();
    state.challengeSort = await getSetting('challenge-sort') || 'manual';
    applyTheme(await getSetting('appearance-theme') || 'light');
    setBackupStatusListener(({ status, message }) => {
      if (status === 'error' || status === 'warning') showToast(message, status === 'error' ? 'error' : 'info');
    });
    startMobileMode();
    measurePage();
    startStickyNav();
    startSelection({ explorer: { escape: escapeExplorer, close: closeExplorerAtHome } });
    startExplorer({
      challengeActions, editChallenge, deleteChallenge,
      refreshData: async () => { await reloadData(); render(); },
      getData: () => state.appData,
      getView: () => ({ view: state.view === 'community' && adminHash() ? 'admin' : state.view, challengeId: state.challengeId }),
      openChallenge,
      goHome,
    });
    document.querySelector('#home-button').addEventListener('click', goHome);
    document.querySelector('#settings-button').addEventListener('click', showSettingsDialog);
    setAccountLeaveHandler(async () => {
      await prepareToLeave({ keepOpen: true });
    });
    setProfileBackupHooks({
      prepare: async () => {
        if (activeModule?.flush && await activeModule.flush() === false) {
          throw new Error('Save your current changes before continuing.');
        }
        await waitForLocalWrites();
      },
      restored: async (ids) => {
        if (!ids.includes(getCurrentProfileId())) return;
        leaveModule();
        state.appData = await loadData();
        state.challengeSort = await getSetting('challenge-sort') || 'manual';
        applyTheme(await getSetting('appearance-theme') || 'light');
        state.view = 'home';
        state.challengeId = null;
        render();
      },
    });
    await startProfileUI({ prepareToLeave });
    for (const [id, page] of [['nav-dashboard', 'dashboard'], ['nav-my-challenges', 'challenges']]) {
      document.getElementById(id)?.addEventListener('click', async (event) => {
        event.preventDefault();
        if (state.view === 'home' && state.homePage === page) return;
        try {
          if (activeModule?.flush && await activeModule.flush() === false) throw new Error('Save your current changes before continuing.');
          showHomePage(page);
        } catch (error) { showToast(error.message, 'error'); }
      });
    }
    window.addEventListener('hashchange', () => {
      if (communityHash()) {
        enterCommunity();
        window.scrollTo(0, 0);
      } else if (state.view === 'community') {
        showHomePage(state.homePage);
      }
    });
    onMobileModeChange(() => {
      if (state.view === 'community') enterCommunity();
      else render();
    });
    window.addEventListener('learnium-account-changed', () => {
      communityModule?.communityAccountChanged().catch((error) => showToast(error.message, 'error'));
      announcementsModule?.announcementsAccountChanged().catch((error) => showToast(error.message, 'error'));
    });
    if (!communityHash()) track('page', 'home');
    if (communityHash()) enterCommunity();
    else render();
    appStarted = true;
    const switchedTo = finishProfileSwitch();
    if (switchedTo) showToast(`Now using ${switchedTo.name}.`, 'info');
    startSync();
    startAppServices();
    startAccountStatus();
    window.addEventListener('learnium-storage-data-changed', () => {
      (async () => {
        state.appData = await loadData();
        if (state.view !== 'home' && state.view !== 'community') {
          const challenge = getChallengeFrom(state.challengeId);
          if (!challenge || challenge.deletedAt) {
            leaveModule();
            state.view = 'home';
            state.challengeId = null;
            state.parentId = null;
          }
        }
        if (state.view === 'home') render();
        else if (activeModule?.render) await activeModule.render();
      })().catch((error) => showToast(error.message, 'error'));
    });
    if (changedDuringStartup) await receiveSyncedData();
    new MutationObserver(() => {
      if (pendingViewRefresh && state.view === 'home' && !document.querySelector('#modal-root .dialog')) {
        receiveSyncedData().catch((error) => showToast(error.message, 'error'));
      }
    }).observe(document.querySelector('#modal-root'), { childList: true });
  } catch (error) {
    finishProfileSwitch();
    setAppContent(`<div class="fatal-state"><h1>Learnium 2 could not open local storage</h1><p>${escapeHtml(error.message)}</p><button class="button button-primary" onclick="location.reload()">Try again</button></div>`);
  }
}
