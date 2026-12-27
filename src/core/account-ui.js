import { beginConnection, beginIdentitySignIn, clearLocalDriveConnection, getAccessToken, getConnection } from './sync/auth.js';
import { accountRequest, currentAccountSession, getCommunityConnection, getSession, hidePrivateShell, saveSession, sessionId } from './session.js';
import { GOOGLE_ICON } from './google-icon.js';
import { openDialog, closeDialog, showToast } from './dom.js';
import { escapeHtml as esc } from './utils.js';
import { getWorkspaceId } from './profiles.js';
import { accountServices, panelLabel, refreshAccountServices } from './app-services.js';

let beforeLeave = async () => {};

export function setAccountLeaveHandler(handler) {
  beforeLeave = handler;
}

export function prepareAccountLeave() {
  return beforeLeave();
}

function accountStorageKey() {
  return `learnium2-account:${getWorkspaceId()}`;
}

export async function getSignedInUser() {
  const session = currentAccountSession();
  if (session) return { ...session.user };
  if (getSession()) return null;
  const connection = await getConnection();
  if (!connection) return null;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(accountStorageKey()) || 'null'); } catch { /* Use the connection details. */ }
  const account = { ...connection.account };
  if (saved?.id === account.id && saved.picture) account.picture = saved.picture;
  return account;
}

function safePicture(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

export async function rememberSignedInUser() {
  const session = currentAccountSession();
  if (session) return { ...session.user };
  if (getSession()) return null;
  const connection = await getConnection();
  if (!connection) return null;
  const key = accountStorageKey();
  let previous = null;
  try { previous = JSON.parse(localStorage.getItem(key) || 'null'); } catch { /* Create the local account record. */ }
  const record = {
    ...connection.account,
    createdAt: previous?.id === connection.account.id ? previous.createdAt : connection.connectedAt,
    picture: previous?.id === connection.account.id ? previous.picture || '' : '',
  };
  try { localStorage.setItem(key, JSON.stringify(record)); } catch { /* Connection details remain available. */ }

  if (navigator.onLine !== false && (!record.picture || previous?.connectedAt !== connection.connectedAt)) {
    try {
      const token = await getAccessToken();
      const response = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(permissionId,displayName,emailAddress,photoLink)', {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok) {
        const { user } = await response.json();
        if (user?.permissionId === connection.account.id) {
          record.picture = safePicture(user.photoLink || '');
          record.connectedAt = connection.connectedAt;
          const current = await getConnection();
          if (current?.account.id === connection.account.id) {
            localStorage.setItem(key, JSON.stringify(record));
          }
        }
      }
    } catch { /* A profile picture is optional. */ }
  }
  return record;
}

export async function signInWithGoogle() {
  await beforeLeave();
  try { await navigator.storage?.persist?.(); } catch { /* Optional persistent storage. */ }
  if (getSession()) await beginIdentitySignIn();
  else await beginConnection();
}

export function accountSummary(user) {
  if (!user) return '<p>You are using Learnium as a guest. Sign in with Google to keep your profiles together and synchronise them across devices.</p>';
  const picture = safePicture(user.picture || '');
  const initial = Array.from(user.name || user.email || 'G')[0].toUpperCase();
  return `<div class="account-summary">
    ${picture
      ? `<img class="account-avatar" src="${esc(picture)}" alt="" referrerpolicy="no-referrer">`
      : `<span class="account-avatar" aria-hidden="true">${esc(initial)}</span>`}
    <div><strong>${esc(user.name || 'Google account')}</strong><div class="small-muted">${esc(user.email || '')}</div></div>
  </div>`;
}

export async function showAccountDialog() {
  const user = await getSignedInUser();
  const body = openDialog({
    title: user ? 'Learnium account' : 'Sign in to Learnium 2',
    body: `${accountSummary(user)}
      ${user
        ? `<p class="dialog-copy">This account manages all of your Learnium profiles and your Community activity. Google Drive stores your synchronised learning data.</p>
           <div class="profile-actions">
             <button type="button" class="button button-primary" data-account-admin hidden></button>
             <button type="button" class="button button-secondary" data-account-drive>Google Drive</button>
             ${!currentAccountSession()?.state?.drive?.connected && currentAccountSession() ? '<button type="button" class="button button-secondary" data-account-setup>Complete account setup</button>' : ''}
             <button type="button" class="button button-secondary" data-account-feedback>Send feedback</button>
             <button type="button" class="button button-quiet" data-account-signout>Sign out</button>
           </div>`
        : `<p class="dialog-copy">Continue with Google to create your Learnium account or sign in to an existing one. Your guest data will be added to your account automatically.</p>
           <p class="small-muted">Read the <a href="${import.meta.env.BASE_URL}privacy.html" target="_blank" rel="noopener">Privacy Policy</a> and <a href="${import.meta.env.BASE_URL}terms.html" target="_blank" rel="noopener">Terms of Service</a>.</p>
           <div class="dialog-actions"><button type="button" class="google-signin-button" style="width:auto" data-account-signin>${GOOGLE_ICON}<span>Continue with Google</span></button></div>`}
      <div class="form-error" data-error role="alert"></div>`,
  });
  bindImageFallback(body);
  const errorBox = body.querySelector('[data-error]');
  const adminButton = body.querySelector('[data-account-admin]');
  if (adminButton && user) {
    const updateAdmin = () => {
      const services = accountServices(user.id);
      adminButton.hidden = !services.role;
      adminButton.textContent = panelLabel(services.role) + (services.newFeedback ? ` (${services.newFeedback} new feedback)` : '');
      const feedback = body.querySelector('[data-account-feedback]');
      if (feedback) feedback.textContent = services.unreadFeedback ? `Feedback (${services.unreadFeedback} new)` : 'Send feedback';
    };
    updateAdmin();
    adminButton.addEventListener('click', async () => {
      const current = await getCommunityConnection();
      if (current?.account?.id !== user.id) {
        errorBox.textContent = 'Your Google account changed. Open this dialog again.';
        return;
      }
      closeDialog();
      location.hash = '#/community/admin';
    });
    void refreshAccountServices().then(() => { if (body.isConnected) updateAdmin(); });
  }
  body.querySelector('[data-account-signin]')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    errorBox.textContent = '';
    try { await signInWithGoogle(); }
    catch (error) {
      errorBox.textContent = error.message || 'Could not sign in with Google.';
      button.disabled = false;
    }
  });
  body.querySelector('[data-account-drive]')?.addEventListener('click', async () => {
    const { showSyncDialog } = await import('./sync/ui.js');
    showSyncDialog().catch((error) => showToast(error.message, 'error'));
  });
  body.querySelector('[data-account-setup]')?.addEventListener('click', async () => {
    const { showAccountSetup } = await import('./account-status.js');
    showAccountSetup();
  });
  body.querySelector('[data-account-feedback]')?.addEventListener('click', () => showFeedbackDialog());
  body.querySelector('[data-account-signout]')?.addEventListener('click', () => showSignOutDialog(user));
}

async function unsyncedProfiles() {
  const { getWorkspaceId, listProfiles, syncDatabaseName } = await import('./profiles.js');
  const { readWorkspaceData, hasLearningData } = await import('./workspace-data.js');
  const { syncTransaction, idbRequest } = await import('./sync/storage.js');
  const { portableEntries } = await import('./sync/local.js');
  const { recordHash } = await import('./sync/codec.js');
  const workspace = getWorkspaceId();
  const result = [];
  for (const profile of listProfiles()) {
    const data = await readWorkspaceData(workspace, profile.id);
    const { state, pending, records } = await syncTransaction(['meta', 'records'], 'readonly', async (tx) => {
      const meta = tx.objectStore('meta');
      const [state, pending, records] = await Promise.all([
        idbRequest(meta.get('engine')), idbRequest(meta.get('pendingSync')),
        idbRequest(tx.objectStore('records').getAll()),
      ]);
      return { state: state?.value, pending: pending?.value, records };
    }, syncDatabaseName(profile.id, workspace));
    if (!state?.initialized) {
      if (hasLearningData(data)) result.push(profile);
      continue;
    }
    if (pending) { result.push(profile); continue; }
    const saved = new Map(records.map((row) => [row.key, row.localHash ?? null]));
    const local = portableEntries(data);
    let different = false;
    for (const [key, item] of local) {
      if (await recordHash(item.value) !== (saved.get(key) ?? null)) { different = true; break; }
    }
    if (!different) {
      for (const [key, hash] of saved) {
        if (hash !== null && !local.has(key)) { different = true; break; }
      }
    }
    if (different) result.push(profile);
  }
  return result;
}

async function finishSignOut(session) {
  const analytics = await import('./analytics.js');
  try { analytics.track('sign_out'); } catch { /* Optional statistics. */ }
  await Promise.race([analytics.flushStatistics(), new Promise((resolve) => setTimeout(resolve, 1500))]).catch(() => {});
  const backup = await import('./backup.js');
  await backup.flushPendingAutomaticBackup().catch(() => {});
  let revoked = false;
  try {
    await accountRequest('/signout', { method: 'POST', session });
    revoked = true;
  } catch { /* The browser still signs out when offline. */ }
  await clearLocalDriveConnection(session.workspace);
  try { localStorage.removeItem(accountStorageKey()); } catch { /* Optional cached details. */ }
  const profiles = await import('./profiles.js');
  const bridge = await import('./profile-bridge.js');
  for (const profile of profiles.listProfiles({ includeDeleted: true })) {
    if (profile.id !== profiles.getCurrentProfileId()) await bridge.closeProfileFrame(profile.id);
  }
  closeDialog();
  hidePrivateShell();
  saveSession({ mode: 'signed-out', id: sessionId() });
  try {
    sessionStorage.removeItem('learnium2-show-setup');
    sessionStorage.setItem('learnium2-welcome-message', revoked
      ? 'You have signed out.'
      : 'You have signed out of this browser. Learnium could not reach the account service.');
  } catch { /* Optional message. */ }
  const { reloadApp } = await import('./cloud-account.js');
  await reloadApp('', '');
}

export function showSignOutDialog(user) {
  const session = currentAccountSession();
  const body = openDialog({
    title: 'Sign out of Learnium?',
    body: `<p class="dialog-copy">Signing out of ${esc(user.email || user.name || 'Learnium')} hides your profiles and learning data on this device. Sign in again to open them.</p>
      <p class="small-muted" data-signout-status role="status">Checking for unsynchronised changes…</p>
      <div class="profile-actions"><button type="button" class="button button-secondary" data-signout-backup>Download a backup</button></div>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions">
        <button type="button" class="button button-quiet" data-cancel>Cancel</button>
        <button type="button" class="button button-primary" data-confirm-signout disabled>Sign out</button>
      </div>`,
  });
  const status = body.querySelector('[data-signout-status]');
  const confirm = body.querySelector('[data-confirm-signout]');
  const errorBox = body.querySelector('[data-error]');
  let acknowledged = false;

  const describe = (profiles) => {
    if (profiles.length) {
      status.textContent = `Some learning data has not been synchronised to Google Drive (${profiles.map((p) => p.name).join(', ')}). It will remain hidden in this browser and become available when you sign in here again. Download a backup or connect Google Drive to keep another copy.`;
      confirm.textContent = 'Sign out anyway';
      acknowledged = true;
    } else {
      status.textContent = 'Your Google Drive connection remains saved for your other devices.';
      confirm.textContent = 'Sign out';
      acknowledged = false;
    }
  };
  (async () => {
    try {
      await beforeLeave();
      describe(await unsyncedProfiles());
    } catch (error) {
      status.textContent = 'Learnium could not check whether all changes are synchronised. Your data will remain hidden in this browser until you sign in again.';
      confirm.textContent = 'Sign out anyway';
      acknowledged = true;
    } finally {
      if (confirm.isConnected) confirm.disabled = false;
    }
  })();

  body.querySelector('[data-cancel]').addEventListener('click', () => showAccountDialog());
  body.querySelector('[data-signout-backup]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await beforeLeave();
      const { downloadFullBackup } = await import('./backup.js');
      await downloadFullBackup();
    } catch (error) { errorBox.textContent = error.message; }
    finally { button.disabled = false; }
  });
  confirm.addEventListener('click', async () => {
    confirm.disabled = true;
    errorBox.textContent = '';
    try {
      await beforeLeave();
      if (!session) {
        const { disconnectAccount } = await import('./sync/ui.js');
        await disconnectAccount();
        closeDialog();
        return;
      }
      if (navigator.onLine !== false && await getConnection()) {
        status.textContent = 'Synchronising your latest changes…';
        const { runSync } = await import('./sync/ui.js');
        await Promise.race([runSync({ full: true }), new Promise((resolve) => setTimeout(resolve, 10000))]);
      }
      if (navigator.onLine !== false) {
        const { syncCloudAccount } = await import('./cloud-account.js');
        await syncCloudAccount().catch(() => {});
      }
      const remaining = await unsyncedProfiles().catch(() => null);
      if (!acknowledged && (!remaining || remaining.length)) {
        if (remaining) describe(remaining);
        else {
          acknowledged = true;
          status.textContent = 'Learnium could not check whether all changes are synchronised.';
          confirm.textContent = 'Sign out anyway';
        }
        confirm.disabled = false;
        return;
      }
      if (currentAccountSession()?.id !== session.id) throw new Error('Your account changed. Open this dialog again.');
      await finishSignOut(session);
    } catch (error) {
      errorBox.textContent = error.message;
      confirm.disabled = false;
    }
  });
}

export function bindImageFallback(root) {
  root.querySelectorAll('img.account-avatar').forEach((img) => {
    img.addEventListener('error', () => img.remove(), { once: true });
  });
}

export async function showFeedbackDialog() {
  const user = await getSignedInUser();
  if (!user) {
    await showAccountDialog();
    showToast('Sign in with Google to send feedback.', 'info');
    return;
  }
  const { openFeedback } = await import('./community/feedback.js');
  await openFeedback();
}
