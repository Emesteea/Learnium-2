import { getAll, getSetting, put, putMany } from '../../core/db.js';
import { scheduleAutomaticBackup } from '../../core/backup.js';
import { autoScrollDuringDrag, countDirect, dateNow, escapeHtml, nextOrder, sortEntries, uid } from '../../core/utils.js';
import { appRoot, closeDialog, confirmAction, openDialog, setAppContent, showToast } from '../../core/dom.js';
import { TYPES, typeMeta } from './data.js';
import { dashboardPanel } from './dashboard.js';
import { openActivity } from './trainer.js';
import { openEntryForm, showImportDialog } from './forms.js';

let context;
let state;
let directChildren;
let render;
let renderHome;
let goHome;

function connect(nextContext) {
  context = nextContext;
  ({ state, directChildren, render, renderHome } = context.shared);
  goHome = context.goHome;
}

function sortSettingKey(challengeId, parentId) { return `sort:${challengeId}:${parentId || 'root'}`; }

function getChallenge() { return state.appData.challenges.find((item) => item.id === state.challengeId && !item.deletedAt); }
function getEntry(id) { return state.appData.entries.find((item) => item.id === id && !item.deletedAt); }

function getDescendants(parentEntryId) {
  const descendants = [];
  const queue = [parentEntryId];
  while (queue.length) {
    const current = queue.shift();
    const children = state.appData.entries.filter((entry) => entry.parentId === current && !entry.deletedAt);
    for (const child of children) {
      descendants.push(child);
      if (child.type === 'item') queue.push(child.id);
    }
  }
  return descendants;
}

function findPath(parentId) {
  if (!parentId) return [];
  const path = [];
  let current = getEntry(parentId);
  while (current) {
    path.unshift(current);
    current = current.parentId ? getEntry(current.parentId) : null;
  }
  return path;
}

function childCountLabel(children) {
  const count = countDirect(children);
  return count.total ? `${count.complete}/${count.total} complete` : 'No child entries';
}

function entryPreview(entry) {
  if (entry.type === 'note') {
    const temp = document.createElement('div');
    temp.innerHTML = entry.content || '';
    return (temp.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  }
  if (entry.type === 'puzzle') return entry.theme || 'Interactive position';
  if (entry.type === 'line') return `${entry.moveCount || 0} half-moves · Train or analyse`;
  if (entry.type === 'game') return `${entry.whiteName || 'White'} vs ${entry.blackName || 'Black'}`;
  if (entry.type === 'diagram') return entry.caption || 'Static FEN position';
  return '';
}

async function renderList() {
  const challenge = getChallenge();
  if (!challenge) { state.view = 'home'; return renderHome(); }
  await Promise.all([...state.expandedItems].map(async (id) => {
    if (state.nestedListSorts[id] === undefined) state.nestedListSorts[id] = await getSetting(sortSettingKey(challenge.id, id)) || 'manual';
  }));
  const parent = state.parentId ? getEntry(state.parentId) : null;
  const path = findPath(state.parentId);
  const entries = sortEntries(directChildren(challenge.id, state.parentId), state.listSort);
  const title = parent?.title || challenge.title;
  const directCount = countDirect(entries);
  const itemIsComplete = parent?.completed ?? challenge.completed;
  const breadcrumb = `<button type="button" class="crumb" data-home>Challenges</button><span>›</span><button type="button" class="crumb" data-challenge-root>${escapeHtml(challenge.title)}</button>${path.map((entry) => `<span>›</span><button type="button" class="crumb" data-crumb="${entry.id}">${escapeHtml(entry.title)}</button>`).join('')}`;
  setAppContent(`<section class="contents-page">
    <div class="contents-navigation"><button type="button" class="back-link back-link-strong" data-back-level>${parent ? `← Back to ${escapeHtml(getEntry(parent.parentId)?.title || challenge.title)}` : '← All challenges'}</button><div class="breadcrumbs">${breadcrumb}</div></div>
    <div class="page-heading-row challenge-heading"><div><div class="eyebrow">${parent ? 'Syllabus Item' : 'Challenge'}</div><h1>${escapeHtml(title)}</h1><p class="page-lede">${escapeHtml(parent?.description || challenge.description || challenge.objective || '')}</p></div>
      <div class="heading-actions">${parent ? '' : '<button class="button button-secondary" type="button" data-challenge-settings>⚙ Challenge settings</button>'}<button class="button ${itemIsComplete ? 'button-complete' : 'button-quiet'}" type="button" data-toggle-current-complete>${itemIsComplete ? '✓ Completed' : 'Mark complete'}</button><div class="action-group"><button class="button button-primary" type="button" data-open-add>＋ Add</button><button class="button button-secondary" type="button" data-open-import>⇧ Import</button></div></div>
    </div>
    ${parent ? '' : dashboardPanel(state.appData.entries.filter((entry) => entry.challengeId === challenge.id && !entry.deletedAt), 'This challenge at a glance', state.appData.sessions.filter((session) => session.challengeId === challenge.id), TYPES)}
    <div class="contents-toolbar"><div><strong>${directCount.total ? `${directCount.total} entries` : 'Empty container'}</strong><span class="small-muted">${parent ? ' · ' + childCountLabel(entries) : ` · ${childCountLabel(entries)} in this challenge`}</span></div><label class="sort-control"><span>Sort</span><select id="entry-sort"><option value="manual">Manual order</option><option value="original">Original order</option><option value="title-asc">Title A–Z</option><option value="title-desc">Title Z–A</option><option value="modified-newest">Recently modified</option><option value="modified-oldest">Oldest modified</option></select></label></div>
    ${entries.length ? renderEntryLevel(challenge.id, state.parentId, state.listSort) : `<div class="empty-state compact-empty"><div class="empty-icon">＋</div><h2>Add the first entry</h2><p>This container can hold Items, Puzzles, Lines, Diagrams, Games, and Notes.</p><div class="empty-add-anchor"><button class="button button-primary" type="button" data-empty-add>Choose what to add</button></div></div>`}
  </section>`);
  const sort = appRoot.querySelector('#entry-sort');
  sort.value = state.listSort;
  sort.addEventListener('change', async () => { state.listSort = sort.value; await put('settings', { key: sortSettingKey(challenge.id, state.parentId), value: state.listSort }); scheduleAutomaticBackup(); renderList(); });
  appRoot.querySelector('[data-home]').addEventListener('click', goHome);
  appRoot.querySelector('[data-challenge-root]').addEventListener('click', async () => { state.parentId = null; state.listSort = await getSetting(sortSettingKey(challenge.id, null)) || 'manual'; renderList(); });
  appRoot.querySelectorAll('[data-crumb]').forEach((button) => button.addEventListener('click', async () => { state.parentId = button.dataset.crumb; state.listSort = await getSetting(sortSettingKey(challenge.id, state.parentId)) || 'manual'; renderList(); }));
  appRoot.querySelector('[data-back-level]').addEventListener('click', async () => {
    if (!parent) { goHome(); return; }
    state.parentId = parent.parentId || null;
    state.listSort = await getSetting(sortSettingKey(challenge.id, state.parentId)) || 'manual';
    renderList();
  });
  appRoot.querySelector('[data-toggle-current-complete]').addEventListener('click', () => toggleCurrentComplete(parent, challenge));
  appRoot.querySelector('[data-challenge-settings]')?.addEventListener('click', () => context.showChallengeSettings());
  appRoot.querySelectorAll('[data-open-add]').forEach((button) => button.addEventListener('click', () => showTypeMenu('add', button, button.dataset.parentId || state.parentId)));
  appRoot.querySelector('[data-empty-add]')?.addEventListener('click', (event) => showTypeMenu('add', event.currentTarget, state.parentId));
  appRoot.querySelectorAll('[data-open-import]').forEach((button) => button.addEventListener('click', () => showTypeMenu('import', button, button.dataset.parentId || state.parentId)));
  appRoot.querySelectorAll('[data-expand-item]').forEach((button) => button.addEventListener('click', async (event) => {
    event.stopPropagation();
    const id = button.dataset.expandItem;
    if (state.expandedItems.has(id)) state.expandedItems.delete(id);
    else {
      state.expandedItems.add(id);
      state.nestedListSorts[id] = state.nestedListSorts[id] || await getSetting(sortSettingKey(challenge.id, id)) || 'manual';
    }
    renderList();
  }));
  appRoot.querySelectorAll('[data-nested-sort]').forEach((select) => select.addEventListener('change', async () => {
    const parentId = select.dataset.nestedSort;
    state.nestedListSorts[parentId] = select.value;
    await put('settings', { key: sortSettingKey(challenge.id, parentId), value: select.value });
    scheduleAutomaticBackup();
    renderList();
  }));
  bindEntryTileActions(challenge);
}

function renderEntryLevel(challengeId, parentId, sortMode, depth = 0) {
  const entries = sortEntries(directChildren(challengeId, parentId), sortMode);
  return `<div class="entry-list" data-entry-level data-parent-id="${escapeHtml(parentId || '')}" data-sort-mode="${escapeHtml(sortMode)}">${entries.map((entry, index) => entryTile(entry, challengeId, index, depth)).join('')}</div>`;
}

function entryTile(entry, challengeId, index, depth = 0) {
  const meta = typeMeta(entry.type);
  const children = entry.type === 'item' ? directChildren(challengeId, entry.id) : [];
  const status = entry.type === 'item' ? `${entry.completed ? '✓ Item complete · ' : ''}${childCountLabel(children)}` : (entry.completed ? 'Complete' : 'Incomplete');
  const preview = entryPreview(entry);
  const icon = `<span class="type-icon type-${entry.type}">${meta.icon}</span>`;
  const expanded = entry.type === 'item' && state.expandedItems.has(entry.id);
  const childSort = state.nestedListSorts[entry.id] || 'manual';
  const branch = expanded ? `<div class="entry-children"><div class="entry-level-toolbar"><span><strong>${escapeHtml(entry.title)}</strong><small>${children.length} child ${children.length === 1 ? 'entry' : 'entries'}</small></span><div class="entry-level-actions action-group"><button class="button button-primary" type="button" data-open-add data-parent-id="${escapeHtml(entry.id)}">＋ Add</button><button class="button button-secondary" type="button" data-open-import data-parent-id="${escapeHtml(entry.id)}">⇧ Import</button></div><label class="sort-control"><span>Sort</span><select data-nested-sort="${escapeHtml(entry.id)}"><option value="manual" ${childSort === 'manual' ? 'selected' : ''}>Manual order</option><option value="original" ${childSort === 'original' ? 'selected' : ''}>Original order</option><option value="title-asc" ${childSort === 'title-asc' ? 'selected' : ''}>Title A–Z</option><option value="title-desc" ${childSort === 'title-desc' ? 'selected' : ''}>Title Z–A</option><option value="modified-newest" ${childSort === 'modified-newest' ? 'selected' : ''}>Recently modified</option><option value="modified-oldest" ${childSort === 'modified-oldest' ? 'selected' : ''}>Oldest modified</option></select></label></div>${children.length ? renderEntryLevel(challengeId, entry.id, childSort, depth + 1) : '<div class="entry-level-empty">No entries yet. Use Add or Import to fill this Item.</div>'}</div>` : '';
  return `<div class="entry-tree-node" style="--tree-depth:${depth}"><article class="entry-tile" draggable="${(depth === 0 ? state.listSort : state.nestedListSorts[entry.parentId] || 'manual') === 'manual'}" data-entry-tile="${escapeHtml(entry.id)}" data-index="${index}">
    <div class="entry-main">${entry.type === 'item' ? `<button class="item-expand-button ${expanded ? 'is-expanded' : ''}" type="button" data-expand-item="${escapeHtml(entry.id)}" aria-expanded="${expanded}" aria-label="${expanded ? 'Collapse' : 'Expand'} ${escapeHtml(entry.title)}" title="${expanded ? 'Collapse Item' : 'Expand Item'}"><span>›</span></button>` : '<span class="entry-tree-spacer"></span>'}${icon}<button type="button" class="entry-open-button" data-open-entry="${escapeHtml(entry.id)}" aria-label="${entry.type === 'item' ? 'Open Item contents' : 'Open'} ${escapeHtml(entry.title)}"><span class="entry-copy"><span class="entry-title-row"><strong>${escapeHtml(entry.title)}</strong><span class="type-label">${escapeHtml(meta.label)}</span></span>${preview ? `<span class="entry-preview">${escapeHtml(preview)}</span>` : ''}</span><span class="entry-status ${entry.completed ? 'is-complete' : ''}">${entry.completed ? '✓ ' : ''}${escapeHtml(status)}</span></button></div>
    <div class="entry-actions"><button class="icon-button" type="button" data-entry-edit="${escapeHtml(entry.id)}" aria-label="Edit ${escapeHtml(entry.title)}">✎</button><button class="icon-button ${entry.completed ? 'is-complete' : ''}" type="button" data-entry-complete="${escapeHtml(entry.id)}" aria-label="${entry.completed ? 'Reopen' : 'Mark complete'}">✓</button><button class="icon-button danger-icon" type="button" data-entry-delete="${escapeHtml(entry.id)}" aria-label="Delete ${escapeHtml(entry.title)}">⌫</button></div>
  </article>${branch}</div>`;
}

function bindEntryTileActions(challenge) {
  appRoot.querySelectorAll('[data-open-entry]').forEach((element) => {
    element.addEventListener('click', () => void openEntry(element.dataset.openEntry));
  });
  appRoot.querySelectorAll('[data-entry-edit]').forEach((button) => button.addEventListener('click', () => editEntry(button.dataset.entryEdit)));
  appRoot.querySelectorAll('[data-entry-complete]').forEach((button) => button.addEventListener('click', () => toggleEntryComplete(button.dataset.entryComplete)));
  appRoot.querySelectorAll('[data-entry-delete]').forEach((button) => button.addEventListener('click', () => deleteEntry(button.dataset.entryDelete)));
  appRoot.querySelectorAll('[data-entry-level]').forEach((list) => {
    const parentId = list.dataset.parentId || null;
    const sortMode = list.dataset.sortMode;
    if (sortMode === 'manual') bindDragOrdering(sortEntries(directChildren(challenge.id, parentId), sortMode), list);
  });
}

function bindDragOrdering(entries, list) {
  let draggedId = null;
  const onDragOver = (event) => { if (draggedId) autoScrollDuringDrag(event); };
  const stopAutoScroll = () => window.removeEventListener('dragover', onDragOver);
  list.querySelectorAll(':scope > .entry-tree-node > [data-entry-tile]').forEach((tile) => {
    tile.addEventListener('dragstart', (event) => { draggedId = tile.dataset.entryTile; event.dataTransfer.effectAllowed = 'move'; window.addEventListener('dragover', onDragOver); });
    tile.addEventListener('dragend', stopAutoScroll);
    tile.addEventListener('dragover', (event) => { if (!draggedId) return; event.preventDefault(); tile.classList.add('drop-target'); });
    tile.addEventListener('dragleave', () => tile.classList.remove('drop-target'));
    tile.addEventListener('drop', async (event) => {
      event.preventDefault();
      tile.classList.remove('drop-target');
      if (!draggedId || draggedId === tile.dataset.entryTile) return;
      const ordered = [...entries];
      const from = ordered.findIndex((entry) => entry.id === draggedId);
      const to = ordered.findIndex((entry) => entry.id === tile.dataset.entryTile);
      if (from < 0 || to < 0) return;
      const [moving] = ordered.splice(from, 1);
      ordered.splice(to, 0, moving);
      const now = dateNow();
      const updated = ordered.map((entry, index) => ({ ...entry, sortOrder: index, updatedAt: now }));
      await putMany({ entries: updated });
      stopAutoScroll();
      state.appData.entries = state.appData.entries.map((entry) => updated.find((item) => item.id === entry.id) || entry);
      scheduleAutomaticBackup();
      renderList();
    });
  });
}

async function toggleCurrentComplete(parent, challenge) {
  if (parent) await toggleEntryComplete(parent.id);
  else {
    await context.toggleChallengeComplete();
    renderList();
  }
}

function showTypeMenu(action, anchor, targetParentId = state.parentId) {
  document.querySelectorAll('.floating-menu').forEach((node) => node.remove());
  const menu = document.createElement('div');
  menu.className = `floating-menu type-menu type-menu-${action}`;
  const isImport = action === 'import';
  menu.innerHTML = `<div class="type-menu-heading"><strong>${isImport ? 'Import in bulk' : 'Add content'}</strong><small>${isImport ? 'Choose a sheet to import' : 'Choose an entry to create; Items can be added in batches'}</small></div>${TYPES.map((type) => `<button type="button" data-type="${type.id}"><span>${type.icon}</span>${isImport ? `${type.label}s` : type.label}</button>`).join('')}`;
  anchor.parentElement.append(menu);
  const anchorBounds = anchor.parentElement.getBoundingClientRect();
  const menuBounds = menu.getBoundingClientRect();
  const roomBelow = window.innerHeight - anchorBounds.bottom;
  const roomAbove = anchorBounds.top;
  if (menuBounds.height + 12 > roomBelow) {
    if (roomAbove > roomBelow) menu.classList.add('opens-upward');
    menu.style.maxHeight = `${Math.max(110, Math.max(roomAbove, roomBelow) - 12)}px`;
  }
  menu.querySelectorAll('[data-type]').forEach((button) => button.addEventListener('click', () => {
    const type = button.dataset.type;
    menu.remove();
    if (action === 'add' && type === 'item') createMultipleItems(targetParentId);
    else if (action === 'add') editEntry(null, type, targetParentId);
    else importEntries(type, targetParentId);
  }));
  setTimeout(() => document.addEventListener('click', () => menu.remove(), { once: true }), 0);
}

async function editEntry(id, forcedType = null, targetParentId = state.parentId) {
  const existing = id ? getEntry(id) : null;
  const type = forcedType || existing?.type;
  if (!type) return;
  openEntryForm(type, existing, { challengeId: state.challengeId, parentId: targetParentId }, async (payload) => {
    const now = dateNow();
    const previous = existing;
    const entry = {
      ...(previous || {}), ...payload,
      id: previous?.id || uid(), challengeId: state.challengeId,
      parentId: previous ? previous.parentId || null : targetParentId || null,
      type, completed: previous?.completed || false,
      sortOrder: previous?.sortOrder ?? nextOrder(directChildren(state.challengeId, targetParentId), 'sortOrder'),
      originalOrder: previous?.originalOrder ?? nextOrder(directChildren(state.challengeId, targetParentId), 'originalOrder'),
      createdAt: previous?.createdAt || now, updatedAt: now,
      version: previous ? (contentChanged(previous, payload) ? (previous.version || 1) + 1 : (previous.version || 1)) : 1,
    };
    await put('entries', entry);
    const index = state.appData.entries.findIndex((item) => item.id === entry.id);
    if (index >= 0) state.appData.entries[index] = entry;
    else state.appData.entries.push(entry);
    scheduleAutomaticBackup();
    showToast(previous ? 'Changes saved.' : `${type[0].toUpperCase()}${type.slice(1)} added.`);
    render();
  });
}

function createMultipleItems(targetParentId = state.parentId) {
  const destination = getEntry(targetParentId)?.title || getChallenge()?.title || 'this challenge';
  const body = openDialog({
    title: 'Add Items',
    body: `<form class="challenge-form item-batch-form"><p class="dialog-copy">Enter one Item title per line. All Items will be added directly inside <strong>${escapeHtml(destination)}</strong>.</p><label class="field"><span>Item titles *</span><textarea data-item-titles rows="8" placeholder="Lesson 1&#10;Lesson 2&#10;Lesson 3" required></textarea></label><div class="form-error" data-item-error aria-live="polite"></div><section class="item-batch-preview" data-item-preview aria-live="polite"><p>Preview the titles before adding them.</p></section><div class="dialog-actions"><button class="button button-quiet" type="button" data-cancel>Cancel</button><button class="button button-secondary" type="button" data-preview>Preview</button><button class="button button-primary" type="button" data-create disabled>Create Items</button></div></form>`,
  });
  const form = body.querySelector('.item-batch-form');
  const titleInput = body.querySelector('[data-item-titles]');
  const preview = body.querySelector('[data-item-preview]');
  const createButton = body.querySelector('[data-create]');
  let previewTitles = [];
  body.querySelector('[data-cancel]').addEventListener('click', closeDialog);
  titleInput.addEventListener('input', () => {
    previewTitles = [];
    createButton.disabled = true;
    body.querySelector('[data-item-error]').textContent = '';
    preview.innerHTML = '<p>Changes made. Preview the titles again before adding them.</p>';
  });
  body.querySelector('[data-preview]').addEventListener('click', () => {
    previewTitles = titleInput.value.split(/\r?\n/).map((title) => title.trim()).filter(Boolean);
    if (!previewTitles.length) {
      body.querySelector('[data-item-error]').textContent = 'Enter at least one title.';
      preview.innerHTML = '<p>No Item titles to preview.</p>';
      createButton.disabled = true;
      return;
    }
    body.querySelector('[data-item-error]').textContent = '';
    preview.innerHTML = `<strong>${previewTitles.length} Item${previewTitles.length === 1 ? '' : 's'} will be created</strong><ol>${previewTitles.map((title) => `<li>${escapeHtml(title)}</li>`).join('')}</ol>`;
    createButton.disabled = false;
  });
  createButton.addEventListener('click', async () => {
    if (!previewTitles.length) return;
    const now = dateNow();
    const siblings = directChildren(state.challengeId, targetParentId);
    const baseOrder = nextOrder(siblings, 'sortOrder');
    const baseOriginalOrder = nextOrder(siblings, 'originalOrder');
    const records = previewTitles.map((title, index) => ({
      id: uid(), challengeId: state.challengeId, parentId: targetParentId || null,
      title, type: 'item', completed: false, sortOrder: baseOrder + index,
      originalOrder: baseOriginalOrder + index, createdAt: now, updatedAt: now, version: 1,
    }));
    try {
      await putMany({ entries: records });
      state.appData.entries.push(...records);
      scheduleAutomaticBackup();
      closeDialog();
      showToast(`${records.length} Item${records.length === 1 ? '' : 's'} added.`);
      render();
    } catch (error) {
      showToast(error.message || 'Items could not be saved.', 'error');
    }
  });
  form.addEventListener('submit', (event) => event.preventDefault());
}

function contentChanged(previous, next) {
  return ['fen', 'pgn', 'solutionPgn', 'content'].some((field) => next[field] && next[field] !== previous[field]);
}

async function toggleEntryComplete(id) {
  const entry = getEntry(id);
  if (!entry) return;
  entry.completed = !entry.completed;
  entry.updatedAt = dateNow();
  await put('entries', entry);
  scheduleAutomaticBackup();
  showToast(entry.completed ? 'Marked complete.' : 'Marked incomplete.');
  render();
}

async function deleteEntry(id) {
  const entry = getEntry(id);
  if (!entry) return;
  const descendants = entry.type === 'item' ? getDescendants(entry.id) : [];
  const total = 1 + descendants.length;
  const ok = await confirmAction({ title: entry.type === 'item' ? 'Delete Item and its contents?' : `Delete ${typeMeta(entry.type).label}?`, message: entry.type === 'item' ? `This removes “${entry.title}” and all ${descendants.length} child Items and content entries from the active syllabus. Past training history will be retained.` : `This removes “${entry.title}” from the active syllabus. Past training history will be retained.` });
  if (!ok) return;
  const now = dateNow();
  const removed = [entry, ...descendants].map((item) => ({ ...item, deletedAt: now, updatedAt: now }));
  await putMany({ entries: removed });
  state.appData.entries = state.appData.entries.map((item) => removed.find((record) => record.id === item.id) || item);
  scheduleAutomaticBackup();
  showToast(`${total} entr${total === 1 ? 'y' : 'ies'} deleted. Training history was retained.`);
  render();
}

async function openEntry(id) {
  const entry = getEntry(id);
  if (!entry) return;
  if (entry.type === 'item') {
    state.parentId = entry.id;
    state.view = 'list';
    state.listSort = await getSetting(sortSettingKey(state.challengeId, state.parentId)) || 'manual';
    renderList();
    return;
  }
  state.parentId = entry.parentId || null;
  state.listSort = state.nestedListSorts[state.parentId] || await getSetting(sortSettingKey(state.challengeId, state.parentId)) || 'manual';
  state.view = 'activity';
  state.entryId = entry.id;
  render();
}

function breadcrumbPath() {
  const challenge = getChallenge();
  return [challenge?.title, ...findPath(state.parentId).map((item) => item.title)].filter(Boolean).join(' › ');
}

async function importEntries(selectedType, targetParentId = state.parentId) {
  let importer;
  try {
    importer = await import('./importer.js');
  } catch (error) {
    showToast(`Import tools could not load: ${error.message || 'please restart the app and try again.'}`, 'error');
    return;
  }
  const { previewWorkbook, downloadImportTemplate } = importer;
  const body = showImportDialog(downloadImportTemplate, async (file, previewRoot) => {
    previewRoot.innerHTML = '<div class="loading-state">Reading workbook and validating rows…</div>';
    try {
      const result = await previewWorkbook(file, { challenge: getChallenge(), parentId: targetParentId, currentEntries: state.appData.entries, selectedType });
      const issueList = result.issues.length ? `<details class="import-issues" open><summary>${result.issues.length} warning or issue${result.issues.length === 1 ? '' : 's'}</summary><ul>${result.issues.map((issue) => `<li><b>${escapeHtml(issue.sheet)}${issue.row ? ` row ${issue.row}` : ''}:</b> ${escapeHtml(issue.message)}</li>`).join('')}</ul></details>` : '<p class="success-note">No validation issues found.</p>';
      previewRoot.innerHTML = `<div class="import-result"><div class="import-result-summary"><strong>${result.accepted.length} ${escapeHtml(selectedType)} record${result.accepted.length === 1 ? '' : 's'} ready</strong><span>${escapeHtml(file.name)}</span></div>${issueList}${result.accepted.length ? `<div class="import-preview-table"><table><thead><tr><th>Title</th><th>Type</th><th>Parent path</th></tr></thead><tbody>${result.accepted.slice(0, 14).map((entry) => `<tr><td>${escapeHtml(entry.title)}</td><td>${escapeHtml(entry.type)}</td><td>${escapeHtml(entry.parentId ? findPath(entry.parentId).map((x) => x.title).join(' › ') : getChallenge()?.title)}</td></tr>`).join('')}</tbody></table>${result.accepted.length > 14 ? `<small>Showing first 14 of ${result.accepted.length} records.</small>` : ''}</div><button class="button button-primary" type="button" data-commit-import>Import ${result.accepted.length} records</button>` : '<p class="error-note">No valid records are ready to import.</p>'}</div>`;
      previewRoot.querySelector('[data-commit-import]')?.addEventListener('click', async () => {
        const now = dateNow();
        const nextOrderByParent = new Map();
        const nextOriginalOrderByParent = new Map();
        const records = result.accepted.map((entry) => {
          const parentId = entry.parentId || null;
          const siblings = directChildren(state.challengeId, parentId);
          const order = nextOrderByParent.has(parentId) ? nextOrderByParent.get(parentId) : nextOrder(siblings, 'sortOrder');
          const originalOrder = nextOriginalOrderByParent.has(parentId) ? nextOriginalOrderByParent.get(parentId) : nextOrder(siblings, 'originalOrder');
          nextOrderByParent.set(parentId, order + 1);
          nextOriginalOrderByParent.set(parentId, originalOrder + 1);
          return { ...entry, sortOrder: order, originalOrder: entry.originalOrder ?? originalOrder, createdAt: entry.createdAt || now, updatedAt: now };
        });
        try {
          await putMany({ entries: records, imports: [{ id: uid(), challengeId: state.challengeId, fileName: file.name, type: selectedType, importedCount: records.length, issueCount: result.issues.length, createdAt: now }] });
          state.appData.entries.push(...records);
          scheduleAutomaticBackup();
          closeDialog();
          showToast(`${records.length} records imported.`);
          renderList();
        } catch (error) { showToast(error.message || 'Import could not be saved.', 'error'); }
      });
    } catch (error) {
      previewRoot.innerHTML = `<p class="error-note">${escapeHtml(error.message || 'The workbook could not be read.')}</p>`;
    }
  });
  body.querySelector('.dialog-copy').insertAdjacentHTML('afterend', `<p class="selected-import-type">Importing: <strong>${escapeHtml(typeMeta(selectedType).label)}</strong>. Only that sheet will be processed.</p>`);
}

async function renderActivity() {
  const entry = getEntry(state.entryId);
  if (!entry) { state.view = 'list'; return renderList(); }
  const challenge = getChallenge();
  const activitySiblings = challenge ? sortEntries(directChildren(challenge.id, state.parentId).filter((item) => item.type !== 'item'), state.listSort) : [];
  const siblingIndex = activitySiblings.findIndex((item) => item.id === entry.id);
  await openActivity(entry, {
    breadcrumb: breadcrumbPath(),
    previousSibling: siblingIndex > 0 ? activitySiblings[siblingIndex - 1] : null,
    nextSibling: siblingIndex >= 0 && siblingIndex < activitySiblings.length - 1 ? activitySiblings[siblingIndex + 1] : null,
    siblingPosition: siblingIndex + 1,
    siblingCount: activitySiblings.length,
    onBack: () => { state.view = 'list'; render(); },
    onNavigate: (sibling) => { state.entryId = sibling.id; render(); },
    onEdit: (item) => editEntry(item.id),
    onDelete: (item) => deleteEntry(item.id),
    onToggleCompleted: async (value) => {
      const current = getEntry(entry.id);
      if (!current) return;
      current.completed = value;
      current.updatedAt = dateNow();
      await put('entries', current);
      scheduleAutomaticBackup();
      state.appData.entries = state.appData.entries.map((item) => item.id === current.id ? current : item);
      showToast(value ? 'Marked complete.' : 'Marked incomplete.');
    },
    onSessionSaved: async () => { state.appData.sessions = await getAll('sessions'); },
  });
}


export async function open(nextContext) {
  connect(nextContext);
  const id = nextContext.challenge.id;
  state.challengeId = id;
  state.parentId = null;
  state.expandedItems.clear();
  state.nestedListSorts = {};
  state.view = 'list';
  state.listSort = await getSetting(sortSettingKey(id, null)) || 'manual';
  render();
}

export function renderCurrent() {
  if (state.view === 'list') return renderList();
  if (state.view === 'activity') return renderActivity();
}
