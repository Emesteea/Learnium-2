// Links from usernames in the Admin Panel to the user details dialog.
import { esc } from './shared.js';

let viewer = null;
let openUser = null;
let listening = false;

export function setUserLinks(user, open) {
  viewer = user;
  openUser = open;
  if (listening) return;
  listening = true;
  document.addEventListener('click', (event) => {
    const button = event.target.closest?.('[data-admin-user]');
    if (!button || !openUser || !document.querySelector('.admin-panel-root')) return;
    event.preventDefault();
    openUser({ id: button.dataset.adminUser, displayName: button.dataset.adminUserName || '' });
  });
}

export function clearUserLinks() {
  viewer = null;
  openUser = null;
}

export function userLink(id, name, fallback = 'Deleted user') {
  const label = esc(name || fallback);
  const allowed = ['owner', 'administrator', 'moderator'].includes(viewer?.role);
  if (!allowed || !id || String(id).startsWith('anonymous-') || !name || name === 'Deleted user') return label;
  return `<button type="button" class="admin-link-button" data-admin-user="${esc(id)}" data-admin-user-name="${label}" title="View user details">${label}</button>`;
}
