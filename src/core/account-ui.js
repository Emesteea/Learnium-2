import { beginConnection, getAccessToken, getConnection } from './sync/auth.js';
import { openDialog, closeDialog, showToast } from './dom.js';
import { escapeHtml as esc } from './utils.js';
import { getWorkspaceId } from './profiles.js';

// The receiving address is included in the website so the user's email app can prepare a message.
export const FEEDBACK_EMAIL = import.meta.env?.VITE_FEEDBACK_EMAIL || 'mstahecker@gmail.com';

let beforeLeave = async () => {};

export function setAccountLeaveHandler(handler) {
  beforeLeave = handler;
}

function accountStorageKey() {
  return `learnium2-account:${getWorkspaceId()}`;
}

export async function getSignedInUser() {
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
  await beginConnection();
}

export function accountSummary(user) {
  if (!user) return '<p>Sign in with Google to keep your profiles together and synchronise them across devices. You can also continue using Learnium without an account.</p>';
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
    title: user ? 'Google account' : 'Sign in to Learnium 2',
    body: `${accountSummary(user)}
      ${user
        ? `<p class="dialog-copy">This Google account manages all of your Learnium profiles. Your learning data is saved in this browser and synchronised through your Google Drive.</p>
           <div class="profile-actions">
             <button type="button" class="button button-secondary" data-account-drive>Google Drive</button>
             <button type="button" class="button button-secondary" data-account-feedback>Send feedback</button>
             <button type="button" class="button button-quiet" data-account-signout>Sign out</button>
           </div>`
        : `<p class="dialog-copy">Continue with Google to create your Learnium account or sign in to an existing one. Your current local profiles will be kept. Signing in also connects Google Drive for synchronisation.</p>
           <p class="small-muted">Read the <a href="${import.meta.env.BASE_URL}privacy.html" target="_blank" rel="noopener">Privacy Policy</a> and <a href="${import.meta.env.BASE_URL}terms.html" target="_blank" rel="noopener">Terms of Service</a>.</p>
           <div class="dialog-actions"><button type="button" class="button button-primary" data-account-signin>Continue with Google</button></div>`}
      <div class="form-error" data-error role="alert"></div>`,
  });
  bindImageFallback(body);
  const errorBox = body.querySelector('[data-error]');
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
  body.querySelector('[data-account-feedback]')?.addEventListener('click', () => showFeedbackDialog());
  body.querySelector('[data-account-signout]')?.addEventListener('click', () => showSignOutDialog(user));
}

function showSignOutDialog(user) {
  const body = openDialog({
    title: 'Sign out of Google?',
    body: `<p class="dialog-copy">Signing out of ${esc(user.email || user.name || 'Google')} stops synchronisation on this device. Your profiles remain saved in this browser and in Google Drive.</p>
      <p class="small-muted">Anyone using this browser can still open the local profiles. If you share this device, clear the browser's site data after saving a backup.</p>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions">
        <button type="button" class="button button-quiet" data-cancel>Cancel</button>
        <button type="button" class="button button-primary" data-confirm-signout>Sign out</button>
      </div>`,
  });
  body.querySelector('[data-cancel]').addEventListener('click', () => showAccountDialog());
  body.querySelector('[data-confirm-signout]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const { disconnectAccount } = await import('./sync/ui.js');
      await disconnectAccount();
      closeDialog();
      showToast('Signed out. Your profiles remain on this device.');
    } catch (error) {
      body.querySelector('[data-error]').textContent = error.message;
      button.disabled = false;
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
  const body = openDialog({
    title: 'Send feedback',
    body: `<form class="profile-stack" data-feedback-form>
      <label class="field"><span>Your email</span><input type="email" name="email" value="${esc(user.email || '')}" required></label>
      <label class="field"><span>Topic</span><select name="topic"><option>Suggestion</option><option>Problem</option><option>Question</option><option>Other</option></select></label>
      <label class="field"><span>Message</span><textarea name="message" rows="6" maxlength="3000" required placeholder="Tell us what would make Learnium better."></textarea></label>
      <p class="small-muted">Your email app will open with a prepared message. Review it and send it from your email app. Your learning data is not included.</p>
      <div class="form-error" data-error role="alert"></div>
      <div data-feedback-result class="small-muted" role="status"></div>
      <div class="dialog-actions">
        <button type="button" class="button button-quiet" data-copy-feedback>Copy message</button>
        <button type="submit" class="button button-primary">Open email app</button>
      </div>
    </form>`,
  });
  const form = body.querySelector('form');
  const errorBox = body.querySelector('[data-error]');

  async function prepare() {
    const current = await getSignedInUser();
    if (!current) throw new Error('Sign in with Google to send feedback.');
    if (!form.reportValidity()) return null;
    const values = new FormData(form);
    const message = String(values.get('message') || '').trim();
    if (!message) throw new Error('Enter your feedback message.');
    const email = String(values.get('email') || '').trim();
    const subject = `Learnium 2 feedback: ${values.get('topic')}`;
    const text = `${message}\n\nFrom: ${current.name || 'Learnium user'}\nReply email: ${email}\nGoogle account: ${current.email || ''}`;
    return { subject, text };
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.textContent = '';
    try {
      const feedback = await prepare();
      if (!feedback) return;
      const link = document.createElement('a');
      link.href = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(feedback.subject)}&body=${encodeURIComponent(feedback.text)}`;
      document.body.append(link);
      link.click();
      link.remove();
      body.querySelector('[data-feedback-result]').textContent =
        `Your email app should now have the message ready to send. If it did not open, copy the message and email it to ${FEEDBACK_EMAIL}.`;
    } catch (error) {
      errorBox.textContent = error.message;
    }
  });
  body.querySelector('[data-copy-feedback]').addEventListener('click', async () => {
    errorBox.textContent = '';
    try {
      const feedback = await prepare();
      if (!feedback) return;
      await navigator.clipboard.writeText(`${feedback.subject}\n\n${feedback.text}`);
      body.querySelector('[data-feedback-result]').textContent = `Message copied. You can send it to ${FEEDBACK_EMAIL}.`;
    } catch (error) {
      errorBox.textContent = error.message || 'Could not copy the message.';
    }
  });
}
