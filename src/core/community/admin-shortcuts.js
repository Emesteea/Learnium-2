// Shortcuts to the usual Learnium controls while the Admin Panel replaces the top bar.
import { getCurrentProfile } from '../profiles.js';
import { esc, toastError } from './shared.js';

let observer = null;

export function shortcutsHtml() {
  const profile = getCurrentProfile();
  return `<div class="admin-shortcuts" role="group" aria-label="Your Learnium account">
    <p class="admin-nav-label">Your account</p>
    <button type="button" class="admin-shortcut" data-admin-shortcut="profile" aria-expanded="false" aria-controls="profile-menu">
      <span>Profile</span><small>${esc(profile?.name || '')}</small></button>
    <button type="button" class="admin-shortcut" data-admin-shortcut="settings"><span>App settings</span></button>
    <button type="button" class="admin-shortcut" data-admin-shortcut="sync"><span>Sync status</span><small data-admin-sync></small></button>
  </div>`;
}

function syncLabel(source) {
  const storage = document.getElementById('drive-storage-warning');
  if (!source || source.hidden) return { text: 'Drive not connected', status: 'disconnected' };
  if (storage && !storage.hidden) {
    return { text: storage.classList.contains('is-full') ? 'Drive full' : 'Drive almost full', status: 'error' };
  }
  return { text: source.textContent || 'Google Drive', status: source.dataset.status || '' };
}

export function bindShortcuts(root) {
  observer?.disconnect();
  const group = root.querySelector('.admin-shortcuts');
  if (!group) return;
  const control = (name) => group.querySelector(`[data-admin-shortcut="${name}"]`);
  const profile = control('profile');
  profile.onclick = async () => {
    try {
      const { toggleProfileMenu } = await import('../profile-ui.js');
      if (profile.isConnected) toggleProfileMenu(profile);
    } catch (error) { toastError(error); }
  };
  control('settings').onclick = () => document.querySelector('#settings-button')?.click();
  control('sync').onclick = async () => {
    try {
      const { showSyncDialog } = await import('../sync/ui.js');
      await showSyncDialog();
    } catch (error) { toastError(error); }
  };
  const label = group.querySelector('[data-admin-sync]');
  const source = document.querySelector('#sync-button');
  const update = () => {
    if (!label.isConnected) { observer?.disconnect(); return; }
    const { text, status } = syncLabel(source);
    label.textContent = text;
    label.dataset.status = status;
    control('sync').title = source && !source.hidden ? source.title : 'Google Drive is not connected.';
  };
  update();
  observer = new MutationObserver(update);
  if (source) observer.observe(source, { attributes: true, childList: true, characterData: true, subtree: true });
  const shell = document.querySelector('#app-shell');
  if (shell) observer.observe(shell, { childList: true });
  const storage = document.getElementById('drive-storage-warning');
  if (storage) observer.observe(storage, { attributes: true });
}
