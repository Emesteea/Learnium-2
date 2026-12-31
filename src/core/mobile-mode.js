const MODE_KEY = 'learnium2-mobile-mode';
const MOBILE_QUERY = '(max-width: 860px)';

const listeners = new Set();
let started = false;

function media() {
  return window.matchMedia(MOBILE_QUERY);
}

export function isMobileLayout() {
  return media().matches;
}

export function isAdminOpen(hash = location.hash) {
  return hash === '#/admin' || hash.startsWith('#/admin/') || Boolean(document.querySelector('.admin-shell'));
}

export function savedMobileMode() {
  try {
    return localStorage.getItem(MODE_KEY) === 'prepare' ? 'prepare' : 'study';
  } catch {
    return 'study';
  }
}

export function modeForWidth(width, saved = 'study', hash = '') {
  if (width > 860) return null;
  if (hash === '#/admin' || hash.startsWith('#/admin/')) return null;
  return saved === 'prepare' ? 'prepare' : 'study';
}

export function currentMobileMode() {
  if (!isMobileLayout() || isAdminOpen()) return null;
  return document.documentElement.dataset.mobileMode || savedMobileMode();
}

export function isStudyMode() {
  return currentMobileMode() === 'study';
}

export function canAuthor() {
  return currentMobileMode() !== 'study';
}

export function requireAuthor(message = 'Switch to Prepare to create, import, edit, or delete.') {
  if (canAuthor()) return true;
  import('./dom.js').then(({ showToast }) => showToast(message, 'info')).catch(() => {});
  return false;
}

function applyAttributes() {
  const root = document.documentElement;
  const mode = isMobileLayout() && !isAdminOpen() ? savedMobileMode() : null;
  if (mode) root.dataset.mobileMode = mode;
  else delete root.dataset.mobileMode;
  syncChrome();
  const switcher = document.getElementById('mobile-mode-switch');
  if (switcher) {
    const next = mode === 'prepare' ? 'study' : 'prepare';
    switcher.hidden = !mode;
    switcher.textContent = mode === 'prepare' ? 'Study' : 'Prepare';
    switcher.setAttribute('aria-label', mode === 'prepare' ? 'Switch to Study' : 'Switch to Prepare');
    switcher.dataset.nextMode = next;
  }
  const menu = document.getElementById('mobile-nav-menu');
  if (menu) menu.hidden = !root.classList.contains('mobile-challenge-open');
}

export function syncChrome() {
  const root = document.documentElement;
  const inChallenge = Boolean(document.querySelector('#app .contents-page, #app .activity-page, #app .activity-layout'));
  const hideNav = Boolean(root.dataset.mobileMode) && inChallenge;
  root.classList.toggle('mobile-challenge-open', hideNav);
  const menu = document.getElementById('mobile-nav-menu');
  if (menu) menu.hidden = !hideNav;
}

export function setMobileMode(mode) {
  const next = mode === 'prepare' ? 'prepare' : 'study';
  try { localStorage.setItem(MODE_KEY, next); } catch { /* Storage may be unavailable. */ }
  applyAttributes();
  for (const listener of listeners) listener(next);
  window.dispatchEvent(new CustomEvent('learnium-mobile-mode', { detail: { mode: currentMobileMode() } }));
}

export function onMobileModeChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function ensureControls() {
  const actions = document.querySelector('.topbar-actions');
  if (!actions) return;
  if (!document.getElementById('mobile-mode-switch')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'mobile-mode-switch';
    button.className = 'button button-quiet';
    button.hidden = true;
    button.addEventListener('click', () => setMobileMode(button.dataset.nextMode || 'prepare'));
    actions.prepend(button);
  }
  if (!document.getElementById('mobile-nav-menu')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'mobile-nav-menu';
    button.className = 'button button-quiet';
    button.hidden = true;
    button.textContent = 'Menu';
    button.setAttribute('aria-haspopup', 'true');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      toggleNavSheet();
    });
    actions.prepend(button);
  }
}

function toggleNavSheet() {
  const existing = document.getElementById('mobile-nav-sheet');
  const button = document.getElementById('mobile-nav-menu');
  if (existing) {
    existing.remove();
    button?.setAttribute('aria-expanded', 'false');
    return;
  }
  const sheet = document.createElement('div');
  sheet.id = 'mobile-nav-sheet';
  sheet.className = 'mobile-nav-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', 'Main pages');
  const links = [...document.querySelectorAll('.main-navigation a')].map((link) => {
    const item = document.createElement('a');
    item.href = link.getAttribute('href') || './';
    item.textContent = link.id === 'nav-my-challenges' ? 'My challenges' : (link.querySelector('.nav-label')?.textContent?.trim() || link.id);
    item.addEventListener('click', (event) => {
      event.preventDefault();
      sheet.remove();
      button?.setAttribute('aria-expanded', 'false');
      link.click();
    });
    return item;
  });
  sheet.append(...links);
  document.body.append(sheet);
  button?.setAttribute('aria-expanded', 'true');
  setTimeout(() => document.addEventListener('click', () => {
    sheet.remove();
    button?.setAttribute('aria-expanded', 'false');
  }, { once: true }), 0);
}

export function startMobileMode() {
  if (started) {
    applyAttributes();
    return;
  }
  started = true;
  ensureControls();
  applyAttributes();
  media().addEventListener('change', () => {
    const previous = document.documentElement.dataset.mobileMode || null;
    applyAttributes();
    const next = currentMobileMode();
    if (previous !== next) {
      for (const listener of listeners) listener(next);
      window.dispatchEvent(new CustomEvent('learnium-mobile-mode', { detail: { mode: next } }));
    }
  });
  window.addEventListener('hashchange', () => applyAttributes());
  const app = document.getElementById('app');
  if (app) new MutationObserver(() => syncChrome()).observe(app, { childList: true, subtree: true });
}
