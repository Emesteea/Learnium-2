import './sync.css';
import { openDialog, closeDialog, showToast } from '../dom.js';
import { track, flushStatistics } from '../analytics.js';
import { escapeHtml as esc } from '../utils.js';
import { GOOGLE_ICON } from '../google-icon.js';
import { beginConnection, completeConnection, disconnectConnection, getConnection } from './auth.js';
import { getMeta } from './storage.js';
import { syncEngine, getSyncState, resetSyncState, withSyncLock, requestFullScan } from './engine.js';
import { pendingCount } from './local.js';
import { onLocalChange } from './tracking.js';
import { getCurrentProfileId, getProfile, listProfiles, markAllProfilesDirty, onProfilesChanged, setWorkspaceOwner, DEFAULT_PROFILE_ID } from '../profiles.js';
import { callProfile } from '../profile-bridge.js';
import { purgeRetiredProfiles, syncProfileList, withAccountSyncLock } from './profiles.js';
import { currentAccountSession, getSession } from '../session.js';
import { getAll } from '../db.js';
import { profileSwitchTarget } from '../profile-transition.js';

let callbacks = {};
let connection = null;
let status = { kind: 'disconnected', message: 'Google Drive is not connected.' };
let debounceTimer = null;
let retryTimer = null;
let retryCount = 0;
let running = null;
let rerun = false;
let started = false;
let conflictCount = 0;
let lastSyncAt = null;
let updateBanner = null;
let deferredStartup = false;
let failureCount = 0;
let failureNotice = null;
let failureDismissed = false;

function removeFailureNotice() {
  failureNotice?.remove();
  failureNotice = null;
}

function showFailureNotice() {
  if (!connection || failureDismissed) return;
  if (!failureNotice) {
    failureNotice = document.createElement('aside');
    failureNotice.className = 'sync-failure-notice';
    failureNotice.setAttribute('role', 'status');
    failureNotice.setAttribute('aria-label', 'Synchronisation problem');
    failureNotice.innerHTML = `<p></p><div class="sync-actions"><button type="button" class="button button-secondary button-small" data-retry>Retry</button><button type="button" class="button button-quiet button-small" data-local>Continue with local data</button></div>`;
    (document.querySelector('#app-shell') || document.body).append(failureNotice);
    failureNotice.querySelector('[data-retry]').addEventListener('click', async () => {
      if (['reconnect'].includes(status.kind) || status.code === 'account_mismatch') {
        await showSyncDialog();
        return;
      }
      await runSync({ full: true });
    });
    failureNotice.querySelector('[data-local]').addEventListener('click', () => {
      failureDismissed = true;
      removeFailureNotice();
      showToast('You are using the data saved on this device. Open the synchronisation status to try again.', 'info');
    });
  }
  failureNotice.querySelector('p').textContent = `Synchronisation could not be completed. ${status.message}`;
  failureNotice.querySelector('[data-retry]').textContent =
    status.kind === 'reconnect' || status.code === 'account_mismatch' ? 'Open Drive settings' : 'Retry';
}

function downloadJson(value, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function timeLabel(value) {
  if (!value) return 'Not yet synchronised';
  return new Date(value).toLocaleString();
}

async function updateIndicator() {
  const button = document.querySelector('#sync-button');
  if (!button) return;
  let pending = 0;
  try { pending = connection ? await pendingCount() : 0; } catch { /* Keep the current status visible. */ }
  button.hidden = !connection;
  const labels = {
    syncing: 'Syncing…',
    synced: 'Synced',
    offline: 'Offline',
    error: 'Sync paused',
    reconnect: 'Reconnect Drive',
    pending: 'Saved on device',
    conflict: 'Review conflicts',
  };
  let kind = status.kind;
  if (kind === 'synced' && pending) kind = 'pending';
  if (kind === 'synced' && conflictCount) kind = 'conflict';
  button.textContent = labels[kind] || 'Google Drive';
  button.dataset.status = kind;
  button.title = `${status.message}${pending ? ` ${pending} change${pending === 1 ? '' : 's'} waiting to synchronise.` : ''}`;
  button.setAttribute('aria-label', `${button.textContent}. ${button.title}`);

  const panel = document.querySelector('[data-sync-status]');
  if (panel) {
    panel.dataset.status = kind;
    panel.querySelector('[data-sync-message]').textContent = status.message;
    panel.querySelector('[data-sync-detail]').textContent =
      `Last synchronised: ${timeLabel(lastSyncAt)}${pending ? ` · ${pending} pending change${pending === 1 ? '' : 's'}` : ''}`;
    const conflicts = document.querySelector('[data-sync-conflicts]');
    if (conflicts) {
      conflicts.hidden = !conflictCount;
      conflicts.textContent = `Review ${conflictCount} conflict${conflictCount === 1 ? '' : 's'}`;
    }
    for (const control of document.querySelectorAll('[data-sync-now]')) control.disabled = status.kind === 'syncing';
  }
}

function setStatus(kind, message) {
  status = { kind, message };
  updateIndicator().catch(() => {});
}

function schedule(delay = 3000) {
  if (!connection) return;
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => { runSync(); }, delay);
}

function scheduleRetry() {
  clearTimeout(retryTimer);
  const delay = Math.min(5 * 60 * 1000, 5000 * 2 ** retryCount++);
  retryTimer = setTimeout(() => {
    if (connection && navigator.onLine !== false) runSync();
  }, delay);
}

export async function runSync(options = {}) {
  if (!connection) {
    connection = await getConnection();
    if (!connection) return null;
  }
  if (running) {
    if (options.queue !== false) rerun = true;
    return running;
  }
  clearTimeout(debounceTimer);
  const slowTimer = setTimeout(() => {
    if (!connection || status.kind !== 'syncing') return;
    showFailureNotice();
    if (failureNotice) {
      failureNotice.querySelector('p').textContent =
        'Synchronisation is taking longer than expected. Your changes are saved on this device, and you can continue working while Learnium finishes.';
    }
  }, 30000);
  running = (async () => {
    if (navigator.onLine === false) {
      setStatus('offline', 'You are offline. Changes are saved on this device and will sync when you reconnect.');
      showFailureNotice();
      return null;
    }
    setStatus('syncing', 'Synchronising with Google Drive…');
    try {
      const result = await withAccountSyncLock(async () => {
        const connected = await getConnection();
        if (!connected) return { connected: false };
        const currentState = await getSyncState();
        if (currentState.state && currentState.state.accountId !== connected.account.id) {
          throw Object.assign(new Error('This device was previously synchronised with a different Google account.'), { code: 'account_mismatch' });
        }

        let firstError = null;
        try {
          await syncProfileList();
        } catch (error) {
          if (error.code === 'reconnect_required') throw error;
          // Do not upload profile data before confirming that the profile still exists.
          if (currentAccountSession()) {
            const { syncCloudAccount } = await import('../cloud-account.js');
            await syncCloudAccount();
          }
          firstError = error;
        }
        await purgeRetiredProfiles().catch((error) => console.warn('Could not remove retired profile files:', error));

        let combined = { connected: true, changed: false, concurrent: false, uploaded: 0, downloaded: 0, conflicts: 0, snapshotError: null };
        const currentId = getCurrentProfileId();
        const profiles = listProfiles();
        profiles.sort((a, b) => Number(b.id === currentId) - Number(a.id === currentId));
        let otherConflicts = 0;

        for (const profile of profiles) {
          if (getProfile(profile.id)?.deleted) continue;
          try {
            const item = profile.id === currentId
              ? await syncEngine.sync(options)
              : await callProfile(profile.id, 'sync', { full: Boolean(options.full) });
            if (!item?.connected) continue;
            combined.changed ||= Boolean(item.changed && profile.id === currentId);
            combined.concurrent ||= Boolean(item.concurrent);
            combined.uploaded += item.uploaded || 0;
            combined.downloaded += item.downloaded || 0;
            combined.snapshotError ||= item.snapshotError || null;
            if (profile.id !== currentId) otherConflicts += item.conflicts || 0;
          } catch (error) {
            if (getProfile(profile.id)?.deleted) continue;
            if (error.code === 'reconnect_required') throw error;
            if (profile.id === currentId && !firstError) firstError = error;
            else if (!firstError) {
              firstError = Object.assign(new Error(`${profile.name}: ${error.message}`), { code: error.code });
            }
          }
        }
        if (combined.changed) await callbacks.onDataChanged?.();
        if (firstError) throw firstError;
        combined.otherConflicts = otherConflicts;
        return combined;
      });
      connection = await getConnection();
      if (!connection) {
        conflictCount = 0;
        removeFailureNotice();
        setStatus('disconnected', 'Google Drive is not connected.');
        return null;
      }
      const { state } = await getSyncState();
      lastSyncAt = state?.lastSyncAt || result?.lastSyncAt || null;
      conflictCount = (state ? Object.keys(state.conflicts).length : 0) + (result?.otherConflicts || 0);
      retryCount = 0;
      failureCount = 0;
      failureDismissed = false;
      removeFailureNotice();
      clearTimeout(retryTimer);
      if (result?.snapshotError) {
        setStatus('synced', `Your data is synchronised. The recovery snapshot could not be saved: ${result.snapshotError}`);
      } else {
        setStatus('synced', result?.otherConflicts
          ? 'Synchronised. Another profile has synchronisation conflicts. Switch to that profile to review them.'
          : conflictCount
            ? 'Synchronised. Some content was edited on more than one device; both versions have been preserved.'
            : 'Your data is synchronised with Google Drive.');
      }
      return result;
    } catch (error) {
      console.warn('Learnium synchronisation:', error);
      if (status.kind !== 'error' && status.kind !== 'reconnect') track('sync_failed', error?.code || 'unknown');
      connection = await getConnection().catch(() => connection);
      if (error.code === 'reconnect_required') {
        setStatus('reconnect', 'Google Drive authorisation has expired or was removed. Reconnect to continue syncing. Your changes remain on this device.');
      } else if (error.code === 'account_mismatch') {
        setStatus('error', error.message);
      } else if (navigator.onLine === false || error.code === 'network') {
        setStatus('offline', 'Google Drive is currently unavailable. Changes are saved on this device and Learnium will retry automatically.');
        scheduleRetry();
      } else {
        setStatus('error', error.message || 'Synchronisation failed. Your local data is saved.');
        scheduleRetry();
      }
      status.code = error.code;
      failureCount += 1;
      if (failureCount >= 2 || ['reconnect_required', 'account_mismatch'].includes(error.code)) showFailureNotice();
      return null;
    }
  })();
  try {
    return await running;
  } finally {
    clearTimeout(slowTimer);
    running = null;
    window.dispatchEvent(new Event('learnium-sync-finished'));
    window.dispatchEvent(new Event('learnium-drive-status'));
    if (rerun) {
      rerun = false;
      if (connection && !['reconnect', 'error', 'offline'].includes(status.kind)) schedule(1000);
    }
  }
}

function showStartupOverlay(switchingTo = null) {
  const overlay = document.createElement('div');
  overlay.className = 'sync-startup';
  overlay.setAttribute('role', 'status');
  const title = switchingTo ? `Switching to ${switchingTo.name}` : 'Loading your learning data';
  overlay.innerHTML = `<div class="sync-startup-card"><div class="sync-spinner" aria-hidden="true"></div><h2>${esc(title)}</h2><p>Downloading this profile's learning data from Google Drive for the first time.</p><button type="button" class="button button-secondary">Continue with local data</button></div>`;
  document.body.append(overlay);
  const shell = document.querySelector('#app-shell');
  if (shell) shell.inert = true;
  return overlay;
}

export async function prepareSync(options = {}) {
  callbacks = options;
  let authError = null;
  try {
    await completeConnection();
  } catch (error) {
    authError = error;
    track('sign_in_failed', error?.code || 'unknown');
  }
  try {
    connection = await getConnection();
  } catch (error) {
    console.warn('Could not read Google Drive connection:', error);
    connection = null;
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'sync-button';
  button.className = 'button button-quiet sync-indicator';
  button.hidden = !connection;
  button.addEventListener('click', () => showSyncDialog());
  document.querySelector('.topbar-actions')?.prepend(button);

  if (connection) {
    const { state } = await getSyncState();
    lastSyncAt = state?.lastSyncAt || null;
    conflictCount = state ? Object.keys(state.conflicts).length : 0;
    const challenges = await getAll('challenges');
    const hasLocalData = Boolean(state?.lastSyncAt) || challenges.length > 0;
    if (hasLocalData || navigator.onLine === false) {
      deferredStartup = true;
      setStatus(navigator.onLine === false ? 'offline' : 'pending',
        navigator.onLine === false
          ? 'You are offline. You can continue using the data saved on this device.'
          : 'Your data is available on this device. Checking Google Drive in the background…');
    } else {
      const overlay = showStartupOverlay(profileSwitchTarget());
      let timer;
      try {
        await Promise.race([
          runSync({ full: true }),
          new Promise((resolve) => {
            overlay.querySelector('button').addEventListener('click', resolve, { once: true });
            timer = setTimeout(resolve, 5000);
          }),
        ]);
      } finally {
        clearTimeout(timer);
        overlay.remove();
        const shell = document.querySelector('#app-shell');
        if (shell) shell.inert = false;
      }
    }
  }
  if (authError) setTimeout(() => {
    showToast(authError.message || 'Google Drive connection failed.', 'error');
    showSyncDialog();
  }, 0);
}

export function startSync() {
  if (started) return;
  started = true;
  onLocalChange((detail) => {
    if (detail.type === 'remote') {
      if (detail.remoteTab) callbacks.onDataChanged?.();
      return;
    }
    if (!connection) return;
    if (status.kind !== 'syncing' && status.kind !== 'reconnect') {
      setStatus(navigator.onLine === false ? 'offline' : 'pending',
        navigator.onLine === false
          ? 'You are offline. Changes are saved on this device and will sync when you reconnect.'
          : 'Changes are saved on this device and will sync shortly.');
    }
    if (status.kind !== 'reconnect') schedule();
  });
  let profileSignature = JSON.stringify(listProfiles({ includeDeleted: true }).map(({ id, name, deleted, updatedAt }) => [id, name, deleted, updatedAt]));
  onProfilesChanged(() => {
    const profiles = listProfiles({ includeDeleted: true });
    const next = JSON.stringify(profiles.map(({ id, name, deleted, updatedAt }) => [id, name, deleted, updatedAt]));
    if (next === profileSignature) return;
    profileSignature = next;
    if (connection && profiles.some((profile) => profile.dirty) && status.kind !== 'reconnect') schedule(1000);
  });
  window.addEventListener('online', () => { if (connection) runSync(); });
  window.addEventListener('learnium-drive-status', async () => {
    const current = await getConnection().catch(() => null);
    const previous = connection;
    connection = current;
    if (!current) {
      removeFailureNotice();
      if (previous) {
        conflictCount = 0;
        setStatus('disconnected', 'Google Drive is not connected.');
      }
    } else if (!previous || previous.connectedAt !== current.connectedAt) {
      setStatus('pending', 'Google Drive is connected.');
      schedule(300);
    }
  });
  window.addEventListener('offline', () => {
    if (connection) setStatus('offline', 'You are offline. Changes are saved on this device and will sync when you reconnect.');
  });
  const resume = async () => {
    if (document.visibilityState !== 'visible') return;
    const current = await getConnection().catch(() => connection);
    const changedConnection = current?.connectedAt !== connection?.connectedAt;
    connection = current;
    if (!connection) {
      conflictCount = 0;
      setStatus('disconnected', 'Google Drive is not connected.');
      return;
    }
    if (changedConnection) setStatus('pending', 'Google Drive is connected.');
    if (status.kind !== 'reconnect' && !running) schedule(300);
  };
  window.addEventListener('focus', resume);
  document.addEventListener('visibilitychange', resume);
  setInterval(() => {
    if (connection && document.visibilityState === 'visible' && navigator.onLine !== false &&
        status.kind !== 'reconnect' && !running) runSync();
  }, 60000);

  if (deferredStartup) {
    deferredStartup = false;
    if (connection) void runSync({ full: true });
  }

  // A startup synchronisation may finish after the timeout and before listeners exist.
  if (connection && running) {
    running.then(async (result) => {
      if (result?.changed) await callbacks.onDataChanged?.();
    });
  }
  updateIndicator().catch(() => {});
  if (connection) {
    getSyncState().then(({ state }) => {
      if (state && connection && state.accountId !== connection.account.id) showSyncDialog();
    }).catch(() => {});
  }
}

export function showUpdateBanner(onShow) {
  if (!updateBanner) {
    updateBanner = document.createElement('div');
    updateBanner.className = 'sync-update-banner';
    updateBanner.setAttribute('role', 'status');
    updateBanner.innerHTML = '<span>New changes from another device or tab have been saved.</span><button type="button" class="button button-secondary button-small">Show updates</button>';
    document.body.append(updateBanner);
  }
  updateBanner.hidden = false;
  updateBanner.querySelector('button').onclick = async () => {
    await onShow();
  };
}

export function hideUpdateBanner() {
  if (updateBanner) updateBanner.hidden = true;
}

export async function disconnectAccount() {
  // Send pending events while the account is still connected.
  await Promise.race([flushStatistics(), new Promise((resolve) => setTimeout(resolve, 1500))]);
  clearTimeout(debounceTimer);
  clearTimeout(retryTimer);
  rerun = false;
  await withAccountSyncLock(async () => {
    await withSyncLock(async () => { await disconnectConnection(); });
  });
  clearTimeout(debounceTimer);
  clearTimeout(retryTimer);
  rerun = false;
  connection = null;
  conflictCount = 0;
  removeFailureNotice();
  setStatus('disconnected', 'Google Drive is not connected.');
  if (!currentAccountSession()) track('sign_out');
  window.dispatchEvent(new Event('learnium-account-changed'));
}

export async function showSyncDialog() {
  connection = await getConnection();
  const { state } = await getSyncState();
  const mismatch = Boolean(connection && state && state.accountId !== connection.account.id);
  const localRecovery = await getMeta('localRecovery') || [];

  let bodyHtml;
  const account = currentAccountSession();
  const linked = account?.state?.drive;
  if (!connection && getSession()) {
    if (!account) {
      bodyHtml = `<div class="sync-stack">
        <p class="dialog-copy">Sign in to Learnium with Google to create your account. You can then connect Google Drive to synchronise your learning data across devices.</p>
        <p class="small-muted">Your guest data will be added to your account automatically.</p>
        <div class="form-error" data-sync-error role="alert"></div>
        <div class="dialog-actions"><button type="button" class="google-signin-button" style="width:auto" data-sync-signin>${GOOGLE_ICON}<span>Continue with Google</span></button></div>
      </div>`;
    } else {
      bodyHtml = `<div class="sync-stack">
        <p class="dialog-copy">${linked
          ? `Google Drive is disconnected. Your account remains linked to <strong>${esc(linked.email || linked.name || 'your Google Drive')}</strong>. Reconnect this Drive to continue synchronising all of your profiles.`
          : 'Connect Google Drive to use your challenges, lessons, and practice history on your computer and phone. All profiles in your Learnium account share one Google Drive.'}</p>
        <p class="small-muted">Learnium stores its synchronisation data in a private app folder. Your connection is saved securely so your other devices can connect automatically.</p>
        <p class="small-muted sync-policy">Read the <a href="${import.meta.env.BASE_URL}privacy.html" target="_blank" rel="noopener">Privacy Policy</a> and <a href="${import.meta.env.BASE_URL}terms.html" target="_blank" rel="noopener">Terms of Service</a> before connecting.</p>
        <div class="account-setup-actions">
          <button type="button" class="button button-primary" data-sync-connect>${linked ? 'Reconnect Google Drive' : 'Use the same Google account'}${linked?.email || account.user.email ? ` (${esc(linked?.email || account.user.email)})` : ''}</button>
          ${linked ? '' : '<button type="button" class="button button-secondary" data-sync-connect-other>Choose another Google account</button>'}
        </div>
        <section class="sync-recovery"><h3>Storage</h3><p class="small-muted">Export challenges to keep a copy on your computer, or restore previously exported challenges.</p><div class="sync-actions"><button type="button" class="button button-secondary" data-sync-storage>Manage storage</button></div></section>
        <div class="form-error" data-sync-error role="alert"></div>
      </div>`;
    }
  } else if (!connection) {
    bodyHtml = `<p class="dialog-copy">Connect Google Drive to use your challenges, lessons, and practice history on your computer and phone. Learnium stores its synchronisation data in a private app folder in your Drive.</p>
      <p class="small-muted sync-policy">Read the <a href="${import.meta.env.BASE_URL}privacy.html" target="_blank" rel="noopener">Privacy Policy</a> and <a href="${import.meta.env.BASE_URL}terms.html" target="_blank" rel="noopener">Terms of Service</a> before connecting.</p>
      <form data-sync-connect-form class="sync-stack">
        <div class="form-error" data-sync-error role="alert"></div>
        <div class="dialog-actions"><button type="submit" class="button button-primary">Connect Google Drive</button></div>
      </form>`;
  } else {
    bodyHtml = `<div class="sync-stack">
      <div><strong>${esc(connection.account.name || 'Google Drive')}</strong><div class="small-muted">${esc(connection.account.email || '')}</div></div>
      <div class="sync-status" data-sync-status><strong data-sync-message></strong><small data-sync-detail></small></div>
      ${mismatch ? `<div class="sync-warning"><p>This device previously synchronised with another Google account. Merging will combine this device's current data with the newly connected account.</p><button type="button" class="button button-primary" data-sync-merge>Merge data into this account</button></div>` : ''}
      <section class="drive-storage" data-drive-storage><div data-storage-summary class="small-muted">Checking Google Drive storage…</div><div class="sync-actions"><button type="button" class="button button-secondary button-small" data-sync-storage>Manage storage</button></div></section>
      <div class="sync-actions">
        ${status.kind === 'reconnect'
          ? '<button type="button" class="button button-primary" data-sync-reconnect>Reconnect Google Drive</button>'
          : `<button type="button" class="button button-primary" data-sync-now ${mismatch ? 'disabled' : ''}>Sync now</button>`}
        <button type="button" class="button button-secondary" data-sync-conflicts ${conflictCount ? '' : 'hidden'}>Review conflicts</button>
        <button type="button" class="button button-quiet" data-sync-disconnect>Disconnect</button>
      </div>
      <p class="small-muted">${connection.managed
          ? 'This Google Drive is shared by all profiles in your account and connects automatically on your other devices. Disconnecting pauses synchronisation on every device and keeps your data.'
          : "Learnium stays connected on this device until you disconnect or clear the browser's site data. Disconnecting keeps your local data and your Google Drive files."}</p>
      ${mismatch ? '' : `<section class="sync-recovery"><h3>Recovery snapshots</h3><p class="small-muted">Learnium periodically saves complete recovery copies to Google Drive.</p><div class="sync-actions"><button type="button" class="button button-secondary" data-sync-snapshots>View recovery snapshots</button><button type="button" class="button button-quiet" data-sync-create-snapshot>Create snapshot now</button></div><div data-sync-snapshot-list></div></section>`}
      <div class="form-error" data-sync-error role="alert"></div>
    </div>`;
  }
  if (localRecovery.length) {
    bodyHtml += `<section class="sync-recovery"><h3>Copies saved before restoring</h3>${localRecovery.map((backup, index) =>
      `<div class="sync-row"><span>${esc(timeLabel(backup.createdAt))}</span><button type="button" class="button button-quiet button-small" data-local-recovery="${index}">Download</button></div>`).join('')}</section>`;
  }

  const body = openDialog({ title: 'Google Drive synchronisation', body: bodyHtml });
  const errorBox = body.querySelector('[data-sync-error]');
  const action = (selector, handler) => {
    const element = body.querySelector(selector);
    if (!element) return;
    element.addEventListener('click', async () => {
      errorBox.textContent = '';
      element.disabled = true;
      try { await handler(); }
      catch (error) { if (errorBox.isConnected) errorBox.textContent = error.message || 'The action failed.'; else showToast(error.message, 'error'); }
      finally { if (element.isConnected) element.disabled = false; }
    });
  };

  body.querySelector('[data-sync-connect-form]')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    errorBox.textContent = '';
    try {
      try { await navigator.storage?.persist?.(); } catch { /* Optional persistent storage. */ }
      await beginConnection();
    } catch (error) {
      errorBox.textContent = error.message || 'Could not connect Google Drive.';
      submit.disabled = false;
    }
  });

  const connect = async (different = false) => {
    const { prepareAccountLeave } = await import('../account-ui.js');
    await prepareAccountLeave();
    try { await navigator.storage?.persist?.(); } catch { /* Optional persistent storage. */ }
    await beginConnection({ different });
  };
  action('[data-sync-connect]', () => connect(false));
  action('[data-sync-connect-other]', () => connect(true));
  action('[data-sync-signin]', async () => {
    const { signInWithGoogle } = await import('../account-ui.js');
    await signInWithGoogle();
  });
  action('[data-sync-storage]', async () => {
    const { showStorageManager } = await import('../storage-manager.js');
    await showStorageManager();
  });
  const storageSummary = body.querySelector('[data-storage-summary]');
  if (storageSummary) {
    import('../account-status.js').then(async ({ readDriveQuota, formatBytes }) => {
      const quota = await readDriveQuota();
      if (!storageSummary.isConnected) return;
      if (!quota) { storageSummary.textContent = 'Google Drive storage information is unavailable.'; return; }
      storageSummary.innerHTML = quota.limit
        ? `<span>${esc(formatBytes(quota.usage))} of ${esc(formatBytes(quota.limit))} used across your Google account</span><progress max="${quota.limit}" value="${Math.min(quota.usage, quota.limit)}" aria-label="Google Drive storage used"></progress>`
        : esc(`${formatBytes(quota.usage)} used across your Google account`);
    }).catch(() => {
      if (storageSummary.isConnected) storageSummary.textContent = 'Could not check Google Drive storage.';
    });
  }

  action('[data-sync-now]', async () => { await runSync({ full: true }); });
  action('[data-sync-reconnect]', () => connect(false));
  action('[data-sync-conflicts]', showConflicts);
  action('[data-sync-disconnect]', async () => {
    if (currentAccountSession()) {
      const body = openDialog({
        title: 'Disconnect Google Drive?',
        body: `<p class="dialog-copy">Synchronisation will pause on all devices signed in to this account. You will remain signed in to Learnium, and your data will be kept.</p>
          <p class="small-muted">You can reconnect the same Google Drive later. Community publications require a connected Google Drive to publish or update.</p>
          <div class="form-error" data-error role="alert"></div>
          <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="button" class="button button-primary" data-confirm-disconnect>Disconnect</button></div>`,
      });
      body.querySelector('[data-cancel]').addEventListener('click', () => showSyncDialog());
      body.querySelector('[data-confirm-disconnect]').addEventListener('click', async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          await disconnectAccount();
          showToast('Google Drive disconnected. Your data remains on this device.');
          await showSyncDialog();
        } catch (error) {
          body.querySelector('[data-error]').textContent = error.message;
          button.disabled = false;
        }
      });
      return;
    }
    await disconnectAccount();
    showToast('Google Drive disconnected. Your data remains on this device.');
    await showSyncDialog();
  });
  action('[data-sync-merge]', async () => {
    await withAccountSyncLock(async () => {
      for (const profile of listProfiles()) {
        if (profile.id === getCurrentProfileId()) await withSyncLock(resetSyncState);
        else await callProfile(profile.id, 'resetSync');
      }
      if (getCurrentProfileId() !== DEFAULT_PROFILE_ID) {
        const { accountTransaction } = await import('./storage.js');
        await accountTransaction(['meta', 'records'], 'readwrite', (tx) => {
          tx.objectStore('records').clear();
          for (const key of ['engine', 'pendingSync']) tx.objectStore('meta').delete(key);
        });
      }
      markAllProfilesDirty();
      const current = await getConnection();
      if (current && !currentAccountSession()) setWorkspaceOwner(current.account);
    });
    requestFullScan();
    await showSyncDialog();
    await runSync({ full: true });
  });
  action('[data-sync-create-snapshot]', async () => {
    await runSync();
    await syncEngine.createSnapshot();
    showToast('Recovery snapshot saved to Google Drive.');
  });
  action('[data-sync-snapshots]', async () => {
    const list = body.querySelector('[data-sync-snapshot-list]');
    list.textContent = 'Loading snapshots…';
    try {
      const files = await syncEngine.listRecoverySnapshots();
      list.innerHTML = files.length ? files.map((file) =>
        `<div class="sync-row"><span>${esc(timeLabel(file.appProperties.createdAt || file.createdTime))}</span><button type="button" class="button button-quiet button-small" data-snapshot="${esc(file.id)}">Download backup</button></div>`).join('')
        : '<p class="small-muted">No recovery snapshots yet.</p>';
      list.querySelectorAll('[data-snapshot]').forEach((button) => {
        button.addEventListener('click', async () => {
          button.disabled = true;
          try {
            const backup = await syncEngine.readRecoverySnapshot(button.dataset.snapshot);
            downloadJson(backup, `learnium-2-recovery-${backup.createdAt.slice(0, 10)}.json`);
            showToast('Snapshot downloaded. Use Backup & data to restore it.');
          } catch (error) { errorBox.textContent = error.message; }
          finally { button.disabled = false; }
        });
      });
    } catch (error) {
      list.textContent = '';
      throw error;
    }
  });
  body.querySelectorAll('[data-local-recovery]').forEach((button) => {
    button.addEventListener('click', () => {
      const backup = localRecovery[Number(button.dataset.localRecovery)];
      downloadJson({
        format: 'chess-notebook-backup', formatVersion: 1, appVersion: '1.0.0',
        createdAt: backup.createdAt, data: backup.data,
      }, `learnium-2-before-restore-${backup.createdAt.slice(0, 10)}.json`);
    });
  });
  await updateIndicator();
}

function versionPreview(value) {
  if (value == null) return '<p class="small-muted">Deleted</p>';
  const title = value.title || value.value?.fileName || value.key || value.id || 'Saved content';
  let text = '';
  if (typeof value.content === 'string') {
    const doc = new DOMParser().parseFromString(value.content, 'text/html');
    text = doc.body.textContent || '';
  } else if (typeof value.description === 'string') text = value.description;
  else if (typeof value.instructions === 'string') text = value.instructions;
  const json = JSON.stringify(value, (key, item) =>
    typeof item === 'string' && item.length > 500 ? `${item.slice(0, 500)}…` : item, 2);
  return `<strong>${esc(title)}</strong>${value.deletedAt ? '<p class="small-muted">Deleted</p>' : ''}
    ${text ? `<p>${esc(text.slice(0, 600))}</p>` : ''}
    <details><summary>View all content</summary><pre class="sync-preview">${esc(json)}</pre></details>`;
}

async function showConflicts() {
  const conflicts = await syncEngine.describeConflicts();
  const body = openDialog({
    title: 'Review synchronisation conflicts',
    wide: true,
    body: `<p class="dialog-copy">These items changed on more than one device before synchronising. Learnium preserved both versions. Choose which version to keep.</p>
      ${conflicts.length ? conflicts.map((conflict, index) => `
        <section class="sync-conflict" data-conflict="${index}">
          <div class="sync-conflict-versions">
            <div><h3>Current version</h3>${versionPreview(conflict.current)}</div>
            <div><h3>Other saved version</h3>${conflict.error ? `<p>${esc(conflict.error)}</p>` : versionPreview(conflict.saved)}</div>
          </div>
          <div class="sync-actions">
            <button type="button" class="button button-primary" data-choice="current">Keep current</button>
            <button type="button" class="button button-secondary" data-choice="saved" ${conflict.error ? 'disabled' : ''}>Use other version</button>
            ${conflict.saved && ['entries', 'challenges'].includes(conflict.store) ? '<button type="button" class="button button-secondary" data-choice="both">Keep both</button>' : ''}
          </div>
        </section>`).join('') : '<p>No conflicts to review.</p>'}
      <div class="form-error" data-sync-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-sync-back>Back to synchronisation</button></div>`,
  });
  body.querySelector('[data-sync-back]').addEventListener('click', showSyncDialog);
  body.querySelectorAll('[data-conflict]').forEach((section) => {
    const conflict = conflicts[Number(section.dataset.conflict)];
    section.querySelectorAll('[data-choice]').forEach((button) => {
      button.addEventListener('click', async () => {
        section.querySelectorAll('button').forEach((item) => { item.disabled = true; });
        try {
          await syncEngine.resolveConflict(conflict.id, button.dataset.choice);
          await callbacks.onDataChanged?.({ force: true });
          await runSync();
          const remaining = await syncEngine.describeConflicts();
          conflictCount = remaining.length;
          await updateIndicator();
          if (remaining.length) await showConflicts();
          else {
            closeDialog();
            showToast('Synchronisation conflict resolved.');
          }
        } catch (error) {
          body.querySelector('[data-sync-error]').textContent = error.message;
          section.querySelectorAll('button').forEach((item) => { item.disabled = false; });
        }
      });
    });
  });
}
