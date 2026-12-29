import './sticky-nav.css';
import { pageTitle } from './branding.js';

// Keeps page navigation in reach while scrolling. Pages keep their full header at the top.
// Once that header has scrolled away, a slim bar offers the same main controls.

const text = (node) => (node?.textContent || '').replace(/\s+/g, ' ').trim();
const shown = (node) => node && !node.hidden && node.getClientRects().length > 0;
const stickyTop = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sticky-top')) || 0;

const proxies = new WeakMap();

function make(tag, className, label = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (label) node.textContent = label;
  if (tag === 'button') node.type = 'button';
  return node;
}

function proxyButton(source, { className = '', run } = {}) {
  const kind = source.classList.contains('button-primary') ? 'button-primary' : 'button-secondary';
  const button = make('button', `button ${kind} button-small ${className}`.trim(), text(source));
  button.disabled = Boolean(source.disabled);
  proxies.set(button, source);
  button.addEventListener('click', (event) => (run ? run(button, event) : source.click()));
  return button;
}

function proxySelect(source, label, className = '') {
  const select = make('select', `compact-select ${className}`.trim());
  select.setAttribute('aria-label', label);
  proxies.set(select, source);
  for (const option of source.options) select.add(new Option(option.text, option.value, false, option.selected));
  select.addEventListener('change', () => {
    source.value = select.value;
    source.dispatchEvent(new Event('change', { bubbles: true }));
  });
  return select;
}

function proxySearch(source, after) {
  const form = make('form', 'compact-search');
  form.setAttribute('role', 'search');
  const input = make('input');
  input.type = 'search';
  input.value = source.value;
  proxies.set(input, source);
  input.placeholder = source.placeholder;
  input.maxLength = source.maxLength > 0 ? source.maxLength : 200;
  input.setAttribute('aria-label', source.getAttribute('aria-label') || 'Search');
  input.addEventListener('input', () => {
    source.value = input.value;
    source.dispatchEvent(new Event('input', { bubbles: true }));
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    source.value = input.value;
    source.form?.requestSubmit();
    input.blur();
    after();
  });
  form.append(input);
  return form;
}

// Describes the slim bar for the page in #app, or returns null when the page needs none.
function describe(page) {
  if (!page?.matches('.home-page')) return null;
  const admin = page.matches('.admin-shell');
  const scope = admin ? page.querySelector('#admin-panel') : page;
  if (!scope) return null;
  const back = scope.querySelector('.community-back, .module-guide-back');
  const heading = admin ? scope.querySelector('.admin-heading, .page-heading-row') : scope.querySelector(':scope > .page-heading-row');
  const title = admin ? (heading?.querySelector('h1, h2') || scope.querySelector('h1, h2')) : scope.querySelector('h1');
  if (!back && !heading && !(admin && title)) return null;
  const tabs = admin ? scope.querySelector('.admin-challenge .community-tabs') : scope.querySelector('.community-tabs');
  const tools = admin ? null : scope.querySelector('.community-search, .announcement-toolbar');
  const actions = heading ? [...heading.querySelectorAll('.button')].filter(shown).slice(0, 3)
    : [...scope.querySelectorAll('.community-detail-actions .button-primary')].filter(shown).slice(0, 1);
  return { admin, scope, back, heading, title, tabs, tools, actions, anchor: tools || tabs || heading || back || title };
}

export function startStickyNav() {
  const shell = document.querySelector('#app-shell');
  const app = shell.querySelector('#app');
  const root = document.documentElement.style;
  let bar = null;
  let key = null;
  let frame = 0;

  const remove = () => {
    bar?.remove();
    bar = null;
    key = null;
  };

  function build(info) {
    const node = make('div', `compact-bar${info.admin ? ' is-admin' : ''}`);
    node.setAttribute('role', 'region');
    node.setAttribute('aria-label', 'Page navigation');
    const inner = make('div', 'compact-bar-inner');
    node.append(inner);
    const toResults = () => {
      const y = info.anchor.getBoundingClientRect().bottom + scrollY - (parseFloat(node.style.top) || 0) - 4;
      if (scrollY > y) window.scrollTo(0, Math.max(0, y));
    };
    if (info.back) {
      const back = proxyButton(info.back, { className: 'compact-back' });
      back.setAttribute('aria-label', text(info.back).replace(/^←\s*/, ''));
      back.replaceChildren('←', make('span', 'compact-back-label', text(info.back).replace(/^←\s*/, ' ')));
      inner.append(back);
    }
    const label = text(info.title) || (app.firstElementChild.matches('.announcements-page') ? 'Announcement' : '');
    const title = make('span', 'compact-title', label);
    title.title = label;
    if (info.admin && !info.back) {
      const sections = document.querySelector('[data-admin-mobile]');
      if (sections) {
        inner.append(proxySelect(sections, 'Administration section', 'compact-narrow'));
        title.classList.add('compact-wide');
      }
    }
    inner.append(title);
    if (info.tabs) {
      const links = [...info.tabs.querySelectorAll('.challenge-tab')];
      const select = make('select', 'compact-select compact-tabs');
      select.setAttribute('aria-label', info.tabs.getAttribute('aria-label') || 'Section');
      links.forEach((link, i) => select.add(new Option(text(link), String(i), false, link.classList.contains('is-active'))));
      proxies.set(select, info.tabs);
      select.addEventListener('change', () => {
        const link = links[Number(select.value)];
        if (link.matches('a')) location.hash = link.getAttribute('href');
        else { link.click(); toResults(); }
      });
      inner.append(select);
    }
    if (info.tools) {
      const search = info.tools.querySelector('input[type="search"]');
      if (search) inner.append(proxySearch(search, toResults));
      const select = info.tools.querySelector('select[name="sort"], select[name="kind"]');
      if (select) {
        const proxy = proxySelect(select, select.getAttribute('aria-label'), 'compact-wide');
        proxy.addEventListener('change', toResults);
        inner.append(proxy);
      }
      const filters = info.tools.querySelector('[data-toggle-filters]');
      if (filters) {
        inner.append(proxyButton(filters, { className: 'compact-wide', run: () => {
          window.scrollTo(0, 0);
          if (filters.getAttribute('aria-expanded') !== 'true') filters.click();
          filters.focus({ preventScroll: true });
        } }));
      }
      const readAll = info.tools.querySelector('[data-read-all]');
      if (shown(readAll)) inner.append(proxyButton(readAll, { className: 'compact-wide' }));
    }
    info.actions.forEach((action, i) => {
      const primary = action.classList.contains('button-primary') || (i === 0 && !info.actions.some((a) => a.classList.contains('button-primary')));
      inner.append(proxyButton(action, { className: primary ? 'compact-action' : 'compact-action compact-wide' }));
    });
    return node;
  }

  // Keep the copies in step with controls that change while the bar is open.
  function sync(info) {
    for (const copy of bar.querySelectorAll('button, select, input')) {
      const source = proxies.get(copy);
      if (!source) continue;
      if (copy.matches('button')) {
        copy.disabled = Boolean(source.disabled);
        if (!copy.matches('.compact-back') && copy.textContent !== text(source)) copy.textContent = text(source);
        if (source.matches('[data-read-all]')) copy.hidden = source.hidden;
      } else if (copy.matches('input') && copy === document.activeElement) continue;
      else if (source === info.tabs) {
        [...source.querySelectorAll('.challenge-tab')].forEach((tab, i) => {
          const option = copy.options[i];
          if (option && option.text !== text(tab)) option.text = text(tab);
          if (tab.classList.contains('is-active')) copy.value = String(i);
        });
      } else if (copy.value !== source.value) copy.value = source.value;
    }
  }

  // Announcements set their own titles.
  function updateTitle(page) {
    if (!page || page.matches('.announcements-page')) return;
    const current = page.querySelector('.location-current');
    let name = '';
    if (current) {
      const challenge = page.querySelector('.location-step.is-challenge:not(.is-current)');
      name = challenge ? `${text(current.lastElementChild)} · ${text(challenge.querySelector('.location-link > span:last-child'))}` : text(current.lastElementChild);
    } else if (page.matches('.admin-shell')) {
      const section = page.querySelector('#admin-panel :is(h1, h2)');
      name = [text(section), text(page.querySelector('.admin-header h1'))].filter(Boolean).join(' · ');
    } else {
      name = text(page.querySelector('h1'));
    }
    if (!name) return;
    const next = pageTitle(name);
    if (document.title !== next) document.title = next;
  }

  function update() {
    frame = 0;
    const page = app.firstElementChild;
    updateTitle(page);
    const top = stickyTop();

    // Syllabus pages keep their own navigation row and add the heading's actions to it.
    const row = page?.querySelector(':scope > .sticky-row');
    let covered = 0;
    if (row) {
      const source = page.querySelector('.challenge-heading .heading-actions');
      if (source) row.classList.toggle('is-compact', source.getBoundingClientRect().bottom < top + row.offsetHeight);
      row.classList.toggle('is-stuck', scrollY > 0 && row.getBoundingClientRect().top <= top + 1);
      covered = row.offsetHeight;
    }
    const home = page?.querySelector(':scope > .home-sticky');
    if (home) covered = home.offsetHeight;

    const adminHeader = page?.querySelector('.admin-header');
    if (adminHeader) {
      root.setProperty('--admin-header', `${adminHeader.offsetHeight}px`);
      covered = adminHeader.offsetHeight;
      // Phones show the role under the panel name to keep the header on one line.
      const role = adminHeader.querySelector('.admin-role');
      const place = adminHeader.querySelector(innerWidth <= 860 ? '.admin-header-title > div' : '.admin-header-actions');
      if (role && place && role.parentElement !== place) {
        if (innerWidth <= 860) place.append(role); else place.prepend(role);
      }
    }

    const info = row || home ? null : describe(page);
    const offset = adminHeader ? adminHeader.offsetHeight : top;
    const wanted = info && scrollY > 40 && info.anchor.getBoundingClientRect().bottom < offset + 8;
    // If shorter results bring the page back up while someone types, carry on in the original field.
    const typing = document.activeElement;
    if (!wanted && bar && info && key === info.anchor && bar.contains(typing) && typing.matches('input')) {
      const source = proxies.get(typing);
      source.focus({ preventScroll: true });
      source.setSelectionRange(typing.selectionStart, typing.selectionEnd);
    }
    if (wanted) {
      if (key !== info.anchor) {
        remove();
        bar = build(info);
        key = info.anchor;
        app.after(bar);
      }
      sync(info);
      const area = (info.admin ? info.scope : app).getBoundingClientRect();
      const box = page.getBoundingClientRect();
      const style = getComputedStyle(info.admin ? info.scope : page);
      const left = info.admin ? area.left : box.left;
      const right = info.admin ? area.right : box.right;
      Object.assign(bar.style, {
        top: `${offset}px`, left: `${area.left}px`, width: `${area.width}px`,
        paddingLeft: `${left - area.left + parseFloat(style.paddingLeft)}px`,
        paddingRight: `${area.right - right + parseFloat(style.paddingRight)}px`,
      });
      covered += bar.offsetHeight;
    } else remove();
    root.setProperty('--sticky-covered', `${top + covered}px`);
  }

  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  new MutationObserver(schedule).observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'aria-selected'] });
  new MutationObserver(schedule).observe(shell, { attributes: true, attributeFilter: ['class'] });
  new ResizeObserver(schedule).observe(app);
  schedule();
}
