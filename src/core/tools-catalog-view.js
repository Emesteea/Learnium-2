import './tools-catalog.css';
import { fillSide, sideHead, withSide } from './selection.js';
import { escapeHtml as esc } from './utils.js';
import { bindViewSwitcher, viewOf } from './views.js';
import { TOOLS_GROUPS, toolsCatalog, toolsCatalogGroup, toolsCatalogMarkup, toolsCatalogOverview, toolsCatalogResults } from './tools-catalog.js';

let root = null;
const browse = { search: '', filter: 'all', sort: 'default' };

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

function closeTools(page, scope = page) {
  for (const details of scope.querySelectorAll('details.tools-catalog-details[open]')) {
    details.open = false;
  }
}

function visibleOpenTool(panel) {
  for (const details of panel?.querySelectorAll('details.tools-catalog-details[open]') || []) {
    const module = details.closest('details.tools-catalog-module');
    if (!module || module.open) return details;
  }
  return null;
}

function readSideState(page) {
  const catalog = toolsCatalog();
  const tab = page.querySelector('[data-tools-tab][aria-selected="true"]');
  const group = tab?.dataset.toolsTab || toolsCatalogGroup(location.hash);
  const groupLabel = TOOLS_GROUPS.find((item) => item.id === group)?.label || 'Tools';
  const empty = Boolean(page.querySelector('.tools-catalog-results .empty-state'));
  const panel = page.querySelector('.tools-catalog-section:not([hidden])');
  const tools = [...(panel?.querySelectorAll('.tools-catalog-list > .tools-catalog-tool') || [])]
    .filter((tool) => !tool.closest('.tools-catalog-module'))
    .map((tool) => ({
      label: tool.querySelector('.tools-catalog-name strong')?.textContent.trim() || tool.querySelector('.tools-catalog-name')?.textContent.trim() || '',
      importOnly: Boolean(tool.querySelector('.tools-catalog-flag')),
    }));
  const modules = [...(panel?.querySelectorAll('.tools-catalog-discipline') || [])].map((section) => {
    const details = section.querySelector('details.tools-catalog-module');
    return {
      id: section.dataset.discipline,
      name: details?.querySelector('.tools-catalog-name strong')?.textContent.trim() || details?.querySelector('.tools-catalog-name')?.textContent.trim() || '',
      open: Boolean(details?.open),
      tools: [...(details?.querySelectorAll('.tools-catalog-tool') || [])].map((tool) => ({
        label: tool.querySelector('.tools-catalog-name strong')?.textContent.trim() || '',
        importOnly: Boolean(tool.querySelector('.tools-catalog-flag')),
      })),
    };
  });
  const totals = {
    common: catalog.common.length,
    practice: catalog.practice.length,
    specialised: catalog.specialised.length,
    specialisedTools: catalog.specialised.reduce((sum, module) => sum + module.tools.length, 0),
  };
  return {
    group,
    groupLabel,
    empty,
    search: browse.search,
    filter: browse.filter,
    tools,
    modules,
    totalTools: group === 'practice' ? totals.practice : totals.common,
    totalModules: totals.specialised,
    openTool: visibleOpenTool(panel),
    panel,
  };
}

function bindExpand(page) {
  page.addEventListener('toggle', (event) => {
    const details = event.target;
    if (!(details instanceof HTMLDetailsElement)) return;
    if (details.classList.contains('tools-catalog-module')) {
      if (!details.open) {
        closeTools(page, details);
        updateSide(page);
        return;
      }
      for (const other of page.querySelectorAll('details.tools-catalog-module[open]')) {
        if (other !== details) {
          other.open = false;
          closeTools(page, other);
        }
      }
      updateSide(page);
      return;
    }
    if (!details.classList.contains('tools-catalog-details')) return;
    if (details.open) {
      for (const other of page.querySelectorAll('details.tools-catalog-details[open]')) {
        if (other !== details) other.open = false;
      }
    }
    updateSide(page);
  }, true);
}

function updateSide(page) {
  const side = page.querySelector('.syllabus-side');
  if (!side) return;
  const state = readSideState(page);
  const open = state.openTool;
  if (open) {
    const tool = open.closest('.tools-catalog-tool');
    const module = open.closest('details.tools-catalog-module');
    const name = tool.querySelector('.tools-catalog-name strong')?.textContent.trim() || tool.querySelector('.tools-catalog-name')?.textContent.trim() || 'Tool';
    const short = tool.querySelector('.tools-catalog-short')?.textContent.trim() || '';
    const place = module?.querySelector('.tools-catalog-name strong')?.textContent.trim() || state.groupLabel;
    fillSide(side, `${sideHead(esc(place))}<h2>${esc(name)}</h2><p>${esc(short)}</p>${open.querySelector('.tools-catalog-full')?.innerHTML || ''}`);
    side.querySelector('[data-side-close]')?.addEventListener('click', () => {
      open.open = false;
      updateSide(page);
    });
    return;
  }
  fillSide(side, toolsCatalogOverview(state));
}

function renderResults(page, group) {
  const catalog = toolsCatalog();
  const results = toolsCatalogResults(catalog, group, browse);
  const active = results.group;
  page.querySelector('.tools-catalog-results').innerHTML = withSide(results.html);
  showGroup(page, active);
  const next = active === 'common' ? '#/tools' : `#/tools/${active}`;
  if (location.hash !== next) history.replaceState(null, '', next);
  const clear = page.querySelector('[data-clear-tools]');
  if (clear) {
    clear.onclick = () => {
      browse.search = '';
      browse.filter = 'all';
      browse.sort = 'default';
      const search = page.querySelector('#tools-search');
      const filter = page.querySelector('#tools-filter');
      const sort = page.querySelector('#tools-sort');
      if (search) search.value = '';
      if (filter) filter.value = 'all';
      if (sort) sort.value = 'default';
      renderResults(page, toolsCatalogGroup(location.hash));
      search?.focus();
    };
  }
  updateSide(page);
  return active;
}

function bindTabs(page) {
  const tabs = [...page.querySelectorAll('[data-tools-tab]')];
  const select = (group) => {
    renderResults(page, group);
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
  const search = page.querySelector('#tools-search');
  const filter = page.querySelector('#tools-filter');
  const sort = page.querySelector('#tools-sort');
  search?.addEventListener('input', () => {
    browse.search = search.value;
    renderResults(page, toolsCatalogGroup(location.hash));
  });
  filter?.addEventListener('change', () => {
    browse.filter = filter.value;
    renderResults(page, toolsCatalogGroup(location.hash));
  });
  sort?.addEventListener('change', () => {
    browse.sort = sort.value;
    renderResults(page, toolsCatalogGroup(location.hash));
  });
  bindViewSwitcher(page, 'tools', (view) => { page.dataset.view = view; });
  bindExpand(page);
  renderResults(page, toolsCatalogGroup(location.hash));
}

export function renderToolsCatalog(host) {
  const group = toolsCatalogGroup(location.hash);
  host.root.innerHTML = toolsCatalogMarkup(undefined, group, browse);
  root = host.root.querySelector('.tools-catalog-page');
  if (root) {
    root.dataset.view = viewOf('tools');
    bindTabs(root);
  }
  return root;
}
