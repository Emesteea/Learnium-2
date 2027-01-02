import { setSetting } from './db.js';
import { scheduleAutomaticBackup } from './backup.js';
import { escapeHtml as esc } from './utils.js';

// Grid, list, and table views. Each area remembers its own choice in `settings` under `view:<area>`.
// Cards keep the same markup in every view, and CSS lays them out from `data-view`.

const DEFAULTS = { challenges: 'grid', community: 'grid', syllabus: 'list', modules: 'grid', tools: 'list' };
const icon = (paths) => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const VIEWS = [
  ['grid', 'Grid view', icon('<rect x="2" y="2" width="5" height="5" rx=".8"/><rect x="9" y="2" width="5" height="5" rx=".8"/><rect x="2" y="9" width="5" height="5" rx=".8"/><rect x="9" y="9" width="5" height="5" rx=".8"/>')],
  ['list', 'List view', icon('<path d="M2.5 4h11M2.5 8h11M2.5 12h11"/>')],
  ['table', 'Table view', icon('<rect x="2" y="2.5" width="12" height="11" rx="1"/><path d="M2 6.5h12M2 10h12M6.5 6.5v7"/>')],
];
export const DETAILS_ICON = icon('<path d="m4 6 4 4 4-4"/>');
const PANEL_ICON = icon('<rect x="1.8" y="2.5" width="12.4" height="11" rx="1.2"/><path d="M10 2.5v11"/>');
export const PREVIEW_ICON = icon('<path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>');

const chosen = {};
const expanded = new Set();
const valid = (view) => VIEWS.some(([id]) => id === view);

export function loadViews(settings) {
  for (const area of Object.keys(DEFAULTS)) {
    const value = settings.find((row) => row.key === `view:${area}`)?.value;
    chosen[area] = valid(value) ? value : DEFAULTS[area];
  }
  applyPanel(settings.find((row) => row.key === 'view:side-panel')?.value !== false);
}

// One remembered choice shows or hides the side panel everywhere.
let panelShown = true;
function applyPanel(shown) {
  panelShown = shown;
  document.documentElement.classList.toggle('side-hidden', !shown);
  document.querySelectorAll('[data-side-toggle]').forEach((button) => {
    button.setAttribute('aria-pressed', String(shown));
    button.title = shown ? 'Hide side panel' : 'Show side panel';
  });
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', (event) => {
    if (!event.target.closest?.('[data-side-toggle]')) return;
    applyPanel(!panelShown);
    document.dispatchEvent(new Event('learnium-side-panel'));
    setSetting('view:side-panel', panelShown).then(() => scheduleAutomaticBackup()).catch(() => {});
  });
}

export const viewOf = (area) => chosen[area] || DEFAULTS[area];

export function viewSwitcher(area) {
  return `<div class="view-switcher" role="group" aria-label="View">${VIEWS.map(([id, label, svg]) =>
    `<button type="button" data-view-choice="${id}" title="${label}" aria-label="${label}" aria-pressed="${viewOf(area) === id}">${svg}</button>`).join('')}<button type="button" class="side-toggle" data-side-toggle title="${panelShown ? 'Hide side panel' : 'Show side panel'}" aria-label="Side panel" aria-pressed="${panelShown}">${PANEL_ICON}</button></div>`;
}

export function bindViewSwitcher(root, area, changed) {
  const buttons = [...root.querySelectorAll('[data-view-choice]')];
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const view = button.dataset.viewChoice;
      if (view === viewOf(area)) return;
      chosen[area] = view;
      buttons.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
      changed(view);
      setSetting(`view:${area}`, view).then(() => scheduleAutomaticBackup()).catch(() => {});
    });
  }
}

export const viewTableHead = (labels) => `<div class="view-table-head" aria-hidden="true">${labels.map((label) => `<span>${label}</span>`).join('')}</div>`;

export const isExpanded = (key) => expanded.has(key);

export function detailsButton(key, title) {
  const open = expanded.has(key);
  return `<button type="button" class="icon-button view-expand" data-view-expand="${esc(key)}" aria-expanded="${open}" aria-label="Details for ${esc(title)}" title="${open ? 'Hide details' : 'Show details'}">${DETAILS_ICON}</button>`;
}

// `rows` holds [label, already escaped HTML] pairs.
export function detailsPanel(key, intro, rows, actions = '') {
  return `<div class="view-details" ${expanded.has(key) ? '' : 'hidden'}>${intro ? `<p class="view-details-intro">${intro}</p>` : ''}<dl>${rows.filter(([, value]) => value).map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>${actions ? `<div class="view-details-actions">${actions}</div>` : ''}</div>`;
}

export function bindDetails(root, cardSelector) {
  root.querySelectorAll('[data-view-expand]').forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.dataset.viewExpand;
      const card = button.closest(cardSelector);
      const open = !expanded.has(key);
      if (open) expanded.add(key); else expanded.delete(key);
      button.setAttribute('aria-expanded', String(open));
      button.title = open ? 'Hide details' : 'Show details';
      card.classList.toggle('is-expanded', open);
      card.querySelector('.view-details').hidden = !open;
    });
  });
}
