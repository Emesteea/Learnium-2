import {
  beginConnection, getAccessToken, getConnection, isReconnectRequired,
} from './sync/auth.js';
import { currentAccountSession, getSession } from './session.js';
import { getCurrentProfile, renameProfile, validateProfileName } from './profiles.js';
import { closeDialog, openDialog, showToast } from './dom.js';
import { escapeHtml as esc } from './utils.js';

let started = false;
let quota = null;
let quotaCheckedAt = 0;
let quotaExceeded = false;
let quotaRequest = null;

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = value / 1024;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) { size /= 1024; index++; }
  return `${size >= 100 ? Math.round(size) : size.toFixed(1)} ${units[index]}`;
}

export async function readDriveQuota({ force = false } = {}) {
  const connection = await getConnection();
  if (!connection) {
    quota = null;
    return null;
  }
  if (!force && quota && Date.now() - quotaCheckedAt < 5 * 60 * 1000) return quota;
  if (quotaRequest) return quotaRequest;
  quotaRequest = (async () => {
    const token = await getAccessToken();
    const response = await fetch('https://www.googleapis.com/drive/v3/about?fields=storageQuota', {
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'omit',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('Could not check Google Drive storage.');
    const data = (await response.json()).storageQuota || {};
    const limit = data.limit !== undefined ? Number(data.limit) : null;
    const usage = Number(data.usage || 0);
    quota = {
      limit: Number.isFinite(limit) && limit > 0 ? limit : null,
      usage,
      usageInDrive: Number(data.usageInDrive || 0),
      trash: Number(data.usageInDriveTrash || 0),
    };
    quotaCheckedAt = Date.now();
    if (quota.limit && quota.usage < quota.limit) quotaExceeded = false;
    return quota;
  })();
  try { return await quotaRequest; }
  finally { quotaRequest = null; }
}

export function quotaLevel(value = quota) {
  if (quotaExceeded) return 'full';
  if (!value?.limit) return 'ok';
  if (value.usage >= value.limit) return 'full';
  const remaining = value.limit - value.usage;
  if (value.usage / value.limit >= 0.85 || remaining < Math.min(500 * 1024 * 1024, value.limit * 0.1)) return 'warning';
  return 'ok';
}

function banner(id) {
  let element = document.getElementById(id);
  if (!element) {
    element = document.createElement('aside');
    element.id = id;
    element.className = 'drive-warning-banner';
    element.setAttribute('aria-label', id === 'drive-warning' ? 'Google Drive connection' : 'Google Drive storage');
    const header = document.querySelector('#app-shell > header');
    if (id === 'drive-storage-warning') {
      (document.getElementById('drive-warning') || header)?.after(element);
    } else {
      header?.after(element);
    }
  }
  return element;
}

function setBanner(element, html, handler) {
  if (!html) {
    element.hidden = true;
    element.innerHTML = '';
    return;
  }
  element.hidden = false;
  if (element.innerHTML !== html) element.innerHTML = html;
  element.querySelector('button')?.addEventListener('click', handler, { once: false });
  // Replace the button listener by assigning onclick below.
}

function renderBanner(element, html, handler) {
  element.hidden = !html;
  if (!html) {
    element.replaceChildren();
    return;
  }
  if (element.innerHTML !== html) element.innerHTML = html;
  const button = element.querySelector('button');
  if (button) button.onclick = () => Promise.resolve().then(handler).catch((error) => showToast(error.message, 'error'));
}

export async function refreshDriveBanners() {
  const session = getSession();
  if (!session || !['guest', 'account'].includes(session.mode)) return;
  const connection = await getConnection().catch(() => null);
  const reconnect = connection ? await isReconnectRequired().catch(() => false) : false;
  const account = currentAccountSession();
  const linked = account?.state?.drive;
  let html = '';
  if (!connection || reconnect) {
    if (!account) {
      html = '<span><strong>Google Drive is not connected.</strong> Your data is saved only in this browser and could be lost if you clear your browser data.</span><button type="button" class="button button-secondary button-small">Sign in to connect</button>';
    } else if (linked || reconnect) {
      html = `<span><strong>Google Drive is disconnected.</strong> Your latest changes are saved only in this browser.${linked?.email ? ` Reconnect ${esc(linked.email)} to continue synchronising.` : ''}</span><button type="button" class="button button-secondary button-small">Reconnect</button>`;
    } else {
      html = '<span><strong>Google Drive is not connected.</strong> Your data is saved only in this browser and could be lost if you clear your browser data.</span><button type="button" class="button button-secondary button-small">Connect now</button>';
    }
  }
  renderBanner(banner('drive-warning'), html, async () => {
    const { showSyncDialog } = await import('./sync/ui.js');
    await showSyncDialog();
  });

  const level = connection && !reconnect ? quotaLevel() : 'ok';
  let storageHtml = '';
  if (level === 'full') {
    storageHtml = '<span><strong>Your Google Drive is full.</strong> New changes remain saved in this browser. Export and delete some data to free space.</span><button type="button" class="button button-secondary button-small">Free up space</button>';
  } else if (level === 'warning') {
    storageHtml = `<span><strong>Your Google Drive is almost full.</strong> ${esc(formatBytes(quota.usage))} of ${esc(formatBytes(quota.limit))} used. Export older data or delete data you no longer need.</span><button type="button" class="button button-secondary button-small">Manage storage</button>`;
  }
  const storage = banner('drive-storage-warning');
  storage.classList.toggle('is-full', level === 'full');
  renderBanner(storage, storageHtml, async () => {
    const { showStorageManager } = await import('./storage-manager.js');
    await showStorageManager();
  });
}

export function showAccountSetup({ drive = false, message = '' } = {}) {
  const account = currentAccountSession();
  if (!account) {
    import('./account-ui.js').then(({ showAccountDialog }) => showAccountDialog());
    return;
  }
  const profile = getCurrentProfile();
  const confirmed = Boolean(account.state?.profileConfirmed);
  const step = drive || confirmed ? 3 : 2;
  const linked = account.state?.drive;
  const suggested = profile.name === 'My profile' && account.user.name && !account.user.name.includes('@')
    ? account.user.name.trim().slice(0, 40)
    : profile.name;
  const steps = `<ol class="account-setup-steps" aria-label="Account setup">
    <li class="is-done">1. Google account ✓</li>
    <li class="${step > 2 ? 'is-done' : 'is-current'}">2. Your profile${step > 2 ? ' ✓' : ''}</li>
    <li class="${linked?.connected ? 'is-done' : step === 3 ? 'is-current' : ''}">3. Google Drive</li>
  </ol>`;

  const content = step === 2
    ? `<form class="account-setup" data-setup-profile>
        ${steps}
        <div><h3>Set up your profile</h3><p>This name identifies your learning profile. You can create up to three profiles in your account.</p></div>
        <label class="field"><span>Profile name</span><input name="profileName" required maxlength="40" value="${esc(suggested)}" autocomplete="off"></label>
        <div class="form-error" data-error role="alert"></div>
        <div class="dialog-actions"><button type="button" class="button button-quiet" data-later>Finish later</button><button type="submit" class="button button-primary">Continue</button></div>
      </form>`
    : `<div class="account-setup">
        ${steps}
        <div><h3>${linked ? 'Reconnect Google Drive' : 'Connect Google Drive'}</h3>
        <p>${esc(message || (linked
          ? `Your account uses ${linked.email || 'one Google Drive account'} for all of its profiles.`
          : 'Save your learning data and use it on your other devices. All profiles in this account will use the same Google Drive.'))}</p></div>
        <div class="account-setup-actions">
          <button type="button" class="button button-primary" data-drive-same>${linked ? 'Reconnect' : 'Use the same Google account'}${linked?.email || account.user.email ? ` (${esc(linked?.email || account.user.email)})` : ''}</button>
          ${linked ? '' : '<button type="button" class="button button-secondary" data-drive-other>Choose another Google account</button>'}
        </div>
        <p class="small-muted">Learnium stores learning data in its private app folder. You can finish later and continue learning; your changes will upload when you connect.</p>
        <div class="form-error" data-error role="alert"></div>
        <div class="dialog-actions"><button type="button" class="button button-quiet" data-later>Finish later</button></div>
      </div>`;

  const body = openDialog({ title: linked ? 'Google Drive' : 'Complete your account', body: content });
  const errorBox = body.querySelector('[data-error]');
  body.querySelector('[data-later]').addEventListener('click', closeDialog);
  body.querySelector('[data-setup-profile]')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type=submit]');
    button.disabled = true;
    try {
      const name = validateProfileName(form.elements.profileName.value, profile.id);
      if (name !== profile.name) await renameProfile(profile.id, name);
      const { syncCloudAccount } = await import('./cloud-account.js');
      await syncCloudAccount({ profileConfirmed: true });
      showAccountSetup({ drive: true });
    } catch (error) {
      errorBox.textContent = error.message;
      button.disabled = false;
    }
  });
  for (const [selector, different] of [['[data-drive-same]', false], ['[data-drive-other]', true]]) {
    body.querySelector(selector)?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      errorBox.textContent = '';
      try {
        const { prepareAccountLeave } = await import('./account-ui.js');
        await prepareAccountLeave();
        try { await navigator.storage?.persist?.(); } catch { /* Optional. */ }
        await beginConnection({ different });
      } catch (error) {
        errorBox.textContent = error.message || 'Could not connect Google Drive.';
        button.disabled = false;
      }
    });
  }
}

export function startAccountStatus() {
  if (started) return;
  started = true;
  const refresh = () => refreshDriveBanners().catch(() => {});
  const checkQuota = async (force = false) => {
    try {
      if (navigator.onLine !== false && await getConnection()) await readDriveQuota({ force });
      else quota = null;
    } catch { /* Connection warnings are handled separately. */ }
    refresh();
  };
  window.addEventListener('learnium-drive-status', refresh);
  window.addEventListener('learnium-account-changed', () => { quota = null; refresh(); void checkQuota(true); });
  window.addEventListener('learnium-drive-quota', (event) => {
    if (event.detail?.full) quotaExceeded = true;
    refresh();
    void checkQuota(true);
  });
  window.addEventListener('learnium-sync-finished', () => { void checkQuota(false); });
  window.addEventListener('online', () => { void checkQuota(true); });
  setInterval(() => {
    if (document.visibilityState === 'visible') void checkQuota(false);
  }, 5 * 60 * 1000);

  let timer = null;
  import('./profiles.js').then(({ onProfilesChanged, listProfiles }) => {
    let signature = JSON.stringify(listProfiles({ includeDeleted: true }).map(({ id, name, deleted, updatedAt }) => [id, name, deleted, updatedAt]));
    onProfilesChanged(() => {
      const next = JSON.stringify(listProfiles({ includeDeleted: true }).map(({ id, name, deleted, updatedAt }) => [id, name, deleted, updatedAt]));
      if (next === signature) return;
      signature = next;
      clearTimeout(timer);
      timer = setTimeout(() => {
        import('./cloud-account.js').then(({ syncCloudAccount }) => syncCloudAccount()).catch(() => {});
      }, 800);
    });
  });
  const syncAccount = () => {
    if (document.visibilityState === 'visible' && navigator.onLine !== false && currentAccountSession()) {
      import('./cloud-account.js').then(({ syncCloudAccount }) => syncCloudAccount()).catch(() => {});
    }
  };
  window.addEventListener('online', syncAccount);
  setInterval(syncAccount, 60000);

  refresh();
  void checkQuota(true);
  try {
    const error = sessionStorage.getItem('learnium2-drive-auth-error');
    if (error) {
      sessionStorage.removeItem('learnium2-drive-auth-error');
      showToast(error, 'error');
    }
    if (sessionStorage.getItem('learnium2-show-setup')) {
      sessionStorage.removeItem('learnium2-show-setup');
      if (currentAccountSession()) showAccountSetup();
    }
  } catch { /* Optional interface state. */ }
}
