import '../welcome.css';
import {
  MAIN_WORKSPACE, createWorkspace, getWorkspace, getWorkspaceId, listWorkspaceDetails,
  selectWorkspace, selectWorkspaceProfile, updateWorkspace,
} from './profiles.js';
import {
  SESSION_KEY, accountRequest, currentAccountSession, getSession, hidePrivateShell,
  saveSession, sessionId,
} from './session.js';
import {
  beginIdentitySignIn, clearLocalDriveConnection, completeConnection, setIdentityHandler,
} from './sync/auth.js';
import {
  establishAccount, findLegacyConnection, finishGuestTransfer, reloadApp,
  remoteActiveProfileToOpen, syncCloudAccount,
} from './cloud-account.js';
import { getAuthServiceUrl } from './sync/config.js';
import { escapeHtml as esc } from './utils.js';

import { GOOGLE_ICON } from './google-icon.js';
import { applyBranding, brandMark, getBranding } from './branding.js';
import { finishProfileSwitch, profileSwitchTarget, rememberProfileSwitch, showProfileSwitch } from './profile-transition.js';
import { getProfile } from './profiles.js';
export { GOOGLE_ICON };

const base = () => import.meta.env.BASE_URL;

function communityLink() {
  return location.hash === '#/community' || location.hash.startsWith('#/community/') || location.hash === '#/announcements' || location.hash.startsWith('#/announcements/') || location.hash === '#/modules' || location.hash.startsWith('#/modules/') || location.hash === '#/tools' || location.hash.startsWith('#/tools/');
}

function enterGuest() {
  const previous = getSession();
  let workspace = null;
  if (previous?.mode !== 'signed-out') {
    const existing = listWorkspaceDetails().find((ws) => !ws.owner && !ws.transferred && (ws.guest || ws.id === MAIN_WORKSPACE));
    workspace = existing?.id || null;
  }
  if (!workspace) workspace = createWorkspace({ guest: true });
  updateWorkspace(workspace, (ws) => { ws.guest = true; });
  selectWorkspace(workspace);
  saveSession({ mode: 'guest', id: sessionId(), workspace });
  return reloadApp();
}

function showWelcome(message = '', retry = null) {
  finishProfileSwitch();
  hidePrivateShell();
  document.querySelector('#learnium-welcome')?.remove();
  const root = document.createElement('div');
  root.id = 'learnium-welcome';
  root.className = 'welcome-page';
  root.innerHTML = `
    <header class="welcome-header">
      <div class="welcome-brand"><span class="brand-mark" aria-hidden="true">${esc(brandMark())}</span><span><strong>${esc(getBranding().name)}</strong><small>${esc(getBranding().tagline)}</small></span></div>
      <a href="${base()}about.html">Help &amp; About</a>
    </header>
    <main class="welcome-main">
      <section class="welcome-intro">
        <span class="welcome-eyebrow">Learn at your own pace</span>
        <h1>Everything you learn,<br>in one place.</h1>
        <p>Build your own learning path, keep lessons and notes together, and track your progress across every subject.</p>
        <ul class="welcome-benefits">
          <li><span aria-hidden="true">✓</span><div><strong>Your learning, your way</strong><small>Create challenges and organise content into flexible syllabi.</small></div></li>
          <li><span aria-hidden="true">✓</span><div><strong>Continue on any device</strong><small>Connect your Google Drive to keep your learning data synchronised.</small></div></li>
          <li><span aria-hidden="true">✓</span><div><strong>Learn with the community</strong><small>Discover challenges shared by other learners and share your own.</small></div></li>
        </ul>
      </section>
      <section class="welcome-card" aria-labelledby="welcome-title">
        <span class="welcome-card-mark" aria-hidden="true">${esc(brandMark())}</span>
        <h2 id="welcome-title">Welcome to ${esc(getBranding().name === 'Learnium 2' ? 'Learnium' : getBranding().name)}</h2>
        <p class="welcome-card-copy">Sign in or create your free account to continue.</p>
        <div class="form-error welcome-error" role="alert">${esc(message)}</div>
        ${retry ? '<button type="button" class="button button-primary welcome-retry">Try again</button>' : ''}
        <button type="button" class="google-signin-button" data-welcome-google>${GOOGLE_ICON}<span>Continue with Google</span></button>
        <div class="welcome-divider"><span>or</span></div>
        <button type="button" class="button button-secondary welcome-guest" data-welcome-guest>Continue as guest</button>
        <p class="welcome-guest-note">Guest data is saved only in this browser. It will be added to your account automatically if you sign in later.</p>
        <p class="welcome-legal">By continuing, you agree to the <a href="${base()}terms.html" target="_blank" rel="noopener">Terms of Service</a> and acknowledge the <a href="${base()}privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</p>
      </section>
    </main>
    <footer class="welcome-footer">Free to use. No paid subscription required.</footer>`;
  document.body.append(root);
  applyBranding();
  const errorBox = root.querySelector('.welcome-error');
  root.querySelector('[data-welcome-google]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    errorBox.textContent = '';
    try {
      await beginIdentitySignIn();
    } catch (error) {
      errorBox.textContent = error.message || 'Could not sign in with Google.';
      button.disabled = false;
    }
  });
  root.querySelector('[data-welcome-guest]').addEventListener('click', () => {
    try { enterGuest(); }
    catch (error) { errorBox.textContent = error.message; }
  });
  root.querySelector('.welcome-retry')?.addEventListener('click', retry || (() => location.reload()));
}

function showLoading(message) {
  hidePrivateShell();
  let root = document.querySelector('#learnium-welcome');
  if (!root) {
    root = document.createElement('div');
    root.id = 'learnium-welcome';
    root.className = 'welcome-page';
    document.body.append(root);
  }
  root.innerHTML = `<div class="welcome-loading" role="status"><span class="brand-mark" aria-hidden="true">${esc(brandMark())}</span><p>${esc(message)}</p></div>`;
  applyBranding();
}

async function migrate(legacy) {
  showLoading('Updating your Learnium account…');
  const serviceUrl = legacy.connection.serviceUrl || await getAuthServiceUrl();
  const response = await fetch(`${serviceUrl}/account/migrate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential: legacy.connection.credential, scope: legacy.connection.scope || '' }),
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.session) {
    throw Object.assign(new Error(data?.message || 'Could not update your Learnium account. Please try again.'), {
      code: data?.error || 'service_error',
    });
  }
  const workspace = legacy.workspace;
  // Upload the existing profile list before opening the migrated account.
  const ws = getWorkspace(workspace);
  await establishAccount(data, serviceUrl, { workspace });
  return ws;
}

function watchSession() {
  const initial = getSession()?.id || null;
  let leaving = false;
  const check = () => {
    if (leaving) return;
    const current = getSession()?.id || null;
    if (current !== initial) {
      leaving = true;
      hidePrivateShell();
      document.querySelector('#modal-root')?.replaceChildren();
      location.reload();
    }
  };
  window.addEventListener('storage', (event) => {
    if (event.key === SESSION_KEY || event.key === null) check();
  });
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('learnium-session-expired', async (event) => {
    if (leaving) return;
    leaving = true;
    hidePrivateShell();
    const session = getSession();
    const deleted = event.detail === 'account_deleted';
    if (session?.mode === 'account') {
      await clearLocalDriveConnection(session.workspace).catch(() => {});
      saveSession({ mode: 'signed-out', id: sessionId() });
      if (deleted) {
        const { eraseWorkspace } = await import('./workspace-erase.js');
        await eraseWorkspace(session.workspace, { accountId: session.user?.id || '' }).catch(() => {});
      }
    }
    try { sessionStorage.setItem('learnium2-welcome-message', deleted ? 'This Learnium account was deleted.' : 'Your session has expired. Sign in again to continue.'); } catch { /* Optional. */ }
    location.reload();
  });
}

export async function openSessionGate() {
  const switchingTo = profileSwitchTarget();
  if (switchingTo) showLoading(`Switching to ${switchingTo.name}…`);
  const savedTheme = localStorage.getItem('learnium2-device-theme');
  if (savedTheme === 'dark' || (savedTheme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.dataset.theme = 'dark';
  }

  if (localStorage.getItem('learnium2-pending-erase')) {
    const { finishPendingErasures } = await import('./workspace-erase.js');
    await finishPendingErasures();
  }
  let authError = null;
  setIdentityHandler(async (data, pending) => {
    const current = getSession();
    if ((current?.id || null) !== (pending.sourceSession || null)) {
      // The browser changed accounts while this sign-in was in progress.
      await accountRequest('/signout', {
        method: 'POST',
        session: { token: data.session, serviceUrl: pending.serviceUrl },
      }).catch(() => {});
      throw new Error('The account in this browser changed. Please sign in again.');
    }
    return establishAccount(data, pending.serviceUrl);
  });

  const returning = new URLSearchParams(location.hash.slice(1)).has('learnium_drive_auth');
  if (returning) {
    showLoading('Completing sign-in…');
    try {
      await completeConnection();
    } catch (error) {
      authError = error;
    }
  }

  let session = getSession();
  if (!session) {
    let legacy = null;
    try {
      legacy = await findLegacyConnection();
      if (legacy) {
        await migrate(legacy);
        return false;
      }
    } catch (error) {
      if (legacy && !['reconnect_required', 'invalid_grant'].includes(error.code)) {
        showWelcome(`${error.message || 'Could not update your account.'} Your existing data is still saved on this device.`, () => location.reload());
        return false;
      }
      authError ||= new Error('Your previous Google connection has expired. Sign in again to recover your account.');
    }
  }

  session = getSession();
  if (!session || !['account', 'guest'].includes(session.mode) || !getWorkspace(session.workspace)) {
    if (communityLink() && !authError) {
      enterGuest();
      return false;
    }
    let message = authError?.message || '';
    try {
      message ||= sessionStorage.getItem('learnium2-welcome-message') || '';
      sessionStorage.removeItem('learnium2-welcome-message');
    } catch { /* Optional. */ }
    showWelcome(message);
    // Another tab may sign in while this tab shows the welcome page.
    watchSession();
    return false;
  }

  if (session.workspace !== getWorkspaceId()) {
    selectWorkspace(session.workspace);
    await reloadApp();
    return false;
  }

  if (session.mode === 'account') {
    try {
      if (await finishGuestTransfer(currentAccountSession())) {
        try { sessionStorage.setItem('learnium2-account-message', 'Your guest data was added to your Learnium account.'); } catch { /* Optional. */ }
      }
    } catch (error) {
      showLoading('Your guest data is still saved on this device.');
      const root = document.querySelector('#learnium-welcome');
      root.innerHTML = `<div class="welcome-loading" role="alert"><h1>Could not finish transferring your guest data</h1><p>${esc(error.message)}</p><button type="button" class="button button-primary">Try again</button></div>`;
      root.querySelector('button').addEventListener('click', () => location.reload());
      return false;
    }
    if (navigator.onLine !== false) {
      try {
        await Promise.race([
          syncCloudAccount(),
          new Promise((resolve) => setTimeout(resolve, 5000)),
        ]);
      } catch (error) {
        if (error.code === 'account_deleted') {
          watchSession();
          window.dispatchEvent(new CustomEvent('learnium-session-expired', { detail: error.code }));
          return false;
        }
        console.warn('Could not load account information:', error);
      }
    }
    const active = remoteActiveProfileToOpen();
    if (active) {
      const target = getProfile(active);
      if (target) rememberProfileSwitch(target);
      selectWorkspaceProfile(session.workspace, active);
      await reloadApp();
      return false;
    }
  }

  if (authError) {
    try { sessionStorage.setItem('learnium2-drive-auth-error', authError.message || 'Google Drive connection failed.'); } catch { /* Optional. */ }
  }
  document.querySelector('#learnium-welcome')?.remove();
  if (profileSwitchTarget()) showProfileSwitch(profileSwitchTarget().name);
  const shell = document.querySelector('#app-shell');
  if (shell) {
    shell.hidden = false;
    shell.inert = false;
  }
  watchSession();
  return true;
}
