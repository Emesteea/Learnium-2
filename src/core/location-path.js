import { escapeHtml as esc } from './utils.js';
import { moduleColor, moduleIcon } from './module-colors.js';

// The path from My challenges to the open place inside a challenge.
// steps: [{ id, title }] where the first step is the challenge and the last is the current place.
let navigate = null;
let menu = null;
let observer = null;

const stepButton = (step, index, moduleId) =>
  `<button type="button" class="location-link" data-location="${esc(step.id)}" title="${esc(step.title)}">${index === 0 ? moduleIcon(moduleId) : ''}<span>${esc(step.title)}</span></button>`;

export function locationPath(steps, moduleId, onNavigate) {
  navigate = onNavigate;
  const all = [{ id: 'home', title: 'Challenges' }, ...steps];
  const last = all.length - 1;
  const items = all.map((step, i) => {
    const kind = i === 0 ? 'is-home' : i === 1 ? 'is-challenge' : 'is-inner';
    const body = i === last
      ? `<span class="location-current" aria-current="page" title="${esc(step.title)}">${i === 1 ? moduleIcon(moduleId) : ''}<span>${esc(step.title)}</span></span>`
      : stepButton(step, i - 1, moduleId);
    const more = i === 1 && last > 2 ? '<li class="location-step location-more" hidden><button type="button" class="location-link" data-location-menu="folded" aria-haspopup="true" aria-expanded="false" aria-label="Show hidden steps" title="Show hidden steps">…</button></li>' : '';
    return `<li class="location-step ${kind}${i === last ? ' is-current' : ''}">${body}</li>${more}`;
  }).join('');
  return `<nav class="location-path" aria-label="You are here" style="--module-color:${moduleColor(moduleId)}">
    <ol class="location-steps">${items}</ol>
    <button type="button" class="location-compact" data-location-menu="all" aria-haspopup="true" aria-expanded="false" aria-label="You are here: ${esc(all.slice(1).map((s) => s.title).join(', '))}. Show the full path."><span class="location-parent">${last === 2 ? moduleIcon(moduleId) : ''}${esc(all[last - 1].title)}</span><span class="location-sep" aria-hidden="true">›</span><strong>${last === 1 ? moduleIcon(moduleId) : ''}${esc(all[last].title)}</strong><span class="location-caret" aria-hidden="true">▾</span></button>
  </nav>`;
}

function closeMenu(focus = false) {
  if (!menu) return;
  const { node, opener } = menu;
  menu = null;
  node.remove();
  opener.setAttribute('aria-expanded', 'false');
  if (focus && opener.isConnected) opener.focus({ preventScroll: true });
}

function openMenu(opener) {
  const path = opener.closest('.location-path');
  const all = opener.dataset.locationMenu === 'all';
  const steps = [...path.querySelectorAll('.location-step:not(.location-more)')].filter((step) => all || step.hidden);
  const node = document.createElement('div');
  node.className = 'location-menu';
  node.setAttribute('role', 'group');
  node.setAttribute('aria-label', all ? 'Full path' : 'Hidden steps');
  node.style.cssText = path.getAttribute('style');
  steps.forEach((step, i) => {
    const copy = step.firstElementChild.cloneNode(true);
    if (all) copy.style.paddingLeft = `${10 + Math.min(i, 6) * 12}px`;
    node.append(copy);
  });
  // Fixed to the window, so panels that clip their content cannot hide the menu.
  document.querySelector('#app-shell').append(node);
  const box = opener.getBoundingClientRect();
  node.style.left = `${Math.max(8, Math.min(box.left, innerWidth - node.offsetWidth - 8))}px`;
  node.style.top = `${box.bottom + 4}px`;
  node.style.maxHeight = `${Math.max(120, innerHeight - box.bottom - 80)}px`;
  opener.setAttribute('aria-expanded', 'true');
  menu = { node, opener };
  node.querySelector('button')?.focus({ preventScroll: true });
}

// Fold steps between the challenge and the current place until the path fits on one line.
function fit(path) {
  // With little room, one line that opens the full path reads better than several cut-off steps.
  const narrow = path.clientWidth > 0 && path.clientWidth < 300;
  path.classList.toggle('is-narrow', narrow);
  const list = path.querySelector('.location-steps');
  if (!list?.clientWidth) return;
  const more = list.querySelector('.location-more');
  const home = list.querySelector('.is-home');
  const inner = [...list.querySelectorAll('.is-inner:not(.is-current)')];
  for (const step of list.children) step.hidden = step === more;
  path.classList.remove('is-tight');
  const over = () => list.scrollWidth > list.clientWidth + 1;
  if (!over()) return;
  for (const step of inner) {
    more.hidden = false;
    step.hidden = true;
    if (!over()) return;
  }
  if (more && path.closest('.activity-info-panel')) home.hidden = true;
  if (over()) path.classList.add('is-tight');
}

export function watchLocationPath() {
  closeMenu();
  observer?.disconnect();
  const path = document.querySelector('#app .location-path');
  if (!path) return;
  let width = -1;
  observer = new ResizeObserver(() => {
    if (path.clientWidth === width) return;
    width = path.clientWidth;
    fit(path);
  });
  observer.observe(path);
  fit(path);
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (event) => {
    const opener = event.target.closest?.('[data-location-menu]');
    if (opener) {
      const same = menu?.opener === opener;
      closeMenu();
      if (!same) openMenu(opener);
      return;
    }
    const link = event.target.closest?.('[data-location]');
    if (link || !menu?.node.contains(event.target)) closeMenu();
    if (link) navigate?.(link.dataset.location);
  });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeMenu(true); });
  window.addEventListener('scroll', () => closeMenu(), { passive: true });
}
