import {
  isSharedType,
  syllabusTypes,
  typeMenuMarkup,
  uid,
  esc,
  sortRows,
  count,
  textContent,
  duration,
  now,
  nextOrder,
  autoScrollDuringDrag,
  cleanHtml,
} from '../utils/index.js';
import { openEntryForm } from '../components/forms.js';
import {
  appRoot,
  closeDialog,
  confirmAction,
  openDialog,
  setAppContent,
  showToast,
} from '../components/ui.js';
import { renderDocxPreview } from './material-viewer.js';
import { createStorage } from '../data/storage.js';
import { dashboardPanel as defaultDashboard } from '../dashboard.js';
import { attachExplorerWorkspace, contentsButton, refreshExplorer, setDraggedEntries, syncExplorerSelection } from '../../explorer/index.js';
import { bindSelection, clipboardKey, currentSelection, MOD, setPageKeys, showMenu, forgetSelections, quickOpen, rememberSelection, selectButton, setBackHandler, sideFacts, showShortcuts } from '../../selection.js';
import { collectBranch, fallbackType } from '../data/transfer.js';
import { getModule } from '../../modules.js';
import { duplicateEntries, heldEntries, holdEntries, isCut, moveEntries, moveProblem, pasteEntries, registerSyllabus, releaseEntries, showMoveDialog } from './transfer-ui.js';
import { registerEntryIcons } from '../../explorer/icons.js';
import { locationPath, watchLocationPath } from '../../location-path.js';
import { canAuthor, requireAuthor, setMobileMode } from '../../mobile-mode.js';
import { bindViewSwitcher, PREVIEW_ICON, viewOf, viewSwitcher, viewTableHead } from '../../views.js';

export function createSyllabus(config = {}) {
  const moduleId = config.moduleId || 'general-learning';
  const systemId = config.systemId || 'general';
  const TYPES = syllabusTypes(moduleId, config.types || []);
  registerEntryIcons(moduleId, TYPES);
  registerSyllabus(moduleId, systemId, TYPES);
  const specialisedIds = new Set(TYPES.filter((type) => !isSharedType(type.id)).map((type) => type.id));
  // Module extensions apply only to the module's own Specialised Tools.
  const specialised = (type) => specialisedIds.has(type);
  const dashboard = config.dashboard || defaultDashboard;
let context = null;
let storage = null;
let active = false;
let generation = 0;
const objectUrls = new Set();
let extensionCleanup = null;
let extensionLeave = null;
let detachExplorer = null;
let detachBack = null;
let detachKeys = null;
let quietRender = false;
let renderedKey = null;
let inlinePreview = null;

function cleanupExtension() {
  const cleanup = extensionCleanup;
  extensionCleanup = null;
  extensionLeave = null;
  if (cleanup) cleanup();
}

function syncEntries(rows = []) {
  for (const row of rows) {
    const index = state.data.entries.findIndex((x) => x.id === row.id);
    if (index >= 0) state.data.entries[index] = row;
    else state.data.entries.push(row);
  }
}

function makeEntry(type, parentId, payload = {}) {
  const siblings = children(state.challengeId, parentId);
  const t = now();
  return {
    completed: false,
    ...payload,
    id: payload.id || uid(),
    challengeId: state.challengeId,
    moduleId,
    systemId,
    parentId: parentId || null,
    type,
    sortOrder: payload.sortOrder ?? nextOrder(siblings),
    originalOrder: payload.originalOrder ?? nextOrder(siblings, 'originalOrder'),
    createdAt: payload.createdAt || t,
    updatedAt: t,
    version: payload.version || 1,
  };
}

async function flushExtension() {
  if (!config.flush) return true;
  try {
    return (await config.flush()) !== false;
  } catch (error) {
    reportError(error);
    return false;
  }
}

const api = {
  get context() { return context; },
  get storage() { return storage; },
  get active() { return active; },
  get parentId() { return state.parentId; },
  get entries() { return state.data.entries.filter((x) => x.challengeId === state.challengeId && !x.deletedAt); },
  get sessions() { return state.data.sessions; },
  get entryId() { return state.entryId; },
  entry: (id) => entry(id),
  makeEntry,
  async save(writes = {}, deletes = {}) {
    await save(writes, deletes);
    syncEntries(writes.entries || []);
    if (writes.sessions || deletes.sessions) {
      const removed = new Set(deletes.sessions || []);
      const incoming = new Map((writes.sessions || []).map((x) => [x.id, x]));
      state.data.sessions = state.data.sessions
        .filter((x) => !removed.has(x.id))
        .map((x) => {
          if (!incoming.has(x.id)) return x;
          const next = incoming.get(x.id);
          incoming.delete(x.id);
          return next;
        });
      state.data.sessions.push(...incoming.values());
    }
  },
  openEntry: (id) => openEntry(id),
  locationPath: (id) => pathTo(id),
  watchLocationPath,
  editEntry: (id) => editEntry(id),
  async refresh() {
    if (active) await render();
  },
  async showList() {
    if (!active) return;
    state.view = 'list';
    state.run = null;
    await renderList();
  },
  async reload() {
    return renderCurrent();
  },
  setCompletionButton(completed) {
    const b = appRoot.querySelector('[data-toggle]');
    if (!b) return;
    b.className = `button ${completed ? 'button-complete' : 'button-quiet'} button-small`;
    b.textContent = completed ? '✓ Completed' : 'Mark complete';
  },
};

const getSetting = (...args) => storage.getSetting(...args);
const put = (...args) => storage.put(...args);
const putMany = (...args) => storage.putMany(...args);
const save = (...args) => storage.save(...args);

const state = {
  view: 'home',
  challengeId: null,
  parentId: null,
  entryId: null,
  challengeTab: 'active',
  challengeSort: 'manual',
  listSort: 'manual',
  dashboardExpanded: false,
  nestedSorts: {},
  expanded: new Set(),
  previewId: null,
  data: { challenges: [], entries: [], sessions: [], assets: [], settings: [], imports: [] },
  run: null,
  runIndex: 0,
  revealed: false,
};

const challenge = () => state.data.challenges.find((x) => x.id === state.challengeId && !x.deletedAt);
const entry = (id) => state.data.entries.find((x) => x.id === id && !x.deletedAt);
const meta = (type) => TYPES.find((x) => x.id === type) || fallbackType(type);
const levelKey = (pid = state.parentId) => `syllabus:${state.challengeId}:${pid || 'root'}`;

function childLabel(rows) {
  const c = count(rows);
  return c.total ? `${c.complete}/${c.total} child entries complete` : 'No child entries yet';
}

function children(cid, pid = null) {
  return state.data.entries.filter(
    (x) => x.challengeId === cid && (x.parentId || null) === (pid || null) && !x.deletedAt,
  );
}

function descendants(id) {
  const out = [];
  for (const x of state.data.entries.filter((a) => a.parentId === id && !a.deletedAt)) {
    out.push(x);
    if (x.type === 'item') out.push(...descendants(x.id));
  }
  return out;
}

function preview(e) {
  const custom = specialised(e.type) ? config.preview?.(e) : '';
  if (custom) return custom;
  if (['lesson', 'note'].includes(e.type)) return textContent(e.content || '').slice(0, 110);
  if (e.type === 'quiz') return `${e.questions?.length || 0} questions · train and review`;
  if (e.type === 'flashcards') return `${e.cards?.length || 0} cards · recall practice`;
  if (e.type === 'exercise') return (e.instructions || 'Open-ended practice').slice(0, 100);
  if (e.type === 'material') return `${e.fileName || 'Attached reference'} · ${e.mimeType || 'File'}`;
  return '';
}

async function renderList() {
  if (!active) return;
  const currentGeneration = generation;
  const c = challenge();
  if (!c) {
    goHome();
    return;
  }
  await Promise.all(
    [...state.expanded].map(async (id) => {
      if (state.nestedSorts[id] === undefined)
        state.nestedSorts[id] = (await getSetting(`sort:${c.id}:${id}`)) || 'manual';
    }),
  );
  if (!active || currentGeneration !== generation) return;
  cleanupExtension();
  releaseObjectUrls();
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
  const parent = state.parentId ? entry(state.parentId) : null;
  const rows = sortRows(children(c.id, state.parentId), state.listSort);
  const all = state.data.entries.filter((x) => x.challengeId === c.id && !x.deletedAt);
  const sessions = state.data.sessions.filter((s) => s.challengeId === c.id);
  const title = parent?.title || c.title;
  const dashboardContent = parent ? '' : dashboard(all, 'This challenge at a glance', sessions);
  // Read the percentage from the module's own dashboard so both always agree.
  const dashboardPercent = /<div class="dashboard-ring" style="--progress:(\d+)%">/.exec(dashboardContent)?.[1];
  const progressBar = dashboardContent ? `<details class="compact-progress syllabus-progress" ${state.dashboardExpanded ? 'open' : ''}><summary><span>Challenge progress</span>${dashboardPercent === undefined ? '' : `<b class="compact-progress-value">${dashboardPercent}%</b><span class="compact-progress-track" aria-hidden="true"><i style="width:${dashboardPercent}%"></i></span>`}<span class="compact-progress-hint"><span class="when-closed">View overview</span><span class="when-open">Hide overview</span></span></summary>${dashboardContent}</details>` : '';
  const crumbs = pathTo(state.parentId);
  const done = Boolean(parent?.completed || (!parent && c.completed));
  const authoring = canAuthor();
  const quick = `<div class="quick-actions"><button type="button" class="icon-button${done ? ' is-complete' : ''}" data-quick="complete" title="${done ? 'Completed' : 'Mark complete'}" aria-label="${done ? 'Completed' : 'Mark complete'}">✓</button>${authoring ? `<span class="quick-group"><button type="button" class="button button-primary button-small" data-quick="add">＋ Add</button><button type="button" class="button button-secondary button-small" data-quick="import">⇧ Import</button></span>` : ''}<button type="button" class="icon-button quick-more" data-quick="more" aria-label="More actions" aria-haspopup="true">•••</button></div>`;
  const scope = parent ? descendants(parent.id) : all;
  const groups = scope.filter((e) => e.type === 'item');
  const treeTools = groups.length ? '<span class="tree-tools"><button type="button" class="button button-quiet button-small" data-tree="expand">Expand all</button><button type="button" class="button button-quiet button-small" data-tree="collapse">Collapse all</button></span>' : '';
  renderPage(
    `<section class="contents-page general-learning" data-view="${viewOf('syllabus')}"><div class="contents-navigation sticky-row"><button class="back-link back-link-strong" data-back aria-label="${parent ? 'Back' : 'All challenges'}">←<span class="back-label"> ${parent ? 'Back' : 'All challenges'}</span></button>${contentsButton()}${crumbs}${quick}</div><div class="page-heading-row challenge-heading"><div><div class="eyebrow">${parent ? 'Syllabus Item' : esc(config.challengeLabel || 'General Challenge')}</div><h1>${esc(title)}</h1><p class="page-lede">${esc(parent ? parent.description || '' : c.description || c.objective || '')}</p></div><div class="heading-actions">${authoring && !parent && config.showLegacyImport ? '<button type="button" class="button button-quiet button-small legacy-import" data-legacy-import>Import from General Learning Notebook</button>' : ''}${parent || !authoring ? '' : `<button class="button button-secondary" data-challenge-settings>⚙ Challenge settings</button>`}<button class="button ${parent?.completed || (!parent && c.completed) ? 'button-complete' : 'button-quiet'}" data-complete-current>${parent?.completed || (!parent && c.completed) ? '✓ Completed' : 'Mark complete'}</button>${authoring ? `<div class="action-group"><button type="button" class="button button-primary" data-add>＋ Add</button><button type="button" class="button button-secondary" data-import>⇧ Import</button></div>` : ''}</div></div>${progressBar}${config.listExtra ? config.listExtra(api, parent) : ''}<div class="contents-toolbar"><div><strong>${rows.length} direct entries</strong><span class="small-muted"> · ${parent ? childLabel(rows) : `${childLabel(rows)} in this challenge`}</span></div><div class="contents-tools">${treeTools}<label class="sort-control"><span>Sort</span><select id="list-sort" aria-label="Sort entries"><option value="manual">Manual order</option><option value="original">Original order</option><option value="title-asc">Title A–Z</option><option value="title-desc">Title Z–A</option><option value="modified-newest">Recently modified</option><option value="modified-oldest">Oldest modified</option></select></label>${authoring && rows.length ? selectButton() : ''}${viewSwitcher('syllabus')}</div></div>${rows.length ? `<div class="syllabus-layout"><div class="syllabus-main">${viewTableHead(['Entry', 'Type', 'Status', 'Modified', ''])}${renderLevel(c.id, state.parentId, state.listSort)}</div><aside class="syllabus-side" aria-label="Overview and preview"></aside></div>` : authoring ? `<div class="empty-state compact-empty"><div class="empty-icon">＋</div><h2>Add the first entry</h2><p>${esc(config.emptyText || 'This container can hold Items, Notes, Lessons, References, Quizzes, Flashcards, and Exercises.')}</p><div class="empty-add-anchor"><button class="button button-primary" data-empty-add>Choose what to add</button>${!parent && canImportItem() ? '<button type="button" class="button button-secondary" data-empty-item>Create with AI or import an Item</button>' : ''}</div></div>` : `<div class="empty-state compact-empty"><div class="empty-icon">＋</div><h2>Nothing to study here yet</h2><p>Switch to Prepare to add or import content for this challenge.</p><button type="button" class="button button-primary" data-switch-prepare>Switch to Prepare</button></div>`}</section>`,
  );
  appRoot.querySelector('.syllabus-progress')?.addEventListener('toggle', (event) => {
    state.dashboardExpanded = event.currentTarget.open;
  });
  const select = appRoot.querySelector('#list-sort');
  select.value = state.listSort;
  select.onchange = async () => {
    state.listSort = select.value;
    await put('settings', { key: `sort:${c.id}:${state.parentId || 'root'}`, value: state.listSort });
    renderList();
  };
  const quickAction = (name) => appRoot.querySelector(`[data-quick="${name}"]`);
  quickAction('complete').onclick = () => toggleCompletion(parent || c, parent ? 'entries' : 'challenges');
  if (quickAction('add')) quickAction('add').onclick = (e) => showTypeMenu('add', e.currentTarget, state.parentId);
  if (quickAction('import')) quickAction('import').onclick = (e) => showTypeMenu('import', e.currentTarget, state.parentId);
  quickAction('more').onclick = (e) => showQuickMenu(e.currentTarget, [
    ...(authoring ? [['Import', (anchor) => showTypeMenu('import', anchor, state.parentId)]] : []),
    [done ? 'Mark incomplete' : 'Mark complete', () => toggleCompletion(parent || c, parent ? 'entries' : 'challenges')],
    ...(appRoot.querySelector('[data-tree-toggle]')?.offsetWidth ? [] : [[appRoot.querySelector('[data-tree-toggle]')?.textContent || 'Contents', () => appRoot.querySelector('[data-tree-toggle]')?.click()]]),
    ...(authoring && heldEntries() ? [['Paste', () => pasteHere().catch(reportError)]] : []),
    ...(parent || !authoring ? [] : [['Challenge settings', () => context.showChallengeSettings()]]),
    ['Keyboard shortcuts', showShortcuts],
  ]);
  appRoot.querySelector('[data-switch-prepare]')?.addEventListener('click', () => setMobileMode('prepare'));
  appRoot.querySelector('[data-back]').onclick = async () => {
    if (parent) {
      state.parentId = parent.parentId || null;
      rememberSelection(levelKey(), parent.id);
      state.listSort = (await getSetting(`sort:${c.id}:${state.parentId || 'root'}`)) || 'manual';
      renderList();
    } else goHome();
  };
  appRoot
    .querySelector('[data-add]')
    ?.addEventListener('click', (e) => showTypeMenu('add', e.currentTarget, state.parentId));
  appRoot
    .querySelector('[data-empty-add]')
    ?.addEventListener('click', (e) => showTypeMenu('add', e.currentTarget, state.parentId));
  appRoot.querySelector('[data-empty-item]')?.addEventListener('click', () => importItem().catch(reportError));
  appRoot
    .querySelector('[data-import]')
    ?.addEventListener('click', (e) => showTypeMenu('import', e.currentTarget, state.parentId));
  appRoot.querySelector('[data-complete-current]').onclick = () =>
    toggleCompletion(parent || c, parent ? 'entries' : 'challenges');
  appRoot
    .querySelector('[data-challenge-settings]')
    ?.addEventListener('click', () => context.showChallengeSettings());
  appRoot.querySelector('[data-legacy-import]')?.addEventListener('click', () =>
    config.showLegacyImport?.({
      context,
      storage,
      onImported: async () => {
        await renderCurrent();
      },
    }),
  );
  const key = levelKey();
  const again = renderedKey === key;
  if (!again) inlinePreview = null;
  renderedKey = key;
  sideOverview = () => overviewMarkup(c, parent, scope, sessions, dashboardPercent);
  bindEntryActions(c, again);
  showClipboard();
  syncExplorerSelection();
  bindViewSwitcher(appRoot, 'syllabus', (view) => {
    appRoot.querySelector('.contents-page').dataset.view = view;
    showPreview(state.previewId);
  });
  appRoot.querySelectorAll('[data-tree]').forEach((b) => (b.onclick = () => {
    for (const g of groups) {
      if (b.dataset.tree === 'expand') state.expanded.add(g.id);
      else state.expanded.delete(g.id);
    }
    renderList();
  }));
  if (config.bindList) {
    const cleanup = config.bindList(appRoot.querySelector('.contents-page'), api, parent);
    if (typeof cleanup === 'function') extensionCleanup = cleanup;
  }
}


// The path shown above every syllabus page. Leaving goes through the same checks as the explorer.
function pathTo(id) {
  const steps = [];
  for (let e = entry(id); e; e = entry(e.parentId)) steps.unshift({ id: e.id, title: e.title });
  steps.unshift({ id: 'root', title: challenge()?.title || '' });
  return locationPath(steps, moduleId, async (target) => {
    if (!active) return;
    if (target === 'home') {
      if (extensionLeave && (await extensionLeave()) === false) return;
      goHome();
    } else if (await goTree(target)) window.scrollTo(0, 0);
  });
}

// On phones the slim bar keeps Add and gathers the other actions here.
function showQuickMenu(anchor, items) {
  const wasOpen = Boolean(anchor.parentElement.querySelector('.quick-menu'));
  document.querySelectorAll('.floating-menu').forEach((x) => x.remove());
  if (wasOpen) return;
  const menu = document.createElement('div');
  menu.className = 'floating-menu quick-menu';
  for (const [label, run] of items) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = (event) => {
      event.stopPropagation();
      menu.remove();
      run(anchor.parentElement.querySelector('[data-quick="add"]'));
    };
    menu.append(button);
  }
  anchor.parentElement.append(menu);
  setTimeout(() => document.addEventListener('click', () => menu.remove(), { once: true }), 0);
}

function renderLevel(cid, pid, mode = 'manual', depth = 0) {
  return `<div class="entry-list" data-level data-parent="${esc(pid || '')}" data-sort="${mode}">${sortRows(
    children(cid, pid),
    mode,
  )
    .map((e, i) => entryTile(e, cid, i, depth))
    .join('')}</div>`;
}

const shortDate = (value) => {
  const d = new Date(value || NaN);
  return Number.isNaN(d.valueOf()) ? '' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(d);
};
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

function entryTile(e, cid, i, depth) {
  const kids = e.type === 'item' ? children(cid, e.id) : [];
  const expanded = e.type === 'item' && state.expanded.has(e.id);
  const previewText = preview(e);
  const tally = count(kids);
  const status = e.type === 'item' ? (kids.length ? `${tally.complete}/${tally.total} done` : 'Empty') : e.completed ? 'Complete' : 'Incomplete';
  const mode = state.nestedSorts[e.id] || 'manual';
  const authoring = canAuthor();
  const branch = expanded
    ? `<div class="entry-children"><div class="entry-level-toolbar"><strong><span class="entry-level-name">${esc(e.title)} · </span>${kids.length} ${kids.length === 1 ? 'entry' : 'entries'}</strong>${authoring ? `<div class="action-group"><button class="button button-quiet button-small" data-add-parent="${e.id}" aria-label="Add to ${esc(e.title)}">＋ Add</button><button class="button button-quiet button-small" data-import-parent="${e.id}" aria-label="Import into ${esc(e.title)}">⇧ Import</button></div>` : ''}<label class="sort-control"><select data-nested-sort="${e.id}" aria-label="Sort entries in ${esc(e.title)}" title="Sort">${sortOptions(mode)}</select></label></div>${kids.length ? renderLevel(cid, e.id, mode, depth + 1) : `<p class="entry-level-empty">${authoring ? 'No entries yet. Add or import content here.' : 'No entries yet.'}</p>`}</div>`
    : '';
  return `<div class="entry-tree-node${expanded ? ' is-open' : ''}" style="--tree-depth:${depth}"><article class="entry-tile${e.type === 'item' ? ' is-container' : ''}${isCut(e.id) ? ' is-cut' : ''}" draggable="${authoring ? 'true' : 'false'}" data-tile="${e.id}"><div class="entry-main">${e.type === 'item' ? `<button class="item-expand-button ${expanded ? 'is-expanded' : ''}" data-expand="${esc(e.id)}" aria-label="${expanded ? 'Collapse' : 'Expand'} ${esc(e.title)}" aria-expanded="${expanded}"><span>›</span></button>` : '<span class="entry-tree-spacer"></span>'}<span class="type-icon type-${e.type}">${meta(e.type).icon}</span><button class="entry-open-button" data-open="${e.id}"><span class="entry-copy"><span class="entry-title-row"><strong>${esc(e.title)}</strong><span class="type-label">${meta(e.type).label}</span></span>${previewText ? `<span class="entry-preview">${esc(previewText)}</span>` : ''}</span><span class="entry-status ${e.completed ? 'is-complete' : e.type === 'item' ? '' : 'is-todo'}" title="${e.type === 'item' ? esc(childLabel(kids)) : status}">${e.completed ? '✓ ' : ''}${esc(status)}</span><span class="view-cell">${esc(shortDate(e.updatedAt) || '—')}</span></button></div><div class="entry-actions">${quickOpen(e.title)}<button class="icon-button" data-entry-preview="${e.id}" title="Preview" aria-label="Preview ${esc(e.title)}" aria-pressed="false">${PREVIEW_ICON}</button>${authoring ? `<button class="icon-button" data-edit="${e.id}" title="Edit" aria-label="Edit ${esc(e.title)}">✎</button>` : ''}<button class="icon-button ${e.completed ? 'is-complete' : ''}" data-mark="${e.id}" title="Toggle completion" aria-label="Toggle completion for ${esc(e.title)}">✓</button>${authoring ? `<button class="icon-button danger-icon" data-delete="${e.id}" title="Delete" aria-label="Delete ${esc(e.title)}">⌫</button>` : ''}</div></article>${branch}</div>`;
}

let sideOverview = () => '';

const facts = (rows) => `<dl class="side-facts">${rows.filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;

function overviewMarkup(c, parent, scope, sessions, dashboardPercent) {
  const tally = count(scope);
  const percent = dashboardPercent ?? (tally.total ? Math.round((tally.complete / tally.total) * 100) : 0);
  const types = new Map();
  for (const e of scope) {
    const t = types.get(e.type) || { done: 0, total: 0 };
    t.total += 1;
    if (e.completed) t.done += 1;
    types.set(e.type, t);
  }
  const day = (v) => (v ? shortDate(`${v}T12:00:00`) : '');
  return `<h2>${parent ? 'Overview' : 'Challenge overview'}</h2>
    <div class="side-progress"><strong>${percent}%</strong><span>${tally.complete} of ${tally.total} entries complete</span></div>
    <span class="challenge-card-track" aria-hidden="true"><i style="width:${percent}%"></i></span>
    ${parent ? '' : facts([['Objective', c.objective], ['Category', c.category], ['Starts', day(c.startDate)], ['Target', day(c.targetDate)], ['Practice', sessions.length ? plural(sessions.length, 'session') : '']])}
    <h3>Contents</h3>${facts([...types].map(([type, t]) => [meta(type).plural || meta(type).label, `${t.done}/${t.total}`]))}`;
}

function previewMarkup(e, inline) {
  const kids = e.type === 'item' ? sortRows(children(e.challengeId, e.id), state.nestedSorts[e.id] || 'manual') : [];
  const full = ['lesson', 'note'].includes(e.type) ? textContent(e.content || '') : e.type === 'exercise' ? String(e.instructions || '') : String(preview(e) || '');
  const body = full.length > 600 ? `${full.slice(0, 600).trimEnd()}…` : full;
  const practised = state.data.sessions.filter((s) => s.entryId === e.id).length;
  const id = esc(e.id);
  return `${inline ? '' : `<div class="side-head"><span class="small-muted">${meta(e.type).icon} ${meta(e.type).label}</span><button type="button" class="icon-button" data-side-close aria-label="Close preview" title="Close preview">×</button></div><h2>${esc(e.title)}</h2>`}
    ${e.description ? `<p>${esc(e.description)}</p>` : ''}
    ${body ? `<p class="side-text">${esc(body)}</p>` : ''}
    ${e.type === 'item' ? (kids.length ? `<ul class="side-kids">${kids.slice(0, 8).map((k) => `<li><button type="button" data-side-open="${esc(k.id)}">${meta(k.type).icon} ${esc(k.title)}${k.completed ? ' ✓' : ''}</button></li>`).join('')}</ul>${kids.length > 8 ? `<p class="small-muted">and ${kids.length - 8} more</p>` : ''}` : '<p class="small-muted">No entries yet.</p>') : ''}
    ${facts([['Status', e.completed ? 'Complete' : 'Incomplete'], ['Inside', e.type === 'item' && kids.length ? childLabel(kids) : ''], ['Practice', practised ? plural(practised, 'session') : ''], ['Modified', shortDate(e.updatedAt)]])}
    <div class="side-actions"><button type="button" class="button button-primary button-small" data-side-open="${id}">Open</button>${inline && canAuthor() ? `<button type="button" class="button button-secondary button-small" data-side-edit="${id}">Edit</button><button type="button" class="button button-secondary button-small" data-side-move="${id}">Move</button><button type="button" class="button button-quiet button-small" data-side-delete="${id}">Delete</button>` : ''}</div>`;
}

function selectionMarkup(rows) {
  const tally = count(rows);
  const inside = collectBranch(api.entries, rows.map((e) => e.id)).all.length - collectBranch(api.entries, rows.map((e) => e.id)).roots.length;
  const types = new Map();
  for (const e of rows) types.set(e.type, (types.get(e.type) || 0) + 1);
  return `<div class="side-head"><span class="small-muted">Selection</span><button type="button" class="icon-button" data-side-close aria-label="Clear selection" title="Clear selection">×</button></div><h2>${rows.length} entries selected</h2>
    ${sideFacts([['Complete', `${tally.complete}/${tally.total}`], ['Nested inside', inside ? String(inside) : '']])}
    <h3>Types</h3>${facts([...types].map(([type, n]) => [esc(meta(type).plural || meta(type).label), String(n)]))}`;
}

// Shows the selected entry in the side panel. The eye button opens a preview below the
// entry when the panel is hidden.
function showPreview(id) {
  const side = appRoot.querySelector('.syllabus-side');
  if (!side) return;
  const tileOf = (value) => value && [...appRoot.querySelectorAll('[data-tile]')].find((t) => t.dataset.tile === value);
  const tile = tileOf(id);
  const e = tile ? entry(id) : null;
  state.previewId = e ? id : null;
  const many = (currentSelection()?.ids || []).map(entry).filter(Boolean);
  const docked = getComputedStyle(side).display !== 'none';
  const inlineTile = docked ? null : tileOf(inlinePreview);
  const inline = inlineTile ? entry(inlinePreview) : null;
  if (!inline) inlinePreview = null;
  const shown = docked ? e : inline;
  appRoot.querySelectorAll('.entry-inline-preview').forEach((n) => n.remove());
  appRoot.querySelectorAll('[data-entry-preview]').forEach((b) => {
    b.setAttribute('aria-pressed', String(Boolean(shown) && b.dataset.entryPreview === shown.id));
  });
  side.innerHTML = many.length > 1 ? selectionMarkup(many) : e ? previewMarkup(e, false) : sideOverview();
  if (inline) inlineTile.insertAdjacentHTML('afterend', `<div class="entry-inline-preview">${previewMarkup(inline, true)}</div>`);
  appRoot.querySelectorAll('[data-side-open]').forEach((b) => (b.onclick = () => openFromList(b.dataset.sideOpen)));
  appRoot.querySelectorAll('[data-side-edit]').forEach((b) => (b.onclick = () => editEntry(b.dataset.sideEdit)));
  appRoot.querySelectorAll('[data-side-move]').forEach((b) => (b.onclick = () => moveTo([b.dataset.sideMove]).catch(reportError)));
  appRoot.querySelectorAll('[data-side-delete]').forEach((b) => (b.onclick = () => deleteEntry(b.dataset.sideDelete)));
  appRoot.querySelector('[data-side-close]')?.addEventListener('click', () => currentSelection()?.clear(true));
}

function openFromList(id) {
  const selection = currentSelection();
  if (selection && [...appRoot.querySelectorAll('[data-tile]')].some((t) => t.dataset.tile === id)) selection.open(id);
  else {
    selection?.remember();
    openEntry(id);
  }
}

async function afterTransfer() {
  if (!active) return;
  // Core holds every challenge's records, which the explorer and homepage read.
  if (context.refreshData) await context.refreshData();
  else await renderCurrent();
}

async function moveTo(ids) {
  if (!(await flushExtension())) return;
  await showMoveDialog(ids, afterTransfer);
}

async function copyTo(ids) {
  if (!(await flushExtension())) return;
  await showMoveDialog(ids, async (destination, plan) => {
    if (destination.challengeId === state.challengeId && destination.parentId) state.expanded.add(destination.parentId);
    await afterTransfer();
    if (active) currentSelection()?.set(plan.created);
  }, { copy: true });
}

function hold(mode, ids) {
  holdEntries(mode, api.entries, ids);
  if (currentSelection()?.multi) currentSelection().clear(true);
}

const pasteHere = () => paste({ challengeId: state.challengeId, parentId: state.parentId || null });

async function paste(destination, before) {
  if (!(await flushExtension())) return;
  let placed;
  try {
    placed = await pasteEntries(destination);
  } catch (error) {
    reportError(error);
    return;
  }
  if (!placed) return;
  before?.();
  if (destination.challengeId === state.challengeId && destination.parentId && destination.parentId !== state.parentId) state.expanded.add(destination.parentId);
  await afterTransfer();
  const selection = active && state.view === 'list' ? currentSelection() : null;
  if (selection) { selection.set(placed); selection.show(placed[0]); }
}

// A strip above the entries offers Paste while something is held.
function showClipboard() {
  const page = appRoot.querySelector('.contents-page');
  if (!active || state.view !== 'list' || !page) return;
  page.querySelector('.clipboard-strip')?.remove();
  page.querySelectorAll('[data-tile]').forEach((tile) => tile.classList.toggle('is-cut', isCut(tile.dataset.tile)));
  const held = heldEntries();
  if (!held) return;
  page.querySelector('.contents-toolbar')?.insertAdjacentHTML('afterend', `<div class="clipboard-strip" role="status"><span>${held.mode === 'cut' ? 'Cut' : 'Copied'} ${esc(held.label)}</span><button type="button" class="button button-secondary button-small" data-paste title="${MOD}+V">Paste here</button><button type="button" class="button button-quiet button-small" data-release>${held.mode === 'cut' ? 'Cancel' : 'Clear'}</button></div>`);
  page.querySelector('[data-paste]').onclick = () => pasteHere().catch(reportError);
  page.querySelector('[data-release]').onclick = releaseEntries;
}

function onListMenu(event) {
  if (event.defaultPrevented || event.shiftKey || !heldEntries() || state.view !== 'list') return;
  if (!event.target.closest('.contents-page') || event.target.closest('a, button, input, select, textarea, .syllabus-side, .syllabus-progress') || window.getSelection()?.toString()) return;
  event.preventDefault();
  const parentId = event.target.closest('[data-level]')?.dataset.parent || state.parentId || null;
  showMenu([
    { label: 'Paste', key: `${MOD}+V`, run: () => paste({ challengeId: state.challengeId, parentId }) },
    { label: heldEntries().mode === 'cut' ? 'Cancel cut' : 'Clear clipboard', run: releaseEntries },
  ], { x: event.clientX, y: event.clientY });
}

const listKeys = {
  keydown(event) {
    if (state.view !== 'list' || !heldEntries() || clipboardKey(event) !== 'v') return false;
    if (!event.repeat) pasteHere().catch(reportError);
    return true;
  },
  escape() {
    if (heldEntries()?.mode !== 'cut') return false;
    releaseEntries();
    return true;
  },
};

async function dropInto(ids, destination) {
  if (!(await flushExtension())) return;
  try {
    await moveEntries(ids, destination);
  } catch (error) {
    reportError(error);
    return;
  }
  await afterTransfer();
}

async function duplicate(ids) {
  if (!(await flushExtension())) return;
  const { created } = await duplicateEntries(ids);
  await afterTransfer();
  if (active) currentSelection()?.set(created);
}

async function setCompleted(ids, completed) {
  if (!(await flushExtension())) return;
  const t = now();
  const rows = ids.map(entry).filter((e) => e && Boolean(e.completed) !== completed).map((e) => ({ ...e, completed, updatedAt: t }));
  if (!rows.length) return;
  await putMany({ entries: rows });
  syncEntries(rows);
  await renderList();
}

function bulkActions(ids) {
  if (!canAuthor()) {
    const rows = ids.map(entry).filter(Boolean);
    return [
      (!rows.length || rows.some((e) => !e.completed)) && { id: 'complete', label: 'Mark complete', run: () => setCompleted(ids, true) },
      rows.some((e) => e.completed) && { id: 'incomplete', label: 'Mark incomplete', run: () => setCompleted(ids, false) },
    ];
  }
  const rows = ids.map(entry).filter(Boolean);
  return [
    (!rows.length || rows.some((e) => !e.completed)) && { id: 'complete', label: 'Mark complete', run: () => setCompleted(ids, true) },
    rows.some((e) => e.completed) && { id: 'incomplete', label: 'Mark incomplete', run: () => setCompleted(ids, false) },
    { id: 'cut', label: 'Cut', key: `${MOD}+X`, run: () => hold('cut', ids) },
    { id: 'clip', label: 'Copy', key: `${MOD}+C`, run: () => hold('copy', ids) },
    { id: 'move', label: 'Move to…', run: () => moveTo(ids) },
    { id: 'copy', label: 'Copy to…', run: () => copyTo(ids) },
    { id: 'duplicate', label: 'Duplicate', run: () => duplicate(ids) },
    { id: 'delete', label: 'Delete', key: 'Delete', danger: true, run: () => deleteEntries(ids) },
  ];
}

function entryMenu(id) {
  const e = entry(id);
  if (!e) return [];
  if (!canAuthor()) {
    return [
      { label: 'Open', key: 'Enter', run: () => openFromList(id) },
      e.type === 'item' && state.view === 'list' && { label: state.expanded.has(id) ? 'Collapse' : 'Expand', run: () => setExpanded(id, !state.expanded.has(id)) },
      { label: e.completed ? 'Mark incomplete' : 'Mark complete', run: () => toggleCompletion(entry(id), 'entries') },
    ];
  }
  return [
    { label: 'Open', key: 'Enter', run: () => openFromList(id) },
    e.type === 'item' && state.view === 'list' && { label: state.expanded.has(id) ? 'Collapse' : 'Expand', run: () => setExpanded(id, !state.expanded.has(id)) },
    '-',
    { label: 'Edit', key: 'F2', run: () => editEntry(id) },
    { label: e.completed ? 'Mark incomplete' : 'Mark complete', run: () => toggleCompletion(entry(id), 'entries') },
    '-',
    { label: 'Cut', key: `${MOD}+X`, run: () => hold('cut', [id]) },
    { label: 'Copy', key: `${MOD}+C`, run: () => hold('copy', [id]) },
    heldEntries() && { label: e.type === 'item' ? 'Paste inside' : 'Paste here', key: e.type === 'item' ? '' : `${MOD}+V`, run: () => paste({ challengeId: state.challengeId, parentId: e.type === 'item' ? id : e.parentId || null }) },
    '-',
    { label: 'Move to…', run: () => moveTo([id]) },
    { label: 'Copy to…', run: () => copyTo([id]) },
    { label: 'Duplicate', run: () => duplicate([id]) },
    e.type === 'item' && { label: 'Export item', run: () => exportOne(id) },
    '-',
    { label: 'Delete', key: 'Delete', danger: true, run: () => deleteEntry(id) },
  ];
}

function sortOptions(selected = 'manual') {
  return [
    ['manual', 'Manual order'],
    ['original', 'Original order'],
    ['title-asc', 'Title A–Z'],
    ['title-desc', 'Title Z–A'],
    ['modified-newest', 'Recently modified'],
    ['modified-oldest', 'Oldest modified'],
  ]
    .map(([v, l]) => `<option value="${v}" ${selected === v ? 'selected' : ''}>${l}</option>`)
    .join('');
}

async function setExpanded(id, open) {
  if (open) {
    state.expanded.add(id);
    if (state.nestedSorts[id] === undefined)
      state.nestedSorts[id] = (await getSetting(`sort:${state.challengeId}:${id}`)) || 'manual';
  } else state.expanded.delete(id);
  await renderList();
}

function bindEntryActions(c, again) {
  appRoot.querySelectorAll('[data-expand]').forEach(
    (b) => (b.onclick = () => setExpanded(b.dataset.expand, !state.expanded.has(b.dataset.expand))),
  );
  const main = appRoot.querySelector('.syllabus-main');
  if (main) {
    const selection = bindSelection({
      key: levelKey(),
      root: main,
      item: '[data-tile]',
      id: (el) => el.dataset.tile,
      handle: '[data-open]',
      title: (el) => entry(el.dataset.tile)?.title,
      refocus: again,
      quiet: quietRender,
     
      grid: () => viewOf('syllabus') === 'grid',
      open: (id) => openEntry(id),
      changed: (ids) => { showPreview(ids.length === 1 ? ids[0] : null); syncExplorerSelection(); },
      below: (el) => el.parentElement.querySelector(':scope > .entry-children'),
      clipboard: canAuthor() ? hold : undefined,
      menu: entryMenu,
      bulk: bulkActions,
      edit: canAuthor() ? (id) => editEntry(id) : undefined,
      remove: canAuthor() ? deleteEntries : undefined,
      expand(id) {
        if (entry(id)?.type !== 'item' || state.expanded.has(id)) return false;
        setExpanded(id, true).then(() => currentSelection()?.show(id));
        return true;
      },
      // Collapses this Item, or the expanded Item that holds it.
      collapse(id) {
        const e = entry(id);
        const target = e?.type === 'item' && state.expanded.has(id) ? id : e?.parentId;
        if (!target || target === state.parentId || !state.expanded.has(target)) return null;
        setExpanded(target, false).then(() => currentSelection()?.focus(target, true, true));
        return target;
      },
    });
    appRoot.querySelectorAll('[data-entry-preview]').forEach((b) => (b.onclick = () => {
      const id = b.dataset.entryPreview;
      if (getComputedStyle(appRoot.querySelector('.syllabus-side')).display !== 'none') {
        if (state.previewId === id) selection.clear(); else selection.select(id);
        return;
      }
      inlinePreview = inlinePreview === id ? null : id;
      showPreview(state.previewId);
    }));
  }
  appRoot.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => editEntry(b.dataset.edit)));
  appRoot
    .querySelectorAll('[data-mark]')
    .forEach((b) => (b.onclick = () => toggleCompletion(entry(b.dataset.mark), 'entries')));
  appRoot.querySelectorAll('[data-delete]').forEach((b) => (b.onclick = () => deleteEntry(b.dataset.delete)));
  appRoot
    .querySelectorAll('[data-add-parent]')
    .forEach((b) => (b.onclick = (e) => showTypeMenu('add', e.currentTarget, b.dataset.addParent)));
  appRoot
    .querySelectorAll('[data-import-parent]')
    .forEach((b) => (b.onclick = (e) => showTypeMenu('import', e.currentTarget, b.dataset.importParent)));
  appRoot.querySelectorAll('[data-nested-sort]').forEach(
    (s) =>
      (s.onchange = async () => {
        state.nestedSorts[s.dataset.nestedSort] = s.value;
        await put('settings', { key: `sort:${c.id}:${s.dataset.nestedSort}`, value: s.value });
        renderList();
      }),
  );
  bindManualDrag();
}

// Dropping on the middle of an Item moves into it. Dropping near the edges of a sibling,
// or anywhere on a sibling that holds nothing, reorders in manual order.
function bindManualDrag() {
  let dragged = null;
  const clear = () => appRoot.querySelectorAll('.drop-target, .drop-into').forEach((n) => n.classList.remove('drop-target', 'drop-into'));
  const onDragOver = (event) => { if (dragged) autoScrollDuringDrag(event); };
  const stop = () => {
    dragged = null;
    clear();
    setDraggedEntries(null);
    window.removeEventListener('dragover', onDragOver);
  };
  const intent = (event, tile) => {
    if (!dragged) return null;
    const target = entry(tile.dataset.tile);
    const source = entry(dragged[0]);
    if (!target || !source || dragged.includes(target.id)) return null;
    const list = tile.closest('[data-level]');
    const reorder = dragged.length === 1 && list.dataset.sort === 'manual' && (source.parentId || null) === (target.parentId || null);
    if (target.type !== 'item') return reorder ? 'reorder' : null;
    if (moveProblem({ challenges: state.data.challenges, entries: state.data.entries }, dragged, { challengeId: state.challengeId, parentId: target.id })) return reorder ? 'reorder' : null;
    if (!reorder) return 'into';
    const box = tile.getBoundingClientRect();
    const at = viewOf('syllabus') === 'grid' ? (event.clientX - box.left) / box.width : (event.clientY - box.top) / box.height;
    return at > 0.25 && at < 0.75 ? 'into' : 'reorder';
  };
  appRoot.querySelectorAll('[data-tile]').forEach((tile) => {
    tile.addEventListener('dragstart', (event) => {
      const ids = currentSelection()?.ids || [];
      dragged = ids.length > 1 && ids.includes(tile.dataset.tile) ? ids : [tile.dataset.tile];
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', dragged[0]);
      setDraggedEntries(dragged);
      window.addEventListener('dragover', onDragOver);
    });
    tile.addEventListener('dragend', stop);
    tile.addEventListener('dragover', (event) => {
      const kind = intent(event, tile);
      tile.classList.toggle('drop-target', kind === 'reorder');
      tile.classList.toggle('drop-into', kind === 'into');
      if (kind) event.preventDefault();
    });
    tile.addEventListener('dragleave', (event) => {
      if (!tile.contains(event.relatedTarget)) tile.classList.remove('drop-target', 'drop-into');
    });
    tile.addEventListener('drop', async (event) => {
      const kind = intent(event, tile);
      if (!kind) return;
      event.preventDefault();
      const ids = dragged;
      stop();
      const target = tile.dataset.tile;
      if (kind === 'into') {
        await dropInto(ids, { challengeId: state.challengeId, parentId: target });
        return;
      }
      const ordered = sortRows(children(state.challengeId, entry(target).parentId || null), 'manual');
      const from = ordered.findIndex((x) => x.id === ids[0]);
      const to = ordered.findIndex((x) => x.id === target);
      if (from < 0 || to < 0) return;
      const [moving] = ordered.splice(from, 1);
      ordered.splice(to, 0, moving);
      const updated = ordered.map((x, i) => ({ ...x, sortOrder: i, updatedAt: now() }));
      await putMany({ entries: updated });
      syncEntries(updated);
      renderList();
    });
  });
}

const canImportItem = () => Boolean(getModule(moduleId)?.guide);

async function importItem() {
  if (!(await flushExtension())) return;
  const { showItemImport } = await import('./item-import.js');
  const c = challenge();
  showItemImport(c, state.data.entries, async (parentId, id) => {
    if (!active || state.challengeId !== c.id) return;
    state.parentId = parentId;
    state.view = 'list';
    state.listSort = (await getSetting(`sort:${c.id}:${parentId || 'root'}`)) || 'manual';
    rememberSelection(levelKey(), id);
    await afterTransfer();
  });
}

async function exportOne(id) {
  if (!(await flushExtension())) return;
  const { exportItem } = await import('../data/item-transfer.js');
  await exportItem(state.challengeId, id);
  showToast('Item exported.');
}

function showTypeMenu(action, anchor, pid) {
  if (!requireAuthor()) return;
  document.querySelectorAll('.floating-menu').forEach((x) => x.remove());
  const menu = document.createElement('div');
  menu.className = `floating-menu type-menu type-menu-${action}`;
  menu.innerHTML = typeMenuMarkup(TYPES, action);
  if (action === 'import' && !pid && canImportItem()) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'type-menu-item-import';
    item.dataset.itemImport = '';
    item.innerHTML = '<span>✦</span><strong>Import item</strong><small>AI topic or exported Item</small>';
    item.onclick = () => { menu.remove(); importItem().catch(reportError); };
    menu.querySelector('.type-menu-heading').after(item);
  }
  anchor.parentElement.append(menu);
  const anchorBounds = anchor.parentElement.getBoundingClientRect();
  const placed = menu.getBoundingClientRect();
  const shift = placed.left < 12 ? 12 - placed.left : Math.min(0, window.innerWidth - 12 - placed.right);
  if (shift) menu.style.transform = `translateX(${shift}px)`;
  const menuBounds = menu.getBoundingClientRect();
  const bottomNav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bottom-nav')) || 0;
  const roomBelow = window.innerHeight - bottomNav - anchorBounds.bottom;
  const roomAbove = anchorBounds.top;
  if (menuBounds.height + 12 > roomBelow) {
    if (roomAbove > roomBelow) menu.classList.add('opens-upward');
    menu.style.maxHeight = `${Math.max(160, Math.max(roomAbove, roomBelow) - 12)}px`;
  }
  menu.querySelectorAll('[data-type]').forEach(
    (b) =>
      (b.onclick = () => {
        const type = b.dataset.type;
        menu.remove();
        if (action === 'import') importEntries(type, pid);
        else if (type === 'item') addManyItems(pid);
        else editEntry(null, type, pid);
      }),
  );
  setTimeout(() => document.addEventListener('click', () => menu.remove(), { once: true }), 0);
}

function addManyItems(pid) {
  const parentTitle = entry(pid)?.title || challenge()?.title || 'challenge';
  const body = openDialog({
    title: 'Add Items',
    body: `<p class="dialog-copy">Enter one Item title per line. Items will be added inside <strong>${esc(parentTitle)}</strong>.</p><label class="field"><span>Item titles</span><textarea rows="8" data-titles placeholder="Unit 1&#10;Unit 2&#10;Unit 3"></textarea></label><div class="form-error" data-error></div><div class="item-batch-preview" data-preview><p>Preview before adding.</p></div><div class="dialog-actions"><button class="button button-quiet" data-cancel>Cancel</button><button class="button button-secondary" data-preview-button>Preview</button><button class="button button-primary" data-create disabled>Create Items</button></div>`,
  });
  let titles = [];
  const input = body.querySelector('[data-titles]'),
    previewBox = body.querySelector('[data-preview]'),
    create = body.querySelector('[data-create]');
  body.querySelector('[data-cancel]').onclick = closeDialog;
  input.oninput = () => {
    titles = [];
    create.disabled = true;
  };
  body.querySelector('[data-preview-button]').onclick = () => {
    titles = input.value
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
    if (!titles.length) {
      body.querySelector('[data-error]').textContent = 'Enter at least one title.';
      return;
    }
    body.querySelector('[data-error]').textContent = '';
    previewBox.innerHTML = `<strong>${titles.length} Items will be created</strong><ol>${titles.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`;
    create.disabled = false;
  };
  create.onclick = async () => {
    if (!titles.length || create.disabled) return;
    create.disabled = true;
    const siblings = children(state.challengeId, pid),
      base = nextOrder(siblings),
      orig = nextOrder(siblings, 'originalOrder'),
      t = now();
    const add = titles.map((title, i) => ({
      id: uid(),
      challengeId: state.challengeId,
      systemId,
      parentId: pid || null,
      type: 'item',
      title,
      description: '',
      completed: false,
      sortOrder: base + i,
      originalOrder: orig + i,
      createdAt: t,
      updatedAt: t,
    }));
    try {
      await putMany({ entries: add });
    } catch (error) {
      body.querySelector('[data-error]').textContent = error.message || 'Could not save these Items.';
      create.disabled = false;
      return;
    }
    state.data.entries.push(...add);
    closeDialog();
    renderList();
    showToast(`${add.length} Items added.`);
  };
}

async function editEntry(id, type = null, pid = state.parentId) {
  if (!requireAuthor()) return;
  if (!(await flushExtension())) return;
  const old = id ? entry(id) : null;
  if (id && !old) return;
  type = type || old.type;
  const parentTitle = entry(old ? old.parentId : pid)?.title || challenge()?.title || 'challenge';
  const own = specialised(type);
  const returnToEdited = own && Boolean(config.returnToEditedEntry);
  const saveFormPayload = (payload) => saveForm(payload);
  const openCommon = () => openEntryForm(type, old, parentTitle, saveFormPayload);
  if (own && config.openForm?.(type, old, parentTitle, saveFormPayload, api, openCommon)) return;
  openCommon();

  async function saveForm(payload) {
      const file = payload.file;
      delete payload.file;
      let pendingAsset = null;
      const t = now(),
        siblings = children(state.challengeId, pid);
      const item = {
        ...(old || {}),
        ...payload,
        id: old?.id || uid(),
        challengeId: state.challengeId,
        systemId,
        parentId: old ? old.parentId || null : pid || null,
        type,
        sortOrder: old?.sortOrder ?? nextOrder(siblings),
        originalOrder: old?.originalOrder ?? nextOrder(siblings, 'originalOrder'),
        createdAt: old?.createdAt || t,
        updatedAt: t,
        version: old ? (old.version || 1) + 1 : 1,
      };
      if (file) {
        const asset = {
          id: uid(),
          entryId: item.id,
          challengeId: state.challengeId,
          fileName: file.name,
          mimeType: file.type || mimeFrom(file.name),
          size: file.size,
          blob: file,
          createdAt: t,
        };
        pendingAsset = asset;
        item.assetId = asset.id;
        item.fileName = file.name;
        item.mimeType = asset.mimeType;
        item.fileSize = file.size;
      }
      await save(
        { entries: [item], ...(pendingAsset ? { assets: [pendingAsset] } : {}) },
        pendingAsset && old?.assetId ? { assets: [old.assetId] } : {},
      );
      if (pendingAsset) {
        state.data.assets = state.data.assets.filter((x) => x.id !== old?.assetId);
        state.data.assets.push(pendingAsset);
      }
      const i = state.data.entries.findIndex((x) => x.id === item.id);
      if (i >= 0) state.data.entries[i] = item;
      else state.data.entries.push(item);
      closeDialog();
      if (old && returnToEdited && state.view === 'activity' && state.entryId === old.id) {
        state.parentId = old.parentId || null;
        renderActivity();
      } else if (!old && own && config.openAfterCreate?.includes(type)) {
        state.parentId = pid || null;
        await openEntry(item.id);
      } else {
        state.parentId = old && returnToEdited ? old.parentId || null : pid || null;
        state.view = 'list';
        state.run = null;
        renderList();
      }
      showToast(old ? 'Changes saved.' : `${meta(type).label} added.`);
  }
}

function mimeFrom(name) {
  const n = name.toLowerCase();
  if (n.endsWith('.pdf')) return 'application/pdf';
  if (n.endsWith('.txt')) return 'text/plain';
  if (n.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (n.endsWith('.xlsx') || n.endsWith('.xls'))
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  return 'application/octet-stream';
}

async function openEntry(id) {
  if (!(await flushExtension())) return;
  const e = entry(id);
  if (!e) return;
  if (e.type === 'item') {
    state.parentId = e.id;
    state.view = 'list';
    state.listSort = (await getSetting(`sort:${state.challengeId}:${e.id}`)) || 'manual';
    renderList();
    return;
  }
  state.parentId = e.parentId || null;
  state.entryId = id;
  state.view = 'activity';
  state.run = null;
  renderActivity();
}

async function toggleCompletion(row, store) {
  if (!row) return;
  if (!(await flushExtension())) return;
  if (store === 'entries') row = entry(row.id) || row;
  if (store === 'challenges') {
    await context.toggleChallengeComplete();
    state.data.challenges = [context.challenge];
    render();
    return;
  }
  const next = { ...row, completed: !row.completed, updatedAt: now() };
  await put('entries', next);
  const index = state.data.entries.findIndex((x) => x.id === row.id);
  if (index >= 0) state.data.entries[index] = next;
  if (state.view === 'activity' && specialised(next.type) && config.isWide?.(next)) {
    api.setCompletionButton(next.completed);
    return;
  }
  render();
}

const deleteEntry = (id) => deleteEntries([id]);

async function deleteEntries(chosen) {
  if (!requireAuthor()) return;
  if (!(await flushExtension())) return;
  const { roots, all: rows, ids } = collectBranch(api.entries, chosen);
  if (!roots.length) return;
  const e = roots[0];
  const name = roots.length === 1 ? `“${e.title}”` : `${roots.length} entries`;
  const retained = config.retainPracticeOnDelete
    ? new Set(rows.filter((x) => specialised(x.type)).map((x) => x.id))
    : new Set();
  const removedSessions = state.data.sessions.filter((x) => ids.has(x.entryId) && !retained.has(x.entryId)).map((x) => x.id);
  if (
    !(await confirmAction({
      title: roots.length > 1 ? `Delete ${roots.length} entries?` : e.type === 'item' ? 'Delete Item and its contents?' : `Delete ${meta(e.type).label}?`,
      message: retained.size
        ? `This removes ${name} and ${roots.length > 1 ? 'their' : 'its'} nested content. Past practice history will be retained.`
        : `This removes ${name} and ${roots.length > 1 ? 'their' : 'its'} nested content, attachments, and practice history.`,
    }))
  )
    return;
  const deletedAt = now();
  await save(
    { entries: rows.map((x) => ({ ...x, deletedAt, updatedAt: deletedAt })) },
    {
      assets: state.data.assets.filter((x) => ids.has(x.entryId)).map((x) => x.id),
      ...(removedSessions.length ? { sessions: removedSessions } : {}),
    },
  );
  state.data.entries = state.data.entries.filter((x) => !ids.has(x.id));
  state.data.assets = state.data.assets.filter((x) => !ids.has(x.entryId));
  state.data.sessions = state.data.sessions.filter((x) => !ids.has(x.entryId) || retained.has(x.entryId));
  state.run = null;
  state.view = 'list';
  renderList();
}

function render() {
  if (!active) return;
  if (state.view === 'activity') renderActivity();
  else return renderList();
}

function goHome() {
  if (config.flush) {
    flushExtension().then((ok) => {
      if (ok) goHomeAfterFlush();
    });
    return;
  }
  goHomeAfterFlush();
}

function goHomeAfterFlush() {
  if (state.run?.meaningful) {
    leaveRun()
      .then((ok) => {
        if (ok) goHomeClean();
      })
      .catch(reportError);
    return;
  }
  goHomeClean();
}

function goHomeClean() {
  const target = context;
  close();
  target?.goHome();
}

function activityNeighbors(e) {
  return sortRows(
    children(state.challengeId, e.parentId).filter((x) => x.type !== 'item'),
    state.listSort,
  );
}

function renderActivity() {
  if (!active) return;
  renderedKey = null;
  cleanupExtension();
  releaseObjectUrls();
  const e = entry(state.entryId);
  if (!e) {
    state.view = 'list';
    renderList();
    return;
  }
  const sessions = state.data.sessions
    .filter((s) => s.entryId === e.id)
    .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  const latest = sessions[0],
    best = [...sessions.filter((s) => s.status === 'completed')].sort(
      (a, b) => (b.accuracy || 0) - (a.accuracy || 0) || (a.mistakes || 0) - (b.mistakes || 0),
    )[0];
  const siblings = activityNeighbors(e),
    idx = siblings.findIndex((x) => x.id === e.id);
  const run = state.run?.entryId === e.id ? state.run : null;
  let content = '';
  if (['lesson', 'note'].includes(e.type))
    content = `<article class="note-reading ${e.type === 'note' ? 'is-quick-note' : 'is-lesson'}"><div class="rich-content">${cleanHtml(e.content || '')}</div></article>`;
  else if (e.type === 'material') content = materialView(e);
  else if (e.type === 'quiz') content = quizView(e, run);
  else if (e.type === 'flashcards') content = flashcardView(e, run);
  else if (e.type === 'exercise') content = exerciseView(e, run);
  const custom = (specialised(e.type) && config.activity?.(e, api)) || null;
  if (custom?.content != null) content = custom.content;
  else if (custom?.append) content += custom.append;
  const wide = Boolean(custom?.wide);
  renderPage(
    `<section class="contents-page activity-page general-learning${wide ? ' syllabus-wide-activity' : ''}"><div class="activity-topline sticky-row"><div class="activity-topline-start"><button type="button" class="back-link" data-back aria-label="Back">←<span class="back-label"> Back</span></button>${contentsButton()}</div>${pathTo(e.id)}<div class="activity-top-actions"><button class="button ${e.completed ? 'button-complete' : 'button-quiet'} button-small" data-toggle>${e.completed ? '✓ Completed' : 'Mark complete'}</button>${canAuthor() ? '<button class="icon-button" data-edit-activity title="Edit" aria-label="Edit">✎</button><button class="icon-button danger-icon" data-delete-activity title="Delete" aria-label="Delete">⌫</button>' : ''}</div></div><div class="activity-titlebar"><div class="activity-title-copy"><div class="eyebrow">${meta(e.type).label}</div><h1>${esc(e.title)}</h1></div><div class="activity-sibling-nav"><button data-prev ${idx <= 0 ? 'disabled' : ''}>← Previous</button><span>${idx + 1} / ${siblings.length}</span><button data-next ${idx >= siblings.length - 1 ? 'disabled' : ''}>Next →</button></div></div><div class="general-activity-layout"><div class="general-workspace">${content}</div>${wide ? '' : `<aside class="general-sidepanel"><h2>${run ? (run.review ? 'Result' : `${run.kind === 'quiz' ? 'Quiz' : run.kind === 'flashcards' ? 'Flashcards' : 'Exercise'} in progress`) : meta(e.type).label}</h2>${activitySide(e, run, sessions, latest, best)}</aside>`}</div></section>`,
  );
  appRoot.querySelector('[data-back]').onclick = async () => {
    if (extensionLeave && (await extensionLeave()) === false) return;
    if (state.run?.meaningful)
      leaveRun().then((ok) => {
        if (ok) {
          state.view = 'list';
          state.run = null;
          renderList();
        }
      });
    else if (config.flush) {
      flushExtension().then((ok) => {
        if (!ok) return;
        state.view = 'list';
        state.run = null;
        renderList();
      });
    } else {
      state.view = 'list';
      state.run = null;
      renderList();
    }
  };
  appRoot.querySelector('[data-toggle]').onclick = () => toggleCompletion(e, 'entries');
  if (appRoot.querySelector('[data-edit-activity]')) appRoot.querySelector('[data-edit-activity]').onclick = () => editEntry(e.id);
  if (appRoot.querySelector('[data-delete-activity]')) appRoot.querySelector('[data-delete-activity]').onclick = () => deleteEntry(e.id);
  appRoot.querySelector('[data-prev]').onclick = () => navigateActivity(siblings[idx - 1]);
  appRoot.querySelector('[data-next]').onclick = () => navigateActivity(siblings[idx + 1]);
  bindActivity(e, run);
  if (custom?.mount) {
    const cleanup = custom.mount(appRoot.querySelector('.general-workspace'), api);
    if (typeof cleanup === 'function') extensionCleanup = cleanup;
    extensionLeave = custom.leave || null;
  }
}

function sessionSummary(s) {
  if (!s) return '';
  if (s.status === 'incomplete')
    return `${s.kind === 'quiz' ? `${s.answers?.length || 0}/${s.total || 0} answers` : `${s.ratings?.filter(Boolean).length || 0} items`} · incomplete · ${duration(s.durationSeconds || 0)}`;
  if (s.kind === 'quiz')
    return `${s.accuracy || 0}% · ${s.correct || 0}/${s.total || 0} correct · ${duration(s.durationSeconds || 0)}`;
  if (s.kind === 'flashcards') return `${s.gotIt || 0} Got it · ${s.hard || 0} Hard · ${s.again || 0} Again`;
  return `${s.selfCompleted ? 'Completed' : 'Needs more work'} · ${duration(s.durationSeconds || 0)}`;
}

function activitySide(e, run, sessions, latest, best) {
  if (run?.review) {
    const s = run.session;
    if (run.kind === 'exercise' && !s) {
      return '<p>Review your response and choose whether you completed this exercise.</p>';
    }
    if (run.kind === 'quiz')
      return `<p>Quiz attempt complete.</p><div class="session-stats"><div><b>${s.correct}/${s.total}</b><span>Correct</span></div><div><b>${s.mistakes}</b><span>Mistakes</span></div><div><b>${s.accuracy}%</b><span>Accuracy</span></div></div><p class="small-muted">Time: ${duration(s.durationSeconds || 0)}</p><p class="small-muted">Latest: ${esc(sessionSummary(latest))}</p><p class="small-muted">Best: ${esc(sessionSummary(best))}</p>`;
    if (run.kind === 'flashcards')
      return `<p>Review complete. Self-ratings are not an accuracy score.</p><div class="session-stats"><div><b>${s.gotIt}</b><span>Got it</span></div><div><b>${s.hard}</b><span>Hard</span></div><div><b>${s.again}</b><span>Again</span></div></div><p class="small-muted">Time: ${duration(s.durationSeconds || 0)}</p>`;
    return `<p>${s.selfCompleted ? 'You marked this exercise complete.' : 'You marked this attempt as needing more work.'}</p><p class="small-muted">Time: ${duration(s.durationSeconds || 0)}</p>`;
  }
  if (run)
    return `<p>${run.kind === 'quiz' ? 'Submit an answer to see feedback.' : run.kind === 'flashcards' ? 'Recall the answer before revealing it.' : 'Work at your own pace. Responses are not automatically graded.'}</p><div class="session-stats"><div><b data-live-timer>${duration(Math.floor((Date.now() - Date.parse(run.startedAt)) / 1000))}</b><span>Time</span></div><div><b>${run.kind === 'quiz' ? `${run.answers.length}/${e.questions.length}` : run.kind === 'flashcards' ? `${run.ratings.filter(Boolean).length}/${e.cards.length}` : 'Practice'}</b><span>${run.kind === 'quiz' ? 'Answered' : run.kind === 'flashcards' ? 'Reviewed' : 'Session'}</span></div></div>`;
  if (e.type === 'quiz')
    return `<p>${esc(e.instructions || 'Answer each question and review the explanation.')}</p><div class="session-stats"><div><b>${e.questions?.length || 0}</b><span>Questions</span></div><div><b>${sessions.length}</b><span>Attempts</span></div></div><button class="button button-primary" data-start>Start quiz</button>${latest ? `<p class="small-muted">Latest: ${esc(sessionSummary(latest))}</p><p class="small-muted">Best: ${esc(sessionSummary(best))}</p>` : ''}`;
  if (e.type === 'flashcards')
    return `<p>Try to recall the answer, reveal it, and rate your recall.</p><div class="session-stats"><div><b>${e.cards?.length || 0}</b><span>Cards</span></div><div><b>${sessions.length}</b><span>Reviews</span></div></div><button class="button button-primary" data-start>Start review</button>${latest ? `<p class="small-muted">Latest: ${esc(sessionSummary(latest))}</p>` : ''}`;
  if (e.type === 'exercise')
    return `<p>${esc(e.instructions || 'Work on the task and then review the guidance.')}</p><div class="session-stats"><div><b>${sessions.length}</b><span>Attempts</span></div><div><b>${latest ? duration(latest.durationSeconds) : '—'}</b><span>Latest time</span></div></div><button class="button button-primary" data-start>Start exercise</button>${latest ? `<p class="small-muted">Latest self-review: ${latest.selfCompleted ? 'Completed' : 'Needs more work'}</p>` : ''}`;
  if (e.type === 'material')
    return `<p>${esc(e.description || 'Read or open the attached reference.')}</p>${e.source ? `<p><strong>Source:</strong> ${esc(e.source)}</p>` : ''}<p><strong>${esc(e.fileName || '')}</strong><br>${esc(e.mimeType || '')} · ${Math.round((e.fileSize || 0) / 1024)} KB</p><button class="button button-secondary" data-download>Download original</button><button class="button button-quiet" data-mark-read>${e.completed ? '✓ Marked complete' : 'Mark as read'}</button>`;
  return `<p>${e.type === 'lesson' ? 'Study this lesson and mark it complete when ready.' : 'Use this note as a quick reference.'}</p>${e.completed ? '<span class="challenge-completed-badge">✓ Completed</span>' : '<button class="button button-primary" data-mark-read>Mark as studied</button>'}`;
}

function quizView(e, run) {
  if (!run)
    return `<section class="study-intro"><h2>Quiz practice</h2><p>${esc(e.instructions || 'Take this quiz to practise what you have learned.')}</p><p>${e.questions?.length || 0} questions. Feedback appears after each submitted answer.</p></section>`;
  if (run.review)
    return `<section class="result-banner"><div><strong>Quiz complete</strong><span>${sessionSummary(run.session)}</span></div><button class="button button-secondary" data-restart>Try again</button></section>`;
  const q = e.questions[run.index];
  if (!q) return '';
  const response = run.answers.find((x) => x.questionIndex === run.index);
  let answer = '';
  if (!response) {
    if (q.kind === 'mcq')
      answer = `<div class="quiz-options">${q.options.map((o, i) => `<label class="quiz-choice"><input type="radio" name="quiz-answer" value="${esc(o)}"><span>${String.fromCharCode(65 + i)}. ${esc(o)}</span></label>`).join('')}</div>`;
    else if (q.kind === 'truefalse')
      answer =
        '<div class="quiz-options"><label class="quiz-choice"><input type="radio" name="quiz-answer" value="true"><span>True</span></label><label class="quiz-choice"><input type="radio" name="quiz-answer" value="false"><span>False</span></label></div>';
    else
      answer =
        '<label class="field"><span>Your answer</span><input data-typed-answer autocomplete="off"></label>';
  }
  return `<section class="quiz-question"><div class="quiz-progress">Question ${run.index + 1} of ${e.questions.length}</div><h2>${esc(q.prompt)}</h2>${response ? `<div class="answer-feedback ${response.correct ? 'feedback-correct' : 'feedback-wrong'}"><strong>${response.correct ? 'Correct' : 'Not quite'}</strong>${!response.correct ? `<p>Answer: ${esc(q.answer)}</p>` : ''}${q.explanation ? `<p>${esc(q.explanation)}</p>` : ''}<button class="button button-primary" data-continue>${run.index + 1 === e.questions.length ? 'See results' : 'Continue'}</button></div>` : `${answer}<div class="form-error" data-answer-error></div><button class="button button-primary" data-submit-answer>Submit answer</button>`}</section>`;
}

function flashcardView(e, run) {
  if (!run)
    return `<section class="study-intro"><h2>Recall practice</h2><p>Recall the answer before revealing it, then rate your recall.</p><p>${e.cards?.length || 0} cards in this deck.</p></section>`;
  if (run.review)
    return `<section class="result-banner"><div><strong>Review complete</strong><span>${sessionSummary(run.session)}</span></div><button class="button button-secondary" data-restart>Review again</button></section>`;
  const c = e.cards[run.index];
  return `<section class="flashcard"><div class="quiz-progress">Card ${run.index + 1} of ${e.cards.length}</div><div class="flashcard-face"><span>${run.revealed ? 'Answer' : 'Prompt'}</span><h2>${esc(run.revealed ? c.answer : c.prompt)}</h2>${run.revealed && c.explanation ? `<p>${esc(c.explanation)}</p>` : ''}</div>${run.revealed ? `<div class="flashcard-ratings"><button class="button button-secondary" data-rate="again">Again</button><button class="button button-secondary" data-rate="hard">Hard</button><button class="button button-primary" data-rate="gotIt">Got it</button></div>` : '<button class="button button-primary" data-reveal>Show answer</button>'}${run.index > 0 ? '<button class="button button-quiet" data-flash-prev>← Previous card</button>' : ''}</section>`;
}

function exerciseView(e, run) {
  if (!run)
    return `<section class="study-intro"><h2>Work through the exercise</h2><div class="rich-content">${esc(e.instructions || '')}</div></section>`;
  if (run.review)
    return `<section class="exercise-review"><h2>Review your work</h2>${run.response ? `<div class="response-preview"><strong>Your response</strong><p>${esc(run.response)}</p></div>` : ''}${e.referenceAnswer ? `<div class="response-preview"><strong>Example / reference answer</strong><p>${esc(e.referenceAnswer)}</p></div>` : ''}${e.criteria?.length ? `<div class="response-preview"><strong>Self-check</strong><ul>${e.criteria.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}<p>Choose whether you completed this practice attempt. This is self-review, not an automatic score.</p><div class="flashcard-ratings"><button class="button button-secondary" data-exercise-result="false">Needs more work</button><button class="button button-primary" data-exercise-result="true">Completed</button></div></section>`;
  return `<section class="exercise-work"><div class="rich-content"><p>${esc(e.instructions || '')}</p></div>${e.responseEnabled ? '<label class="field"><span>Your private response (saved only with this practice record)</span><textarea data-exercise-response rows="8" placeholder="Work on your answer here..."></textarea></label>' : ''}<button class="button button-primary" data-finish-exercise>Finish and review</button></section>`;
}

function materialView(e) {
  const a = state.data.assets.find((x) => x.id === e.assetId);
  if (!a)
    return '<div class="empty-state compact-empty"><h2>File unavailable</h2><p>The attached original was not found.</p></div>';
  if (a.mimeType === 'application/pdf')
    return `<iframe class="material-frame" title="${esc(e.title)}" data-pdf></iframe>`;
  if (a.mimeType.startsWith('text/'))
    return '<pre class="material-text" data-text-preview>Loading text…</pre>';
  if (a.mimeType.includes('spreadsheet') || a.fileName.endsWith('.xls'))
    return '<div class="material-sheet" data-sheet-preview>Loading workbook preview…</div>';
  if (e.fileName.toLowerCase().endsWith('.docx'))
    return '<section class="docx-preview" data-docx-preview><p>Loading Word document text…</p></section>';
  return '<section class="study-intro"><p>Download the original file to read it.</p></section>';
}

function bindActivity(e, run) {
  if (run && !run.review) {
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(() => {
      const el = appRoot.querySelector('[data-live-timer]');
      if (el && state.run)
        el.textContent = duration(Math.floor((Date.now() - Date.parse(state.run.startedAt)) / 1000));
    }, 1000);
  } else if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
  appRoot.querySelector('[data-start]')?.addEventListener('click', () => startRun(e));
  appRoot.querySelector('[data-mark-read]')?.addEventListener('click', () => toggleCompletion(e, 'entries'));
  appRoot.querySelector('[data-download]')?.addEventListener('click', () => downloadMaterial(e));
  if (e.type === 'material') {
    loadMaterialPreview(e);
    loadMaterialDocxPreview(e);
  }
  appRoot.querySelector('[data-submit-answer]')?.addEventListener('click', () => submitAnswer(e));
  appRoot.querySelector('[data-continue]')?.addEventListener('click', () => continueQuiz(e));
  appRoot.querySelector('[data-reveal]')?.addEventListener('click', () => {
    state.run.revealed = true;
    renderActivity();
  });
  appRoot.querySelectorAll('[data-rate]').forEach((b) => (b.onclick = () => rateCard(e, b.dataset.rate)));
  appRoot.querySelector('[data-exercise-response]')?.addEventListener('input', (ev) => {
    state.run.response = ev.target.value;
    state.run.meaningful = Boolean(ev.target.value.trim());
  });
  appRoot.querySelector('[data-finish-exercise]')?.addEventListener('click', () => {
    const field = appRoot.querySelector('[data-exercise-response]');
    state.run.response = field?.value.trim() || state.run.response || '';
    state.run.meaningful = true;
    state.run.review = true;
    renderActivity();
  });
  appRoot
    .querySelectorAll('[data-exercise-result]')
    .forEach((b) => (b.onclick = () => finishExercise(e, b.dataset.exerciseResult === 'true')));
  appRoot.querySelector('[data-restart]')?.addEventListener('click', () => startRun(e));
}

function startRun(e) {
  state.run = {
    id: uid(),
    entryId: e.id,
    challengeId: e.challengeId,
    kind: e.type,
    startedAt: now(),
    meaningful: false,
    answers: [],
    ratings: [],
    index: 0,
    revealed: false,
  };
  renderActivity();
}

function normalizeAnswer(value, caseSensitive = false) {
  const s = String(value || '')
    .trim()
    .replace(/\s+/g, ' ');
  return caseSensitive ? s : s.toLocaleLowerCase();
}

function submitAnswer(e) {
  const run = state.run,
    q = e.questions[run.index];
  const value =
    q.kind === 'typed'
      ? appRoot.querySelector('[data-typed-answer]').value.trim()
      : appRoot.querySelector('[name="quiz-answer"]:checked')?.value || '';
  if (!value) {
    appRoot.querySelector('[data-answer-error]').textContent = 'Choose or enter an answer first.';
    return;
  }
  const expected = [q.answer, ...(q.accepted || [])];
  const cs = q.kind === 'typed' && q.caseSensitive;
  const correct = expected.some((x) => normalizeAnswer(x, cs) === normalizeAnswer(value, cs));
  run.answers.push({ questionIndex: run.index, answer: value, correct });
  run.meaningful = true;
  renderActivity();
}

async function continueQuiz(e) {
  const r = state.run;
  if (r.index + 1 < e.questions.length) {
    r.index++;
    renderActivity();
    return;
  }
  const correct = r.answers.filter((x) => x.correct).length,
    s = {
      id: r.id,
      entryId: e.id,
      challengeId: e.challengeId,
      kind: 'quiz',
      startedAt: r.startedAt,
      completedAt: now(),
      status: 'completed',
      durationSeconds: Math.floor((Date.now() - Date.parse(r.startedAt)) / 1000),
      total: e.questions.length,
      correct,
      mistakes: e.questions.length - correct,
      accuracy: Math.round((correct / e.questions.length) * 100),
      answers: r.answers,
    };
  await saveSession(s, true);
  r.session = s;
  r.review = true;
  renderActivity();
}

async function rateCard(e, rating) {
  const r = state.run;
  r.ratings[r.index] = rating;
  r.meaningful = true;
  if (r.index + 1 < e.cards.length) {
    r.index++;
    r.revealed = false;
    renderActivity();
    return;
  }
  const ratings = r.ratings.filter(Boolean),
    s = {
      id: r.id,
      entryId: e.id,
      challengeId: e.challengeId,
      kind: 'flashcards',
      startedAt: r.startedAt,
      completedAt: now(),
      status: 'completed',
      durationSeconds: Math.floor((Date.now() - Date.parse(r.startedAt)) / 1000),
      total: ratings.length,
      gotIt: ratings.filter((x) => x === 'gotIt').length,
      hard: ratings.filter((x) => x === 'hard').length,
      again: ratings.filter((x) => x === 'again').length,
      ratings,
    };
  await saveSession(s, true);
  r.session = s;
  r.review = true;
  renderActivity();
}

async function finishExercise(e, completed) {
  const r = state.run,
    s = {
      id: r.id,
      entryId: e.id,
      challengeId: e.challengeId,
      kind: 'exercise',
      startedAt: r.startedAt,
      completedAt: now(),
      status: 'completed',
      durationSeconds: Math.floor((Date.now() - Date.parse(r.startedAt)) / 1000),
      selfCompleted: completed,
      response: r.response || '',
    };
  await saveSession(s, completed);
  r.session = s;
  r.review = true;
  renderActivity();
}

async function saveSession(s, markComplete) {
  const current = entry(s.entryId);
  const updated =
    markComplete && current && !current.completed ? { ...current, completed: true, updatedAt: now() } : null;
  await save({ sessions: [s], ...(updated ? { entries: [updated] } : {}) });
  state.data.sessions.push(s);
  if (updated) {
    const index = state.data.entries.findIndex((x) => x.id === updated.id);
    state.data.entries[index] = updated;
  }
}

async function leaveRun() {
  const r = state.run;
  const pendingExerciseReview = r?.kind === 'exercise' && r.review && !r.session;
  if ((r?.review && !pendingExerciseReview) || !r?.meaningful) {
    state.run = null;
    if (state.timer) clearInterval(state.timer);
    return true;
  }
  const ok = await confirmAction({
    title: 'Leave this practice session?',
    message: 'Your work will be saved as an incomplete attempt.',
    confirmText: 'Save and leave',
    danger: false,
  });
  if (!ok) return false;
  const e = entry(r.entryId),
    s = {
      id: r.id,
      entryId: e.id,
      challengeId: e.challengeId,
      kind: r.kind,
      startedAt: r.startedAt,
      completedAt: now(),
      status: 'incomplete',
      durationSeconds: Math.floor((Date.now() - Date.parse(r.startedAt)) / 1000),
      total: r.kind === 'quiz' ? e.questions?.length : r.kind === 'flashcards' ? e.cards?.length : undefined,
      answers: r.answers,
      ratings: r.ratings,
      response: r.response || '',
    };
  await saveSession(s, false);
  state.run = null;
  if (state.timer) clearInterval(state.timer);
  return true;
}

async function navigateActivity(target) {
  if (!target) return;
  if (!(await flushExtension())) return;
  if (state.run?.meaningful && !(await leaveRun())) return;
  state.run = null;
  state.entryId = target.id;
  renderActivity();
}

async function downloadMaterial(e) {
  const a = state.data.assets.find((x) => x.id === e.assetId);
  if (!a) return;
  const url = URL.createObjectURL(a.blob),
    link = document.createElement('a');
  link.href = url;
  link.download = a.fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function loadMaterialPreview(e) {
  const a = state.data.assets.find((x) => x.id === e.assetId);
  if (!a) return;
  const pdf = appRoot.querySelector('[data-pdf]');
  if (pdf) {
    const url = URL.createObjectURL(a.blob);
    objectUrls.add(url);
    pdf.src = url;
  }
  const text = appRoot.querySelector('[data-text-preview]');
  if (text) text.textContent = await a.blob.text();
  const sheet = appRoot.querySelector('[data-sheet-preview]');
  if (sheet) {
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await a.blob.arrayBuffer(), { type: 'array' });
      const name = wb.SheetNames[0];
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' }).slice(0, 100);
      sheet.innerHTML = `<label class="field"><span>Sheet</span><select data-sheet-select>${wb.SheetNames.map((n) => `<option>${esc(n)}</option>`).join('')}</select></label><div class="import-preview-table" data-table>${tableHtml(rows)}</div>`;
      sheet.querySelector('[data-sheet-select]').onchange = (ev) =>
        (sheet.querySelector('[data-table]').innerHTML = tableHtml(
          XLSX.utils.sheet_to_json(wb.Sheets[ev.target.value], { header: 1, defval: '' }).slice(0, 100),
        ));
    } catch {
      sheet.textContent = 'This workbook could not be previewed.';
    }
  }
}

async function loadMaterialDocxPreview(e) {
  if (!e.fileName?.toLowerCase().endsWith('.docx')) return;
  const a = state.data.assets.find((x) => x.id === e.assetId),
    target = appRoot.querySelector('[data-docx-preview]');
  if (!a || !target) return;
  try {
    target.innerHTML = await renderDocxPreview(a.blob);
  } catch (error) {
    target.innerHTML = `<p class="error-note">${esc(error.message || 'This Word file could not be previewed.')}</p><p>Download the original file to view it with full formatting.</p>`;
  }
}

function tableHtml(rows) {
  return `<table>${rows.map((r, i) => `<tr>${r.map((c) => (i === 0 ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join('')}</tr>`).join('')}</table>`;
}

async function importEntries(type, pid) {
  if (specialised(type) && config.importEntries && (await config.importEntries(type, pid, api))) return;
  let importer;
  try {
    importer = await import('./importer.js');
  } catch (error) {
    reportError(error);
    return;
  }
  if (!active) return;
  const { downloadTemplate, readWorkbook, renderImportPreview } = importer;
  const body = openDialog({
    title: `Import ${meta(type).plural}`,
    wide: true,
    body: `<p class="dialog-copy">Download and fill the template, then choose your workbook. Parent paths identify the Item that receives each entry.</p><div class="import-actions"><button class="button button-secondary" data-template>Download ${meta(type).label} template</button><label class="button button-secondary file-button">Choose Excel workbook<input type="file" accept=".xlsx,.xls" data-workbook></label>${type === 'material' ? '<label class="button button-quiet file-button">Select linked files (optional)<input type="file" multiple data-files accept=".txt,.pdf,.docx,.xlsx,.xls"></label>' : ''}</div><div class="parent-path-help"><strong>Parent Path</strong><p>Use Item titles separated by <code>&gt;</code>, for example <code>Parts of Speech &gt; Noun</code>. Leave it blank for the current container.</p></div><div class="import-preview" data-import-preview><p class="small-muted">Choose a workbook to preview its rows before importing.</p></div><div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Close</button><button type="button" class="button button-primary" data-commit disabled>Import records</button></div>`,
  });
  let accepted = [],
    attachmentFiles = [];
  body.querySelector('[data-template]').onclick = () => specialised(type) ? downloadTemplate(type, config.importHeaders?.[type], config.importPrefix) : downloadTemplate(type);
  body.querySelector('[data-cancel]').onclick = closeDialog;
  if (body.querySelector('[data-files]'))
    body.querySelector('[data-files]').onchange = (e) => {
      attachmentFiles = [...e.target.files];
    };
  body.querySelector('[data-workbook]').onchange = async (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    const previewRoot = body.querySelector('[data-import-preview]');
    previewRoot.innerHTML = '<p>Reading and validating workbook…</p>';
    try {
      const rows = await readWorkbook(file);
      accepted = prepareImport(type, rows, pid, attachmentFiles);
      previewRoot.innerHTML = `<div class="import-result"><div class="import-result-summary"><strong>${accepted.length} ${meta(type).label} record${accepted.length === 1 ? '' : 's'} ready</strong><span>${esc(file.name)}</span></div>${
        accepted.length
          ? renderImportPreview(
              accepted.map((x) => ({
                title: x.title || x.groupTitle,
                parentPath: x.parentPath,
                detail: x.detail,
              })),
              type,
            )
          : '<p class="error-note">No valid records were found. Check the template headers and required fields.</p>'
      }<button type="button" class="button button-secondary" data-repreview>Refresh preview</button></div>`;
      body.querySelector('[data-commit]').disabled = !accepted.length;
      body.querySelector('[data-repreview]').onclick = () => {
        try {
          accepted = prepareImport(type, rows, pid, attachmentFiles);
          body.querySelector('[data-commit]').disabled = !accepted.length;
          showToast(`${accepted.length} records validated.`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
    } catch (err) {
      previewRoot.innerHTML = `<p class="error-note">${esc(err.message || 'Workbook could not be read.')}</p>`;
      accepted = [];
      body.querySelector('[data-commit]').disabled = true;
    }
  };
  body.querySelector('[data-commit]').onclick = async () => {
    const button = body.querySelector('[data-commit]');
    if (!accepted.length || button.disabled) return;
    button.disabled = true;
    try {
      const t = now();
      const siblingsByParent = new Map(),
        records = [],
        assets = [];
      for (const row of accepted) {
        const parentId = row.parentId ?? pid ?? null;
        const file = row.file;
        const current = siblingsByParent.has(parentId)
          ? siblingsByParent.get(parentId)
          : children(state.challengeId, parentId);
        const order = nextOrder(current);
        const orig = nextOrder(current, 'originalOrder');
        const item = {
          ...row,
          id: row.id || uid(),
          systemId,
          challengeId: state.challengeId,
          parentId,
          type,
          completed: false,
          sortOrder: order,
          originalOrder: orig,
          createdAt: t,
          updatedAt: t,
          version: 1,
        };
        delete item.parentPath;
        delete item.groupTitle;
        delete item.detail;
        delete item.file;
        delete item.imageFileNames;
        if (file) {
          const asset = {
            id: uid(),
            entryId: item.id,
            challengeId: state.challengeId,
            fileName: file.name,
            mimeType: file.type || mimeFrom(file.name),
            size: file.size,
            blob: file,
            createdAt: t,
          };
          item.assetId = asset.id;
          item.fileName = file.name;
          item.mimeType = asset.mimeType;
          item.fileSize = file.size;
          assets.push(asset);
        }
        records.push(item);
        siblingsByParent.set(parentId, [...current, item]);
      }
      const importLog = {
        id: uid(),
        challengeId: state.challengeId,
        type,
        fileName: body.querySelector('[data-workbook]').files[0]?.name || '',
        count: records.length,
        createdAt: t,
      };
      await putMany({ entries: records, assets, imports: [importLog] });
      state.data.entries.push(...records);
      state.data.assets.push(...assets);
      state.data.imports.push(importLog);
      closeDialog();
      renderList();
      showToast(`${records.length} records imported.`);
    } catch (err) {
      button.disabled = false;
      showToast(err.message || 'Import could not be saved.', 'error');
    }
  };
}

function prepareImport(type, rows, currentParent, attachments = []) {
  const nonblank = rows
    .map((r, i) => ({ ...r, __sourceIndex: i }))
    .filter((r) => Object.values(r).some((v) => String(v).trim()))
    .sort((a, b) => {
      const av = String(a.Order || '').trim(),
        bv = String(b.Order || '').trim();
      if (!av && !bv) return a.__sourceIndex - b.__sourceIndex;
      if (!av) return 1;
      if (!bv) return -1;
      const delta = Number(av) - Number(bv);
      return Number.isFinite(delta) && delta ? delta : a.__sourceIndex - b.__sourceIndex;
    });
  if (!nonblank.length) return [];
  const normalizePath = (p) =>
    String(p || '')
      .split(/\s*>\s*/)
      .map((x) => x.trim())
      .filter(Boolean)
      .filter((x, i) => !(i === 0 && x === challenge().title));
  const resolve = (p) => {
    let parentId = null;
    for (const part of normalizePath(p)) {
      const match = children(state.challengeId, parentId).find(
        (x) => x.type === 'item' && x.title.toLocaleLowerCase() === part.toLocaleLowerCase(),
      );
      if (!match) return null;
      parentId = match.id;
    }
    return parentId;
  };
  if (type === 'item') {
    const pending = nonblank
      .map((r, i) => ({
        title: r.Title || r.title,
        description: r.Description || r.description || '',
        parentPath: r['Parent Path'] || r.parentPath || '',
        order: i,
      }))
      .filter((x) => x.title);
    const created = [],
      byFullPath = new Map();
    const pathOf = (id) => itemPath(id).join(' > ');
    for (const e of state.data.entries.filter(
      (x) => x.challengeId === state.challengeId && x.type === 'item' && !x.deletedAt,
    ))
      byFullPath.set(pathOf(e.id).toLowerCase(), e.id);
    let progress = true;
    while (pending.length && progress) {
      progress = false;
      for (let i = pending.length - 1; i >= 0; i--) {
        const row = pending[i],
          parts = normalizePath(row.parentPath);
        const key = parts.join(' > ').toLowerCase();
        const parentId = key ? (byFullPath.get(key) ?? resolve(row.parentPath)) : currentParent || null;
        if (key && !parentId) continue;
        const parentPath = key ? parts : itemPath(currentParent);
        const full = [...parentPath, row.title].join(' > ');
        const x = {
          id: uid(),
          title: row.title,
          description: row.description,
          parentId,
          type: 'item',
          parentPath: row.parentPath,
          order: row.order,
          detail: 'Item container',
        };
        created.push(x);
        byFullPath.set(full.toLowerCase(), x.id);
        pending.splice(i, 1);
        progress = true;
      }
    }
    if (pending.length)
      throw new Error(`Could not resolve Parent Path for: ${pending.map((x) => x.title).join(', ')}.`);
    return created.sort((a, b) => a.order - b.order).map(({ order, ...x }) => x);
  }
  const mapParent = (r) => {
    const path = r['Parent Path'] || r.parentPath || '';
    const resolved = path ? resolve(path) : currentParent || null;
    if (path && !resolved) throw new Error(`Parent Path “${path}” did not match an existing Item.`);
    return resolved;
  };
  if (type === 'quiz' || type === 'flashcards') {
    const groups = new Map();
    for (const r of nonblank) {
      const name = r[type === 'quiz' ? 'Quiz Title' : 'Deck Title'] || r.Title || '';
      if (!name) continue;
      const p = r['Parent Path'] || '';
      const key = `${p.toLowerCase()}::${name.toLowerCase()}`;
      if (!groups.has(key)) groups.set(key, { title: name, parentPath: p, parentId: mapParent(r), rows: [] });
      groups.get(key).rows.push(r);
    }
    return [...groups.values()].map((g) => {
      if (type === 'quiz') {
        const orderedRows = [...g.rows].sort((a, b) => {
          const av = String(a['Question Order'] || '').trim(),
            bv = String(b['Question Order'] || '').trim();
          if (!av && !bv) return a.__sourceIndex - b.__sourceIndex;
          if (!av) return 1;
          if (!bv) return -1;
          const delta = Number(av) - Number(bv);
          return Number.isFinite(delta) && delta ? delta : a.__sourceIndex - b.__sourceIndex;
        });
        const questions = orderedRows.map((r) => {
          const kind = String(r['Question Type'] || 'mcq').toLowerCase();
          const mapped = kind.includes('true')
            ? 'truefalse'
            : kind.includes('typed') || kind.includes('short')
              ? 'typed'
              : 'mcq';
          const options = ['Option A', 'Option B', 'Option C', 'Option D', 'Option E', 'Option F']
            .map((k) => r[k])
            .filter(Boolean);
          return {
            kind: mapped,
            prompt: r.Prompt || '',
            options,
            answer: String(r['Correct Answer'] || ''),
            caseSensitive: String(r['Case Sensitive'] || '').toLowerCase() === 'true',
            accepted: String(r['Accepted Answers'] || '')
              .split(',')
              .map((x) => x.trim())
              .filter(Boolean),
            explanation: r.Explanation || '',
          };
        });
        if (questions.some((q) => !q.prompt || !q.answer))
          throw new Error(`Quiz “${g.title}” has a question missing a prompt or answer.`);
        for (const q of questions) {
          if (q.kind === 'mcq' && (q.options.length < 2 || !q.options.includes(q.answer)))
            throw new Error(
              `Quiz “${g.title}” has an MCQ answer that must exactly match one of at least two options.`,
            );
          if (q.kind === 'truefalse' && !['true', 'false'].includes(q.answer.toLowerCase()))
            throw new Error(`Quiz “${g.title}” has a True / False answer that must be True or False.`);
        }
        return {
          type,
          title: g.title,
          parentId: g.parentId,
          parentPath: g.parentPath,
          questions,
          detail: `${questions.length} questions`,
        };
      }
      const orderedRows = [...g.rows].sort((a, b) => {
        const av = String(a['Card Order'] || '').trim(),
          bv = String(b['Card Order'] || '').trim();
        if (!av && !bv) return a.__sourceIndex - b.__sourceIndex;
        if (!av) return 1;
        if (!bv) return -1;
        const delta = Number(av) - Number(bv);
        return Number.isFinite(delta) && delta ? delta : a.__sourceIndex - b.__sourceIndex;
      });
      const cards = orderedRows.map((r) => ({
        prompt: r.Prompt || '',
        answer: r.Answer || '',
        explanation: r.Explanation || '',
      }));
      if (cards.some((c) => !c.prompt || !c.answer))
        throw new Error(`Flashcard deck “${g.title}” has a missing prompt or answer.`);
      return {
        type,
        title: g.title,
        parentId: g.parentId,
        parentPath: g.parentPath,
        cards,
        detail: `${cards.length} cards`,
      };
    });
  }
  return nonblank.map((r, i) => {
    const title = r.Title || r['Reference Title'] || r['Material Title'] || '';
    if (!title) throw new Error(`Row ${i + 2} is missing a title.`);
    const parentPath = r['Parent Path'] || '';
    const parentId = mapParent(r);
    const common = { type, title, parentId, parentPath, detail: '' };
    if (specialised(type) && config.importRow && config.importHeaders?.[type]) {
      return { ...common, ...config.importRow(type, r) };
    }
    if (type === 'lesson' || type === 'note') {
      const content = String(r.Content || '')
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => `<p>${esc(line)}</p>`)
        .join('');
      if (!content) throw new Error(`${type} “${title}” has no content.`);
      return { ...common, content, detail: textContent(content).slice(0, 80) };
    }
    if (type === 'exercise')
      return {
        ...common,
        instructions: r.Instructions || '',
        referenceAnswer: r['Reference Answer'] || '',
        criteria: String(r['Self-check Criteria'] || '')
          .split(/\r?\n/)
          .filter(Boolean),
        responseEnabled: true,
        detail: 'Exercise',
      };
    if (type === 'material') {
      const fileName = r['File Name'] || '';
      const matches = attachments.filter((f) => f.name === fileName);
      if (matches.length > 1)
        throw new Error('Several selected files share this exact name; rename duplicates and try again.');
      const file = matches[0];
      if (!file) throw new Error(`Select the file named “${fileName}” to import Reference “${title}”.`);
      if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} exceeds the 25 MB limit.`);
      return { ...common, description: r.Description || '', source: r.Source || '', file, detail: file.name };
    }
    return { ...common, detail: `Row ${i + 2}` };
  });
}

function reportError(error) {
  showToast(error?.message || `Could not save ${config.name || 'General learning'} data.`, 'error');
}

function currentTreeId() {
  if (state.view === 'activity' && state.entryId) return state.entryId;
  return state.parentId || 'root';
}

function renderPage(html) {
  setAppContent(html);
  watchLocationPath();
  refreshExplorer();
}

// Save or confirm unfinished work before another entry replaces the page.
async function leaveCurrent() {
  if (!(await flushExtension())) return false;
  if (extensionLeave && (await extensionLeave()) === false) return false;
  if (state.run?.meaningful && !(await leaveRun())) return false;
  state.run = null;
  return true;
}

async function goTree(id) {
  if (!(await leaveCurrent())) return false;
  if (id === 'root') {
    state.parentId = null;
    state.entryId = null;
    state.view = 'list';
    state.listSort = (await getSetting(`sort:${state.challengeId}:root`)) || 'manual';
    await renderList();
    return true;
  }
  await openEntry(id);
  return true;
}

// Actions chosen in the explorer. Anything that changes entries happens from the list.
async function explorerAction(action, id) {
  const e = entry(id);
  if (!e) return;
  if (action === 'complete' && state.view === 'activity' && state.entryId === id) {
    appRoot.querySelector('[data-toggle], [data-complete]')?.click();
    return;
  }
  if (action === 'export') { await exportOne(id); return; }
  if (state.view === 'activity' && !(await goTree(e.parentId || 'root'))) return;
  if (action === 'edit') await editEntry(id);
  else if (action === 'complete') await toggleCompletion(entry(id), 'entries');
  else if (action === 'move') await moveTo([id]);
  else if (action === 'copy') await copyTo([id]);
  else if (action === 'duplicate') await duplicate([id]);
  else if (action === 'delete') await deleteEntry(id);
}

// What a linked explorer shares with this page.
const listSelection = () => (active && state.view === 'list' && currentSelection()?.key === levelKey() ? currentSelection() : null);
async function renderQuietly() {
  quietRender = true;
  try { await renderList(); } finally { quietRender = false; }
}
const explorerLink = {
  level: () => state.parentId || null,
  expanded: () => state.expanded,
  canSelect: () => active && state.view === 'list',
  selected: () => listSelection()?.ids || [],
  lead: () => listSelection()?.cursor || null,
  expand(ids, open, redraw = true) {
    for (const id of ids) { if (open) state.expanded.add(id); else state.expanded.delete(id); }
    if (redraw && active && state.view === 'list') renderQuietly();
  },
  async select(id, up) {
    if (!explorerLink.canSelect()) return;
    const e = id ? entry(id) : null;
    if (id && !e) return;
    const inside = [];
    for (let p = e && entry(e.parentId); p; p = entry(p.parentId)) inside.push(p.id);
    const shown = e && (!state.parentId || inside.includes(state.parentId));
    const needed = shown ? inside.slice(0, state.parentId ? inside.indexOf(state.parentId) : inside.length) : [];
    if (e ? !shown || needed.some((p) => !state.expanded.has(p)) : state.parentId) {
      if (!(await flushExtension())) return;
      for (const p of needed) state.expanded.add(p);
      if (!shown) {
        state.parentId = e?.parentId || null;
        state.listSort = (await getSetting(`sort:${state.challengeId}:${state.parentId || 'root'}`)) || 'manual';
      }
      await renderQuietly();
    }
    const selection = listSelection();
    if (!selection) return;
    if (!e) { selection.clear(); return; }
    selection.select(e.id);
    selection.show(e.id, up);
  },
};

function onSidePanel() {
  if (active && state.view === 'list') showPreview(state.previewId);
}

function releaseObjectUrls() {
  for (const url of objectUrls) URL.revokeObjectURL(url);
  objectUrls.clear();
}

function onFileChange(event) {
  if (!active || !event.target.matches?.('[data-files]')) return;
  const files = [...event.target.files];
  const invalid = files.find(
    (file) => !/\.(txt|pdf|docx|xlsx|xls)$/i.test(file.name) || file.size > 25 * 1024 * 1024,
  );
  if (invalid) {
    showToast(`${invalid.name} is not a supported Reference file or exceeds 25 MB.`, 'error');
    event.target.value = '';
    return;
  }
  const workbook = event.target.closest('.dialog-content')?.querySelector('[data-workbook]');
  if (workbook?.files.length) workbook.dispatchEvent(new Event('change'));
}

function onFlashPrevious(event) {
  if (active && event.target.closest('[data-flash-prev]') && state.run) {
    state.run.index = Math.max(0, state.run.index - 1);
    state.run.revealed = false;
    renderActivity();
  }
}

// The Learnium header returns home directly. Save an unfinished practice attempt
// when the user leaves through that header, after asking for confirmation.
function onHeaderHome(event) {
  if (!active || !event.target.closest?.('#home-button') || !state.run?.meaningful) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  goHome();
}

async function open(nextContext) {
  close();
  context = nextContext;
  storage = createStorage(nextContext, moduleId);
  active = true;
  const currentGeneration = ++generation;
  Object.assign(state, {
    view: 'list',
    challengeId: nextContext.challenge.id,
    parentId: null,
    entryId: null,
    dashboardExpanded: false,
    listSort: 'manual',
    nestedSorts: {},
    expanded: new Set(),
    previewId: null,
    run: null,
    timer: null,
  });
  forgetSelections('syllabus:');
  renderedKey = null;
  inlinePreview = null;
  document.addEventListener('learnium-side-panel', onSidePanel);
  document.addEventListener('change', onFileChange);
  appRoot.addEventListener('click', onFlashPrevious);
  document.addEventListener('click', onHeaderHome, true);
  setAppContent(
    '<section class="contents-page general-learning"><div class="loading-state" role="status">Loading…</div></section>',
  );
  if (config.initialize) {
    await config.initialize(api);
    if (!active || currentGeneration !== generation) return;
  }
  const loaded = await storage.load();
  const sort = (await getSetting(`sort:${state.challengeId}:root`)) || 'manual';
  if (!active || currentGeneration !== generation) return;
  state.data = loaded;
  state.data.challenges = [nextContext.challenge];
  state.listSort = sort;
  detachExplorer = attachExplorerWorkspace({ currentId: currentTreeId, open: goTree, leave: leaveCurrent, act: explorerAction, drop: dropInto, paste, link: explorerLink });
  detachKeys = setPageKeys(listKeys);
  document.addEventListener('learnium-clipboard', showClipboard);
  appRoot.addEventListener('contextmenu', onListMenu);
  detachBack = setBackHandler(() => appRoot.querySelector('[data-back]')?.click());
  if (entry(nextContext.startEntryId)) await openEntry(nextContext.startEntryId);
  else await renderList();
}

async function renderCurrent() {
  if (!active) return;
  const currentGeneration = generation;
  try {
    if (!(await flushExtension())) return;
    const loaded = await storage.load();
    if (!active || currentGeneration !== generation) return;
    state.data = loaded;
    state.data.challenges = [context.challenge];
    // The open place may have moved to another challenge.
    if (state.parentId && !entry(state.parentId)) {
      state.parentId = null;
      state.listSort = (await getSetting(`sort:${state.challengeId}:root`)) || 'manual';
    }
    await render();
  } catch (error) {
    reportError(error);
  }
}

function close() {
  if (active && config.close) config.close(api);
  cleanupExtension();
  // Core may close the module during a backup restore. Clean up only this module.
  const wasActive = active;
  active = false;
  detachExplorer?.();
  detachExplorer = null;
  detachBack?.();
  detachBack = null;
  detachKeys?.();
  detachKeys = null;
  document.removeEventListener('learnium-clipboard', showClipboard);
  appRoot.removeEventListener('contextmenu', onListMenu);
  document.removeEventListener('learnium-side-panel', onSidePanel);
  generation += 1;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  state.run = null;
  releaseObjectUrls();
  document.removeEventListener('change', onFileChange);
  appRoot.removeEventListener('click', onFlashPrevious);
  document.removeEventListener('click', onHeaderHome, true);
  if (wasActive) {
    appRoot.querySelectorAll('.floating-menu').forEach((menu) => menu.remove());
    if (document.querySelector('#modal-root .general-learning')) closeDialog();
  }
}

  return { open, renderCurrent, close, flush: flushExtension };
}
