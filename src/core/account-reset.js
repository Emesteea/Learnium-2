import {
  getCurrentProfile, getCurrentProfileId, getProfile, getWorkspaceId, listProfiles,
  mergeRemoteProfiles, newProfile, replaceProfiles, selectProfile, workspaceKey,
} from './profiles.js';
import { accountRequest, cacheAccountState, currentAccountSession, getSession, hidePrivateShell, saveSession, sessionId } from './session.js';
import { closeDialog, openDialog } from './dom.js';
import { escapeHtml as esc } from './utils.js';
import { accountServices } from './app-services.js';
import { prepareAccountLeave, signInWithGoogle } from './account-ui.js';
import { holdProfileChanges } from './profile-ui.js';
import { eraseWorkspace } from './workspace-erase.js';

const OPTIONS = {
  'reset-profile': {
    label: 'Reset current profile',
    word: 'RESET',
    scope: 'profile',
    summary: 'Clear everything in this profile and keep its name.',
    warning: (name) => `This permanently erases every challenge, lesson, note, practice session, and setting in “${name}”. The profile keeps its name and starts again empty. Other profiles are not changed.`,
    done: 'Your profile was reset.',
  },
  'delete-profile': {
    label: 'Delete current profile',
    word: 'DELETE',
    scope: 'profile',
    summary: 'Permanently remove this profile and all of its content.',
    warning: (name, count) => `This permanently deletes “${name}” and all of its challenges, content, and practice history.${count <= 1 ? ' Because this is your only profile, a new blank profile will replace it.' : ' Your other profiles are not changed.'}`,
    done: 'Your profile was deleted.',
  },
  'reset-account': {
    label: 'Reset account',
    word: 'RESET',
    scope: 'account',
    summary: 'Remove every profile and its content, and start again with one blank profile.',
    warning: () => 'This permanently erases every profile in this account and all of their challenges, content, and practice history. You will start again with one blank profile. Your account, Google Drive connection, and Community activity stay.',
    done: 'Your account was reset.',
  },
  'delete-account': {
    label: 'Delete account',
    word: 'DELETE',
    scope: 'account',
    summary: 'Permanently delete your Learnium account and all of its data.',
    warning: () => 'This permanently deletes your Learnium account, every profile and its content, your Learnium files in Google Drive, your Community publications, comments and reactions, your feedback, and all sign-in sessions. Other learners keep copies of challenges they already added.',
    done: 'Your Learnium account was deleted.',
  },
};

export function resetSettingsMarkup() {
  const session = currentAccountSession();
  const owner = session && accountServices(session.user.id).role === 'owner';
  const keys = session ? Object.keys(OPTIONS) : ['reset-profile', 'delete-profile'];
  return `<section class="settings-section settings-section-danger account-reset-section"><div><h3>${session ? 'Reset or delete' : 'Reset or delete profile'}</h3><p>These actions permanently erase learning content. You can download a backup before confirming.</p></div>
    <div class="account-reset-options">${keys.map((key) => {
      const option = OPTIONS[key];
      const blocked = key === 'delete-account' && owner;
      return `<div class="account-reset-option"><div><strong>${option.label}</strong><span>${blocked ? 'The Learnium owner account cannot be deleted.' : option.summary}</span></div>
        <button type="button" class="button button-secondary account-reset-button" data-account-reset="${key}" ${blocked ? 'disabled' : ''}>${option.label}</button></div>`;
    }).join('')}</div></section>`;
}

export function bindResetSettings(root) {
  root.querySelectorAll('[data-account-reset]').forEach((button) => {
    button.addEventListener('click', () => showResetDialog(button.dataset.accountReset));
  });
}

async function downloadBackup(scope) {
  await prepareAccountLeave();
  const { downloadProfilesBackup } = await import('./backup.js');
  await downloadProfilesBackup(scope === 'profile' ? [getCurrentProfileId()] : listProfiles().map((p) => p.id));
}

function bindBackup(body, scope) {
  const button = body.querySelector('[data-reset-backup]');
  const errorBox = body.querySelector('[data-error]');
  button.addEventListener('click', async () => {
    button.disabled = true;
    errorBox.textContent = '';
    try {
      await downloadBackup(scope);
      button.textContent = 'Backup downloaded';
    } catch (error) {
      errorBox.textContent = error.message || 'Could not download a backup.';
    } finally {
      button.disabled = false;
    }
  });
}

function lockDialog(body, locked) {
  const dialog = body.closest('.dialog');
  const close = dialog?.querySelector('[data-close]');
  if (close) close.disabled = locked;
  body.querySelectorAll('button, input').forEach((control) => { control.disabled = locked; });
}

function showResetDialog(key) {
  const option = OPTIONS[key];
  const session = currentAccountSession();
  const profile = getCurrentProfile();
  const drive = session?.state?.drive;
  const disconnected = drive && !drive.connected;
  const body = openDialog({
    title: `${option.label}?`,
    body: `<form class="account-reset-form" novalidate>
      <p class="account-reset-warning">${esc(option.warning(profile.name, listProfiles().length))}</p>
      ${session ? `<p class="dialog-copy">${drive?.connected ? 'The matching Learnium files in Google Drive are also removed, and your' : 'Your'} other devices will apply this change the next time they connect.</p>` : '<p class="dialog-copy">This guest data is stored only in this browser.</p>'}
      ${session && key !== 'delete-account' ? '<p class="small-muted">Your Community publications and comments are kept.</p>' : ''}
      ${disconnected ? '<p class="small-muted">Google Drive is disconnected. Reconnect it first if you want Learnium to remove the files stored there.</p>' : ''}
      <div class="profile-actions"><button type="button" class="button button-secondary" data-reset-backup>Download a backup first</button></div>
      <label class="field"><span>Type ${option.word} to confirm</span><input name="confirm" autocomplete="off" autocapitalize="characters" spellcheck="false" data-reset-confirm></label>
      <div class="form-error" data-error role="alert"></div>
      <p class="small-muted" data-reset-status role="status" hidden></p>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-danger" data-reset-submit disabled>${option.label}</button></div>
    </form>`,
  });
  const form = body.querySelector('form');
  const input = body.querySelector('[data-reset-confirm]');
  const submit = body.querySelector('[data-reset-submit]');
  const errorBox = body.querySelector('[data-error]');
  const status = body.querySelector('[data-reset-status]');
  const confirmed = () => input.value.trim() === option.word;
  input.addEventListener('input', () => { submit.disabled = !confirmed(); });
  body.querySelector('[data-cancel]').addEventListener('click', closeDialog);
  bindBackup(body, option.scope);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!confirmed()) return;
    errorBox.textContent = '';
    lockDialog(body, true);
    status.hidden = false;
    const progress = (text) => { status.textContent = text; };
    try {
      progress('Saving your current changes…');
      await prepareAccountLeave();
      if (key === 'delete-account') await deleteAccount(option, progress);
      else await retireProfiles(key, option, progress);
    } catch (error) {
      holdProfileChanges(false);
      lockDialog(body, false);
      submit.disabled = !confirmed();
      status.hidden = true;
      errorBox.textContent = error.code === 'not_found'
        ? 'This option needs an update to the Learnium service. Nothing was changed.'
        : error.message || 'Could not finish this action.';
    }
  });
}

async function retireProfiles(key, option, progress) {
  const { reloadApp, syncCloudAccount, pendingActiveProfileKey } = await import('./cloud-account.js');
  const { purgeRetiredProfiles, syncProfileList, withAccountSyncLock } = await import('./sync/profiles.js');
  const { getConnection } = await import('./sync/auth.js');
  const { cleanupDeletedProfiles } = await import('./profile-cleanup.js');
  const current = getCurrentProfile();
  let next = null;
  let message = option.done;
  await withAccountSyncLock(async () => {
    const session = currentAccountSession();
    if (session) {
      if (navigator.onLine === false) throw new Error('Connect to the internet to change your account.');
      progress('Checking your account…');
      if (await getConnection()) await syncProfileList();
      else await syncCloudAccount();
      if (getProfile(current.id)?.deleted) throw new Error('This profile was already removed on another device.');
    }
    const profiles = listProfiles();
    const ids = key === 'reset-account' ? profiles.map((p) => p.id) : [current.id];
    const replacement = key === 'reset-profile' ? newProfile(current)
      : key === 'reset-account' || profiles.length <= 1 ? newProfile() : null;
    const fallback = profiles.find((p) => p.id !== current.id)?.id;
    holdProfileChanges(true);
    if (session) {
      progress('Updating your account…');
      const state = await accountRequest('/profiles/retire', {
        method: 'POST',
        session,
        body: {
          ...(key === 'reset-account' ? { all: true } : { ids }),
          ...(replacement ? { replacement } : {}),
          ...(fallback ? { activeId: fallback } : {}),
        },
      });
      localStorage.removeItem(pendingActiveProfileKey());
      cacheAccountState(state, session.id);
      await mergeRemoteProfiles(state.profiles || []);
      localStorage.setItem(workspaceKey('learnium2-active-profile-seen'), state.activeProfileUpdatedAt || '');
      next = state.activeProfile;
      if (await getConnection()) {
        progress('Removing files from Google Drive…');
        try { await purgeRetiredProfiles({ force: true }); }
        catch { message = `${option.done} Learnium will finish removing the Google Drive files during the next sync.`; }
      }
    } else {
      next = await replaceProfiles(ids, replacement);
    }
    progress('Removing data from this device…');
    await cleanupDeletedProfiles();
  });
  selectProfile(next);
  closeDialog();
  hidePrivateShell();
  await reloadApp(message, '');
}

async function leaveToLogin(message) {
  closeDialog();
  hidePrivateShell();
  try {
    for (const key of ['learnium2-show-setup', 'learnium2-account-message', 'learnium2-profile-switch', 'learnium2-announcement-composer', 'learnium-community-publish-draft', 'learnium2-active-profile']) {
      sessionStorage.removeItem(key);
    }
    sessionStorage.setItem('learnium2-welcome-message', message);
  } catch { /* Optional message. */ }
  const { reloadApp } = await import('./cloud-account.js');
  await reloadApp('', '');
}

async function deleteAccount(option, progress) {
  const session = currentAccountSession();
  if (!session) throw new Error('Sign in to Learnium to continue.');
  if (navigator.onLine === false) throw new Error('Connect to the internet to delete your account.');
  const { syncCloudAccount } = await import('./cloud-account.js');
  const { withAccountSyncLock } = await import('./sync/profiles.js');
  const { getConnection, PUBLISH_SCOPE } = await import('./sync/auth.js');
  const { createDriveClient, profileDriveApp, PROFILE_REGISTRY_APP } = await import('./sync/drive.js');
  await withAccountSyncLock(async () => {
    progress('Checking your account…');
    await syncCloudAccount();
    const plan = await accountRequest('/deletion', { session });
    holdProfileChanges(true);
    const connection = await getConnection();
    if (connection) {
      progress('Removing Learnium files from Google Drive…');
      const ids = new Set(['default', ...listProfiles({ includeDeleted: true }).map((p) => p.id)]);
      for (const id of ids) await createDriveClient({ app: profileDriveApp(id) }).purge();
      await createDriveClient({ app: PROFILE_REGISTRY_APP }).purge();
      if (connection.scope?.split(/\s+/).includes(PUBLISH_SCOPE) || plan.driveFileIds?.length) {
        const { deletePublishedFiles } = await import('./community/drive.js');
        await deletePublishedFiles(plan.driveFileIds || []);
      }
    }
    progress('Deleting your account…');
    await accountRequest('/delete', { method: 'POST', session, body: { confirm: 'DELETE' } });
    const { deleteVisitorStatistics } = await import('./analytics.js');
    await deleteVisitorStatistics().catch(() => {});
    progress('Removing data from this device…');
    saveSession({ mode: 'signed-out', id: sessionId() });
    await eraseWorkspace(session.workspace, { accountId: session.user.id });
  });
  await leaveToLogin(option.done);
}

export function showExitGuestDialog() {
  const session = getSession();
  if (session?.mode !== 'guest') return;
  const body = openDialog({
    title: 'Exit guest mode?',
    body: `<div class="account-reset-form">
      <p class="account-reset-warning">Your guest data is not backed up. Exiting guest mode permanently erases every profile, challenge, and note you created as a guest in this browser.</p>
      <p class="dialog-copy">Sign in with Google to keep your data in an account, or download a backup before you leave.</p>
      <div class="profile-actions">
        <button type="button" class="button button-primary" data-guest-signin>Sign in with Google</button>
        <button type="button" class="button button-secondary" data-reset-backup>Download a backup</button>
      </div>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="button" class="button button-danger" data-guest-exit>Erase data and exit</button></div>
    </div>`,
  });
  const errorBox = body.querySelector('[data-error]');
  body.querySelector('[data-cancel]').addEventListener('click', closeDialog);
  bindBackup(body, 'account');
  body.querySelector('[data-guest-signin]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    errorBox.textContent = '';
    try { await signInWithGoogle(); }
    catch (error) { errorBox.textContent = error.message || 'Could not sign in with Google.'; button.disabled = false; }
  });
  body.querySelector('[data-guest-exit]').addEventListener('click', async () => {
    lockDialog(body, true);
    errorBox.textContent = '';
    try {
      const current = getSession();
      if (current?.mode !== 'guest' || current.workspace !== getWorkspaceId()) throw new Error('This guest session has already ended.');
      holdProfileChanges(true);
      saveSession({ mode: 'signed-out', id: sessionId() });
      await eraseWorkspace(current.workspace, { guest: true });
      await leaveToLogin('You exited guest mode and your guest data was erased.');
    } catch (error) {
      holdProfileChanges(false);
      lockDialog(body, false);
      errorBox.textContent = error.message || 'Could not exit guest mode.';
    }
  });
}
