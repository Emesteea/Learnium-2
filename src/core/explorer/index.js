import './explorer.css';
import { escapeHtml as esc, sortEntries } from '../utils.js';
import { showToast } from '../dom.js';
import { getChallengeModuleId, getModule } from '../modules.js';
import { challengeIconColor } from '../module-colors.js';
import {
  challengeFilterChoices, emptyChallengeFilters, filterChallenges, hasChallengeFilters, options,
} from '../challenge-filters.js';
import { UI_ICONS } from './icons.js';
import {
  challengeKey, entryPath, expandableKeys, indexEntries, orderChallenges, savedSort, treeMarkup,
} from './tree.js';
import { jumpDirection, jumpTarget } from './jump.js';
import { clipboardKey, MOD, nudge, reveal, showMenu, stepBack } from '../selection.js';
import { nextIndex } from '../selection-nav.js';
import { heldEntries, holdEntries, isCut, moveProblem, pasteEntries } from '../syllabus/features/transfer-ui.js';
import { canAuthor } from '../mobile-mode.js';

const PREFERENCES_KEY = 'learnium2-explorer';
const SORTS = [
  ['manual', 'Manual order'],
  ['original', 'Original order'],
  ['title-asc', 'Title A–Z'],
  ['title-desc', 'Title Z–A'],
  ['modified-newest', 'Recently modified'],
  ['modified-oldest', 'Oldest modified'],
];
const IS_MAC = /Mac/.test(navigator.platform);
const JUMP_KEY = IS_MAC ? 'Option' : 'Ctrl';
const SHORTCUTS = `Ctrl+Shift+E: all challenges\nShift+E: this challenge\n${JUMP_KEY}+Left / Right: previous or next\n${JUMP_KEY}+Shift+Left / Right: up or down a level`;

// Holding a jump shortcut takes at most one step in this time, so that each entry can be seen.
const HOLD_STEP_MS = 70;
// A press still waiting after this long was meant for an earlier page.
const PRESS_EXPIRES_MS = 1000;

const phone = window.matchMedia('(max-width: 860px)');
const expanded = new Set();
const state = {
  open: false,
  scope: 'full',
  filters: emptyChallengeFilters(),
  panel: '',
  ...readPreferences(),
};

let host = null;
let workspace = null;
let shell = null;
let panel = null;
let openButton = null;
let headMarkup = '';
let lastChallengeId = null;
let lastCurrent = '';
let openingEntry = false;
// The challenge marked in the explorer while no challenge is open.
let highlighted = null;
// The last child opened in each container, so that moving up and down again returns to it.
const lastVisited = new Map();
// Presses waiting for the current jump to finish.
const pressed = [];
let jumping = false;
let lastJumpAt = 0;
let lastTracked = '';
let dragged = null;
let keepFocus = null;
// The row the arrow keys rest on when it cannot be selected on the page.
let cursor = null;
let centreNext = false;
let following = false;
let followNext = null;
let upward = false;

function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFERENCES_KEY) || '{}');
    return {
      locked: saved.locked === true,
      linked: saved.linked !== false,
      sort: SORTS.some(([id]) => id === saved.sort) ? saved.sort : 'manual',
    };
  } catch {
    return { locked: false, linked: true, sort: 'manual' };
  }
}

function savePreferences() {
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ locked: state.locked, linked: state.linked, sort: state.sort }));
  } catch { /* The choice still applies until the app closes. */ }
}

// A permanently open panel would cover the page on a phone.
const isLocked = () => state.locked && !phone.matches;
// The Admin Panel replaces the whole learner layout, including this explorer.
const isAvailable = () => host.getView().view !== 'admin';
const isVisible = () => isAvailable() && (state.open || isLocked());
const activeChallenges = () => host.getData().challenges.filter((row) => !row.deletedAt && !row.completed);

function currentLocation() {
  const { challengeId } = host.getView();
  if (!challengeId) return null;
  const id = workspace?.currentId();
  return { challengeId, entryId: id && id !== 'root' ? id : null };
}

export function contentsButton() {
  const shown = isVisible() && state.scope === 'challenge';
  return `<button type="button" class="button button-quiet button-small" data-tree-toggle aria-expanded="${shown}" title="Shift+E">${shown ? 'Hide contents' : 'Contents'}</button>`;
}

export function openFileExplorer() {
  if (!isAvailable()) return;
  if (!isVisible()) toggleExplorer(host.getView().challengeId ? 'challenge' : 'full');
  else refreshExplorer();
}

export function closeFileExplorer() {
  if (!panel || !isVisible() || isLocked()) return false;
  runAction('close');
  return true;
}

function updateContentsButtons() {
  const shown = isVisible() && state.scope === 'challenge';
  document.querySelectorAll('[data-tree-toggle]').forEach((button) => {
    button.textContent = shown ? 'Hide contents' : 'Contents';
    button.setAttribute('aria-expanded', String(shown));
  });
}

function toggleExplorer(scope) {
  if (scope === 'challenge' && !host.getView().challengeId) return;
  if (isVisible() && state.scope === scope) {
    if (isLocked()) {
      showToast('The explorer is locked open. Unlock it to close it.', 'info');
      return;
    }
    state.open = false;
  } else {
    state.open = true;
    state.scope = scope;
    lastCurrent = '';
    centreNext = true;
  }
  refreshExplorer();
}

const locationKey = (current) => (current ? `${current.challengeId}|${current.entryId || ''}` : '');

function trackLocation(current) {
  const key = locationKey(current);
  if (key === lastTracked) return;
  lastTracked = key;
  if (!current?.entryId) return;
  let parent = current.challengeId;
  for (const id of entryPath(host.getData().entries, current.entryId)) {
    lastVisited.set(parent, id);
    parent = id;
  }
}

function revealCurrent(current) {
  const key = locationKey(current);
  if (key === lastCurrent) return false;
  lastCurrent = key;
  if (!current) return false;
  // Moving the highlight past a challenge does not expand it.
  if (current.highlight) return true;
  if (!state.linked) return false;
  expanded.add(challengeKey(current.challengeId));
  for (const id of entryPath(host.getData().entries, current.entryId)) expanded.add(id);
  return true;
}

function renderHead(inChallenge) {
  const full = state.scope === 'full';
  const filtering = hasChallengeFilters(state.filters);
  const tool = (action, icon, label, attributes = '') =>
    `<button type="button" class="explorer-tool" data-explorer-action="${action}" aria-label="${label}" title="${label}" ${attributes}>${UI_ICONS[icon]}</button>`;
  const choices = challengeFilterChoices(activeChallenges(), state.filters, host.getData().categories);
  const select = (key, label) =>
    `<select id="explorer-filter-${key}" data-explorer-filter="${key}" aria-label="${label}">${options(choices[key], state.filters[key])}</select>`;
  const html = `<div class="explorer-bar">
      <strong title="${esc(SHORTCUTS)}">Explorer</strong>
      <div class="explorer-tools">
        ${full ? tool('filter', 'filter', filtering ? 'Filter challenges (on)' : 'Filter challenges', `aria-expanded="${state.panel === 'filter'}" ${filtering ? 'data-on' : ''}`) : ''}
        ${full ? tool('sort', 'sort', 'Sort challenges', `aria-expanded="${state.panel === 'sort'}"`) : ''}
        ${tool('expand', 'expand', 'Expand all')}
        ${tool('collapse', 'collapse', 'Collapse all')}
        ${phone.matches ? '' : tool('lock', state.locked ? 'locked' : 'unlocked', state.locked ? 'Unlock explorer' : 'Lock explorer open', `aria-pressed="${state.locked}"`)}
        ${tool('link', state.linked ? 'linked' : 'unlinked', state.linked ? 'Linked with the open challenge (click to unlink)' : 'Link with the open challenge', `aria-pressed="${state.linked}"`)}
      </div>
    </div>
    ${inChallenge ? `<div class="explorer-scope" role="group" aria-label="Explorer contents">
      <button type="button" data-explorer-scope="challenge" aria-pressed="${!full}">This challenge</button>
      <button type="button" data-explorer-scope="full" aria-pressed="${full}">All challenges</button>
    </div>` : ''}
    ${full && state.panel === 'filter' ? `<div class="explorer-options" role="search" aria-label="Filter explorer challenges">
      <input type="search" id="explorer-filter-search" data-explorer-filter="search" placeholder="Search challenges…" aria-label="Search challenges in the explorer">
      ${select('module', 'Discipline')}${select('category', 'Category')}${select('difficulty', 'Difficulty')}${select('dates', 'Other filters')}
      ${filtering ? '<button type="button" class="text-button" data-explorer-action="clear">Clear filters</button>' : ''}
    </div>` : ''}
    ${full && state.panel === 'sort' ? `<div class="explorer-options"><select id="explorer-sort" data-explorer-sort aria-label="Sort explorer challenges">${options(SORTS, state.sort)}</select></div>` : ''}`;
  if (html === headMarkup) return;
  headMarkup = html;
  const head = panel.querySelector('.explorer-head');
  const focused = head.contains(document.activeElement) ? document.activeElement : null;
  const focusTarget = focused?.id ? `#${focused.id}` : focused?.dataset.explorerAction ? `[data-explorer-action="${focused.dataset.explorerAction}"]` : focused?.dataset.explorerScope ? `[data-explorer-scope="${focused.dataset.explorerScope}"]` : '';
  const selection = focused?.type === 'search' ? [focused.selectionStart, focused.selectionEnd] : null;
  head.innerHTML = html;
  const search = head.querySelector('[data-explorer-filter="search"]');
  if (search) search.value = state.filters.search;
  if (focusTarget) {
    const next = head.querySelector(focusTarget);
    next?.focus({ preventScroll: true });
    if (selection) next?.setSelectionRange(...selection);
  }
}

function listedChallenges() {
  return orderChallenges(filterChallenges(activeChallenges(), state.filters), state.sort);
}

function visibleChallenges() {
  if (state.scope === 'challenge') {
    const { challengeId } = host.getView();
    return host.getData().challenges.filter((row) => row.id === challengeId && !row.deletedAt);
  }
  return listedChallenges();
}

const linked = () => (state.linked && workspace?.link && host.getView().challengeId ? workspace.link : null);

// Items the open page can show. Their expansion is shared while linked.
function sharedItems(childrenOf = indexEntries(host.getData().entries)) {
  const shared = new Set();
  const { challengeId } = host.getView();
  const visit = (parentId) => {
    for (const entry of childrenOf(challengeId, parentId)) {
      if (entry.type !== 'item' || shared.has(entry.id)) continue;
      shared.add(entry.id);
      visit(entry.id);
    }
  };
  if (linked()) visit(linked().level());
  return shared;
}

function revealRow(row, up = false) {
  if (!row) return;
  const below = up ? null : row.parentElement.lastElementChild;
  reveal(row, { below: below === row ? null : below, scroller: panel.querySelector('.explorer-body') });
}

function centre(area, row) {
  const body = panel.querySelector('.explorer-body');
  const view = body.getBoundingClientRect();
  let box = area.getBoundingClientRect();
  // A tree taller than the explorer centres on the marked row, or starts at its top.
  if (box.height > view.height - 16) {
    const mark = row?.getBoundingClientRect();
    if (mark && mark.bottom - box.top > view.height / 2) box = mark;
    else { body.scrollTop += box.top - view.top - 8; return; }
  }
  body.scrollTop += box.top + box.height / 2 - (view.top + view.height / 2);
}

// Marks the entries selected on the page. Without a selection the open place stays marked.
function paintSelection(scroll = false) {
  const shared = linked();
  const ids = new Set(shared ? shared.selected() : []);
  const lead = shared?.lead();
  let target = null;
  for (const node of links()) {
    const row = node.parentElement;
    const on = ids.has(node.dataset.explorerEntry);
    row.classList.toggle('is-selected', on);
    row.classList.toggle('is-cursor', Boolean(cursor) && !on && locationKey(placeOf(node)) === locationKey(cursor));
    if (on && node.dataset.explorerEntry === lead) target = row;
  }
  panel.classList.toggle('has-selection', ids.size > 0);
  if (scroll) revealRow(target);
}

export function syncExplorerSelection() {
  if (following || !panel || !isVisible() || !linked()) return;
  cursor = null;
  paintSelection(true);
}

function renderBody(current) {
  const data = host.getData();
  const revealed = revealCurrent(current);
  const challenges = visibleChallenges();
  const childrenOf = indexEntries(data.entries);
  const shared = linked();
  if (shared) {
    const open = shared.expanded();
    for (const id of sharedItems(childrenOf)) {
      if (open.has(id)) expanded.add(id); else expanded.delete(id);
    }
  }
  const body = panel.querySelector('.explorer-body');
  const scroll = body.scrollTop;
  const focused = body.contains(document.activeElement) ? document.activeElement.dataset : null;
  body.innerHTML = challenges.length ? treeMarkup({
    challenges,
    childrenOf,
    sortFor: (challenge, parentId) => savedSort(data.moduleData, getChallengeModuleId(challenge), challenge.id, parentId),
    moduleIdOf: getChallengeModuleId,
    challengeIcon: (challenge) => {
      const id = getChallengeModuleId(challenge);
      return `<span class="explorer-icon" style="--icon:${challengeIconColor(challenge)}" title="${esc(getModule(id)?.name || id)}" aria-hidden="true">${esc(getModule(id)?.guide?.icon || '◆')}</span>`;
    },
    expanded,
    current,
    single: state.scope === 'challenge',
    linked: shared && state.scope === 'full' ? current?.challengeId : null,
    isCut,
  }) : `<p class="explorer-empty">${hasChallengeFilters(state.filters) ? 'No matching challenges.' : 'No active challenges.'}</p>`;
  body.scrollTop = scroll;
  if (focused?.explorerToggle) {
    [...body.querySelectorAll('[data-explorer-toggle]')].find((node) => node.dataset.explorerToggle === focused.explorerToggle)?.focus({ preventScroll: true });
  }
  const link = focused?.explorerChallenge ? { challengeId: focused.explorerChallenge, entryId: focused.explorerEntry || null } : keepFocus;
  if (link) findLink(link)?.focus({ preventScroll: true });
  paintSelection();
  const row = body.querySelector('.is-selected') || body.querySelector('.is-current');
  const area = body.querySelector('li.is-linked');
  if (area && centreNext) centre(area, row);
  else if (revealed && !following) revealRow(row, upward);
  if (!current || current.highlight || workspace) centreNext = false;
}

const placeOf = (link) => ({ challengeId: link.dataset.explorerChallenge, entryId: link.dataset.explorerEntry || null });
const links = () => [...panel.querySelectorAll('.explorer-link')];
const findLink = ({ challengeId, entryId }) => links().find((node) => node.dataset.explorerChallenge === challengeId && (node.dataset.explorerEntry || null) === (entryId || null));
const entryById = (id) => host.getData().entries.find((row) => row.id === id && !row.deletedAt);

// Entries dragged from the syllabus can be dropped on a challenge or Item here.
export function setDraggedEntries(ids) {
  dragged = ids;
  panel?.querySelectorAll('.drop-into, .drop-refused').forEach((node) => node.classList.remove('drop-into', 'drop-refused'));
}

function dropTarget(event) {
  if (!canAuthor()) return null;
  const row = event.target.closest?.('.explorer-row');
  if (!dragged || !row || !workspace?.drop) return null;
  const { challengeId, entryId } = placeOf(row.querySelector('.explorer-link'));
  if (entryId && entryById(entryId)?.type !== 'item') return null;
  const destination = { challengeId, parentId: entryId };
  return { row, destination, problem: moveProblem(host.getData(), dragged, destination) };
}

function onDragOver(event) {
  if (!dragged) return;
  const target = dropTarget(event);
  panel.querySelectorAll('.drop-into, .drop-refused').forEach((node) => { if (node !== target?.row) node.classList.remove('drop-into', 'drop-refused'); });
  const body = panel.querySelector('.explorer-body');
  const box = body.getBoundingClientRect();
  if (event.clientY < box.top + 30) body.scrollTop -= 8;
  else if (event.clientY > box.bottom - 30) body.scrollTop += 8;
  if (!target) return;
  // Refused destinations still accept the drop so that the reason can be shown.
  event.preventDefault();
  target.row.classList.toggle('drop-into', !target.problem);
  target.row.classList.toggle('drop-refused', Boolean(target.problem));
}

function onDrop(event) {
  const target = dropTarget(event);
  if (!target) return;
  event.preventDefault();
  const ids = dragged;
  setDraggedEntries(null);
  if (target.problem) { showToast(target.problem, 'info'); return; }
  openBranch(target.destination);
  workspace.drop(ids, target.destination).catch((error) => showToast(error.message, 'error'));
}

function openBranch({ challengeId, parentId }) {
  expanded.add(parentId || challengeKey(challengeId));
  if (parentId && challengeId === host.getView().challengeId) linked()?.expand([parentId], true, false);
}

const hold = (mode, id) => holdEntries(mode, host.getData().entries, [id]);
const pasteTarget = ({ challengeId, entryId }) => {
  const entry = entryId && entryById(entryId);
  return { challengeId, parentId: !entry ? null : entry.type === 'item' ? entry.id : entry.parentId || null };
};

async function pasteAt(place) {
  const destination = pasteTarget(place);
  try {
    if (workspace?.paste) await workspace.paste(destination, () => openBranch(destination));
    else if (await pasteEntries(destination)) {
      openBranch(destination);
      await host.refreshData?.();
    }
    refreshExplorer();
  } catch (error) { showToast(error.message, 'error'); }
}

// Entry actions run inside the entry's own challenge.
async function entryAction(action, { challengeId, entryId }) {
  try {
    if (currentLocation()?.challengeId !== challengeId) {
      if (workspace && !(await workspace.leave())) return;
      openingEntry = true;
      try { await host.openChallenge(challengeId, entryById(entryId)?.parentId || null); } finally { openingEntry = false; refreshExplorer(); }
    }
    if (phone.matches) { state.open = false; refreshExplorer(); }
    await workspace?.act?.(action, entryId);
  } catch (error) { showToast(error.message || 'That action could not be completed.', 'error'); }
}

async function removeChallenge(id) {
  if (currentLocation()?.challengeId === id && workspace && !(await workspace.leave())) return;
  await host.deleteChallenge?.(id);
}

function showRowMenu(row, at) {
  const place = placeOf(row.querySelector('.explorer-link'));
  const twisty = row.querySelector('[data-explorer-toggle]');
  const first = [
    { label: 'Open', key: 'Enter', run: () => openFromExplorer(place.challengeId, place.entryId) },
    twisty && { label: twisty.classList.contains('is-open') ? 'Collapse' : 'Expand', run: () => toggleExpanded(twisty.dataset.explorerToggle) },
    '-',
  ];
  if (!place.entryId) {
    const actions = (host.challengeActions?.(place.challengeId) || []).filter(Boolean).map((action) => (action.danger ? { ...action, run: () => removeChallenge(place.challengeId) } : action));
    showMenu([...first, canAuthor() && heldEntries() && { label: 'Paste', key: `${MOD}+V`, run: () => pasteAt(place) }, canAuthor() && heldEntries() && '-', ...actions], at);
    return;
  }
  const entry = entryById(place.entryId);
  if (!entry) return;
  const act = (action) => () => entryAction(action, place);
  if (!canAuthor()) {
    showMenu([...first, { label: entry.completed ? 'Mark incomplete' : 'Mark complete', run: act('complete') }], at);
    return;
  }
  showMenu([...first,
    { label: 'Edit', key: 'F2', run: act('edit') },
    { label: entry.completed ? 'Mark incomplete' : 'Mark complete', run: act('complete') },
    '-',
    { label: 'Cut', key: `${MOD}+X`, run: () => hold('cut', place.entryId) },
    { label: 'Copy', key: `${MOD}+C`, run: () => hold('copy', place.entryId) },
    heldEntries() && { label: entry.type === 'item' ? 'Paste inside' : 'Paste here', key: `${MOD}+V`, run: () => pasteAt(place) },
    '-',
    { label: 'Move to…', run: act('move') },
    { label: 'Copy to…', run: act('copy') },
    { label: 'Duplicate', run: act('duplicate') },
    entry.type === 'item' && { label: 'Export item', run: act('export') },
    '-',
    { label: 'Delete', key: 'Delete', danger: true, run: act('delete') },
  ], at);
}

// Selects the row on the linked page. Only the latest of several quick moves is followed.
async function follow(place, up) {
  followNext = { place, up };
  if (following) return;
  following = true;
  try {
    while (followNext) {
      const next = followNext;
      followNext = null;
      keepFocus = next.place;
      await linked()?.select(next.place.entryId, next.up);
    }
  } catch (error) { showToast(error.message, 'error'); }
  finally { following = false; keepFocus = null; paintSelection(); }
}

function onTreeKey(event) {
  if (event.defaultPrevented) return;
  const row = event.target.closest?.('.explorer-row');
  if (!row) return;
  const clip = clipboardKey(event);
  if (clip) {
    if (!canAuthor()) return;
    const at = placeOf(row.querySelector('.explorer-link'));
    if (clip === 'v' ? !heldEntries() : !at.entryId) return;
    event.preventDefault();
    if (event.repeat) return;
    if (clip === 'v') void pasteAt(at); else hold(clip === 'c' ? 'copy' : 'cut', at.entryId);
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const link = row.querySelector('.explorer-link');
  const place = placeOf(link);
  const twisty = row.querySelector('[data-explorer-toggle]');
  const isOpen = twisty?.classList.contains('is-open');
  const all = links();
  const index = all.indexOf(link);
  const up = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
  const rest = (node) => { if (node) { node.focus({ preventScroll: true }); revealRow(node.parentElement, up); } };
  const go = (node) => {
    if (!node) return;
    rest(node);
    const to = placeOf(node);
    if (linked()?.canSelect() && to.challengeId === host.getView().challengeId) {
      cursor = null;
      void follow(to, up);
    } else {
      cursor = to;
      paintSelection();
    }
  };
  const twist = () => { toggleExpanded(twisty.dataset.explorerToggle); rest(findLink(place)); };
  const fail = (error) => showToast(error.message, 'error');
  const here = currentLocation();
  const shared = here && place.challengeId === here.challengeId && linked()?.canSelect() ? linked() : null;
  switch (event.key) {
    case 'ArrowUp': case 'ArrowDown': case 'Home': case 'End': {
      const next = nextIndex(all, index, event.key);
      // Above the first entry of the open level, the selection is cleared.
      if (event.key === 'ArrowUp' && shared && place.entryId && shared.selected().length) {
        const before = all[index - 1];
        if (before && locationKey(placeOf(before)) === locationKey(here)) {
          if (!event.repeat) { rest(before); void follow(here, true); }
          break;
        }
      }
      if (next === index && event.key.startsWith('Arrow')) nudge(up ? -1 : 1, panel.querySelector('.explorer-body'));
      else go(all[next]);
      break;
    }
    case 'ArrowRight': {
      if (event.shiftKey) return;
      if (event.repeat || following) break;
      const isHere = locationKey(place) === locationKey(here);
      if (isHere && shared) {
        // The level is already open, so continue with its first entry.
        const child = row.parentElement.querySelector(':scope > ul .explorer-link');
        if (!child) { if (twisty && !isOpen) twist(); break; }
        const to = placeOf(child);
        rest(child);
        if (entryById(to.entryId)?.type === 'item') { setExpanded([to.entryId], true); refreshExplorer(); void follow(to, false); }
        else void openFromExplorer(to.challengeId, to.entryId);
      } else if (twisty && !isOpen) twist();
      else if (!isHere) void openFromExplorer(place.challengeId, place.entryId);
      break;
    }
    case 'ArrowLeft':
      if (event.shiftKey) return;
      if (!event.repeat) treeBack(row);
      break;
    case 'F2':
      if (place.entryId) entryAction('edit', place); else host.editChallenge?.(place.challengeId);
      break;
    case 'Delete':
      if (place.entryId) entryAction('delete', place); else removeChallenge(place.challengeId).catch(fail);
      break;
    case 'ContextMenu': case 'F10':
      if (event.key === 'F10' && !event.shiftKey) return;
      showRowMenu(row, link); break;
    default: return;
  }
  event.preventDefault();
}

const restOn = (place) => {
  const node = findLink(place);
  if (!node) return;
  node.focus({ preventScroll: true });
  revealRow(node.parentElement, true);
};

// Collapses one container, then clears the selection, then goes back.
function treeBack(row) {
  if (following || openingEntry) return;
  const place = placeOf(row.querySelector('.explorer-link'));
  const here = currentLocation();
  const shared = here && place.challengeId === here.challengeId && linked()?.canSelect() ? linked() : null;
  const parentRow = row.parentElement.parentElement.closest('li')?.querySelector(':scope > .explorer-row');
  const parent = parentRow && placeOf(parentRow.querySelector('.explorer-link'));
  const isOpen = row.querySelector('[data-explorer-toggle]')?.classList.contains('is-open');
  const collapse = (to) => {
    setExpanded([to.entryId || challengeKey(to.challengeId)], false);
    refreshExplorer();
    restOn(to);
  };

  if (shared) {
    const level = shared.level();
    if (place.entryId && place.entryId !== level && sharedItems().has(place.entryId) && isOpen) { collapse(place); return; }
    if (place.entryId && place.entryId !== level && parent?.entryId && parent.entryId !== level && sharedItems().has(parent.entryId)) {
      setExpanded([parent.entryId], false);
      refreshExplorer();
      restOn(parent);
      void follow(parent, true);
      return;
    }
    if (shared.selected().length) { restOn(here); void follow(here, true); return; }
    void backFromTree();
    return;
  }

  const inActivity = here && place.challengeId === here.challengeId && linked();
  if (inActivity && locationKey(place) === locationKey(here)) { void backFromTree(); return; }
  // Top-level challenges stay expanded on the home page, so the next step closes the explorer.
  const keepChallenges = host.getView().view === 'home';
  if (isOpen && (place.entryId || !keepChallenges)) { collapse(place); return; }
  if (parent && (parent.entryId || (state.scope === 'full' && !keepChallenges))) {
    collapse(parent);
    cursor = parent;
    paintSelection();
    return;
  }
  if (cursor && !row.classList.contains('is-current')) {
    cursor = null;
    paintSelection();
    const marked = panel.querySelector('.explorer-row.is-current .explorer-link');
    if (marked) restOn(placeOf(marked)); else document.querySelector('#app')?.focus({ preventScroll: true });
    return;
  }
  void backFromTree();
}

async function backFromTree() {
  const before = currentLocation();
  if (!stepBack() || !before || !isVisible()) return;
  // Keep the keyboard in the explorer on the row just left.
  for (let i = 0; i < 20 && locationKey(currentLocation()) === locationKey(before); i += 1) {
    if (document.querySelector('#modal-root .dialog')) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  if (locationKey(currentLocation()) === locationKey(before)) return;
  await new Promise((resolve) => setTimeout(resolve, 50));
  if (isVisible()) restOn(findLink(before) ? before : currentLocation() || before);
}

// Esc pressed inside the explorer follows the same steps as the left arrow.
export function escapeExplorer(event) {
  if (!panel || !isVisible()) return false;
  // On phones the explorer covers the page.
  if (phone.matches) { runAction('close'); return true; }
  const row = event.target.closest?.('.explorer-row');
  if (!row) return false;
  treeBack(row);
  return true;
}

// The last step back, available only on the home page.
export function closeExplorerAtHome() {
  if (!panel || !isVisible() || isLocked() || host.getView().view !== 'home') return false;
  runAction('close');
  return true;
}

export function refreshExplorer() {
  if (!panel) return;
  const { challengeId } = host.getView();
  if (challengeId !== lastChallengeId) {
    // A challenge opened from the full explorer keeps the full explorer in place.
    if (!challengeId) {
      state.scope = 'full';
      highlighted = lastChallengeId;
    } else if (!openingEntry) state.scope = 'challenge';
    lastChallengeId = challengeId;
    centreNext = true;
    cursor = null;
  }
  const current = currentLocation();
  if (locationKey(current) !== lastTracked && !following) cursor = null;
  trackLocation(current);
  const visible = isVisible();
  shell.classList.toggle('explorer-open', visible);
  shell.classList.toggle('explorer-locked', isLocked());
  // On phones the panel covers the page, so keep the spacing to avoid a jump.
  shell.classList.toggle('has-explorer-button', isAvailable() && (!visible || phone.matches));
  // Except on phones, the button stays in place and also closes the explorer.
  openButton.hidden = !isAvailable() || (visible && phone.matches);
  openButton.classList.toggle('is-open', visible);
  openButton.setAttribute('aria-expanded', String(visible));
  openButton.setAttribute('aria-label', visible ? 'Close file explorer' : 'Open file explorer');
  openButton.title = visible ? 'Close file explorer' : 'Open file explorer (Ctrl+Shift+E)';
  panel.inert = !visible;
  updateContentsButtons();
  if (!visible) return;
  renderHead(Boolean(challengeId));
  renderBody(current || (highlighted ? { challengeId: highlighted, entryId: null, highlight: true } : null));
}

function toggleExpanded(key) {
  setExpanded([key], !expanded.has(key));
  refreshExplorer();
}

function setExpanded(keys, open) {
  const shared = sharedItems();
  const mine = keys.filter((key) => shared.has(key));
  for (const key of keys) { if (open) expanded.add(key); else expanded.delete(key); }
  if (mine.length) linked().expand(mine, open);
}

async function openFromExplorer(challengeId, entryId) {
  if (openingEntry) return;
  const current = currentLocation();
  const sameChallenge = current?.challengeId === challengeId;
  if (sameChallenge && current.entryId === entryId) {
    const key = entryId || challengeKey(challengeId);
    const expandable = entryId ? host.getData().entries.find((row) => row.id === entryId)?.type === 'item' : state.scope === 'full';
    if (expandable) toggleExpanded(key);
    return;
  }
  openingEntry = true;
  // Keyboard users stay in the tree after opening something.
  const focusedLink = document.activeElement?.closest?.('.explorer-link');
  if (focusedLink && focusedLink.matches(':focus-visible')) keepFocus = { challengeId, entryId };
  try {
    if (sameChallenge && workspace) {
      if (!(await workspace.open(entryId || 'root'))) return;
    } else {
      if (workspace && !(await workspace.leave())) return;
      await host.openChallenge(challengeId, entryId);
    }
    window.scrollTo(0, 0);
    if (phone.matches) state.open = false;
  } catch (error) {
    showToast(error.message || 'Could not open this entry.', 'error');
  } finally {
    openingEntry = false;
    refreshExplorer();
    keepFocus = null;
  }
}

function runAction(action) {
  if (action === 'close') state.open = false;
  else if (action === 'lock') {
    state.locked = !state.locked;
    state.open = true;
    savePreferences();
  } else if (action === 'link') {
    state.linked = !state.linked;
    savePreferences();
    cursor = null;
    if (state.linked) { lastCurrent = ''; centreNext = true; }
  } else if (action === 'filter' || action === 'sort') {
    state.panel = state.panel === action ? '' : action;
  } else if (action === 'clear') state.filters = emptyChallengeFilters();
  else if (action === 'expand' || action === 'collapse') {
    setExpanded(expandableKeys(visibleChallenges(), indexEntries(host.getData().entries)), action === 'expand');
  }
  refreshExplorer();
  const search = panel.querySelector('[data-explorer-filter="search"]');
  if (action === 'clear') {
    if (search) search.value = '';
    search?.focus();
  } else if (action === 'filter' && !phone.matches) search?.focus();
  else if (action === 'close' && !openButton.hidden) openButton.focus({ preventScroll: true });
}

function onPanelClick(event) {
  const target = event.target.closest('button');
  if (!target || target.disabled) return;
  const { explorerAction, explorerScope, explorerToggle, explorerChallenge, explorerEntry } = target.dataset;
  if (explorerAction) runAction(explorerAction);
  else if (explorerScope) {
    if (state.scope === explorerScope) return;
    state.scope = explorerScope;
    lastCurrent = '';
    centreNext = true;
    refreshExplorer();
  } else if (explorerToggle) toggleExpanded(explorerToggle);
  else if (explorerChallenge) void openFromExplorer(explorerChallenge, explorerEntry || null);
}

function onPanelInput(event) {
  const key = event.target.dataset.explorerFilter;
  if (key) state.filters[key] = event.target.value;
  else if (event.target.matches('[data-explorer-sort]')) {
    state.sort = event.target.value;
    savePreferences();
  } else return;
  refreshExplorer();
}

async function goHomeFromJump(challengeId) {
  if (workspace && !(await workspace.leave())) return;
  state.open = true;
  await host.goHome();
  highlighted = challengeId;
  window.scrollTo(0, 0);
}

function highlightChallenge(id) {
  highlighted = id;
  refreshExplorer();
  // Focus lets Enter open the challenge and lets screen readers announce it.
  panel.querySelector('.explorer-row.is-current .explorer-link')?.focus({ preventScroll: true });
}

async function jump(direction) {
  if (openingEntry) return;
  const data = host.getData();
  const current = currentLocation();
  const childrenOf = indexEntries(data.entries);
  const target = jumpTarget({
    direction,
    location: current && { challengeId: current.challengeId, entry: data.entries.find((row) => row.id === current.entryId) || null },
    highlighted,
    challenges: listedChallenges(),
    childrenOf(challengeId, parentId) {
      const moduleId = getChallengeModuleId(data.challenges.find((row) => row.id === challengeId));
      return sortEntries(childrenOf(challengeId, parentId), savedSort(data.moduleData, moduleId, challengeId, parentId));
    },
    lastVisited,
  });
  if (!target) return;
  upward = direction === 'previous' || direction === 'up';
  try { await arrive(target); } finally { upward = false; }
}

async function arrive(target) {
  if (target.open) await openFromExplorer(target.open, target.entryId);
  else if (target.home) {
    openingEntry = true;
    try {
      await goHomeFromJump(target.highlight);
    } catch (error) {
      showToast(error.message || 'Could not return to the homepage.', 'error');
    } finally {
      openingEntry = false;
      refreshExplorer();
    }
  } else highlightChallenge(target.highlight);
}

function canJump() {
  if (shell.hidden || shell.inert || !isAvailable() || document.querySelector('#modal-root .dialog')) return false;
  // Outside a challenge the keys move the explorer's highlight, so it must be visible.
  return Boolean(host.getView().challengeId) || isVisible();
}

async function runJumps() {
  if (jumping) return;
  jumping = true;
  try {
    while (pressed.length) {
      const { direction, at } = pressed.shift();
      if (performance.now() - at > PRESS_EXPIRES_MS || !canJump()) continue;
      lastJumpAt = performance.now();
      await jump(direction);
    }
  } finally {
    jumping = false;
  }
}

function onJumpKey(event) {
  const direction = jumpDirection(event, IS_MAC);
  if (!direction || event.defaultPrevented || !canJump()) return;
  if (event.target?.isContentEditable || event.target?.closest?.('input:not([type="radio"], [type="checkbox"]), textarea, [contenteditable="true"]')) return;
  event.preventDefault();
  // Every press counts. A held key only continues once the last step is done, so releasing it stops at once.
  if (event.repeat && (jumping || performance.now() - lastJumpAt < HOLD_STEP_MS)) return;
  pressed.push({ direction, at: performance.now() });
  void runJumps();
}

export function isExplorerShortcut(event) {
  if (event.defaultPrevented || event.repeat || !event.shiftKey || event.altKey || event.metaKey) return false;
  // Keyboards for other scripts report their own letter for the E key.
  if (event.key?.toLowerCase() !== 'e' && !(event.key?.charCodeAt(0) > 127 && event.code === 'KeyE')) return false;
  if (event.target?.isContentEditable || event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return false;
  return !document.querySelector('#modal-root .dialog');
}

function onShortcut(event) {
  if (shell.hidden || shell.inert || !isAvailable() || !isExplorerShortcut(event)) return;
  if (!event.ctrlKey && !host.getView().challengeId) return;
  event.preventDefault();
  toggleExplorer(event.ctrlKey ? 'full' : 'challenge');
}

// The open syllabus reports its position and decides whether it is safe to leave.
export function attachExplorerWorkspace(next) {
  workspace = next;
  return () => { if (workspace === next) workspace = null; };
}

export function startExplorer(options) {
  host = options;
  shell = document.querySelector('#app-shell');
  panel = document.createElement('aside');
  panel.id = 'file-explorer';
  panel.className = 'file-explorer';
  panel.setAttribute('aria-label', 'File explorer');
  panel.innerHTML = '<div class="explorer-head"></div><nav class="explorer-body" aria-label="Challenges and contents"></nav>';
  const backdrop = document.createElement('div');
  backdrop.className = 'explorer-backdrop';
  openButton = document.createElement('button');
  openButton.type = 'button';
  openButton.id = 'explorer-button';
  openButton.className = 'explorer-button';
  openButton.title = 'Open file explorer (Ctrl+Shift+E)';
  openButton.setAttribute('aria-label', 'Open file explorer');
  openButton.setAttribute('aria-controls', panel.id);
  openButton.innerHTML = UI_ICONS.explorer;
  shell.querySelector('#app').before(openButton, backdrop, panel);

  openButton.addEventListener('click', () => {
    // However the explorer was opened, a second click closes it.
    if (isVisible()) {
      toggleExplorer(state.scope);
      return;
    }
    toggleExplorer('full');
    (panel.querySelector('.explorer-row.is-current .explorer-link') || panel.querySelector('.explorer-link') || panel.querySelector('[data-explorer-action="link"]'))?.focus({ preventScroll: true });
  });
  backdrop.addEventListener('click', () => runAction('close'));
  panel.addEventListener('click', onPanelClick);
  panel.addEventListener('input', onPanelInput);
  panel.addEventListener('keydown', onTreeKey);
  panel.addEventListener('contextmenu', (event) => {
    const row = event.target.closest('.explorer-row');
    if (!row || event.shiftKey) return;
    event.preventDefault();
    showRowMenu(row, event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : row);
  });
  panel.addEventListener('dragover', onDragOver);
  panel.addEventListener('drop', onDrop);
  panel.addEventListener('dragleave', (event) => {
    if (!panel.contains(event.relatedTarget)) panel.querySelectorAll('.drop-into, .drop-refused').forEach((node) => node.classList.remove('drop-into', 'drop-refused'));
  });
  document.addEventListener('click', (event) => {
    if (event.target.closest?.('[data-tree-toggle]')) toggleExplorer('challenge');
  });
  document.addEventListener('keydown', onShortcut);
  document.addEventListener('keydown', onJumpKey);
  document.addEventListener('learnium-clipboard', refreshExplorer);
  phone.addEventListener('change', () => {
    if (phone.matches) state.open = false;
    refreshExplorer();
  });
}
