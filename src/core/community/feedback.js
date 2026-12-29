import { openDialog, closeDialog, showToast } from '../dom.js';
import { escapeHtml } from '../utils.js';
import { getCommunityConnection as getConnection } from '../session.js';
import { api, post, assertAccount } from './api.js';
import { identityFields, bindIdentity, readIdentity, applyIdentity } from './identity.js';

const esc = (value = '') => escapeHtml(value ?? '');
const labels = { new: 'Sent', read: 'Read', resolved: 'Resolved' };

function when(value) {
  const d = new Date(value);
  return value && !Number.isNaN(d.valueOf())
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(d) : '';
}

export async function openFeedback({ showHistory = false } = {}) {
  const connection = await getConnection();
  if (!connection) throw new Error('Sign in with Google to send feedback.');
  const accountId = connection.account.id;
  const body = openDialog({
    title: 'Feedback',
    wide: true,
    body: '<div class="community-loading" role="status">Loading feedback…</div>',
  });
  let user;
  let history;
  try {
    const [me, list] = await Promise.all([api('/me'), api('/feedback')]);
    user = me.user;
    history = list;
    await assertAccount(accountId);
  } catch (error) {
    if (!body.isConnected) return;
    const unavailable = ['not_configured', 'service_outdated'].includes(error.code);
    body.innerHTML = `<p class="dialog-copy" role="alert">${esc(unavailable ? 'Feedback hasn’t been enabled yet. Please try again later.' : error.message)}</p>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-close-feedback>Close</button><button type="button" class="button button-primary" data-retry-feedback>Try again</button></div>`;
    body.querySelector('[data-close-feedback]').onclick = closeDialog;
    body.querySelector('[data-retry-feedback]').onclick = () => openFeedback().catch((e) => showToast(e.message, 'error'));
    return;
  }
  if (!body.isConnected) return;

  let items = history.items || [];
  let page = 1;
  let hasMore = Boolean(history.hasMore);
  body.innerHTML = `
    <div class="community-tabs feedback-tabs" role="tablist" aria-label="Feedback">
      <button type="button" role="tab" class="challenge-tab" data-feedback-tab="send">Send feedback</button>
      <button type="button" role="tab" class="challenge-tab" data-feedback-tab="history">My feedback</button>
    </div>
    <div data-feedback-panel></div>`;
  const panel = body.querySelector('[data-feedback-panel]');
  let draft = { topic: 'Suggestion', message: '', anonymous: false };

  function saveDraft() {
    const form = panel.querySelector('[data-feedback-form]');
    if (!form) return;
    draft = {
      topic: form.elements.topic.value,
      message: form.elements.message.value,
      anonymous: form.elements.anonymous.checked,
      name: form.elements.identityName.value,
    };
  }

  function select(tab) {
    saveDraft();
    body.querySelectorAll('[data-feedback-tab]').forEach((button) => {
      const active = button.dataset.feedbackTab === tab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    if (tab === 'send') drawForm();
    else drawHistory();
  }

  function updateCount() {
    const unread = items.reduce((sum, item) => sum + item.replies.filter((r) => !r.read).length, 0);
    body.querySelector('[data-feedback-tab="history"]').textContent = `My feedback${unread ? ` (${unread} new)` : ''}`;
  }

  function drawForm() {
    if (user.suspended) {
      panel.innerHTML = '<p class="dialog-copy">Your account is suspended, so you cannot send feedback at this time.</p>';
      return;
    }
    panel.innerHTML = `<form class="community-form" data-feedback-form>
      <label class="field"><span>Topic</span><select name="topic">${['Suggestion', 'Problem', 'Question', 'Other'].map((topic) => `<option ${topic === draft.topic ? 'selected' : ''}>${topic}</option>`).join('')}</select></label>
      <label class="field"><span>Message</span><textarea name="message" rows="6" maxlength="3000" required placeholder="Tell us what would make Learnium better.">${esc(draft.message)}</textarea></label>
      ${identityFields(user, { anonymous: draft.anonymous, name: draft.name ?? null, purpose: 'feedback' })}
      <p class="small-muted">Your feedback is sent directly to Learnium. You can read replies here in My feedback. Your learning data is not included.</p>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel-feedback>Cancel</button><button type="submit" class="button button-primary">Send feedback</button></div>
    </form>`;
    const form = panel.querySelector('form');
    bindIdentity(form);
    form.querySelector('[data-cancel-feedback]').onclick = closeDialog;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = form.querySelector('[type=submit]');
      if (button.disabled) return;
      const errorBox = form.querySelector('[data-error]');
      errorBox.textContent = '';
      button.disabled = true;
      try {
        const message = form.elements.message.value.trim();
        if (!message) throw new Error('Enter your feedback message.');
        const identity = readIdentity(form);
        await assertAccount(accountId);
        await post('/feedback', { topic: form.elements.topic.value, body: message, identity });
        await applyIdentity(identity);
        draft = { topic: 'Suggestion', message: '', anonymous: false };
        showToast('Thank you. Your feedback was sent.');
        window.dispatchEvent(new Event('learnium:account-state'));
        if (!body.isConnected) return;
        panel.innerHTML = '';
        try {
          const list = await api('/feedback');
          items = list.items || [];
          page = 1;
          hasMore = Boolean(list.hasMore);
        } catch { /* The message was saved; history can be reopened later. */ }
        if (body.isConnected) select('history');
      } catch (error) {
        if (body.isConnected) {
          errorBox.textContent = error.message;
          button.disabled = false;
        } else showToast(error.message, 'error');
      }
    });
  }

  function drawHistory() {
    panel.innerHTML = items.length ? `<div class="feedback-list">${items.map((item) => `
      <article class="community-panel feedback-item" data-feedback="${esc(item.id)}">
        <div class="community-badges"><span class="community-badge">${esc(item.topic)}</span><span class="community-badge">${esc(labels[item.status] || item.status)}</span></div>
        <p class="community-text">${esc(item.body)}</p>
        <p class="small-muted">${esc(item.author.name)}${item.author.anonymous ? ' (anonymous)' : ''} · ${esc(when(item.createdAt))}</p>
        ${item.replies.map((reply) => `<div class="feedback-reply"><strong>Learnium team</strong>${reply.read ? '' : ' <span class="community-badge official">New</span>'}<p class="community-text">${esc(reply.body)}</p><small class="small-muted">${esc(when(reply.createdAt))}</small></div>`).join('')}
        <div class="community-actions"><button type="button" class="button button-quiet button-small community-danger" data-delete-feedback="${esc(item.id)}">Delete</button></div>
      </article>`).join('')}</div>
      ${hasMore ? '<div class="community-pagination"><button type="button" class="button button-secondary" data-more-feedback>Load more</button></div>' : ''}`
      : '<div class="empty-state compact-empty"><h3>No feedback yet</h3><p>Messages you send and replies from the Learnium team will appear here.</p></div>';

    panel.querySelectorAll('[data-delete-feedback]').forEach((button) => {
      button.onclick = async () => {
        if (button.dataset.confirm !== '1') {
          button.dataset.confirm = '1';
          button.textContent = 'Confirm delete';
          return;
        }
        button.disabled = true;
        try {
          await assertAccount(accountId);
          await post(`/feedback/${encodeURIComponent(button.dataset.deleteFeedback)}/delete`);
          items = items.filter((item) => item.id !== button.dataset.deleteFeedback);
          showToast('Feedback deleted.');
          window.dispatchEvent(new Event('learnium:account-state'));
          if (body.isConnected) {
            const list = await api('/feedback').catch(() => null);
            if (list) {
              items = list.items || [];
              page = 1;
              hasMore = Boolean(list.hasMore);
            }
            if (body.isConnected) drawHistory();
          }
        } catch (error) {
          showToast(error.message, 'error');
          button.disabled = false;
        }
      };
    });
    panel.querySelector('[data-more-feedback]')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await assertAccount(accountId);
        const list = await api(`/feedback?page=${page + 1}`);
        page += 1;
        items.push(...list.items.filter((item) => !items.some((existing) => existing.id === item.id)));
        hasMore = Boolean(list.hasMore);
        if (body.isConnected) drawHistory();
      } catch (error) {
        showToast(error.message, 'error');
        button.disabled = false;
      }
    });

    if (items.some((item) => item.replies.some((reply) => !reply.read))) {
      void (async () => {
        try {
          await assertAccount(accountId);
          await post('/feedback/read');
          for (const item of items) for (const reply of item.replies) reply.read = true;
          if (body.isConnected) updateCount();
          window.dispatchEvent(new Event('learnium:account-state'));
        } catch { /* Replies remain marked as unread until the next visit. */ }
      })();
    }
    updateCount();
  }

  body.querySelectorAll('[data-feedback-tab]').forEach((button) => {
    button.onclick = () => select(button.dataset.feedbackTab);
  });
  updateCount();
  select(showHistory || user.unreadFeedback || items.some((item) => item.replies.some((r) => !r.read)) ? 'history' : 'send');
}
