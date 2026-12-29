// Gathers the title, actions, tabs, and filters of an administration page into one header
// that stays below the Admin Panel bar. The original controls move, so their handlers keep working.

const TOOLS = ':scope > :is(.admin-categories, .admin-summary-pills, .admin-filters, .admin-date-filter, .admin-progress, .announcement-toolbar)';

function make(tag, className, label = '') {
  const node = document.createElement(tag);
  node.className = className;
  if (label) node.textContent = label;
  if (tag === 'button') node.type = 'button';
  return node;
}

function slimField(field) {
  const label = field.querySelector(':scope > span');
  const control = field.querySelector('input, select');
  if (!label || !control) return;
  const name = label.textContent.trim();
  if (control.type === 'date') {
    const short = name.replace(/\s*\(UTC\)/, '');
    if (short !== name) {
      const zone = make('span', 'admin-field-extra', name.slice(short.length));
      label.replaceChildren(short, zone);
    }
    field.classList.add('is-date');
    field.title = name;
    return;
  }
  if (control.matches('select') && field.parentElement.children.length === 1) {
    field.classList.add('is-labelled');
    return;
  }
  label.classList.add('admin-field-extra');
  control.title = name;
  if (control.matches('input')) {
    field.classList.add('is-search');
    if (!control.placeholder) control.placeholder = name;
    else if (control.name === 'user' && !/user/i.test(control.placeholder)) control.placeholder = `${name}: ${control.placeholder}`;
  }
}

function activeFilters(filters) {
  return [...filters.querySelectorAll('input, select')].filter((control) => {
    if (control.disabled) return false;
    if (control.matches('select')) return control.selectedIndex > 0;
    return Boolean(control.value);
  }).length;
}

function addFilterToggle(row, bar, filters) {
  const count = activeFilters(filters);
  const toggle = make('button', 'button button-secondary admin-filter-toggle', count ? `Filters (${count})` : 'Filters');
  toggle.setAttribute('aria-expanded', 'false');
  filters.id = 'admin-sticky-filters';
  filters.classList.add('admin-collapsible');
  toggle.setAttribute('aria-controls', filters.id);
  toggle.addEventListener('click', () => {
    const open = bar.classList.toggle('filters-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  row.append(toggle);
}

function detailHeader(detail) {
  const back = detail.querySelector(':scope > .community-back');
  const title = detail.querySelector('.announcement-article > h1');
  if (!back || !title) return;
  const bar = make('div', 'admin-sticky is-detail');
  const row = make('div', 'admin-sticky-row');
  title.title = title.textContent;
  row.append(back, title);
  bar.append(row);
  const actions = detail.querySelector(':scope > .community-manage');
  if (actions) bar.append(actions);
  detail.prepend(bar);
}

export function pinAdminHeader(panel) {
  if (!panel) return;
  const host = panel.querySelector(':scope > [data-announcement-admin]');
  if (host) {
    const detail = host.querySelector(':scope > .announcement-detail');
    if (detail) return detailHeader(detail);
  }
  const scope = host || panel.querySelector(':scope > .admin-stack') || panel;
  const heading = scope.querySelector(':scope > :is(.admin-heading, .page-heading-row)');
  if (!heading) return;

  const bar = make('div', 'admin-sticky');
  const tabs = host && panel.querySelector(':scope > .admin-categories');
  if (tabs) panel.adminTabs = tabs;
  if (host && panel.adminTabs) bar.append(panel.adminTabs);
  heading.before(bar);
  bar.append(heading);

  const note = heading.querySelector(':scope > div:first-child > p');
  if (note) {
    note.classList.add('admin-intro');
    bar.after(note);
  }
  for (const tool of scope.querySelectorAll(TOOLS)) {
    bar.append(tool);
    tool.querySelectorAll('.field').forEach(slimField);
    if (tool.matches('.admin-filters, .announcement-toolbar')) addFilterToggle(heading, bar, tool);
  }
  const active = bar.querySelector('.admin-category.is-active');
  if (active && active.parentElement.scrollWidth > active.parentElement.clientWidth) {
    active.parentElement.scrollLeft = active.offsetLeft - active.parentElement.offsetLeft - 8;
  }
  // New results start at the top.
  const toTop = () => { if (scrollY > 0) window.scrollTo(0, 0); };
  bar.addEventListener('submit', (event) => { if (!bar.querySelector('.form-error:not(:empty)')) toTop(); });
  bar.addEventListener('change', (event) => { if (event.target.matches('select')) toTop(); });
  bar.addEventListener('click', (event) => {
    if (event.target.closest('[data-activity-category], [data-feedback-filter], [data-stats-preset]:not([data-stats-preset="custom"]), [data-user-reset], [data-audit-reset], [data-activity-reset], [data-feedback-reset]')) toTop();
  });
}
