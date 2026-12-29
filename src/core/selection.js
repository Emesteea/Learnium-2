import './selection.css';
import { appRoot, closeDialog, openDialog, showToast } from './dom.js';
import { escapeHtml as esc } from './utils.js';
import { nextIndex, rangeBetween } from './selection-nav.js';

// Shared selection for cards, rows, and tiles: click selects, double click or Enter opens,
// right click shows options, and arrow keys move. Touch and narrow screens open with one tap.

const narrow = window.matchMedia('(max-width: 760px), (hover: none) and (pointer: coarse)');
const CONTROLS = 'a, button, input, select, textarea, label, summary, [contenteditable="true"], [role="button"], .view-details, .floating-menu';
const TYPING = 'input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="range"]), textarea, select, [contenteditable]:not([contenteditable="false"]), .cm-editor';
const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

const memory = new Map();
let current = null;
let menu = null;
let pointer = 'mouse';
let overlayAtKey = null;
let backHandler = null;
let closeOverlay = null;

const report = (error) => showToast(error?.message || 'That action could not be completed.', 'error');
const run = (action, ...args) => { try { Promise.resolve(action(...args)).catch(report); } catch (error) { report(error); } };
const live = () => (current?.root.isConnected ? current : null);
const typing = (target) => Boolean(target?.isContentEditable || target?.closest?.(TYPING));
const dialogOpen = () => Boolean(document.querySelector('#modal-root .dialog'));

/* ---------- Context menu ---------- */

export function closeMenu(focus = false) {
  if (!menu) return;
  const { node, opener } = menu;
  menu = null;
  node.remove();
  if (focus && opener?.isConnected) opener.focus({ preventScroll: true });
}

// items: [{ label, run, key, danger, attr, icon }] with '-' for a divider. `at` is { x, y } or an element.
export function showMenu(items, at, { label = 'Options', className = '' } = {}) {
  closeMenu();
  document.querySelectorAll('.floating-menu').forEach((node) => node.remove());
  const rows = items.filter(Boolean).filter((item, i, all) => item !== '-' || (i > 0 && i < all.length - 1 && all[i - 1] !== '-'));
  if (!rows.length) return null;
  const node = document.createElement('div');
  node.className = `floating-menu context-menu ${className}`.trim();
  node.setAttribute('role', 'menu');
  node.setAttribute('aria-label', label);
  for (const item of rows) {
    if (item === '-') { node.append(document.createElement('hr')); continue; }
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'menuitem');
    if (item.attr) button.setAttribute(item.attr, '');
    if (item.danger) button.className = 'menu-danger';
    button.innerHTML = `<span class="menu-label">${item.icon ? `${item.icon} ` : ''}${esc(item.label)}</span>`;
    // The shortcut is drawn by CSS so that it stays out of the button's text.
    if (item.key) { button.dataset.shortcut = item.key; button.setAttribute('aria-keyshortcuts', item.key); }
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      closeMenu();
      run(item.run);
    });
    node.append(button);
  }
  (document.querySelector('#app-shell') || document.body).append(node);
  const anchored = at instanceof Element;
  const box = anchored ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y };
  const bottom = innerHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bottom-nav')) || 0) - 8;
  const width = node.offsetWidth;
  const height = node.offsetHeight;
  const left = anchored ? box.right - width : box.left;
  let top = anchored ? box.bottom + 4 : box.top;
  if (top + height > bottom) top = Math.max(8, anchored ? box.top - height - 4 : bottom - height);
  node.style.left = `${Math.max(8, Math.min(left, innerWidth - width - 8))}px`;
  node.style.top = `${top}px`;
  menu = { node, opener: anchored ? at : document.activeElement, at: performance.now() };
  node.querySelector('button')?.focus({ preventScroll: true });
  return node;
}

function menuKey(event) {
  const buttons = [...menu.node.querySelectorAll('button')];
  const index = buttons.indexOf(document.activeElement);
  let next = -1;
  if (event.key === 'ArrowDown') next = (index + 1) % buttons.length;
  else if (event.key === 'ArrowUp') next = (index - 1 + buttons.length) % buttons.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = buttons.length - 1;
  else if (event.key === 'Tab') closeMenu(true);
  if (next < 0) return;
  event.preventDefault();
  buttons[next].focus();
}

/* ---------- Toolbar and side panel helpers ---------- */

const svg = (body) => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
export const selectButton = () => `<button type="button" class="button button-secondary select-toggle" data-select-toggle aria-pressed="false" title="Select several">${svg('<rect x="2" y="2" width="12" height="12" rx="2"/><path d="m5 8.2 2 2 4-4.4"/>')}<span>Select</span></button>`;

export const sideFacts = (rows) => {
  const shown = rows.filter(([, value]) => value !== '' && value != null);
  return shown.length ? `<dl class="side-facts">${shown.map(([name, value]) => `<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>` : '';
};
export const sideHead = (label) => `<div class="side-head"><span class="small-muted">${label}</span><button type="button" class="icon-button" data-side-close aria-label="Close preview" title="Close preview (Esc)">×</button></div>`;
export const sideProgress = (percent, text) => `<div class="side-progress"><strong>${percent}%</strong><span>${esc(text)}</span></div><span class="challenge-card-track" aria-hidden="true"><i style="width:${percent}%"></i></span>`;
export const countBy = (rows, keyOf) => {
  const counts = new Map();
  for (const row of rows) { const key = keyOf(row); counts.set(key, (counts.get(key) || 0) + 1); }
  return [...counts].sort((a, b) => b[1] - a[1]);
};
export const withSide = (html, label = 'Overview and preview') => `<div class="syllabus-layout page-layout"><div class="page-main">${html}</div><aside class="syllabus-side" aria-label="${label}"></aside></div>`;

// Fills a side panel and connects its buttons. `actions` maps data-side values to functions.
export function fillSide(side, html, actions = {}) {
  if (!side) return;
  side.innerHTML = html;
  side.querySelector('[data-side-close]')?.addEventListener('click', () => live()?.clear(true));
  side.querySelectorAll('[data-side]').forEach((button) => button.addEventListener('click', () => run(actions[button.dataset.side], button.dataset.sideId)));
}

/* ---------- Selection ---------- */

export function forgetSelections(prefix) {
  for (const key of memory.keys()) if (key.startsWith(prefix)) memory.delete(key);
}

// Marks the place being left so that returning to its parent shows where the user was.
export function rememberSelection(key, id) {
  if (narrow.matches) return;
  const saved = memory.get(key);
  memory.set(key, { ids: [id], anchor: id, cursor: id, multi: false, scroll: saved?.scroll ?? null, reveal: true });
}

/**
 * options: key, root, item (selector), id(el), handle (selector, or null when the item itself is the control),
 * open(id, el), grid(), changed(ids, api), menu(ids, el) -> items or (at) => void,
 * bulk(ids) -> items (enables multi-select), edit(id), remove(ids), tree(id, key) -> boolean | id,
 * toolbar (element holding [data-select-toggle]), title(el).
 */
export function bindSelection(options) {
  if (current) current.dispose();
  const { key, root, item, id: idOf, handle, bulk } = options;
  const saved = memory.get(key) || {};
  const state = { ids: new Set(saved.ids || []), anchor: saved.anchor || null, cursor: saved.cursor || null, multi: Boolean(bulk && saved.multi), scroll: saved.scroll ?? null };
  if (narrow.matches && !state.multi && state.ids.size < 2) state.ids.clear();
  const listeners = new AbortController();
  const on = (type, fn, capture = false) => root.addEventListener(type, fn, { capture, signal: listeners.signal });
  const elements = () => [...root.querySelectorAll(item)];
  const all = () => elements().map(idOf);
  const find = (id) => elements().find((el) => idOf(el) === id) || null;
  const control = (el) => (handle ? el.querySelector(handle) || el : el);
  const selected = () => all().filter((id) => state.ids.has(id));
  const save = () => memory.set(key, { ids: [...state.ids], anchor: state.anchor, cursor: state.cursor, multi: state.multi, scroll: state.scroll });
  const toggle = bulk ? (options.toolbar || appRoot).querySelector('[data-select-toggle]') : null;
  let bar = null;
  let busy = false;

  function drawBar(ids) {
    const shown = Boolean(bulk) && (state.multi || ids.length > 1);
    document.documentElement.classList.toggle('has-selection-bar', shown);
    if (!shown) { bar?.remove(); bar = null; return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'selection-bar';
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', 'Selection');
      (document.querySelector('#app-shell') || document.body).append(bar);
    }
    const focused = bar.contains(document.activeElement) ? document.activeElement.dataset.bar : null;
    bar.innerHTML = `<strong aria-live="polite">${ids.length} selected</strong><div class="selection-actions"></div><div class="selection-manage"></div>`;
    const add = (place, name, label, action, { danger, disabled, primary } = {}) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `button button-small ${danger ? 'button-danger' : primary ? 'button-primary' : 'button-secondary'}`;
      button.dataset.bar = name;
      button.textContent = label;
      button.disabled = Boolean(disabled) || busy;
      button.onclick = () => run(action);
      bar.querySelector(place).append(button);
    };
    for (const action of bulk(ids).filter(Boolean)) {
      add('.selection-actions', action.id || action.label, action.label, async () => {
        busy = true;
        bar.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        try { await action.run(); } finally { busy = false; if (root.isConnected) drawBar(selected()); }
      }, { danger: action.danger, disabled: !ids.length });
    }
    add('.selection-manage', 'all', 'Select all', selectAll, { disabled: ids.length === all().length });
    add('.selection-manage', 'clear', 'Clear', () => { state.multi = true; state.ids.clear(); update(); }, { disabled: !ids.length });
    add('.selection-manage', 'done', 'Done', () => clear(), { primary: true });
    if (focused) [...bar.querySelectorAll('button')].find((b) => b.dataset.bar === focused && !b.disabled)?.focus({ preventScroll: true });
  }

  function update() {
    const present = new Set(all());
    for (const id of state.ids) if (!present.has(id)) state.ids.delete(id);
    const ids = selected();
    const boxes = Boolean(bulk) && (state.multi || ids.length > 1);
    root.classList.toggle('is-selecting', boxes);
    toggle?.setAttribute('aria-pressed', String(boxes));
    for (const el of elements()) {
      const on = state.ids.has(idOf(el));
      el.classList.add('selectable');
      el.classList.toggle('is-selected', on);
      if (on) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
      let box = el.querySelector(':scope > .select-box');
      if (boxes && !box) {
        box = document.createElement('span');
        box.className = 'select-box';
        box.setAttribute('role', 'checkbox');
        box.setAttribute('aria-label', `Select ${options.title?.(el) || control(el).textContent.trim().slice(0, 80)}`);
        el.prepend(box);
      } else if (!boxes && box) box.remove();
      if (boxes) box.setAttribute('aria-checked', String(on));
    }
    drawBar(ids);
    save();
    options.changed?.(ids, api);
  }

  function focus(id, scroll = true) {
    const el = find(id);
    if (!el) return;
    control(el).focus({ preventScroll: true });
    if (scroll) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function select(id) {
    state.ids = new Set(id == null ? [] : [id]);
    state.anchor = state.cursor = id;
    update();
  }
  function flip(id) {
    if (state.ids.has(id)) state.ids.delete(id); else state.ids.add(id);
    state.anchor = state.cursor = id;
    update();
  }
  function extend(id, keep = false) {
    const range = rangeBetween(all(), state.anchor ?? state.cursor ?? id, id);
    state.anchor ??= range[0] ?? id;
    state.ids = new Set(keep ? [...state.ids, ...range] : range);
    state.cursor = id;
    update();
  }
  function selectAll() {
    state.ids = new Set(all());
    state.cursor ??= all()[0] ?? null;
    state.anchor ??= state.cursor;
    update();
  }
  function clear(refocus = false) {
    const last = state.cursor;
    state.multi = false;
    state.ids.clear();
    state.anchor = null;
    update();
    if (refocus && last) focus(last, false);
  }
  function open(id) {
    const el = find(id);
    if (!el) return;
    state.scroll = window.scrollY;
    state.cursor = id;
    if (!narrow.matches) { state.ids = new Set([id]); state.anchor = id; state.multi = false; }
    save();
    run(options.open, id, el);
  }
  function showOptions(el, at) {
    if (!options.menu) return;
    const id = idOf(el);
    if (!state.ids.has(id)) {
      if (state.multi) flip(id); else select(id);
    }
    const ids = selected();
    if (ids.length > 1 && bulk) { showMenu(bulk(ids), at); return; }
    const items = options.menu(id, el, at);
    if (Array.isArray(items)) showMenu(items, at);
  }

  const itemAt = (target) => {
    const el = target.closest?.(item);
    return el && root.contains(el) ? el : null;
  };
  // True when the event is meant for the item itself and not for another control inside it.
  const onBody = (el, target) => {
    const inner = target.closest(CONTROLS);
    if (!inner || !el.contains(inner) || inner === el) return true;
    return Boolean(handle && inner.matches(handle));
  };

  on('mousedown', (event) => {
    const el = itemAt(event.target);
    // Stops Shift+click and double click from highlighting text.
    if (el && onBody(el, event.target) && (event.shiftKey || event.detail > 1) && !narrow.matches) event.preventDefault();
  });
  on('click', (event) => {
    const el = itemAt(event.target);
    if (!el || !onBody(el, event.target)) return;
    const id = idOf(el);
    const stop = () => { event.preventDefault(); event.stopPropagation(); };
    const mod = event.ctrlKey || event.metaKey;
    if (bulk && event.shiftKey && (state.ids.size || state.multi || !narrow.matches)) { stop(); extend(id, mod || state.multi); return; }
    if (bulk && (mod || state.multi || state.ids.size > 1)) { stop(); flip(id); return; }
    // Keyboard and assistive activation, touch, and narrow screens open at once.
    if (event.detail === 0 || pointer === 'touch' || narrow.matches) {
      if (event.detail !== 0 && (mod || event.shiftKey)) return;
      stop();
      open(id);
      return;
    }
    stop();
    if (event.detail >= 2) { open(id); return; }
    select(id);
    control(el).focus({ preventScroll: true });
  }, true);
  on('contextmenu', (event) => {
    const el = itemAt(event.target);
    if (!el || !options.menu || event.shiftKey) return;
    if (event.target.closest('input, textarea, select, .view-details')) return;
    if (window.getSelection()?.toString() && pointer === 'mouse') return;
    event.preventDefault();
    if (event.clientX || event.clientY) showOptions(el, { x: event.clientX, y: event.clientY });
    else showOptions(el, control(el));
  });
  if (toggle) toggle.onclick = () => {
    if (state.multi || state.ids.size > 1) clear();
    else { state.multi = true; update(); }
  };

  function keydown(event) {
    const target = event.target;
    const el = itemAt(target);
    const neutral = target === document.body || target === appRoot || target === document.documentElement;
    const inSide = Boolean(target.closest?.('.syllabus-side'));
    if (!el && !neutral && !inSide) return false;
    const onControl = !el || target === el || target === control(el);
    const mod = event.ctrlKey || event.metaKey;
    const ids = selected();
    const active = el ? idOf(el) : state.cursor;

    if (mod) {
      if (bulk && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'a' && !inSide) { selectAll(); return true; }
      return false;
    }
    if (event.altKey) return false;

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      if (inSide || (neutral && !ids.length && !state.multi && !options.arrowsFromPage)) return false;
      const grid = Boolean(options.grid?.());
      const list = elements();
      const index = list.findIndex((node) => idOf(node) === active);
      const sideways = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
      if (sideways && !grid) {
        if (!options.tree || index < 0 || event.shiftKey) return false;
        const result = options.tree(active, event.key);
        if (typeof result === 'string') { select(result); focus(result); }
        return Boolean(result);
      }
      const next = nextIndex(list.map((node) => node.getBoundingClientRect()), index, event.key, grid);
      if (next < 0) return false;
      const id = idOf(list[next]);
      if (bulk && event.shiftKey) {
        state.anchor ??= active ?? id;
        extend(id);
      } else if (state.multi) {
        state.cursor = id;
        save();
      } else select(id);
      focus(id);
      return true;
    }
    if (event.key === ' ' && bulk && (state.multi || ids.length > 1) && el && onControl) { flip(active); return true; }
    if (event.key === 'Enter' && !event.shiftKey && onControl && !inSide) {
      const id = el ? active : ids.length === 1 ? ids[0] : null;
      if (id == null) return false;
      if (state.multi) flip(id); else open(id);
      return true;
    }
    if ((event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) && options.menu && active && !inSide) {
      const node = find(active);
      if (!node) return false;
      showOptions(node, control(node));
      return true;
    }
    if (event.key === 'F2' && options.edit && !inSide) {
      const id = ids.length === 1 ? ids[0] : !ids.length && el ? active : null;
      if (id == null) return false;
      run(options.edit, id);
      return true;
    }
    if ((event.key === 'Delete' || (event.key === 'Backspace' && MOD === '⌘')) && options.remove && !inSide && !event.repeat) {
      if (!ids.length) return false;
      run(options.remove, ids);
      return true;
    }
    return false;
  }

  const api = {
    root, key, keydown, select, clear, open, focus, refresh: update,
    get ids() { return selected(); },
    get active() { return state.multi || state.ids.size > 0; },
    get multi() { return state.multi || state.ids.size > 1; },
    set(ids) { state.ids = new Set(ids); state.anchor = state.cursor = ids[0] ?? null; update(); },
    remember() { state.scroll = window.scrollY; save(); },
    dispose() {
      listeners.abort();
      bar?.remove();
      bar = null;
      document.documentElement.classList.remove('has-selection-bar');
      if (current === api) current = null;
    },
  };
  current = api;
  const hadFocus = options.refocus;
  update();
  if (state.scroll != null) {
    const top = state.scroll;
    state.scroll = null;
    save();
    window.scrollTo(0, top);
    requestAnimationFrame(() => { if (root.isConnected) window.scrollTo(0, top); });
    if (state.cursor && state.ids.has(state.cursor)) focus(state.cursor, false);
  } else if ((hadFocus || saved.reveal) && state.cursor && state.ids.has(state.cursor)) focus(state.cursor, Boolean(saved.reveal));
  return api;
}

export const currentSelection = live;

/* ---------- Lists that keep their own clicks, such as administration rows ---------- */

const ROW = '.community-admin-row, .admin-feedback, #admin-panel .announcement-card';
const rowLink = (row) => row.querySelector('h2 a[href], h3:not(.admin-activity-title) a[href], h3 [data-user-details]');
const rowActions = (row) => [...row.querySelectorAll('.community-actions :is(button, a[href]), :scope > :is(button, a[href])')].filter((node) => !node.disabled && node.textContent.trim());

function rowMenu(row, at) {
  const link = rowLink(row);
  const box = row.querySelector('input[type="checkbox"]');
  const actions = rowActions(row);
  const open = link?.matches('a[href]') && !actions.some((node) => node.getAttribute('href') === link.getAttribute('href'));
  const person = !open && !actions.length && row.querySelector('[data-admin-user]');
  if (person) return showMenu([{ label: `View ${person.textContent.trim()}`, run: () => person.click() }], at);
  return showMenu([
    open && { label: 'Open', key: 'Enter', run: () => link.click() },
    box && !box.disabled && { label: box.checked ? 'Deselect' : 'Select', run: () => box.click() },
    '-',
    ...actions.map((node) => ({ label: node.textContent.trim(), danger: node.matches('.button-danger, .community-danger'), run: () => node.click() })),
  ], at);
}

function focusRow(row) {
  const target = rowLink(row) || rowActions(row)[0] || row.querySelector('a[href], button, input');
  document.querySelectorAll('.is-key-row').forEach((node) => node.classList.remove('is-key-row'));
  row.classList.add('is-key-row');
  if (target) target.focus({ preventScroll: true });
  else { row.tabIndex = -1; row.focus({ preventScroll: true }); }
  row.scrollIntoView({ block: 'nearest' });
}

function rowKey(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  const target = event.target;
  const row = target.closest?.(ROW);
  if (row && (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey))) { rowMenu(row, target); return true; }
  if (event.shiftKey || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return false;
  if (target.matches?.('input[type="radio"], input[type="range"], [role="tab"]')) return false;
  const neutral = target === document.body || target === appRoot;
  if (!row && !neutral) return false;
  const rows = [...appRoot.querySelectorAll(ROW)].filter((node) => node.offsetParent);
  if (!rows.length) return false;
  focusRow(rows[nextIndex(rows, rows.indexOf(row), event.key)]);
  return true;
}

/* ---------- Global keys ---------- */

export function showShortcuts() {
  const groups = [
    ['Moving around', [['Click', 'Select and preview'], ['Double click or Enter', 'Open'], ['Right click or Shift+F10', 'Show options'], ['Arrow keys', 'Move the selection'], ['Home / End', 'First or last'], ['→ / ←', 'Expand, collapse, or go to the parent in a tree'], ['Esc', 'Close, clear the selection, then go back']]],
    ['Selecting several', [[`${MOD}+click`, 'Add or remove one'], ['Shift+click or Shift+arrow', 'Select a range'], [`${MOD}+A`, 'Select all'], ['Space', 'Toggle in selection mode']]],
    ['Actions', [['F2', 'Edit'], ['Delete', 'Delete the selection'], ['?', 'Show these shortcuts']]],
    ['Explorer', [['Ctrl+Shift+E', 'All challenges'], ['Shift+E', 'This challenge'], [`${MOD === '⌘' ? 'Option' : 'Ctrl'}+← / →`, 'Previous or next'], [`${MOD === '⌘' ? 'Option' : 'Ctrl'}+Shift+← / →`, 'Up or down a level']]],
  ];
  openDialog({ title: 'Keyboard shortcuts', body: `<div class="shortcut-help">${groups.map(([title, rows]) => `<h3>${title}</h3><dl>${rows.map(([keys, what]) => `<div><dt><kbd>${esc(keys)}</kbd></dt><dd>${esc(what)}</dd></div>`).join('')}</dl>`).join('')}</div>` });
}

function overlay() {
  if (menu) return 'menu';
  if (dialogOpen()) return 'dialog';
  if (document.querySelector('.floating-menu')) return 'floating';
  if (document.querySelector('.analysis-control-menu:not([hidden])')) return 'analysis';
  if (document.querySelector('.location-menu, .move-context-menu, #profile-menu:not([hidden]), .notification-panel')) return 'other';
  return null;
}

function escape(event) {
  const kind = overlayAtKey;
  if (kind === 'menu') closeMenu(true);
  else if (kind === 'dialog') { if (dialogOpen()) closeDialog(); }
  else if (kind === 'floating') document.querySelectorAll('.floating-menu').forEach((node) => node.remove());
  else if (kind === 'analysis') document.querySelector('.analysis-control-menu:not([hidden])').hidden = true;
  else if (kind === 'other') return;
  else {
    if (event.defaultPrevented || event.repeat || typing(event.target) || document.fullscreenElement) return;
    if (closeOverlay?.(event)) { event.preventDefault(); return; }
    const selection = live();
    if (selection?.active) { selection.clear(true); event.preventDefault(); return; }
    if (backHandler) { run(backHandler); event.preventDefault(); return; }
    const back = appRoot.querySelector('.community-back, .module-guide-back, [data-module-home]');
    if (!back || appRoot.querySelector('.announcement-composer')) return;
    back.click();
  }
  event.preventDefault();
}

// A page can supply its own Back step for Esc.
export function setBackHandler(handler) {
  backHandler = handler;
  return () => { if (backHandler === handler) backHandler = null; };
}

export function startSelection({ closeExplorer } = {}) {
  closeOverlay = closeExplorer || null;
  window.addEventListener('pointerdown', (event) => {
    pointer = event.pointerType || 'mouse';
    if (menu && !menu.node.contains(event.target)) closeMenu();
    if (!event.target.closest?.(ROW)) document.querySelectorAll('.is-key-row').forEach((node) => node.classList.remove('is-key-row'));
  }, true);
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape') overlayAtKey = overlay(); }, true);
  window.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape') { escape(event); return; }
    if (menu) { menuKey(event); return; }
    if (event.defaultPrevented || dialogOpen() || typing(event.target) || document.querySelector('.floating-menu, .location-menu')) return;
    const shell = document.querySelector('#app-shell');
    if (shell?.hidden || shell?.inert) return;
    if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Inside an activity, tools may use this key themselves.
      if (event.target.closest?.('.general-workspace, .activity-layout')) return;
      event.preventDefault();
      showShortcuts();
      return;
    }
    if (live()?.keydown(event) || rowKey(event)) event.preventDefault();
  });
  document.addEventListener('contextmenu', (event) => {
    if (event.defaultPrevented || event.shiftKey) return;
    const row = event.target.closest?.(ROW);
    if (!row || !appRoot.contains(row) || event.target.closest('input, textarea, select') || window.getSelection()?.toString()) return;
    if (event.target.closest('a[href]') && event.target.closest('a[href]') !== rowLink(row)) return;
    if (rowMenu(row, event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : event.target)) event.preventDefault();
  });
  window.addEventListener('scroll', () => { if (menu && performance.now() - menu.at > 250) closeMenu(); }, { passive: true });
  window.addEventListener('resize', () => closeMenu());
  window.addEventListener('blur', () => closeMenu());
  new MutationObserver(() => { if (current && !current.root.isConnected) current.dispose(); }).observe(appRoot, { childList: true, subtree: true });
}
