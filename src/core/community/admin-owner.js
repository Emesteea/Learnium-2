import { showToast } from '../dom.js';
import { esc, enc, link, statusLabel, formDialog, toastError } from './shared.js';
import {
  arr, obj, num, fmt, utc, query, adminApi, hasItems, heading, empty, badge, field,
  selectField, confirmDelete, exportButton, bindListExport, announceAccountChange, collectPages,
} from './admin-utils.js';

export const feedbackState = { q: '', status: '', topic: '' };
export const filesState = { problems: false };

export function resetOwnerFilters() {
  Object.assign(feedbackState, { q: '', status: '', topic: '' });
  filesState.problems = false;
}
const TOPICS = ['Suggestion', 'Problem', 'Question', 'Other'];
const FEEDBACK_STATUS = { new: 'New', read: 'Read', resolved: 'Resolved' };
const KINDS = [['info', 'Information'], ['warning', 'Warning'], ['maintenance', 'Maintenance']];
const AUDIENCES = [['all', 'Everyone'], ['signed-in', 'Signed-in users'], ['signed-out', 'Signed-out visitors']];
const labelOf = (list, value) => list.find(([id]) => id === value)?.[1] || value || '';

let feedbackCount = null;
let countOwner = null;

export function setFeedbackCount(userId, count) {
  countOwner = userId;
  feedbackCount = count == null ? null : num(count);
}

export function getFeedbackCount(user) {
  if (!user || user.role !== 'owner') return 0;
  if (countOwner === user.id && feedbackCount !== null) return feedbackCount;
  return num(user.newFeedback);
}

export function updateFeedbackBadge(root, user) {
  if (!root || user?.role !== 'owner') return;
  const count = getFeedbackCount(user);
  root.querySelectorAll('[data-feedback-badge]').forEach((el) => {
    el.textContent = count > 99 ? '99+' : String(count);
    el.hidden = count <= 0;
    el.setAttribute('aria-label', `${count} new feedback messages`);
  });
  const option = root.querySelector('[data-admin-mobile] option[value="feedback"]');
  if (option) option.textContent = count > 0 ? `Feedback (${count} new)` : 'Feedback';
}

export async function refreshFeedbackCount(root, user, current) {
  if (user?.role !== 'owner') return;
  try {
    const data = await adminApi('/admin/feedback?status=new&page=1', undefined, (d) => hasItems(d) && Boolean(d.counts));
    if (!current()) return;
    setFeedbackCount(user.id, obj(data.counts).new);
    updateFeedbackBadge(root, user);
  } catch {
    // The feedback tab itself displays any service error when opened.
  }
}

export function loadFeedback(page) {
  return adminApi(`/admin/feedback?${query({ ...feedbackState, page })}`, undefined, hasItems);
}

function feedbackAuthor(f) {
  const a = obj(f.author);
  return a.accountName || a.name || 'Deleted user';
}

export function renderFeedback(data) {
  const counts = obj(data.counts);
  const items = arr(data.items);
  return `<div class="admin-stack">
    ${heading('Feedback', 'Read messages from learners and reply to their accounts.', exportButton())}
    <div class="admin-summary-pills">
      ${Object.entries(FEEDBACK_STATUS).map(([id, label]) => `<button type="button" class="button button-secondary button-small ${feedbackState.status === id ? 'admin-selected-filter' : ''}" data-feedback-filter="${id}" aria-pressed="${feedbackState.status === id}">${label} <strong>${fmt(counts[id])}</strong></button>`).join('')}
      <button type="button" class="button button-quiet button-small" data-feedback-filter="" aria-pressed="${!feedbackState.status}">All feedback</button>
    </div>
    <form class="admin-filters" data-feedback-filters>
      ${field('Search feedback', 'q', feedbackState.q, { type: 'search', placeholder: 'Message or account name' })}
      ${selectField('Status', 'status', [['', 'All statuses'], ...Object.entries(FEEDBACK_STATUS)], feedbackState.status)}
      ${selectField('Topic', 'topic', [['', 'All topics'], ...TOPICS], feedbackState.topic)}
      <button type="submit" class="button button-secondary">Apply</button>
      <button type="button" class="button button-quiet" data-feedback-reset>Clear</button>
    </form>
    ${items.length ? `<div class="community-admin-list">${items.map((f) => {
      const a = obj(f.author);
      const replies = arr(f.replies);
      return `<article class="admin-panel admin-feedback ${f.status === 'new' ? 'is-unread' : ''}">
        <div class="admin-item-head">
          <div class="community-badges">${badge(FEEDBACK_STATUS[f.status] || f.status || 'Unknown', f.status === 'new' ? 'info' : f.status === 'resolved' ? 'success' : '')}${badge(f.topic || 'Other')}${a.anonymous ? badge('Anonymous') : ''}</div>
          <span class="small-muted">${esc(utc(f.createdAt))}</span>
        </div>
        <h3>${esc(feedbackAuthor(f))}</h3>
        <p class="small-muted community-id">${a.anonymous ? `Actual account · shown publicly as ${esc(a.name || 'Anonymous')}` : 'Account'}${a.id ? ` · ID: ${esc(a.id)}` : ''}</p>
        <p class="community-text admin-message">${esc(f.body)}</p>
        ${replies.length ? `<div class="admin-replies">${replies.map((r) => `<div class="admin-reply"><div class="small-muted"><strong>Reply from Learnium</strong> · ${esc(utc(r.createdAt))} · ${r.read ? 'Read by learner' : 'Unread by learner'}</div><p class="community-text">${esc(r.body)}</p></div>`).join('')}</div>` : ''}
        <div class="community-actions admin-item-actions">
          <button type="button" class="button button-secondary button-small" data-feedback-action="reply" data-id="${esc(f.id)}">Reply</button>
          ${f.status !== 'read' ? `<button type="button" class="button button-quiet button-small" data-feedback-action="read" data-id="${esc(f.id)}">Mark as read</button>` : ''}
          ${f.status !== 'resolved' ? `<button type="button" class="button button-quiet button-small" data-feedback-action="resolved" data-id="${esc(f.id)}">Mark as resolved</button>` : ''}
          ${f.status !== 'new' ? `<button type="button" class="button button-quiet button-small" data-feedback-action="new" data-id="${esc(f.id)}">Mark as unread</button>` : ''}
          ${a.id ? `<button type="button" class="button button-quiet button-small" data-feedback-user="${esc(a.id)}">View user</button>` : ''}
          <button type="button" class="button button-quiet button-small community-danger" data-feedback-action="delete" data-id="${esc(f.id)}">Delete</button>
        </div>
      </article>`;
    }).join('')}</div>` : empty('No feedback found', feedbackState.q || feedbackState.status || feedbackState.topic ? 'Try changing or clearing the filters.' : 'Messages sent by learners will appear here.')}
  </div>`;
}

export function bindFeedback(root, data, env) {
  const { user, reload } = env;
  if (data.counts) {
    setFeedbackCount(user.id, obj(data.counts).new);
    updateFeedbackBadge(root, user);
  }
  const form = root.querySelector('[data-feedback-filters]');
  form.onsubmit = (event) => {
    event.preventDefault();
    feedbackState.q = form.elements.q.value.trim();
    feedbackState.status = form.elements.status.value;
    feedbackState.topic = form.elements.topic.value;
    env.firstPage();
  };
  form.querySelectorAll('select').forEach((select) => select.addEventListener('change', () => form.requestSubmit()));
  root.querySelector('[data-feedback-reset]').onclick = () => {
    Object.assign(feedbackState, { q: '', status: '', topic: '' });
    env.firstPage();
  };
  root.querySelectorAll('[data-feedback-filter]').forEach((b) => {
    b.onclick = () => { feedbackState.status = b.dataset.feedbackFilter; env.firstPage(); };
  });

  const changed = async (item, action) => {
    announceAccountChange({ feedbackId: item.id, action });
    // Refresh the count before rendering so the badge reflects the change.
    try {
      const latest = await adminApi('/admin/feedback?status=new&page=1', undefined, hasItems);
      setFeedbackCount(user.id, obj(latest.counts).new);
    } catch { /* Rendering the feedback page will report service errors. */ }
    await env.afterRemoval(data, action === 'delete' || Boolean(feedbackState.status));
  };

  root.querySelectorAll('[data-feedback-action]').forEach((b) => {
    b.onclick = async () => {
      const item = arr(data.items).find((f) => String(f.id) === b.dataset.id);
      if (!item) return;
      const action = b.dataset.feedbackAction;
      const path = `/admin/feedback/${enc(item.id)}`;
      if (action === 'reply') {
        formDialog({
          title: 'Reply to feedback',
          content: `<p class="dialog-copy">To <strong>${esc(feedbackAuthor(item))}</strong>${obj(item.author).anonymous ? ' (sent anonymously)' : ''}</p>
            <blockquote class="community-text">${esc(item.body)}</blockquote>
            <label class="field"><span>Reply *</span><textarea name="body" rows="5" maxlength="3000" required></textarea><small>The learner will see this reply in their feedback.</small></label>`,
          submit: 'Send reply',
          onSubmit: async (formData) => {
            const body = String(formData.get('body') || '').trim();
            if (!body) throw new Error('Enter a reply.');
            await adminApi(path, { action: 'reply', body });
            showToast('Reply sent.');
            await changed(item, 'reply');
          },
        });
      } else if (action === 'delete') {
        confirmDelete({
          title: 'Delete feedback',
          message: `Delete this feedback from ${feedbackAuthor(item)} and all replies? This cannot be undone.`,
          onConfirm: async () => {
            await adminApi(path, { action: 'delete' });
            showToast('Feedback deleted.');
            await changed(item, 'delete');
          },
        });
      } else {
        b.disabled = true;
        try {
          await adminApi(path, { action: 'status', status: action });
          showToast(action === 'new' ? 'Feedback marked as unread.' : `Feedback marked as ${action}.`);
          await changed(item, 'status');
        } catch (error) {
          toastError(error);
          b.disabled = false;
        }
      }
    };
  });
  root.querySelectorAll('[data-feedback-user]').forEach((b) => {
    b.onclick = () => env.showUser({ id: b.dataset.feedbackUser });
  });
  bindListExport(root, {
    name: 'feedback', path: '/admin/feedback', params: { ...feedbackState },
    columns: [
      ['Feedback ID', (f) => f.id], ['Created (UTC)', (f) => f.createdAt], ['Updated (UTC)', (f) => f.updatedAt],
      ['Topic', (f) => f.topic], ['Status', (f) => f.status], ['Anonymous', (f) => obj(f.author).anonymous ? 'Yes' : 'No'],
      ['Displayed name', (f) => obj(f.author).name], ['Actual account', feedbackAuthor],
      ['User ID', (f) => obj(f.author).id], ['Message', (f) => f.body],
      ['Replies', (f) => arr(f.replies).map((r) => `${r.createdAt || ''}: ${r.body || ''}`).join('\n')],
    ],
  });
}

export function loadAnnouncements() {
  return adminApi('/admin/announcements', undefined, hasItems);
}

function announcementStatus(a) {
  const now = Date.now();
  if (!a.enabled) return ['Disabled', ''];
  if (a.endsAt && Date.parse(a.endsAt) <= now) return ['Ended', ''];
  if (Date.parse(a.startsAt) > now) return ['Scheduled', 'info'];
  return ['Active', 'success'];
}

function localInputUTC(value) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.valueOf()) ? '' : d.toISOString().slice(0, 16);
}

function announcementPayload(a) {
  return {
    title: a.title, body: a.body, kind: a.kind, audience: a.audience,
    startsAt: a.startsAt, endsAt: a.endsAt || null, enabled: Boolean(a.enabled),
  };
}

export function renderAnnouncements(data) {
  const items = arr(data.items);
  return `<div class="admin-stack">
    ${heading('Banner announcements', 'Schedule information and maintenance messages for learners. All times are in UTC.',
      `<button type="button" class="button button-primary" data-announcement-new ${items.length >= 100 ? 'disabled' : ''}>＋ New banner announcement</button>`)}
    <div class="community-notice">This view manages existing and simple banner announcements. Use <a href="#/community/admin/announcements">Manage announcements</a> to create announcements with images, videos, polls, and other content.</div>
    ${items.length >= 100 ? '<div class="community-notice">You have reached the limit of 100 announcements. Delete an older announcement to add another.</div>' : ''}
    ${items.length ? `<div class="community-admin-list">${items.map((a) => {
      const [status, tone] = announcementStatus(a);
      return `<article class="admin-panel admin-announcement ${a.kind === 'maintenance' ? 'is-maintenance' : ''}">
        <div class="community-badges">${badge(labelOf(KINDS, a.kind), a.kind === 'maintenance' || a.kind === 'warning' ? 'warning' : 'info')}${badge(status, tone)}${badge(labelOf(AUDIENCES, a.audience))}</div>
        <h3>${esc(a.title)}</h3>
        <p class="community-text admin-message">${esc(a.body)}</p>
        <p class="small-muted">Starts ${esc(utc(a.startsAt))} · ${a.endsAt ? `Ends ${esc(utc(a.endsAt))}` : 'No end date'}</p>
        <div class="community-actions admin-item-actions">
          <button type="button" class="button button-secondary button-small" data-announcement-action="edit" data-id="${esc(a.id)}">Edit</button>
          <button type="button" class="button button-quiet button-small" data-announcement-action="toggle" data-id="${esc(a.id)}">${a.enabled ? 'Disable' : 'Enable'}</button>
          <button type="button" class="button button-quiet button-small community-danger" data-announcement-action="delete" data-id="${esc(a.id)}">Delete</button>
        </div>
      </article>`;
    }).join('')}</div>` : empty('No announcements yet', 'Create an announcement to share news or notify learners about planned maintenance.')}
  </div>`;
}

function editAnnouncement(a, reload) {
  const initialStart = a ? localInputUTC(a.startsAt) : '';
  const initialEnd = a ? localInputUTC(a.endsAt) : '';
  formDialog({
    title: a ? 'Edit announcement' : 'New announcement',
    wide: true,
    content: `
      <label class="field"><span>Title *</span><input name="title" maxlength="120" required value="${esc(a?.title || '')}"></label>
      <label class="field"><span>Message *</span><textarea name="body" rows="4" maxlength="1000" required>${esc(a?.body || '')}</textarea></label>
      <div class="community-form-grid">
        ${selectField('Type', 'kind', KINDS, a?.kind || 'info')}
        ${selectField('Audience', 'audience', AUDIENCES, a?.audience || 'all')}
        <label class="field"><span>Starts (UTC)</span><input type="datetime-local" name="startsAt" value="${esc(initialStart)}"><small>${a ? 'Clear to start now.' : 'Leave empty to start now.'}</small></label>
        <label class="field"><span>Ends (UTC)</span><input type="datetime-local" name="endsAt" value="${esc(initialEnd)}"><small>Leave empty to show until disabled.</small></label>
      </div>
      <label class="community-check"><input type="checkbox" name="enabled" ${!a || a.enabled ? 'checked' : ''}><span><strong>Enabled</strong><small>Enabled messages appear during their scheduled period.</small></span></label>`,
    submit: a ? 'Save announcement' : 'Create announcement',
    onSubmit: async (form) => {
      const title = String(form.get('title') || '').trim();
      const body = String(form.get('body') || '').trim();
      if (!title || !body) throw new Error('Enter a title and a message.');
      const convert = (name, initial, original) => {
        const value = String(form.get(name) || '');
        if (!value) return null;
        if (original && value === initial) return original;
        const d = new Date(`${value.length === 16 ? `${value}:00` : value}Z`);
        if (Number.isNaN(d.valueOf())) throw new Error('Enter a valid date and time.');
        return d.toISOString();
      };
      const startsAt = convert('startsAt', initialStart, a?.startsAt);
      const endsAt = convert('endsAt', initialEnd, a?.endsAt);
      if (endsAt && endsAt <= (startsAt || new Date().toISOString())) throw new Error('The end date must be after the start date.');
      const payload = {
        title, body, kind: form.get('kind'), audience: form.get('audience'),
        startsAt, endsAt, enabled: form.get('enabled') === 'on',
      };
      await adminApi(a ? `/admin/announcements/${enc(a.id)}` : '/admin/announcements', payload);
      showToast(a ? 'Announcement saved.' : 'Announcement created.');
      await reload();
    },
  });
}

export function bindAnnouncements(root, data, { reload }) {
  root.querySelector('[data-announcement-new]').onclick = () => editAnnouncement(null, reload);
  root.querySelectorAll('[data-announcement-action]').forEach((b) => {
    b.onclick = async () => {
      const a = arr(data.items).find((item) => String(item.id) === b.dataset.id);
      if (!a) return;
      const action = b.dataset.announcementAction;
      const path = `/admin/announcements/${enc(a.id)}`;
      if (action === 'edit') editAnnouncement(a, reload);
      else if (action === 'delete') {
        confirmDelete({
          title: 'Delete announcement',
          message: `Delete “${a.title}”? This cannot be undone.`,
          onConfirm: async () => {
            await adminApi(path, { action: 'delete' });
            showToast('Announcement deleted.');
            await reload();
          },
        });
      } else {
        b.disabled = true;
        try {
          await adminApi(path, { ...announcementPayload(a), enabled: !a.enabled });
          showToast(a.enabled ? 'Announcement disabled.' : 'Announcement enabled.');
          await reload();
        } catch (error) {
          toastError(error);
          b.disabled = false;
        }
      }
    };
  });
}

export function loadFiles(page) {
  return adminApi(`/admin/files?${query({ page, problems: filesState.problems ? '1' : '' })}`, undefined, hasItems);
}

const FILE_STATUS = {
  available: ['Available', 'success'],
  unavailable: ['Unavailable', 'danger'],
  unknown: ['Could not verify', 'warning'],
  unchecked: ['Not checked', ''],
};

export function renderFiles(data) {
  const items = arr(data.items);
  return `<div class="admin-stack">
    ${heading('Published files', 'Check whether published challenges and submissions can still be downloaded from Google Drive.',
      `<button type="button" class="button button-secondary" data-files-all>Check all files</button>
       <button type="button" class="button button-primary" data-files-page ${items.length ? '' : 'disabled'}>Check this page</button>`)}
    <div class="admin-filters">
      ${selectField('Show', 'file-filter', [['', 'All published and pending challenges'], ['1', 'Files with problems']], filesState.problems ? '1' : '', 'data-file-filter')}
    </div>
    <div class="admin-progress" data-files-progress role="status" hidden><span></span><button type="button" class="button button-quiet button-small" data-files-stop>Stop</button></div>
    ${items.length ? `<div class="community-admin-list">${items.map((f) => {
      const [label, tone] = FILE_STATUS[f.check] || FILE_STATUS.unchecked;
      return `<article class="community-admin-row"><div class="community-admin-info">
        <div class="community-badges">${badge(label, tone)}${badge(statusLabel(f.status))}</div>
        <h3><a href="${link(f.id)}">${esc(f.title)}</a></h3>
        <p class="small-muted">${f.checkedAt ? `Last checked ${esc(utc(f.checkedAt))}` : 'This file has not been checked yet.'}</p>
      </div><div class="community-actions"><button type="button" class="button button-secondary button-small" data-file-check="${esc(f.id)}">Check file</button></div></article>`;
    }).join('')}</div>` : empty(filesState.problems ? 'No file problems found' : 'No files to check',
      filesState.problems ? 'Files appear here when a check finds them unavailable or cannot verify them.' : 'Published challenges and submissions awaiting review will appear here.')}
    <p class="small-muted">“Could not verify” means Google Drive did not return a conclusive result. Check those files again later.</p>
  </div>`;
}

let fileJob = null;

export function bindFiles(root, data, env) {
  const progress = root.querySelector('[data-files-progress]');
  const filter = root.querySelector('[data-file-filter]');
  filter.onchange = () => {
    filesState.problems = filter.value === '1';
    env.firstPage();
  };

  const setBusy = (busy) => {
    root.querySelectorAll('[data-files-all], [data-files-page], [data-file-check], [data-file-filter]').forEach((el) => {
      el.disabled = busy || (el.hasAttribute('data-files-page') && !arr(data.items).length);
    });
    progress.hidden = !busy;
  };
  const report = (text) => { progress.querySelector('span').textContent = text; };

  if (fileJob) {
    // A previous check may still be finishing after navigation.
    setBusy(true);
    report('A file check is already running.');
    fileJob.attached = { setBusy, env };
  }
  progress.querySelector('[data-files-stop]').onclick = () => {
    if (fileJob) {
      fileJob.stopped = true;
      report('Stopping after the current batch…');
    }
  };

  const run = async (mode, ids = []) => {
    if (fileJob) {
      showToast('A file check is already running. Wait for it to finish.', 'info');
      return;
    }
    const job = { stopped: false };
    fileJob = job;
    setBusy(true);
    let checked = 0;
    let problems = 0;
    let limited = false;
    let failure = null;
    try {
      let files = arr(data.items).filter((f) => ids.includes(String(f.id)));
      if (mode === 'page') files = arr(data.items);
      if (mode === 'all') {
        report('Loading the list of files…');
        const collected = await collectPages('/admin/files', { problems: filesState.problems ? '1' : '' }, { maxPages: 10 });
        files = collected.items;
        limited = collected.truncated;
      }
      for (let i = 0; i < files.length; i += 5) {
        if (job.stopped || !env.active()) break;
        report(`Checking files ${fmt(i + 1)}–${fmt(Math.min(i + 5, files.length))} of ${fmt(files.length)}…`);
        const batch = files.slice(i, i + 5).map((f) => f.id);
        const result = await adminApi('/admin/files', { ids: batch }, hasItems);
        checked += arr(result.items).length;
        problems += arr(result.items).filter((f) => f.check !== 'available').length;
      }
    } catch (error) {
      failure = error;
    } finally {
      fileJob = null;
      setBusy(false);
    }
    if (failure) toastError(new Error(`${failure.message || 'File check failed.'} ${fmt(checked)} files were checked before the error.`));
    else if (job.stopped || !env.active()) showToast(`File check stopped. ${fmt(checked)} files checked.`, 'info');
    else showToast(`Checked ${fmt(checked)} ${checked === 1 ? 'file' : 'files'}. ${fmt(problems)} need attention.${limited ? ' The check was limited to the first 200 files.' : ''}`, problems || limited ? 'info' : 'success');
    if (env.active()) await env.reload();
    else if (job.attached?.env.active()) await job.attached.env.reload();
  };

  root.querySelector('[data-files-page]').onclick = () => run('page');
  root.querySelector('[data-files-all]').onclick = () => run('all');
  root.querySelectorAll('[data-file-check]').forEach((b) => {
    b.onclick = () => run('one', [b.dataset.fileCheck]);
  });
}
