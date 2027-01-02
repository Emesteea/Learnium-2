import './tools-catalog.css';
import { TOOLS_GROUPS, toolsCatalogGroup, toolsCatalogMarkup } from './tools-catalog.js';

let root = null;

export function closeToolsCatalog() {
  root = null;
}

function showGroup(page, group) {
  const active = TOOLS_GROUPS.some((item) => item.id === group) ? group : 'common';
  for (const tab of page.querySelectorAll('[data-tools-tab]')) {
    const selected = tab.dataset.toolsTab === active;
    tab.classList.toggle('is-active', selected);
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  for (const panel of page.querySelectorAll('[data-group]')) {
    panel.hidden = panel.dataset.group !== active;
  }
  closeTools(page);
}

function closeTools(page) {
  for (const details of page.querySelectorAll('details.tools-catalog-details[open]')) {
    details.open = false;
  }
}

function bindExpand(page) {
  page.addEventListener('toggle', (event) => {
    const details = event.target;
    if (!(details instanceof HTMLDetailsElement) || !details.classList.contains('tools-catalog-details') || !details.open) return;
    for (const other of page.querySelectorAll('details.tools-catalog-details[open]')) {
      if (other !== details) other.open = false;
    }
  }, true);
}

function bindTabs(page) {
  const tabs = [...page.querySelectorAll('[data-tools-tab]')];
  const select = (group) => {
    showGroup(page, group);
    const next = group === 'common' ? '#/tools' : `#/tools/${group}`;
    if (location.hash !== next) history.replaceState(null, '', next);
  };
  for (const tab of tabs) {
    tab.addEventListener('click', () => select(tab.dataset.toolsTab));
  }
  page.querySelector('[role="tablist"]')?.addEventListener('keydown', (event) => {
    const index = tabs.findIndex((tab) => tab.dataset.toolsTab === page.querySelector('[data-tools-tab][aria-selected="true"]')?.dataset.toolsTab);
    if (index < 0) return;
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    select(tabs[next].dataset.toolsTab);
    tabs[next].focus();
  });
  showGroup(page, toolsCatalogGroup(location.hash));
  bindExpand(page);
}

export function renderToolsCatalog(host) {
  const group = toolsCatalogGroup(location.hash);
  host.root.innerHTML = toolsCatalogMarkup(undefined, group);
  root = host.root.querySelector('.tools-catalog-page');
  if (root) bindTabs(root);
  return root;
}
