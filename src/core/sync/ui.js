import './sync.css';
import { openDialog, closeDialog, showToast } from '../dom.js';
import { escapeHtml as esc } from '../utils.js';
import { beginConnection, completeConnection, disconnectConnection, getConnection } from './auth.js';
import { getAuthServiceUrl, setAuthServiceUrl } from './config.js';
import { getMeta } from './storage.js';
import { syncEngine, getSyncState, resetSyncState, withSyncLock, requestFullScan } from './engine.js';
import { pendingCount } from './local.js';
import { onLocalChange } from './tracking.js';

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
    pending: 'Changes pending',
    conflict: 'Review conflicts',
  };
  let kind = status.kind;
  if (kind === 'synced' && pending) kind = 'pending';
  if (kind === 'synced' && conflictCount) kind = 'conflict';
  button.textContent = labels[kind] || 'Google Drive';
  button.dataset.status = kind;
  button.title = status.message;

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
  running = (async () => {
    if (navigator.onLine === false) {
      setStatus('offline', 'You are offline. Changes are saved on this device and will sync when you reconnect.');
      return null;
    }
    setStatus('syncing', 'Synchronising with Google Drive…');
    try {
      const result = await syncEngine.sync(options);
      connection = await getConnection();
      if (!connection) {
        conflictCount = 0;
        setStatus('disconnected', 'Google Drive is not connected.');
        return null;
      }
      const { state } = await getSyncState();
      lastSyncAt = state?.lastSyncAt || null;
      conflictCount = state ? Object.keys(state.conflicts).length : 0;
      retryCount = 0;
      clearTimeout(retryTimer);
      if (result?.changed) await callbacks.onDataChanged?.();
      if (result?.snapshotError) {
        setStatus('synced', `Your data is synchronised. The recovery snapshot could not be saved: ${result.snapshotError}`);
      } else {
        setStatus('synced', conflictCount
          ? 'Synchronised. Some content was edited on more than one device; both versions have been preserved.'
          : 'Your data is synchronised with Google Drive.');
      }
      return result;
    } catch (error) {
      console.warn('Learnium synchronisation:', error);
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
      return null;
    }
  })();
  try {
    return await running;
  } finally {
    running = null;
    if (rerun) {
      rerun = false;
      if (connection && !['reconnect', 'error', 'offline'].includes(status.kind)) schedule(1000);
    }
  }
}

function showStartupOverlay() {
  const overlay = document.createElement('div');
  overlay.className = 'sync-startup';
  overlay.setAttribute('role', 'status');
  overlay.innerHTML = `<div class="sync-startup-card"><div class="sync-spinner" aria-hidden="true"></div><h2>Synchronising Learnium 2</h2><p>Checking Google Drive for your latest learning data.</p><button type="button" class="button button-secondary">Continue with local data</button></div>`;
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
    const overlay = showStartupOverlay();
    try {
      const { state } = await getSyncState();
      lastSyncAt = state?.lastSyncAt || null;
      conflictCount = state ? Object.keys(state.conflicts).length : 0;
      await Promise.race([
        runSync({ full: true }),
        new Promise((resolve) => {
          overlay.querySelector('button').addEventListener('click', resolve, { once: true });
          setTimeout(resolve, 5000);
        }),
      ]);
    } finally {
      overlay.remove();
      const shell = document.querySelector('#app-shell');
      if (shell) shell.inert = false;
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
  window.addEventListener('online', () => { if (connection) runSync(); });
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

export async function showSyncDialog() {
  connection = await getConnection();
  const serviceUrl = await getAuthServiceUrl();
  const { state } = await getSyncState();
  const mismatch = Boolean(connection && state && state.accountId !== connection.account.id);
  const localRecovery = await getMeta('localRecovery') || [];

  let bodyHtml;
  if (!connection) {
    bodyHtml = `<p class="dialog-copy">Connect Google Drive to use your challenges, lessons, and practice history on your computer and phone. Learnium stores its synchronisation data in a private app folder in your Drive.</p>
      <form data-sync-connect-form class="sync-stack">
        <details ${serviceUrl ? '' : 'open'}><summary>Connection service</summary>
          <label class="field"><span>Authentication service address</span>
          <input type="url" name="serviceUrl" value="${esc(serviceUrl)}" placeholder="https://learnium-2-auth.your-account.workers.dev" required>
          <small>The address of your Cloudflare service. Enter it once on each device, or configure it for the whole website during deployment.</small></label>
        </details>
        <p class="small-muted sync-policy">Read the <a href="${import.meta.env.BASE_URL}privacy.html" target="_blank" rel="noopener">Privacy Policy</a> and <a href="${import.meta.env.BASE_URL}terms.html" target="_blank" rel="noopener">Terms of Service</a> before connecting.</p>
        <div class="form-error" data-sync-error role="alert"></div>
        <div class="dialog-actions"><button type="submit" class="button button-primary">Connect Google Drive</button></div>
      </form>`;
  } else {
    bodyHtml = `<div class="sync-stack">
      <div><strong>${esc(connection.account.name || 'Google Drive')}</strong><div class="small-muted">${esc(connection.account.email || '')}</div></div>
      <div class="sync-status" data-sync-status><strong data-sync-message></strong><small data-sync-detail></small></div>
      ${mismatch ? `<div class="sync-warning"><p>This device previously synchronised with another Google account. Merging will combine this device's current data with the newly connected account.</p><button type="button" class="button button-primary" data-sync-merge>Merge data into this account</button></div>` : ''}
      <div class="sync-actions">
        ${status.kind === 'reconnect'
          ? '<button type="button" class="button button-primary" data-sync-reconnect>Reconnect Google Drive</button>'
          : `<button type="button" class="button button-primary" data-sync-now ${mismatch ? 'disabled' : ''}>Sync now</button>`}
        <button type="button" class="button button-secondary" data-sync-conflicts ${conflictCount ? '' : 'hidden'}>Review conflicts</button>
        <button type="button" class="button button-quiet" data-sync-disconnect>Disconnect</button>
      </div>
      <p class="small-muted">Learnium stays connected on this device until you disconnect or clear the browser's site data. Disconnecting keeps your local data and your Google Drive files.</p>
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
      await setAuthServiceUrl(form.elements.serviceUrl.value);
      try { await navigator.storage?.persist?.(); } catch { /* Optional persistent storage. */ }
      await beginConnection();
    } catch (error) {
      errorBox.textContent = error.message || 'Could not connect Google Drive.';
      form.querySelector('details').open = true;
      submit.disabled = false;
    }
  });

  action('[data-sync-now]', async () => { await runSync({ full: true }); });
  action('[data-sync-reconnect]', async () => { await beginConnection(); });
  action('[data-sync-conflicts]', showConflicts);
  action('[data-sync-disconnect]', async () => {
    clearTimeout(debounceTimer);
    clearTimeout(retryTimer);
    rerun = false;
    await withSyncLock(async () => { await disconnectConnection(); });
    connection = null;
    conflictCount = 0;
    setStatus('disconnected', 'Google Drive is not connected.');
    showToast('Google Drive disconnected. Your data remains on this device.');
    await showSyncDialog();
  });
  action('[data-sync-merge]', async () => {
    await withSyncLock(resetSyncState);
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
