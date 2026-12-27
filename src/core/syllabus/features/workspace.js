import { COMMON_ACTIVITY_IDS } from '../common-tools.js';
import {
  TYPES as COMMON_TYPES,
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
import { bindCommonActivity, commonActivityPreview, commonActivityView, commonImportRow } from './common-activities.js';
import { bindImageViewer, collectAssetIds, extractEmbeddedImages, resolveRichImages } from './images.js';
import { typeMenuMarkup } from '../common-tools.js';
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

export function createSyllabus(config = {}) {
  const moduleId = config.moduleId || 'general-learning';
  const systemId = config.systemId || 'general';
  const TYPES = [...COMMON_TYPES, ...(config.types || [])];
  const dashboard = config.dashboard || defaultDashboard;
let context = null;
let storage = null;
let active = false;
let generation = 0;
const objectUrls = new Set();
let extensionCleanup = null;

function cleanupExtension() {
  const cleanup = extensionCleanup;
  extensionCleanup = null;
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
  deleteEntry: (id) => deleteEntry(id),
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
  section: 'syllabus',
  nestedSorts: {},
  expanded: new Set(),
  data: { challenges: [], entries: [], sessions: [], assets: [], settings: [], imports: [] },
  run: null,
  runIndex: 0,
  revealed: false,
};

const challenge = () => state.data.challenges.find((x) => x.id === state.challengeId && !x.deletedAt);
const entry = (id) => state.data.entries.find((x) => x.id === id && !x.deletedAt);
const meta = (type) => TYPES.find((x) => x.id === type) || { id: type, label: type, plural: type, icon: '•' };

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

function itemPath(id) {
  const parts = [];
  let e = entry(id);
  while (e) {
    parts.unshift(e.title);
    e = entry(e.parentId);
  }
  return parts;
}

function preview(e) {
  const custom = config.preview?.(e);
  if (custom) return custom;
  if (['lesson', 'note'].includes(e.type)) return textContent(e.content || '').slice(0, 110);
  if (e.type === 'quiz') return `${e.questions?.length || 0} questions · train and review`;
  if (e.type === 'flashcards') return `${e.cards?.length || 0} cards · recall practice`;
  if (e.type === 'exercise') return (e.instructions || 'Open-ended practice').slice(0, 100);
  if (e.type === 'material') return `${e.fileName || 'Attached reference'} · ${e.mimeType || 'File'}`;
  return commonActivityPreview(e);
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
  const crumbs = `<button type="button" class="crumb" data-home>Challenges</button><span>›</span><button class="crumb" data-root>${esc(c.title)}</button>${itemPath(
    state.parentId,
  )
    .map((n, i) => `<span>›</span><button class="crumb" data-path-index="${i}">${esc(n)}</button>`)
    .join('')}`;
  const section = parent ? 'syllabus' : state.section || 'syllabus';
  const sectionTabs = parent
    ? ''
    : `<div class="challenge-tabs challenge-section-tabs" role="tablist" aria-label="Challenge sections">${[
        ['syllabus', 'Syllabus'],
        ['practice', 'Practice'],
        ['progress', 'Progress'],
      ]
        .map(
          ([id, label]) =>
            `<button type="button" class="challenge-tab ${section === id ? 'is-active' : ''}" data-challenge-section="${id}" role="tab" aria-selected="${section === id}">${label}</button>`,
        )
        .join('')}</div>`;
  const practiceRows = all.filter((entry) => {
    const type = TYPES.find((item) => item.id === entry.type);
    return COMMON_ACTIVITY_IDS.includes(entry.type) || Boolean(type?.specialised);
  });
  const syllabusBody = `${config.listExtra ? config.listExtra(api, parent) : ''}<div class="contents-toolbar"><div><strong>${rows.length} direct entries</strong><span class="small-muted"> · ${parent ? childLabel(rows) : `${childLabel(rows)} in this challenge`}</span></div>${parent || !config.showLegacyImport ? '' : '<button type="button" class="button button-quiet button-small" data-legacy-import>Import from General Learning Notebook</button>'}<label class="sort-control"><span>Sort</span><select id="list-sort"><option value="manual">Manual order</option><option value="original">Original order</option><option value="title-asc">Title A–Z</option><option value="title-desc">Title Z–A</option><option value="modified-newest">Recently modified</option><option value="modified-oldest">Oldest modified</option></select></label></div>${rows.length ? renderLevel(c.id, state.parentId, state.listSort) : `<div class="empty-state compact-empty"><div class="empty-icon">＋</div><h2>Add the first entry</h2><p>${esc(config.emptyText || 'This container can hold Items, Lessons, Notes, Quizzes, Flashcards, Exercises, References, and other Common Tools.')}</p><div class="empty-add-anchor"><button class="button button-primary" data-empty-add>Choose what to add</button></div></div>`}`;
  const practiceBody = practiceRows.length
    ? `<div class="practice-list">${practiceRows
        .map(
          (entry) =>
            `<button type="button" class="practice-row" data-open-practice="${entry.id}"><span class="type-icon type-${entry.type}">${meta(entry.type).icon}</span><span><strong>${esc(entry.title)}</strong><small>${esc(meta(entry.type).label)}${entry.completed ? ' · Complete' : ''}</small></span></button>`,
        )
        .join('')}</div>`
    : '<div class="empty-state compact-empty"><h2>No practice activities yet</h2><p>Add quizzes, flashcards, exercises, or specialised practice Materials to this challenge.</p></div>';
  const sectionBody =
    section === 'practice' ? practiceBody : section === 'progress' ? `${dashboard(all, 'This challenge at a glance', sessions)}${config.listExtra ? config.listExtra(api, parent) : ''}` : syllabusBody;
  setAppContent(
    `<section class="contents-page general-learning"><div class="contents-navigation"><button class="back-link back-link-strong" data-back>← ${parent ? 'Back' : 'All challenges'}</button><div class="breadcrumbs">${crumbs}</div></div><div class="page-heading-row challenge-heading"><div><div class="eyebrow">${parent ? 'Syllabus Item' : esc(config.challengeLabel || 'General Challenge')}</div><h1>${esc(title)}</h1><p class="page-lede">${esc(parent ? parent.description || '' : c.description || c.objective || '')}</p></div><div class="heading-actions">${parent ? '' : `<button class="button button-secondary" data-challenge-settings>⚙ Challenge settings</button>`}<button class="button ${parent?.completed || (!parent && c.completed) ? 'button-complete' : 'button-quiet'}" data-complete-current>${parent?.completed || (!parent && c.completed) ? '✓ Completed' : 'Mark complete'}</button><div class="action-group"><button type="button" class="button button-primary" data-add>＋ Add</button><button type="button" class="button button-secondary" data-import>⇧ Import</button></div></div></div>${sectionTabs}${sectionBody}</section>`,
  );
  const select = appRoot.querySelector('#list-sort');
  if (select) {
    select.value = state.listSort;
    select.onchange = async () => {
      state.listSort = select.value;
      await put('settings', { key: `sort:${c.id}:${state.parentId || 'root'}`, value: state.listSort });
      renderList();
    };
  }
  appRoot.querySelectorAll('[data-challenge-section]').forEach((button) => {
    button.onclick = async () => {
      state.section = button.dataset.challengeSection;
      await put('settings', { key: `challenge-section:${c.id}`, value: state.section });
      renderList();
    };
  });
  appRoot.querySelectorAll('[data-open-practice]').forEach((button) => {
    button.onclick = () => openEntry(button.dataset.openPractice);
  });
  appRoot.querySelector('[data-home]').onclick = goHome;
  appRoot.querySelector('[data-root]').onclick = async () => {
    state.parentId = null;
    state.listSort = (await getSetting(`sort:${c.id}:root`)) || 'manual';
    renderList();
  };
  appRoot.querySelector('[data-back]').onclick = async () => {
    if (parent) {
      state.parentId = parent.parentId || null;
      state.listSort = (await getSetting(`sort:${c.id}:${state.parentId || 'root'}`)) || 'manual';
      renderList();
    } else goHome();
  };
  appRoot.querySelectorAll('[data-path-index]').forEach(
    (b) =>
      (b.onclick = async () => {
        const chain = [];
        let cur = entry(state.parentId);
        while (cur) {
          chain.unshift(cur);
          cur = entry(cur.parentId);
        }
        state.parentId = chain[Number(b.dataset.pathIndex)]?.id || null;
        state.listSort = (await getSetting(`sort:${c.id}:${state.parentId || 'root'}`)) || 'manual';
        renderList();
      }),
  );
  appRoot
    .querySelector('[data-add]')
    ?.addEventListener('click', (e) => showTypeMenu('add', e.currentTarget, state.parentId));
  appRoot
    .querySelector('[data-empty-add]')
    ?.addEventListener('click', (e) => showTypeMenu('add', e.currentTarget, state.parentId));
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
  bindEntryActions(c);
  if (config.bindList) {
    const cleanup = config.bindList(appRoot.querySelector('.contents-page'), api, parent);
    if (typeof cleanup === 'function') extensionCleanup = cleanup;
  }
}


function renderLevel(cid, pid, mode = 'manual', depth = 0) {
  return `<div class="entry-list" data-level data-parent="${esc(pid || '')}" data-sort="${mode}">${sortRows(
    children(cid, pid),
    mode,
  )
    .map((e, i) => entryTile(e, cid, i, depth))
    .join('')}</div>`;
}

function entryTile(e, cid, i, depth) {
  const kids = e.type === 'item' ? children(cid, e.id) : [];
  const expanded = e.type === 'item' && state.expanded.has(e.id);
  const previewText = preview(e);
  const status = e.type === 'item' ? childLabel(kids) : e.completed ? 'Complete' : 'Incomplete';
  const mode = state.nestedSorts[e.id] || 'manual';
  const currentSort = depth === 0 ? state.listSort : state.nestedSorts[e.parentId] || 'manual';
  const branch = expanded
    ? `<div class="entry-children"><div class="entry-level-toolbar"><strong>${esc(e.title)} · ${kids.length} entries</strong><div class="action-group"><button class="button button-primary button-small" data-add-parent="${e.id}">＋ Add</button><button class="button button-secondary button-small" data-import-parent="${e.id}">⇧ Import</button></div><label class="sort-control"><span>Sort</span><select data-nested-sort="${e.id}">${sortOptions(mode)}</select></label></div>${kids.length ? renderLevel(cid, e.id, mode, depth + 1) : '<p class="entry-level-empty">No entries yet. Add or import content here.</p>'}</div>`
    : '';
  return `<div class="entry-tree-node" data-depth="${depth}" style="--tree-depth:${depth}"><article class="entry-tile is-compact" draggable="${currentSort === 'manual'}" data-tile="${e.id}"><div class="entry-main">${e.type === 'item' ? `<button class="item-expand-button ${expanded ? 'is-expanded' : ''}" data-expand="${esc(e.id)}" aria-label="${expanded ? 'Collapse' : 'Expand'} ${esc(e.title)}" aria-expanded="${expanded}">›</button>` : '<span class="entry-tree-spacer"></span>'}<span class="type-icon type-${e.type}">${meta(e.type).icon}</span><button class="entry-open-button" data-open="${e.id}" ${e.type === 'item' ? `data-folder="${e.id}"` : ''}><span class="entry-copy"><span class="entry-title-row"><strong>${esc(e.title)}</strong><span class="type-label">${meta(e.type).label}</span></span>${previewText ? `<span class="entry-preview">${esc(previewText)}</span>` : ''}</span><span class="entry-status ${e.completed ? 'is-complete' : ''}">${e.completed ? '✓ ' : ''}${esc(status)}</span></button></div><div class="entry-actions">${e.type === 'item' ? `<button class="icon-button" data-enter="${e.id}" title="Open Item" aria-label="Open ${esc(e.title)}">↗</button>` : ''}<button class="icon-button" data-edit="${e.id}" title="Edit" aria-label="Edit ${esc(e.title)}">✎</button><button class="icon-button ${e.completed ? 'is-complete' : ''}" data-mark="${e.id}" title="Toggle completion" aria-label="Toggle completion for ${esc(e.title)}">✓</button><button class="icon-button danger-icon" data-delete="${e.id}" title="Delete" aria-label="Delete ${esc(e.title)}">⌫</button></div></article>${branch}</div>`;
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

function bindEntryActions(c) {
  appRoot.querySelectorAll('[data-expand]').forEach(
    (b) =>
      (b.onclick = async () => {
        const id = b.dataset.expand;
        if (state.expanded.has(id)) state.expanded.delete(id);
        else {
          state.expanded.add(id);
          if (state.nestedSorts[id] === undefined)
            state.nestedSorts[id] = (await getSetting(`sort:${c.id}:${id}`)) || 'manual';
        }
        renderList();
      }),
  );
  appRoot.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => {
    if (b.dataset.folder) {
      const id = b.dataset.folder;
      if (state.expanded.has(id)) state.expanded.delete(id);
      else state.expanded.add(id);
      renderList();
      return;
    }
    openEntry(b.dataset.open);
  }));
  appRoot.querySelectorAll('[data-enter]').forEach((b) => (b.onclick = () => openEntry(b.dataset.enter)));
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

function bindManualDrag() {
  appRoot.querySelectorAll('[data-level]').forEach((list) => {
    if (list.dataset.sort !== 'manual') return;
    const parentId = list.dataset.parent || null,
      rows = sortRows(children(state.challengeId, parentId), 'manual');
    let draggedId = null;
    const onDragOver = (event) => {
      if (draggedId) autoScrollDuringDrag(event);
    };
    const stop = () => window.removeEventListener('dragover', onDragOver);
    list.querySelectorAll(':scope > .entry-tree-node > [data-tile]').forEach((tile) => {
      tile.addEventListener('dragstart', (event) => {
        draggedId = tile.dataset.tile;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', draggedId);
        window.addEventListener('dragover', onDragOver);
      });
      tile.addEventListener('dragend', () => {
        draggedId = null;
        stop();
      });
      tile.addEventListener('dragover', (event) => {
        if (!draggedId) return;
        event.preventDefault();
        tile.classList.add('drop-target');
      });
      tile.addEventListener('dragleave', () => tile.classList.remove('drop-target'));
      tile.addEventListener('drop', async (event) => {
        event.preventDefault();
        tile.classList.remove('drop-target');
        const source = draggedId || event.dataTransfer.getData('text/plain'),
          target = tile.dataset.tile;
        if (!source || source === target) return;
        const ordered = [...rows],
          from = ordered.findIndex((x) => x.id === source),
          to = ordered.findIndex((x) => x.id === target);
        if (from < 0 || to < 0) return;
        const [moving] = ordered.splice(from, 1);
        ordered.splice(to, 0, moving);
        const updated = ordered.map((x, i) => ({ ...x, sortOrder: i, updatedAt: now() }));
        await putMany({ entries: updated });
        state.data.entries = state.data.entries.map((x) => updated.find((y) => y.id === x.id) || x);
        stop();
          renderList();
      });
    });
  });
}

function showTypeMenu(action, anchor, pid) {
  document.querySelectorAll('.floating-menu').forEach((x) => x.remove());
  const menu = document.createElement('div');
  menu.className = `floating-menu type-menu type-menu-${action}`;
  menu.innerHTML = typeMenuMarkup(TYPES, action, { materialsLabel: config.specialisedLabel || 'Materials' });
  if (action === 'import') {
    menu.insertAdjacentHTML(
      'beforeend',
      '<button type="button" class="type-menu-package" data-import-challenge>Import Challenge</button>',
    );
  }
  document.body.append(menu);
  menu.style.position = 'fixed';
  const anchorBox = anchor.getBoundingClientRect();
  const width = Math.min(420, window.innerWidth - 24);
  menu.style.width = `${width}px`;
  menu.style.left = `${Math.max(12, Math.min(anchorBox.right - width, window.innerWidth - width - 12))}px`;
  menu.style.right = 'auto';
  const top = anchorBox.bottom + 6;
  menu.style.top = `${Math.min(top, window.innerHeight - 24)}px`;
  if (menu.getBoundingClientRect().bottom > window.innerHeight - 12) {
    menu.style.top = `${Math.max(12, anchorBox.top - menu.offsetHeight - 6)}px`;
  }
  menu.querySelector('[data-import-challenge]')?.addEventListener('click', () => {
    menu.remove();
    context.importChallenge?.();
  });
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
  if (!(await flushExtension())) return;
  const old = id ? entry(id) : null;
  if (id && !old) return;
  type = type || old.type;
  const parentTitle = entry(old ? old.parentId : pid)?.title || challenge()?.title || 'challenge';
  const formEntry = old && ['note', 'lesson'].includes(old.type)
    ? { ...old, content: resolveRichImages(cleanHtml(old.content || ''), state.data.assets, objectUrls) }
    : old;
  const saveFormPayload = (payload) => saveForm(payload);
  const openCommon = () => openEntryForm(type, formEntry, parentTitle, saveFormPayload, config.formExtension || null);
  if (config.openForm?.(type, formEntry, parentTitle, saveFormPayload, api, openCommon)) return;
  openEntryForm(
    type,
    formEntry,
    entry(old ? old.parentId : pid)?.title || challenge()?.title || 'challenge',
    (payload) => saveForm(payload),
    config.formExtension || null,
  );

  async function saveForm(payload) {
      const file = payload.file;
      const autosave = Boolean(payload.autosave);
      delete payload.file;
      delete payload.autosave;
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
      const imageWrites = [];
      const imageDeletes = [];
      if (['note', 'lesson'].includes(type)) {
        const extracted = await extractEmbeddedImages(item.content || '', {
          challengeId: state.challengeId,
          entryId: item.id,
          existingAssets: state.data.assets,
        });
        item.content = cleanHtml(extracted.html);
        imageWrites.push(...extracted.assets);
        const previous = collectAssetIds(old?.content || '');
        for (const id of previous) {
          if (!extracted.kept.has(id)) imageDeletes.push(id);
        }
      }
      await save(
        { entries: [item], ...((pendingAsset || imageWrites.length) ? { assets: [...(pendingAsset ? [pendingAsset] : []), ...imageWrites] } : {}) },
        {
          ...(pendingAsset && old?.assetId ? { assets: [old.assetId, ...imageDeletes] } : imageDeletes.length ? { assets: imageDeletes } : {}),
        },
      );
      if (pendingAsset) {
        state.data.assets = state.data.assets.filter((x) => x.id !== old?.assetId);
        state.data.assets.push(pendingAsset);
      }
      if (imageWrites.length || imageDeletes.length) {
        state.data.assets = state.data.assets.filter((asset) => !imageDeletes.includes(asset.id));
        state.data.assets.push(...imageWrites);
      }
      const i = state.data.entries.findIndex((x) => x.id === item.id);
      if (i >= 0) state.data.entries[i] = item;
      else state.data.entries.push(item);
      if (autosave) {
        const status = document.querySelector('[data-autosave-status]');
        if (status) status.textContent = 'Saved.';
        return;
      }
      closeDialog();
      if (old && config.returnToEditedEntry && state.view === 'activity' && state.entryId === old.id) {
        state.parentId = old.parentId || null;
        renderActivity();
      } else if (!old && config.openAfterCreate?.includes(type)) {
        state.parentId = pid || null;
        await openEntry(item.id);
      } else {
        state.parentId = old && config.returnToEditedEntry ? old.parentId || null : pid || null;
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
  if (state.view === 'activity' && config.isWide?.(next)) {
    api.setCompletionButton(next.completed);
    return;
  }
  render();
}

async function deleteEntry(id) {
  if (!(await flushExtension())) return;
  const e = entry(id);
  if (!e) return;
  const rows = [e, ...(e.type === 'item' ? descendants(id) : [])],
    ids = new Set(rows.map((x) => x.id));
  if (
    !(await confirmAction({
      title: e.type === 'item' ? 'Delete Item and its contents?' : `Delete ${meta(e.type).label}?`,
      message: config.retainPracticeOnDelete
        ? `This removes “${e.title}” from the active syllabus. Past training history will be retained.`
        : `This removes “${e.title}” and its nested content, attachments, and practice history.`,
    }))
  )
    return;
  const deletedAt = now();
  const retainPractice = Boolean(config.retainPracticeOnDelete);
  await save(
    { entries: rows.map((x) => ({ ...x, deletedAt, updatedAt: deletedAt })) },
    {
      assets: state.data.assets.filter((x) => ids.has(x.entryId)).map((x) => x.id),
      sessions: retainPractice ? [] : state.data.sessions.filter((x) => ids.has(x.entryId)).map((x) => x.id),
    },
  );
  state.data.entries = state.data.entries.filter((x) => !ids.has(x.id));
  state.data.assets = state.data.assets.filter((x) => !ids.has(x.entryId));
  if (!retainPractice) state.data.sessions = state.data.sessions.filter((x) => !ids.has(x.entryId));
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
  if (['lesson', 'note'].includes(e.type)) {
    const resolved = resolveRichImages(cleanHtml(e.content || ''), state.data.assets, objectUrls);
    content = `<article class="note-reading ${e.type === 'note' ? 'is-quick-note' : 'is-lesson'}">
      ${e.type === 'lesson' && e.objectives ? `<section class="lesson-section"><h2>Objectives</h2><p>${esc(e.objectives)}</p></section>` : ''}
      <div class="rich-content">${resolved}</div>
      ${e.type === 'lesson' && e.examples ? `<section class="lesson-section"><h2>Examples</h2><p>${esc(e.examples)}</p></section>` : ''}
      ${e.type === 'lesson' && e.resources ? `<section class="lesson-section"><h2>Resources</h2><p>${esc(e.resources)}</p></section>` : ''}
      ${e.type === 'lesson' && e.related ? `<section class="lesson-section"><h2>Related activities</h2><p>${esc(e.related)}</p></section>` : ''}
      ${e.type === 'note' ? '<button type="button" class="button button-secondary" data-convert-lesson>Convert to Lesson</button>' : ''}
    </article>`;
  }
  else if (e.type === 'material') content = materialView(e);
  else if (e.type === 'quiz') content = quizView(e, run);
  else if (e.type === 'flashcards') content = flashcardView(e, run);
  else if (e.type === 'exercise') content = exerciseView(e, run);
  else content = commonActivityView(e);
  const custom = config.activity?.(e, api) || null;
  if (custom?.content != null) content = custom.content;
  else if (custom?.append) content += custom.append;
  const wide = Boolean(custom?.wide);
  setAppContent(
    `<section class="contents-page activity-page general-learning${wide ? ' syllabus-wide-activity' : ''}"><div class="activity-topline"><button type="button" class="back-link" data-back>← Back</button><div class="breadcrumbs"><button type="button" class="crumb" data-home>Challenges</button><span>›</span><span>${[challenge()?.title || '', ...itemPath(state.parentId), e.title].map(esc).join(' › ')}</span></div><div class="activity-top-actions"><button class="button ${e.completed ? 'button-complete' : 'button-quiet'} button-small" data-toggle>${e.completed ? '✓ Completed' : 'Mark complete'}</button><button class="icon-button" data-edit-activity title="Edit" aria-label="Edit">✎</button><button class="icon-button danger-icon" data-delete-activity title="Delete" aria-label="Delete">⌫</button></div></div><div class="activity-titlebar"><div class="activity-title-copy"><div class="eyebrow">${meta(e.type).label}</div><h1>${esc(e.title)}</h1></div><div class="activity-sibling-nav"><button data-prev ${idx <= 0 ? 'disabled' : ''}>← Previous</button><span>${idx + 1} / ${siblings.length}</span><button data-next ${idx >= siblings.length - 1 ? 'disabled' : ''}>Next →</button></div></div><div class="general-activity-layout"><div class="general-workspace">${content}</div>${wide ? '' : `<aside class="general-sidepanel"><h2>${run ? (run.review ? 'Result' : `${run.kind === 'quiz' ? 'Quiz' : run.kind === 'flashcards' ? 'Flashcards' : 'Exercise'} in progress`) : meta(e.type).label}</h2>${activitySide(e, run, sessions, latest, best)}</aside>`}</div></section>`,
  );
  appRoot.querySelector('[data-back]').onclick = () => {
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
  appRoot.querySelector('[data-home]').onclick = goHome;
  appRoot.querySelector('[data-toggle]').onclick = () => toggleCompletion(e, 'entries');
  appRoot.querySelector('[data-edit-activity]').onclick = () => editEntry(e.id);
  appRoot.querySelector('[data-delete-activity]').onclick = () => deleteEntry(e.id);
  appRoot.querySelector('[data-convert-lesson]')?.addEventListener('click', async () => {
    const next = { ...e, type: 'lesson', updatedAt: now(), version: (e.version || 1) + 1 };
    await put('entries', next);
    const index = state.data.entries.findIndex((row) => row.id === next.id);
    if (index >= 0) state.data.entries[index] = next;
    showToast('Note converted to a Lesson.');
    renderActivity();
  });
  if (['lesson', 'note'].includes(e.type)) {
    const cleanup = bindImageViewer(appRoot.querySelector('.rich-content'), state.data.assets);
    const previous = extensionCleanup;
    extensionCleanup = () => {
      cleanup();
      previous?.();
    };
  }
  appRoot.querySelector('[data-prev]').onclick = () => navigateActivity(siblings[idx - 1]);
  appRoot.querySelector('[data-next]').onclick = () => navigateActivity(siblings[idx + 1]);
  bindActivity(e, run);
  if (custom?.mount) {
    const cleanup = custom.mount(appRoot.querySelector('.general-workspace'), api);
    if (typeof cleanup === 'function') extensionCleanup = cleanup;
  }
}

function sessionSummary(s) {
  if (!s) return '';
  if (s.kind === 'coding') return s.selfCompleted ? 'All tests passed' : 'Some tests need more work';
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
  if (['link', 'task', 'milestone', 'timetable', 'drawing'].includes(e.type))
    return `<p>${esc(commonActivityPreview(e) || 'Open this tool and mark it complete when ready.')}</p>${e.completed ? '<span class="challenge-completed-badge">✓ Completed</span>' : '<button class="button button-primary" data-mark-read>Mark as studied</button>'}`;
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
  if (['link', 'task', 'milestone', 'timetable', 'drawing'].includes(e.type)) {
    const cleanup = bindCommonActivity(appRoot.querySelector('.general-workspace'), e, {
      onSave: async (next) => {
        await put('entries', next);
        const index = state.data.entries.findIndex((row) => row.id === next.id);
        if (index >= 0) state.data.entries[index] = next;
        showToast('Saved.');
        renderActivity();
      },
    });
    extensionCleanup = cleanup;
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
  if (config.importEntries?.(type, pid, api)) return;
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
  body.querySelector('[data-template]').onclick = () => downloadTemplate(type, config.importHeaders?.[type], config.importPrefix);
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
    const title = r.Title || r['Material Title'] || '';
    if (!title) throw new Error(`Row ${i + 2} is missing a title.`);
    const parentPath = r['Parent Path'] || '';
    const parentId = mapParent(r);
    const common = { type, title, parentId, parentPath, detail: '' };
    if (config.importRow && config.importHeaders?.[type]) {
      return { ...common, ...config.importRow(type, r) };
    }
    const extra = commonImportRow(type, r);
    if (extra) {
      if (type === 'link' && extra.links.some((link) => !link.title || !link.url))
        throw new Error(`Link “${title}” needs a title and URL.`);
      return { ...common, ...extra };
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
    listSort: 'manual',
    nestedSorts: {},
    expanded: new Set(),
    run: null,
    timer: null,
  });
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
  const section = (await getSetting(`challenge-section:${state.challengeId}`)) || 'syllabus';
  if (!active || currentGeneration !== generation) return;
  state.data = loaded;
  state.data.challenges = [nextContext.challenge];
  state.listSort = sort;
  state.section = ['syllabus', 'practice', 'progress'].includes(section) ? section : 'syllabus';
  await renderList();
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
