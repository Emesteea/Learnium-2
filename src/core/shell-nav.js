const SIDEBAR_KEY = 'learnium2-sidebar-collapsed';

function isMobile() {
  return window.matchMedia('(max-width: 860px)').matches;
}

export function startShellNav() {
  const toggle = document.querySelector('#nav-toggle');
  const sidebar = document.querySelector('#app-sidebar');
  const backdrop = document.querySelector('#sidebar-backdrop');
  const shell = document.querySelector('#app-shell');
  if (!toggle || !sidebar || !shell) return;

  const collapsed = localStorage.getItem(SIDEBAR_KEY) === '1';
  shell.classList.toggle('sidebar-collapsed', collapsed && !isMobile());
  toggle.setAttribute('aria-expanded', String(!isMobile() && !collapsed));

  const closeDrawer = () => {
    shell.classList.remove('sidebar-open');
    if (backdrop) backdrop.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  };

  const openDrawer = () => {
    shell.classList.add('sidebar-open');
    if (backdrop) backdrop.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
  };

  toggle.addEventListener('click', () => {
    if (isMobile()) {
      if (shell.classList.contains('sidebar-open')) closeDrawer();
      else openDrawer();
      return;
    }
    const next = !shell.classList.contains('sidebar-collapsed');
    shell.classList.toggle('sidebar-collapsed', next);
    toggle.setAttribute('aria-expanded', String(!next));
    try { localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0'); } catch { /* Optional. */ }
  });

  backdrop?.addEventListener('click', closeDrawer);
  sidebar.addEventListener('click', (event) => {
    if (isMobile() && event.target.closest('a, button')) closeDrawer();
  });
  window.addEventListener('resize', () => {
    if (!isMobile()) closeDrawer();
  });
}

export function setNavSelection(section) {
  const map = {
    dashboard: ['nav-dashboard'],
    home: ['nav-my-challenges'],
    community: ['nav-community'],
    announcements: ['nav-announcements'],
    help: ['nav-help'],
    about: ['nav-about'],
  };
  document.querySelectorAll('.sidebar-nav a, .mobile-bottom-nav a').forEach((link) => {
    link.classList.remove('is-active');
    link.removeAttribute('aria-current');
  });
  for (const id of map[section] || []) {
    const link = document.getElementById(id);
    if (!link) continue;
    link.classList.add('is-active');
    link.setAttribute('aria-current', 'page');
  }
  document.querySelectorAll('[data-mobile-nav]').forEach((link) => {
    const selected = link.dataset.mobileNav === section || (section === 'announcements' && link.dataset.mobileNav === 'community');
    link.classList.toggle('is-active', selected);
    if (selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}
