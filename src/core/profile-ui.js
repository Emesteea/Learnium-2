import {
  canCreateProfile, createProfile, deleteProfile, getCurrentProfile, getCurrentProfileId,
  getProfile, getProfileLimit, listProfiles, onProfilesChanged, renameProfile,
  selectProfile, DEFAULT_PROFILE_ID, MAIN_WORKSPACE, getWorkspaceId,
} from './profiles.js';
import { openDialog, closeDialog, showToast } from './dom.js';
import { escapeHtml as esc } from './utils.js';
import { getSignedInUser, showAccountDialog, showFeedbackDialog, rememberSignedInUser, showSignOutDialog } from './account-ui.js';
import { callProfile } from './profile-bridge.js';
import { downloadBackupPayload, scheduleAutomaticBackup, flushPendingAutomaticBackup } from './backup.js';
import { cleanupDeletedProfiles } from './profile-cleanup.js';
import { accountServices, panelLabel } from './app-services.js';
import { finishProfileSwitch, rememberProfileSwitch, showProfileSwitch } from './profile-transition.js';
import { getSession } from './session.js';

let prepareToLeave = async () => {};
let held = false;
let recheck = () => {};

// Keep this page in place while a reset or deletion finishes.
export function holdProfileChanges(value) {
  held = value;
  if (!value) recheck();
}
let switching = false;
let wrapper;
let button;
let menu;
let user = null;
let anchor = null;

function avatar(profile) {
  const initial = Array.from(profile?.name?.trim() || '?')[0].toLocaleUpperCase();
  return `<span class="profile-avatar" style="background:${esc(profile?.color || '#1d3558')}" aria-hidden="true">${esc(initial)}</span>`;
}

function closeMenu() {
  if (!menu) return;
  menu.hidden = true;
  button?.setAttribute('aria-expanded', 'false');
  if (anchor) {
    anchor.setAttribute('aria-expanded', 'false');
    anchor = null;
    menu.classList.remove('is-floating');
    menu.removeAttribute('style');
    wrapper.append(menu);
  }
}

// Open the same profile menu beside another control, such as the Admin Panel shortcut.
export function toggleProfileMenu(control) {
  if (!menu) return;
  const opening = anchor !== control || menu.hidden;
  closeMenu();
  if (!opening) return;
  renderMenu();
  anchor = control;
  (document.querySelector('#app-shell') || document.body).append(menu);
  menu.classList.add('is-floating');
  menu.hidden = false;
  control.setAttribute('aria-expanded', 'true');
  const rect = control.getBoundingClientRect();
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  const beside = rect.right + 8 + width <= innerWidth - 8;
  const left = beside ? rect.right + 8 : Math.max(8, Math.min(rect.left, innerWidth - width - 8));
  const top = beside ? rect.top : rect.bottom + 8;
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(8, Math.min(top, innerHeight - height - 8))}px`;
  menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
}

export function reloadIntoProfile(id, message = '') {
  selectProfile(id);
  if (message) {
    try { sessionStorage.setItem('learnium2-account-message', message); } catch { /* Optional message. */ }
  }
  const url = new URL(import.meta.env.BASE_URL, location.origin);
  location.assign(url.href);
}

export async function switchProfile(id) {
  if (switching) return;
  if (id === getCurrentProfileId()) {
    closeMenu();
    return;
  }
  switching = true;
  closeMenu();
  const shell = document.querySelector('#app-shell');
  const target = getProfile(id);
  const name = target?.name || 'profile';
  try {
    showProfileSwitch(name, 'Saving your current changes…');
    await prepareToLeave();
    if (shell) shell.inert = true;
    await flushPendingAutomaticBackup().catch((error) => console.warn(error));
    const { rememberActiveProfile } = await import('./cloud-account.js');
    selectProfile(id);
    rememberProfileSwitch({ id, name });
    showProfileSwitch(name);
    // The selected profile is saved locally; the next page uploads this choice.
    await rememberActiveProfile(id, { wait: false });
    reloadIntoProfile(id);
  } catch (error) {
    switching = false;
    finishProfileSwitch();
    if (shell) shell.inert = false;
    showToast(error.message || 'Could not switch profiles.', 'error');
  }
}

function renderMenu() {
  if (!wrapper) return;
  const current = getCurrentProfile();
  const profiles = listProfiles();
  const limit = getProfileLimit();
  const services = accountServices(user?.id);
  const adminNew = services.role ? services.adminNew || 0 : 0;
  const notifications = services.unreadFeedback + adminNew;
  const news = [
    adminNew ? `${adminNew} new admin ${adminNew === 1 ? 'item' : 'items'}` : '',
    services.unreadFeedback ? `${services.unreadFeedback} new feedback ${services.unreadFeedback === 1 ? 'message' : 'messages'}` : '',
  ].filter(Boolean).join(', ');
  button.innerHTML = `${avatar(current)}<span class="profile-button-name">${esc(current.name)}</span>${notifications ? '<span class="profile-notification" aria-hidden="true"></span>' : ''}<span class="profile-chevron" aria-hidden="true">⌄</span>`;
  button.setAttribute('aria-label', `Profile: ${current.name}. Switch profile${news ? `. ${news}` : ''}`);
  button.title = `Current profile: ${current.name}`;
  menu.innerHTML = `
    <div class="profile-menu-heading"><strong>Profiles</strong><span>${limit === null ? profiles.length : `${profiles.length} of ${limit}`}</span></div>
    <div class="profile-menu-list">
      ${profiles.map((profile) => `<button type="button" class="profile-menu-item ${profile.id === current.id ? 'is-current' : ''}" data-switch-profile="${esc(profile.id)}" ${profile.id === current.id ? 'aria-current="true"' : ''}>
        ${avatar(profile)}<span class="profile-name">${esc(profile.name)}</span>${profile.id === current.id ? '<span aria-label="Current profile">✓</span>' : ''}
      </button>`).join('')}
    </div>
    <div class="profile-menu-section">
      <button type="button" class="profile-menu-item" data-create-profile ${canCreateProfile() ? '' : 'disabled'}>＋ Create new profile</button>
      ${canCreateProfile() ? '' : `<p class="profile-menu-note">You have reached the limit of ${limit} profiles.</p>`}
      <button type="button" class="profile-menu-item" data-manage-profiles>Manage profiles</button>
    </div>
    <div class="profile-menu-section">
      ${user
        ? `<button type="button" class="profile-menu-item profile-account-item" data-profile-account><span><strong>${esc(user.name || 'Google account')}</strong><small>${esc(user.email || '')}</small></span></button>
           ${services.role ? `<button type="button" class="profile-menu-item" data-profile-community-admin>${panelLabel(services.role)}${adminNew ? ` <span class="profile-menu-count">${adminNew > 99 ? '99+' : adminNew}</span>` : ''}</button>` : ''}
           <button type="button" class="profile-menu-item" data-profile-feedback>Feedback${services.unreadFeedback ? ` <span class="profile-menu-count">${services.unreadFeedback} new ${services.unreadFeedback === 1 ? 'reply' : 'replies'}</span>` : ''}</button>
           <button type="button" class="profile-menu-item" data-profile-signout>Sign out</button>`
        : `<button type="button" class="profile-menu-item" data-profile-account>Sign in with Google</button>${getSession()?.mode === 'guest' ? '<button type="button" class="profile-menu-item" data-exit-guest>Exit guest mode</button>' : ''}`}
    </div>`;
  menu.querySelectorAll('[data-switch-profile]').forEach((item) => {
    item.addEventListener('click', () => switchProfile(item.dataset.switchProfile));
  });
  menu.querySelector('[data-create-profile]').addEventListener('click', () => showProfileNameDialog());
  menu.querySelector('[data-manage-profiles]').addEventListener('click', showManageProfiles);
  menu.querySelector('[data-profile-account]').addEventListener('click', () => {
    closeMenu();
    showAccountDialog().catch((error) => showToast(error.message, 'error'));
  });
  menu.querySelector('[data-exit-guest]')?.addEventListener('click', () => {
    closeMenu();
    import('./account-reset.js').then(({ showExitGuestDialog }) => showExitGuestDialog()).catch((error) => showToast(error.message, 'error'));
  });
  menu.querySelector('[data-profile-signout]')?.addEventListener('click', () => {
    closeMenu();
    if (user) showSignOutDialog(user);
  });
  menu.querySelector('[data-profile-community-admin]')?.addEventListener('click', () => {
    closeMenu();
    location.hash = '#/admin';
  });
  menu.querySelector('[data-profile-feedback]')?.addEventListener('click', () => {
    closeMenu();
    showFeedbackDialog().catch((error) => showToast(error.message, 'error'));
  });
}

export function showProfileNameDialog(id = null) {
  closeMenu();
  const profile = id ? getProfile(id) : null;
  if (!id && !canCreateProfile()) {
    showToast(`You can have up to ${getProfileLimit()} profiles.`, 'error');
    return;
  }
  const body = openDialog({
    title: profile ? 'Rename profile' : 'Create new profile',
    body: `<form class="profile-stack">
      <p class="dialog-copy">${profile ? 'Choose a unique name for this profile.' : 'Each profile has its own challenges, learning content, progress, and settings.'}</p>
      <label class="field"><span>Profile name *</span><input name="profileName" required maxlength="40" autocomplete="off" value="${esc(profile?.name || '')}" placeholder="For example, Study"></label>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-primary">${profile ? 'Save name' : 'Create profile'}</button></div>
    </form>`,
  });
  const form = body.querySelector('form');
  form.elements.profileName.focus();
  body.querySelector('[data-cancel]').addEventListener('click', closeDialog);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    const errorBox = body.querySelector('[data-error]');
    errorBox.textContent = '';
    try {
      if (profile) {
        await renameProfile(profile.id, form.elements.profileName.value);
        scheduleAutomaticBackup();
        showManageProfiles();
        showToast('Profile renamed.');
      } else {
        const created = await createProfile(form.elements.profileName.value);
        await switchProfile(created.id);
      }
    } catch (error) {
      errorBox.textContent = error.message;
      submit.disabled = false;
    }
  });
}

export function showManageProfiles() {
  closeMenu();
  const profiles = listProfiles();
  const limit = getProfileLimit();
  const body = openDialog({
    title: 'Manage profiles',
    body: `<p class="dialog-copy">${limit === null ? `You have ${profiles.length} profiles.` : `You are using ${profiles.length} of ${limit} profiles.`} Each profile keeps its learning data separate.</p>
      <div class="profile-stack">
        ${profiles.map((profile) => `<div class="profile-manage-row">
          <div class="profile-manage-name">${avatar(profile)}<div><strong>${esc(profile.name)}</strong>${profile.id === getCurrentProfileId() ? '<small>Current profile</small>' : ''}</div></div>
          <div class="profile-actions">
            ${profile.id === getCurrentProfileId() ? '' : `<button type="button" class="button button-secondary button-small" data-open-profile="${esc(profile.id)}">Switch</button>`}
            <button type="button" class="button button-quiet button-small" data-rename-profile="${esc(profile.id)}">Rename</button>
            <button type="button" class="button button-quiet button-small profile-delete" data-delete-profile="${esc(profile.id)}" ${profiles.length <= 1 ? 'disabled title="Keep at least one profile"' : ''}>Delete</button>
          </div>
        </div>`).join('')}
      </div>
      <div class="dialog-actions"><button type="button" class="button button-primary" data-add-profile ${canCreateProfile() ? '' : 'disabled'}>＋ Create new profile</button></div>`,
  });
  body.querySelector('[data-add-profile]').addEventListener('click', () => showProfileNameDialog());
  body.querySelectorAll('[data-open-profile]').forEach((item) => item.addEventListener('click', () => switchProfile(item.dataset.openProfile)));
  body.querySelectorAll('[data-rename-profile]').forEach((item) => item.addEventListener('click', () => showProfileNameDialog(item.dataset.renameProfile)));
  body.querySelectorAll('[data-delete-profile]').forEach((item) => item.addEventListener('click', () => showDeleteProfile(item.dataset.deleteProfile)));
}

function showDeleteProfile(id) {
  const profile = getProfile(id);
  if (!profile || profile.deleted) return showManageProfiles();
  const shared = id === DEFAULT_PROFILE_ID && getWorkspaceId() === MAIN_WORKSPACE;
  const body = openDialog({
    title: `Delete “${profile.name}”?`,
    body: `<p class="dialog-copy">This deletes the profile and all of its challenges, content, and practice history. If Google Drive is connected, the deletion also applies to your other devices. Other profiles will remain unchanged.</p>
      <p class="small-muted" data-published-warning hidden>This profile contains challenges published to Community. Those publications will remain public until you remove them in Community → My published.</p>
      ${shared ? '<p class="small-muted">This original profile shares its local data with the earlier Chess Notebook app when both are used at the same website address.</p>' : ''}
      <div class="profile-actions"><button type="button" class="button button-secondary" data-download-profile>Download a backup first</button></div>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="button" class="button button-danger" data-confirm-delete>Delete profile</button></div>`,
  });
  const errorBox = body.querySelector('[data-error]');
  callProfile(id, 'communityPublications').then((count) => {
    if (body.isConnected && count) body.querySelector('[data-published-warning]').hidden = false;
  }).catch(() => {});
  body.querySelector('[data-cancel]').addEventListener('click', showManageProfiles);
  body.querySelector('[data-download-profile]').addEventListener('click', async () => {
    try {
      if (id === getCurrentProfileId()) await prepareToLeave({ keepOpen: true });
      const payload = await callProfile(id, 'exportData');
      payload.profile = { id: profile.id, name: profile.name };
      downloadBackupPayload(payload);
    } catch (error) { errorBox.textContent = error.message; }
  });
  body.querySelector('[data-confirm-delete]').addEventListener('click', async (event) => {
    const control = event.currentTarget;
    control.disabled = true;
    errorBox.textContent = '';
    try {
      if (id === getCurrentProfileId()) await prepareToLeave();
      await deleteProfile(id);
      if (id !== getCurrentProfileId()) {
        await cleanupDeletedProfiles();
        scheduleAutomaticBackup();
        showManageProfiles();
        showToast('Profile deleted.');
      }
    } catch (error) {
      errorBox.textContent = error.message;
      control.disabled = false;
    }
  });
}

window.addEventListener('learnium-services-changed', () => {
  void refreshUser();
});

async function refreshUser() {
  try { user = await getSignedInUser(); }
  catch { user = null; }
  renderMenu();
}

export async function startProfileUI(options = {}) {
  prepareToLeave = options.prepareToLeave || prepareToLeave;
  wrapper = document.createElement('div');
  wrapper.className = 'profile-switcher';
  wrapper.innerHTML = `<button type="button" class="button button-quiet profile-button" id="profile-button" aria-expanded="false" aria-controls="profile-menu"></button><div class="profile-menu" id="profile-menu" hidden></div>`;
  const settings = document.querySelector('#settings-button');
  settings?.before(wrapper);
  button = wrapper.querySelector('#profile-button');
  menu = wrapper.querySelector('#profile-menu');

  button.addEventListener('click', () => {
    const opening = menu.hidden;
    if (opening) renderMenu();
    menu.hidden = !opening;
    button.setAttribute('aria-expanded', String(opening));
  });
  document.addEventListener('click', (event) => {
    const path = event.composedPath();
    if (anchor && (path.includes(anchor) || path.includes(menu))) return;
    if (!path.includes(wrapper)) closeMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.hidden) {
      const target = anchor || button;
      closeMenu();
      target.focus();
    }
  });
  window.addEventListener('hashchange', () => { if (anchor) closeMenu(); });

  const handleChange = async () => {
    if (held) return;
    if (getProfile(getCurrentProfileId())?.deleted) {
      if (switching) return;
      switching = true;
      const shell = document.querySelector('#app-shell');
      if (shell) shell.inert = true;
      await cleanupDeletedProfiles();
      const next = listProfiles()[0];
      reloadIntoProfile(next.id, 'The previous profile was reset or deleted.');
      return;
    }
    renderMenu();
    if (listProfiles({ includeDeleted: true }).some((p) => p.deleted)) {
      cleanupDeletedProfiles().catch(() => {});
    }
  };
  recheck = () => { handleChange().catch((error) => showToast(error.message, 'error')); };
  onProfilesChanged(() => recheck());
  window.addEventListener('learnium-account-changed', refreshUser);
  window.addEventListener('focus', refreshUser);
  renderMenu();
  await refreshUser();

  try {
    const message = sessionStorage.getItem('learnium2-account-message');
    if (message) {
      sessionStorage.removeItem('learnium2-account-message');
      showToast(message);
    }
  } catch { /* Optional message. */ }

  await handleChange();
  if (user) {
    rememberSignedInUser().then(() => refreshUser()).catch(() => {});
  }
}
