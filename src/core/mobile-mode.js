const MODE_KEY = 'learnium2-mobile-mode';
const MOBILE_QUERY = '(max-width: 860px)';
const BACK_SELECTOR = '[data-back], .community-back, .module-guide-back, [data-module-home]';

const listeners = new Set();
let started = false;
let passingBack = false;
let lastHash = '';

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

function hashRoute(hash = location.hash) {
  return hash.startsWith('#/');
}

function overlayOpen() {
  return Boolean(
    document.querySelector('#modal-root .dialog')
    || document.querySelector('#app-shell.explorer-open')
    || document.getElementById('mobile-nav-sheet')
    || document.querySelector('#profile-menu:not([hidden])')
    || document.querySelector('#notification-panel:not([hidden])')
    || document.querySelector('.analysis-control-menu:not([hidden])'),
  );
}

function pageBackControl() {
  return document.querySelector(`#app ${BACK_SELECTOR}`);
}

export function mobileNeedsBackTrap({ mobile, admin, hash, overlay, hasBack }) {
  if (!mobile || admin) return false;
  if (overlay) return true;
  if (hash && String(hash).startsWith('#/')) return false;
  return Boolean(hasBack);
}

function needsBackTrap() {
  return mobileNeedsBackTrap({
    mobile: isMobileLayout(),
    admin: isAdminOpen(),
    hash: location.hash,
    overlay: overlayOpen(),
    hasBack: Boolean(pageBackControl()),
  });
}

function armBackTrap() {
  if (!needsBackTrap() || history.state?.learniumBack) return;
  history.pushState({ ...(history.state || {}), learniumBack: true }, '', location.href);
}

async function closeOverlays() {
  const sheet = document.getElementById('mobile-nav-sheet');
  if (sheet) {
    sheet.remove();
    document.querySelectorAll('[aria-expanded="true"]').forEach((node) => {
      if (node.id === 'mobile-nav-menu' || node.id === 'mobile-utility-menu' || node.classList.contains('mobile-page-menu')) {
        node.setAttribute('aria-expanded', 'false');
      }
    });
    return true;
  }
  const profile = document.querySelector('#profile-menu:not([hidden])');
  if (profile) {
    document.getElementById('profile-button')?.click();
    return true;
  }
  const notices = document.querySelector('#notification-panel:not([hidden])');
  if (notices) {
    document.getElementById('notifications-button')?.click();
    return true;
  }
  const analysis = document.querySelector('.analysis-control-menu:not([hidden])');
  if (analysis) {
    analysis.hidden = true;
    return true;
  }
  if (document.querySelector('#modal-root .dialog')) {
    const { closeDialog } = await import('./dom.js');
    closeDialog();
    return true;
  }
  if (document.querySelector('#app-shell.explorer-open')) {
    const { closeFileExplorer } = await import('./explorer/index.js');
    closeFileExplorer();
    return true;
  }
  return false;
}

async function stepMobileBack() {
  if (await closeOverlays()) return true;
  const back = pageBackControl();
  if (!back) return false;
  passingBack = true;
  back.click();
  passingBack = false;
  return true;
}

function fitActivity() {
  return Boolean(document.querySelector('#app .activity-page > .activity-layout:not(.is-note), #app .syllabus-wide-activity'));
}

function nestedPage() {
  return Boolean(pageBackControl() || document.querySelector('#app .contents-page, #app .activity-page, #app .activity-layout'));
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
  const utilitySwitch = document.getElementById('mobile-utility-mode');
  if (utilitySwitch && mode) {
    utilitySwitch.textContent = mode === 'prepare' ? 'Study' : 'Prepare';
    utilitySwitch.dataset.nextMode = mode === 'prepare' ? 'study' : 'prepare';
  }
}

export function syncChrome() {
  const root = document.documentElement;
  const mobile = Boolean(root.dataset.mobileMode);
  const nested = mobile && nestedPage();
  const hideNav = mobile && Boolean(document.querySelector('#app .contents-page, #app .activity-page, #app .activity-layout'));
  root.classList.toggle('mobile-challenge-open', hideNav);
  root.classList.toggle('mobile-nested', nested);
  root.classList.toggle('mobile-fit-view', mobile && fitActivity());
  const utility = document.getElementById('mobile-utility-bar');
  if (utility) utility.hidden = !mobile || nested;
  placeAccountControls(mobile);
  if (mobile) placePageMenus();
  else document.querySelectorAll('.mobile-page-menu').forEach((button) => button.remove());
  armBackTrap();
}

function placeAccountControls(mobile) {
  const actions = document.querySelector('.topbar-actions');
  const bar = document.getElementById('mobile-utility-bar');
  const settings = document.getElementById('settings-button');
  const profile = document.querySelector('.profile-switcher');
  const notices = document.getElementById('notifications-button');
  if (!actions || !settings) return;
  if (mobile && bar && !bar.hidden) {
    if (notices && notices.parentElement !== bar) bar.append(notices);
    if (profile && profile.parentElement !== bar) bar.append(profile);
    if (settings.parentElement !== bar) bar.append(settings);
    return;
  }
  if (settings.parentElement !== actions) actions.append(settings);
  if (profile && profile.parentElement !== actions) actions.insertBefore(profile, settings);
  if (notices && notices.parentElement !== actions) actions.insertBefore(notices, profile || settings);
}

function placePageMenus() {
  if (!document.documentElement.classList.contains('mobile-nested')) {
    document.querySelectorAll('.mobile-page-menu').forEach((button) => button.remove());
    return;
  }
  const hosts = document.querySelectorAll('#app .contents-navigation, #app .activity-topline, #app .community-detail-top, #app .module-guide-header, #app .announcement-detail');
  const targets = hosts.length ? hosts : document.querySelectorAll('#app .community-back, #app .module-guide-back');
  targets.forEach((host) => {
    const row = host.matches(BACK_SELECTOR) ? host.parentElement : host;
    if (!row || row.querySelector('.mobile-page-menu')) return;
    (row.querySelector('.activity-top-actions') || row).append(pageMenuButton());
  });
}

function pageMenuButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button button-quiet mobile-page-menu';
  button.textContent = 'Menu';
  button.setAttribute('aria-haspopup', 'true');
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleNavSheet(button);
  });
  return button;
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
  const shell = document.getElementById('app-shell');
  const actions = document.querySelector('.topbar-actions');
  if (!shell || !actions) return;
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
      toggleNavSheet(button);
    });
    actions.prepend(button);
  }
  if (!document.getElementById('mobile-utility-bar')) {
    const bar = document.createElement('div');
    bar.id = 'mobile-utility-bar';
    bar.className = 'mobile-utility-bar';
    bar.hidden = true;
    bar.innerHTML = '<button type="button" class="button button-quiet" id="mobile-utility-menu" aria-haspopup="true" aria-expanded="false">Menu</button><button type="button" class="button button-quiet" id="mobile-utility-mode">Prepare</button>';
    bar.querySelector('#mobile-utility-menu').addEventListener('click', (event) => {
      event.stopPropagation();
      toggleNavSheet(event.currentTarget);
    });
    bar.querySelector('#mobile-utility-mode').addEventListener('click', (event) => {
      setMobileMode(event.currentTarget.dataset.nextMode || 'prepare');
    });
    shell.querySelector('#app')?.before(bar);
  }
}

function menuAction(label, run) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    document.getElementById('mobile-nav-sheet')?.remove();
    run();
  });
  return button;
}

function toggleNavSheet(button) {
  const existing = document.getElementById('mobile-nav-sheet');
  if (existing) {
    existing.remove();
    button?.setAttribute('aria-expanded', 'false');
    return;
  }
  const sheet = document.createElement('div');
  sheet.id = 'mobile-nav-sheet';
  sheet.className = 'mobile-nav-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', 'Menu');
  const nested = document.documentElement.classList.contains('mobile-nested');
  const items = [];
  if (nested) {
    for (const link of document.querySelectorAll('.main-navigation a')) {
      const item = document.createElement('a');
      item.href = link.getAttribute('href') || './';
      item.textContent = link.id === 'nav-my-challenges' ? 'My challenges' : (link.querySelector('.nav-label')?.textContent?.trim() || link.id);
      item.addEventListener('click', (event) => {
        event.preventDefault();
        sheet.remove();
        link.click();
      });
      items.push(item);
    }
  }
  const mode = currentMobileMode();
  items.push(menuAction(mode === 'prepare' ? 'Switch to Study' : 'Switch to Prepare', () => setMobileMode(mode === 'prepare' ? 'study' : 'prepare')));
  if (mode === 'prepare') {
    const edit = document.querySelector('#app .activity-top-actions [data-edit-activity], #app .activity-top-actions [data-edit]');
    const remove = document.querySelector('#app .activity-top-actions [data-delete-activity], #app .activity-top-actions [data-delete]');
    if (edit && edit.getClientRects().length === 0) items.push(menuAction('Edit', () => edit.click()));
    if (remove && remove.getClientRects().length === 0) items.push(menuAction('Delete', () => remove.click()));
  }
  items.push(menuAction('File explorer', () => {
    import('./explorer/index.js').then(({ openFileExplorer }) => openFileExplorer()).catch(() => {});
  }));
  if (document.getElementById('notifications-button')) {
    items.push(menuAction('Notifications', () => document.getElementById('notifications-button')?.click()));
  }
  items.push(menuAction('Profile', () => document.getElementById('profile-button')?.click()));
  items.push(menuAction('Settings', () => document.getElementById('settings-button')?.click()));
  items.push(menuAction('Help & About', () => document.getElementById('help-button')?.click()));
  sheet.append(...items);
  document.body.append(sheet);
  button?.setAttribute('aria-expanded', 'true');
  armBackTrap();
  setTimeout(() => document.addEventListener('click', () => {
    sheet.remove();
    button?.setAttribute('aria-expanded', 'false');
  }, { once: true }), 0);
}

function onBackClick(event) {
  if (passingBack || !isMobileLayout() || isAdminOpen()) return;
  const back = event.target.closest?.(BACK_SELECTOR);
  if (!back || !history.state?.learniumBack || hashRoute()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  history.back();
}

async function onPopState() {
  const hashChanged = location.hash !== lastHash;
  lastHash = location.hash;
  if (!isMobileLayout() || isAdminOpen()) return;
  if (hashChanged) {
    armBackTrap();
    return;
  }
  if (history.state?.learniumBack) return;
  await stepMobileBack();
  requestAnimationFrame(() => armBackTrap());
}

export function startMobileMode() {
  if (started) {
    applyAttributes();
    return;
  }
  started = true;
  lastHash = location.hash;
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
  window.addEventListener('hashchange', () => {
    lastHash = location.hash;
    applyAttributes();
  });
  window.addEventListener('popstate', () => { onPopState().catch(() => {}); });
  document.addEventListener('click', onBackClick, true);
  const app = document.getElementById('app');
  if (app) new MutationObserver(() => syncChrome()).observe(app, { childList: true, subtree: true });
  const modal = document.getElementById('modal-root');
  if (modal) new MutationObserver(() => armBackTrap()).observe(modal, { childList: true });
  const shell = document.getElementById('app-shell');
  if (shell) new MutationObserver(() => armBackTrap()).observe(shell, { attributes: true, attributeFilter: ['class'] });
}
