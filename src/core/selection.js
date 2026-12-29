import './selection.css';
import { appRoot, closeDialog, openDialog, showToast } from './dom.js';
import { escapeHtml as esc } from './utils.js';
import { nextIndex, quickOpen, rangeBetween, revealDelta } from './selection-nav.js';

// Shared selection for cards, rows, and tiles: click selects, double click or Enter opens,
// right click shows options, and arrow keys move. Touch and narrow screens open with one tap.

const narrow = window.matchMedia('(max-width: 760px), (hover: none) and (pointer: coarse)');
const CONTROLS = 'a, button, input, select, textarea, label, summary, [contenteditable="true"], [role="button"], .view-details, .floating-menu';
const TYPING = 'input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="range"]), textarea, select, [contenteditable]:not([contenteditable="false"]), .cm-editor';
export const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
// Places whose controls use the arrow keys themselves.
const OWN_ARROWS = '#file-explorer, #profile-menu, .notification-panel, .location-menu, [role="menu"], [role="listbox"], [role="slider"], input[type="radio"], input[type="range"], video, audio';

const memory = new Map();
let current = null;
let menu = null;
let pointer = 'mouse';
let overlayAtKey = null;
let backHandler = null;
let explorerKeys = {};
// Set when → opens something, so that the next → continues from the first item there.
let chaining = false;
let pageKeys = null;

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

/* ---------- Scrolling ---------- */

const cssPx = (name) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;

// Scrolls `scroller`, or the page, so that `el` and the contents below it are comfortably visible.
export function reveal(el, { below = null, scroller = null } = {}) {
  if (!el?.isConnected) return;
  const box = el.getBoundingClientRect();
  let view;
  if (scroller) view = scroller.getBoundingClientRect();
  else {
    const bar = document.querySelector('.selection-bar');
    view = { top: cssPx('--sticky-covered'), bottom: bar ? bar.getBoundingClientRect().top : innerHeight - cssPx('--bottom-nav') };
  }
  const extent = below ? below.getBoundingClientRect().bottom : box.bottom;
  const margin = Math.min(scroller ? 66 : 96, (view.bottom - view.top) * 0.15);
  const delta = revealDelta({ top: box.top, bottom: box.bottom, extent }, view, margin);
  if (Math.abs(delta) < 1) return;
  (scroller || window).scrollBy({ top: delta, behavior: 'instant' });
}

// Past the first or last item, the arrow keys scroll instead.
export function nudge(direction, scroller = null) {
  (scroller || window).scrollBy({ top: direction * 60, behavior: 'instant' });
}

// 'c', 'x', or 'v' for the clipboard shortcuts, whatever the keyboard layout.
export function clipboardKey(event) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return null;
  const key = /^[a-z]$/i.test(event.key) ? event.key.toLowerCase() : (event.code || '').replace('Key', '').toLowerCase();
  if (!['c', 'x', 'v'].includes(key)) return null;
  if (key !== 'v' && window.getSelection()?.toString()) return null;
  return key;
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
 * bulk(ids) -> items (enables multi-select), edit(id), remove(ids), expand(id) -> boolean, collapse(id) -> id of the collapsed container or null,
 * toolbar (element holding [data-select-toggle]), title(el).
 */
export function bindSelection(options) {
  if (current) current.dispose();
  const { key, root, item, id: idOf, handle, bulk } = options;
  const saved = memory.get(key) || {};
  let chain = chaining;
  chaining = false;
  const state = { ids: new Set(saved.ids || []), anchor: saved.anchor || null, cursor: saved.cursor || null, multi: Boolean(bulk && saved.multi), auto: Boolean(bulk && saved.auto), scroll: saved.scroll ?? null };
  if (narrow.matches && !state.multi && state.ids.size < 2) state.ids.clear();
  const listeners = new AbortController();
  const on = (type, fn, capture = false) => root.addEventListener(type, fn, { capture, signal: listeners.signal });
  const elements = () => [...root.querySelectorAll(item)];
  const all = () => elements().map(idOf);
  const find = (id) => elements().find((el) => idOf(el) === id) || null;
  const control = (el) => (handle ? el.querySelector(handle) || el : el);
  const selected = () => all().filter((id) => state.ids.has(id));
  const save = () => memory.set(key, { ids: [...state.ids], anchor: state.anchor, cursor: state.cursor, multi: state.multi, auto: state.auto, scroll: state.scroll });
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
    if (ids.length || state.multi) chain = false;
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

  function show(id, upward = false) {
    const el = find(id);
    if (!el) return;
    const below = upward ? null : options.below?.(el);
    reveal(el, { below });
    // Sticky bars can grow once the page has moved.
    requestAnimationFrame(() => requestAnimationFrame(() => { if (state.cursor === id) reveal(el, { below }); }));
  }
  function focus(id, scroll = true, upward = false) {
    const el = find(id);
    if (!el) return;
    control(el).focus({ preventScroll: true });
    if (scroll) show(id, upward);
  }
  // Selection mode started from one item ends when that last item is deselected.
  function hold() {
    if (state.multi) return;
    state.multi = true;
    state.auto = true;
  }
  function pick(id) {
    hold();
    state.ids.add(id);
    state.anchor = state.cursor = id;
    update();
  }
  function select(id) {
    state.ids = new Set(id == null ? [] : [id]);
    state.anchor = state.cursor = id;
    if (state.auto) state.multi = state.auto = false;
    update();
  }
  function flip(id) {
    if (state.ids.has(id)) state.ids.delete(id); else state.ids.add(id);
    state.anchor = state.cursor = id;
    if (state.auto && !state.ids.size) state.multi = state.auto = false;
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
  function clear(release = false) {
    chain = false;
    state.multi = state.auto = false;
    state.ids.clear();
    state.anchor = state.cursor = null;
    update();
    // Leaving focus on the item would draw an outline inside it.
    if (release && appRoot.contains(document.activeElement)) appRoot.focus({ preventScroll: true });
  }
  function open(id) {
    const el = find(id);
    if (!el) return;
    state.scroll = window.scrollY;
    state.cursor = id;
    if (!narrow.matches) { state.ids = new Set([id]); state.anchor = id; state.multi = state.auto = false; }
    save();
    run(options.open, id, el);
  }
  // One step outwards: collapse a container, then clear the selection.
  function stepOut() {
    const ids = selected();
    if (!ids.length && !state.multi) return false;
    const collapsed = ids.length === 1 && !state.multi ? options.collapse?.(ids[0]) : null;
    if (collapsed) {
      state.ids = new Set([collapsed]);
      state.anchor = state.cursor = collapsed;
      save();
      return true;
    }
    clear(true);
    return true;
  }
  function stepIn(id) {
    if (options.expand?.(id)) return;
    chaining = true;
    setTimeout(() => { chaining = false; }, 3000);
    open(id);
  }
  function withSelect(items, id) {
    if (!bulk || state.multi || !find(id)) return items;
    const rows = items.filter(Boolean);
    const at = rows.findIndex((row) => row.key === 'Enter') + 1;
    rows.splice(at, 0, { label: 'Select', attr: 'data-select-item', icon: rows[0]?.icon ? '☑' : '', key: `${MOD}+click`, run: () => pick(id) });
    return rows;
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
    if (Array.isArray(items)) showMenu(withSelect(items, id), at);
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
    if (el && event.target.closest('[data-quick-open]')) {
      if ((event.ctrlKey || event.metaKey || event.shiftKey) && event.target.closest('a[href]')) return;
      event.preventDefault();
      event.stopPropagation();
      open(idOf(el));
      return;
    }
    if (!el || !onBody(el, event.target)) return;
    const id = idOf(el);
    const stop = () => { event.preventDefault(); event.stopPropagation(); };
    const mod = event.ctrlKey || event.metaKey;
    if (bulk && event.shiftKey && (state.ids.size || state.multi || !narrow.matches)) { stop(); extend(id, mod || state.multi); return; }
    if (bulk && (mod || state.multi || state.ids.size > 1)) { stop(); hold(); flip(id); return; }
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
    else { state.multi = true; state.auto = false; update(); }
  };

  function keydown(event) {
    const target = event.target;
    const el = itemAt(target);
    const neutral = target === document.body || target === appRoot || target === document.documentElement;
    const inSide = Boolean(target.closest?.('.syllabus-side'));
    const ids = selected();
    const idle = !ids.length && !state.multi;
    // Focus left on a tab, link, or toolbar button does not keep the arrows from the list.
    const elsewhere = !el && !neutral && !inSide;
    if (elsewhere && (target.closest?.(OWN_ARROWS) || !document.querySelector('#app-shell')?.contains(target))) return false;
    const onControl = !el || target === el || target === control(el);
    const mod = event.ctrlKey || event.metaKey;
    const active = idle ? null : el ? idOf(el) : state.cursor;

    if (mod) {
      if (elsewhere) return false;
      if (bulk && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'a' && !inSide) { selectAll(); return true; }
      const clip = options.clipboard && clipboardKey(event);
      if (clip === 'c' || clip === 'x') {
        const chosen = ids.length ? ids : el ? [idOf(el)] : [];
        if (!chosen.length) return false;
        if (!event.repeat) run(options.clipboard, clip === 'c' ? 'copy' : 'cut', chosen);
        return true;
      }
      return false;
    }
    if (event.altKey) return false;

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
      const sideways = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
      const grid = Boolean(options.grid?.());
      const list = elements();
      const index = list.findIndex((node) => idOf(node) === active);
      if (sideways && !grid) {
        if (event.shiftKey || narrow.matches || !freeForArrows(target)) return false;
        if (event.key === 'ArrowLeft') return event.repeat || stepBack();
        if (state.multi || ids.length > 1) return false;
        const id = index >= 0 ? active : chain && list[0] ? idOf(list[0]) : null;
        if (id == null) return false;
        if (!event.repeat) {
          if (index < 0) { select(id); focus(id); }
          stepIn(id);
        }
        return true;
      }
      if (inSide || elsewhere) {
        const side = inSide && target.closest('.syllabus-side');
        if (!vertical || event.shiftKey || (side && side.scrollHeight > side.clientHeight + 1)) return false;
      }
      if (idle && (narrow.matches || (event.key !== 'ArrowDown' && event.key !== 'Home' && !el))) return false;
      const next = nextIndex(list.map((node) => node.getBoundingClientRect()), index, event.key, grid);
      if (next < 0) return false;
      if (vertical && next === index && (ids.length || state.multi)) {
        // Above the first item the page returns to how it looked when opened.
        if (event.key === 'ArrowUp' && !event.shiftKey && !state.multi && ids.length === 1) { if (!event.repeat) clear(true); }
        else nudge(event.key === 'ArrowDown' ? 1 : -1);
        return true;
      }
      const id = idOf(list[next]);
      if (bulk && event.shiftKey) {
        state.anchor ??= active ?? id;
        extend(id);
      } else if (state.multi) {
        state.cursor = id;
        save();
      } else select(id);
      focus(id, true, event.key === 'ArrowUp');
      return true;
    }
    if (elsewhere) return false;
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
    root, key, keydown, select, clear, stepOut, open, focus, show, pick, withSelect, refresh: update,
    get ids() { return selected(); },
    get active() { return state.multi || state.ids.size > 0; },
    get multi() { return state.multi || state.ids.size > 1; },
    get cursor() { return state.ids.has(state.cursor) ? state.cursor : selected()[0] ?? null; },
    set(ids) { state.ids = new Set(ids); state.anchor = state.cursor = ids[0] ?? null; if (state.auto && !ids.length) state.multi = state.auto = false; update(); },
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
    if (!options.quiet && state.cursor && state.ids.has(state.cursor)) focus(state.cursor, false);
  } else if (!options.quiet && (hadFocus || saved.reveal) && state.cursor && state.ids.has(state.cursor)) focus(state.cursor, Boolean(saved.reveal));
  return api;
}

export const currentSelection = live;

export { quickOpen };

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

// These rows keep the browser's own arrow-key scrolling.
function rowKey(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  const row = event.target.closest?.(ROW);
  if (!row || !(event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey))) return false;
  rowMenu(row, event.target);
  return true;
}

/* ---------- Global keys ---------- */

export function showShortcuts() {
  const groups = [
    ['Moving around', [['Click', 'Select and preview'], ['Double click or Enter', 'Open'], ['Right click or Shift+F10', 'Show options'], ['↑ / ↓', 'Move the selection. ↑ above the first item clears it'], ['Home / End', 'First or last'], ['→', 'In lists and tables: expand, then open'], ['← / Esc', 'Collapse, clear the selection, then go back. On the home page, close the explorer'], ['← in an activity', 'Go back']]],
    ['Selecting several', [[`${MOD}+click`, 'Start selecting, or add or remove one'], ['Shift+click or Shift+arrow', 'Select a range'], [`${MOD}+A`, 'Select all'], ['Space', 'Toggle in selection mode']]],
    ['Actions', [['F2', 'Edit'], ['Delete', 'Delete the selection'], [`${MOD}+C / ${MOD}+X`, 'Copy or cut entries'], [`${MOD}+V`, 'Paste entries here'], ['Esc', 'Cancel a cut'], ['?', 'Show these shortcuts']]],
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
    if (pageKeys?.escape?.() || explorerKeys.escape?.(event) || stepBack()) event.preventDefault();
    return;
  }
  event.preventDefault();
}

// Shared by Esc and, in lists and tables, the left arrow.
export function stepBack() {
  chaining = false;
  if (live()?.stepOut()) return true;
  if (backHandler) { run(backHandler); return true; }
  const back = appRoot.querySelector('.community-back, .module-guide-back, [data-module-home]');
  if (back && !appRoot.querySelector('.announcement-composer')) { back.click(); return true; }
  return Boolean(explorerKeys.close?.());
}

const freeForArrows = (target) => !target.closest?.(OWN_ARROWS) && !target.closest?.('[role="separator"], [role="spinbutton"]')
  && (target === document.body || target === document.documentElement || Boolean(document.querySelector('#app-shell')?.contains(target)));

// Pages without a list, such as an empty Item or an activity.
function backKey(event) {
  if (event.key !== 'ArrowLeft' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
  if (!pageKeys || live() || narrow.matches || !freeForArrows(event.target)) return false;
  return event.repeat || stepBack();
}

// A page can supply its own Back step for Esc.
export function setBackHandler(handler) {
  backHandler = handler;
  return () => { if (backHandler === handler) backHandler = null; };
}

// A page can handle keys that do not depend on a list being shown, such as pasting into an empty Item.
export function setPageKeys(handler) {
  pageKeys = handler;
  return () => { if (pageKeys === handler) pageKeys = null; };
}

export function startSelection({ explorer = {} } = {}) {
  explorerKeys = explorer;
  window.addEventListener('pointerdown', (event) => {
    pointer = event.pointerType || 'mouse';
    if (menu && !menu.node.contains(event.target)) closeMenu();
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
    if (live()?.keydown(event) || pageKeys?.keydown?.(event) || backKey(event) || rowKey(event)) event.preventDefault();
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
