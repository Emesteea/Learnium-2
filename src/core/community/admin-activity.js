import { openDialog, closeDialog, showToast } from '../dom.js';
import { esc, enc, link, options, formDialog, statusLabel } from './shared.js';
import { arr, obj, num, utc, validDay, query, adminApi, adminError, hasItems, heading, empty, badge, field, selectField, exportButton, bindListExport } from './admin-utils.js';
import { selectionBox } from './admin-bulk.js';

const CATEGORIES = [
  ['', 'All activity'], ['comments', 'Comments'], ['reactions', 'Likes and reactions'], ['publications', 'Publications'],
  ['additions', 'Challenges added'], ['reports', 'Reports sent'], ['polls', 'Poll votes'], ['reads', 'Announcements read'],
];
const SOURCES = [['', 'All sources'], ['community', 'Community challenges'], ['official', 'Official challenges'], ['announcements', 'Announcements']];
const SOURCE_LABELS = { community: 'Community challenge', official: 'Official challenge', announcements: 'Announcement', feedback: 'Feedback' };
const STATUS = { visible: ['Visible', 'success'], hidden: ['Hidden', 'warning'], removed: ['Removed', 'danger'] };
const KINDS = { comment: 'Comment', reply: 'Reply', question: 'Question' };
const FLAGS = { repeated: 'Repeated text', frequent: 'Frequent posting' };
const REACTIONS = { like: 'liked', celebrate: 'celebrated', helpful: 'gave a Helpful reaction to' };

const emptyActivity = () => ({ category: '', source: '', q: '', user: '', userId: '', from: '', to: '' });
const emptyComments = () => ({ source: '', kind: '', status: '', q: '', user: '', userId: '', from: '', to: '' });
let activity = emptyActivity();
let comments = emptyComments();

export function resetActivityFilters() {
  activity = emptyActivity();
  comments = emptyComments();
}

export const loadActivity = (page) => adminApi(`/admin/activity?${query({ ...activity, page })}`, undefined, hasItems);
export const loadComments = (page) => adminApi(`/admin/comments?${query({ ...comments, page })}`, undefined, hasItems);

function targetLink(area, target, { comment = false } = {}) {
  if (!target?.id || target.status === 'deleted') return '';
  if (area === 'announcements') return `#/community/admin/announcements/view/${enc(target.id)}`;
  if (area === 'community') return `${link(target.id)}${comment ? '/comments' : ''}`;
  return '';
}

function targetHtml(area, target, extra) {
  const href = targetLink(area, target, extra);
  const title = esc(target?.title || 'Unavailable content');
  return href ? `<a href="${href}">${title}</a>` : title;
}

function actorHtml(person, anonymous) {
  const p = obj(person);
  const name = p.id
    ? `<button type="button" class="admin-link-button" data-activity-user="${esc(p.id)}" title="Show only this user's activity">${esc(p.name || 'Unnamed user')}</button>`
    : `<span>${esc(p.name || 'Anonymous learner')}</span>`;
  return `${name}${anonymous ? ` <span class="small-muted">(anonymous${p.shownAs ? ` as ${esc(p.shownAs)}` : ''})</span>` : p.shownAs ? ` <span class="small-muted">(as ${esc(p.shownAs)})</span>` : ''}`;
}

function canActOnUser(user, person) {
  const p = obj(person);
  if (!p.id || p.id === user.id || p.role === 'owner') return false;
  return user.role === 'owner' || p.role === 'user';
}

const button = (action, key, label, tone = 'button-secondary') =>
  `<button type="button" class="button ${tone} button-small" data-activity-action="${action}" data-key="${esc(key)}">${esc(label)}</button>`;

function commentBadges(c) {
  const [label, tone] = STATUS[c.status] || [c.status, ''];
  return `${badge(SOURCE_LABELS[c.source] || c.source)}${badge(KINDS[c.kind] || 'Comment', 'info')}${badge(label, tone)}
    ${num(c.openReports) ? badge(`${c.openReports} open ${c.openReports === 1 ? 'report' : 'reports'}`, 'danger') : ''}
    ${arr(c.flags).map((flag) => badge(FLAGS[flag] || flag, 'warning')).join('')}
    ${obj(c.author).suspended ? badge('Author suspended', 'danger') : ''}`;
}

function commentActions(c, key, user) {
  return [
    c.status === 'visible' ? button('hide', key, 'Hide') : '',
    c.status === 'hidden' ? button('restore', key, 'Restore') : '',
    c.status !== 'removed' ? button('remove', key, 'Remove', 'button-quiet community-danger') : '',
    button('history', key, 'History', 'button-quiet'),
    canActOnUser(user, c.author) ? button('user', key, 'Moderate user', 'button-quiet') : '',
  ].join('');
}

function commentBody(c) {
  return `${c.body ? `<blockquote class="community-text">${esc(c.body)}</blockquote>` : '<p class="small-muted">The text of this comment was removed.</p>'}
    ${c.answer ? `<p class="small-muted community-text"><strong>Team answer:</strong> ${esc(c.answer)}</p>` : ''}`;
}

function filterForm(values, extra) {
  return `<form class="admin-filters" data-activity-filters>
    ${field('Search', 'q', values.q, { type: 'search', placeholder: 'Content, title, or name' })}
    ${field('User', 'user', values.user, { type: 'search', max: 100, placeholder: 'Name or user ID' })}
    ${extra}
    ${field('From (UTC)', 'from', values.from, { type: 'date' })}
    ${field('To (UTC)', 'to', values.to, { type: 'date' })}
    <button type="submit" class="button button-secondary">Apply</button>
    <button type="button" class="button button-quiet" data-activity-reset>Clear</button>
    <div class="form-error admin-filter-error" data-activity-error role="alert"></div>
  </form>
  ${values.userId ? `<p class="admin-result-count small-muted">Showing activity for one user. <button type="button" class="text-button" data-activity-clear-user>Show all users</button></p>` : ''}`;
}

function describe(item) {
  switch (item.category) {
    case 'comments': return item.kind === 'question' ? 'asked a question on' : item.kind === 'reply' ? 'replied on' : 'commented on';
    case 'reactions': return REACTIONS[item.kind] || 'reacted to';
    case 'publications': return 'published';
    case 'additions': return 'added';
    case 'reports': return item.kind === 'comment' ? 'reported a comment on' : 'reported';
    case 'polls': return 'voted in a poll on';
    case 'reads': return 'read';
    case 'feedback': return 'sent feedback:';
    default: return 'interacted with';
  }
}

export function renderActivity(data, { user, moderationActions }) {
  const owner = user.role === 'owner';
  const categories = owner ? [...CATEGORIES, ['feedback', 'Feedback']] : CATEGORIES;
  const items = arr(data.items);
  return `${heading('User activity', 'See and moderate what learners are doing across Community and Announcements. Dates are in UTC.', exportButton())}
    <div class="admin-categories" role="group" aria-label="Activity type">${categories.map(([id, label]) =>
      `<button type="button" class="admin-category ${activity.category === id ? 'is-active' : ''}" aria-pressed="${activity.category === id}" data-activity-category="${id}">${esc(label)}</button>`).join('')}</div>
    ${filterForm(activity, selectField('Source', 'source', owner ? [...SOURCES, ['feedback', 'Feedback']] : SOURCES, activity.source))}
    ${activity.category ? '' : '<p class="small-muted admin-result-count">Announcement reads are listed only under Announcements read.</p>'}
    ${items.length ? `<div class="community-admin-list">${items.map((item) => {
      const target = obj(item.target);
      const c = item.comment;
      const label = categories.find(([id]) => id === item.category)?.[1] || item.category;
      let actions = '';
      if (c) actions = commentActions(c, item.id, user);
      else {
        if (item.category === 'reactions' || item.category === 'polls') actions += button('remove-activity', item.id, item.category === 'polls' ? 'Remove vote' : 'Remove reaction');
        if (item.category === 'publications' && item.listing) {
          actions += moderationActions(user, item.listing);
          if (owner) actions += button('delete-listing', item.id, 'Delete', 'button-quiet community-danger');
        }
        if (item.category === 'reports' && target.status === 'open') {
          actions += button('dismiss-report', item.id, 'Dismiss') + button('remove-report', item.id, item.kind === 'comment' ? 'Delete comment' : 'Hide challenge', 'button-danger');
        }
        if (item.category === 'feedback') actions += button('feedback', item.id, 'Open Feedback');
        if (canActOnUser(user, item.actor)) actions += button('user', item.id, 'Moderate user', 'button-quiet');
      }
      const badges = c ? commentBadges(c) : `${badge(SOURCE_LABELS[item.source] || item.source)}${badge(label, 'info')}
        ${item.category === 'publications' ? badge(statusLabel(target.status)) : ''}
        ${['reports', 'feedback'].includes(item.category) ? badge(target.status === 'open' ? 'Open' : String(target.status || '').replace(/^./, (m) => m.toUpperCase()), target.status === 'open' ? 'warning' : '') : ''}
        ${obj(item.actor).suspended ? badge('User suspended', 'danger') : ''}`;
      return `<article class="community-admin-row admin-activity-row" data-activity="${esc(item.id)}">
        <div class="community-admin-info">
          <div class="community-badges">${badges}</div>
          <h3 class="admin-activity-title">${actorHtml(item.actor, item.anonymous)} <span class="admin-activity-verb">${esc(describe(item))}</span> ${targetHtml(item.area, target, { comment: Boolean(c) })}</h3>
          ${c ? commentBody(c) : item.body ? `<p class="community-text admin-activity-body">${esc(item.body.length > 280 ? `${item.body.slice(0, 277)}…` : item.body)}</p>` : ''}
          <p class="small-muted">${esc(utc(item.createdAt))}</p>
        </div>
        ${actions ? `<div class="community-actions">${actions}</div>` : ''}
      </article>`;
    }).join('')}</div>` : empty('No activity found', 'Try changing or clearing the filters.')}`;
}

export function renderComments(data, { user }) {
  const items = arr(data.items);
  const selectable = items.some((c) => c.status !== 'removed');
  return `${heading('Comments', 'Review and moderate comments and questions from every part of Learnium. Dates are in UTC.', exportButton())}
    <div class="admin-categories" role="group" aria-label="Comment source">${SOURCES.map(([id, label]) =>
      `<button type="button" class="admin-category ${comments.source === id ? 'is-active' : ''}" aria-pressed="${comments.source === id}" data-comment-source="${id}">${esc(label)}</button>`).join('')}</div>
    ${filterForm(comments, `${selectField('Status', 'status', [['', 'All statuses'], ['visible', 'Visible'], ['hidden', 'Hidden'], ['removed', 'Removed'], ['reported', 'Reported'], ['spam', 'Possible spam']], comments.status)}
      ${selectField('Type', 'kind', [['', 'All types'], ['comment', 'Comments'], ['reply', 'Replies'], ['question', 'Questions']], comments.kind)}`)}
    ${selectable ? `<div class="admin-bulk" data-comment-bulk>
      <label class="community-check"><input type="checkbox" data-comment-bulk-all><span>Select all on this page</span></label>
      <span class="small-muted" data-comment-bulk-count aria-live="polite">0 selected</span>
      <div class="admin-bulk-controls">
        <label class="field"><span class="community-sr">Bulk action</span><select data-comment-bulk-action aria-label="Bulk comment action">${options([['', 'Choose an action'], ['hide', 'Hide'], ['restore', 'Restore'], ['remove', 'Remove']])}</select></label>
        <button type="button" class="button button-secondary" data-comment-bulk-apply disabled>Apply to selected</button>
      </div></div>` : ''}
    ${items.length ? `<div class="community-admin-list">${items.map((c) => `<article class="community-admin-row admin-activity-row" data-admin-comment="${esc(c.key)}">
      <div class="community-admin-info">
        ${c.status !== 'removed' ? selectionBox(c.key, `comment by ${obj(c.author).name || 'user'}`) : ''}
        <div class="community-badges">${commentBadges(c)}</div>
        <h3 class="admin-activity-title">${actorHtml(c.author, c.anonymous)} <span class="admin-activity-verb">on</span> ${targetHtml(c.commentSource, c.target, { comment: true })}</h3>
        ${commentBody(c)}
        <p class="small-muted">${esc(utc(c.createdAt))}${c.status !== 'removed' && c.updatedAt && c.updatedAt !== c.createdAt ? ' · edited' : ''}</p>
      </div>
      <div class="community-actions">${commentActions(c, c.key, user)}</div>
    </article>`).join('')}</div>` : empty('No comments found', 'Try changing or clearing the filters.')}`;
}

const COMMENT_ACTIONS = {
  hide: ['Hide', 'Hidden comments are no longer shown to learners and can be restored later.'],
  restore: ['Restore', 'Restored comments are shown to learners again.'],
  remove: ['Remove', 'Removed comments are permanently deleted and cannot be restored.'],
};

function moderateComments(list, action, done) {
  const [label, note] = COMMENT_ACTIONS[action];
  const noun = list.length === 1 ? 'comment' : `${list.length} comments`;
  formDialog({
    title: `${label} ${noun}`,
    content: `<p class="dialog-copy">${esc(note)}</p>
      ${list.length === 1 && list[0].body ? `<blockquote class="community-text">${esc(list[0].body)}</blockquote>` : ''}
      <label class="field"><span>Reason (optional)</span><textarea name="reason" rows="3" maxlength="1000"></textarea></label>`,
    submit: `${label} ${noun}`,
    danger: action !== 'restore',
    onSubmit: async (form) => {
      const result = await adminApi('/admin/comments', {
        action, reason: String(form.get('reason') || '').trim(),
        items: list.map((c) => ({ source: c.commentSource, id: c.id })),
      });
      showToast(`${result.count} ${result.count === 1 ? 'comment' : 'comments'} updated.`);
      await done();
    },
  });
}

function moderateUser(person, done) {
  const choices = [
    ...(person.suspended ? [['unsuspend', 'Restore access']] : [['suspend', 'Suspend user']]),
    ['hide', 'Hide all comments from this user'],
    ['remove', 'Remove all comments from this user'],
  ];
  formDialog({
    title: `Moderate ${person.name || 'user'}`,
    content: `<label class="field"><span>Action</span><select name="action">${options(choices, choices[0][0])}</select></label>
      <p class="small-muted">Suspending a user hides their publications and comments until access is restored. Comment actions apply across Community and Announcements.</p>
      <label class="field"><span>Reason</span><textarea name="reason" rows="3" maxlength="1000"></textarea></label>`,
    submit: 'Apply',
    danger: true,
    onSubmit: async (form) => {
      const action = form.get('action');
      const reason = String(form.get('reason') || '').trim();
      if (action !== 'unsuspend' && !reason) throw new Error('Enter a reason for this action.');
      if (action === 'suspend' || action === 'unsuspend') {
        await adminApi(`/admin/users/${enc(person.id)}`, { action, reason });
        showToast('User updated.');
      } else {
        const result = await adminApi('/admin/comments/user', { userId: person.id, action, reason });
        showToast(`${result.count} ${result.count === 1 ? 'comment' : 'comments'} updated.`);
      }
      await done();
    },
  });
}

async function showHistory(c) {
  const body = openDialog({ title: 'Comment history', wide: true, body: '<div class="admin-dialog"><div class="loading-state" role="status">Loading…</div></div>' });
  const root = body.querySelector('.admin-dialog');
  try {
    const data = await adminApi(`/admin/comments/${enc(c.commentSource)}/${enc(c.id)}`, undefined, (d) => Boolean(d?.comment));
    if (!body.isConnected) return;
    const comment = data.comment;
    const reports = arr(data.reports);
    const history = arr(data.history);
    root.innerHTML = `<div class="community-badges">${commentBadges(comment)}</div>
      <p><strong>${esc(obj(comment.author).name)}</strong> on ${targetHtml(comment.commentSource, comment.target, { comment: true })}</p>
      ${commentBody(comment)}
      <section class="admin-detail-section"><h3>Moderation history</h3>
        ${history.length ? `<ul class="admin-detail-list">${history.map((h) => `<li><div><strong>${esc(String(h.action).replaceAll('-', ' '))}</strong>
          <p class="small-muted">${esc(h.actor)} · ${esc(utc(h.createdAt))}</p>${h.reason ? `<p class="community-text">${esc(h.reason)}</p>` : ''}</div></li>`).join('')}</ul>` : '<p class="small-muted">No moderation actions recorded for this comment.</p>'}
      </section>
      <section class="admin-detail-section"><h3>Reports</h3>
        ${reports.length ? `<ul class="admin-detail-list">${reports.map((r) => `<li><div><strong>${esc(r.reason)}</strong>
          <p class="small-muted">${esc(r.reporter)} · ${esc(utc(r.createdAt))}</p>${r.details ? `<p class="community-text">${esc(r.details)}</p>` : ''}</div>${badge(r.status === 'open' ? 'Open' : 'Resolved', r.status === 'open' ? 'warning' : '')}</li>`).join('')}</ul>` : '<p class="small-muted">No reports for this comment.</p>'}
      </section>`;
    root.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => closeDialog()));
  } catch (error) {
    if (body.isConnected) root.innerHTML = `<p class="form-error" role="alert">${esc(adminError(error).message)}</p>`;
  }
}

function bindFilters(root, current, update, reset, firstPage) {
  const form = root.querySelector('[data-activity-filters]');
  form.onsubmit = (event) => {
    event.preventDefault();
    const next = { ...current };
    for (const key of Object.keys(next)) if (form.elements[key]) next[key] = form.elements[key].value.trim();
    if ((next.from && !validDay(next.from)) || (next.to && !validDay(next.to)) || (next.from && next.to && next.from > next.to)) {
      form.querySelector('[data-activity-error]').textContent = 'Choose a valid date range. The end date must be on or after the start date.';
      return;
    }
    if (next.user) next.userId = '';
    update(next);
    firstPage();
  };
  form.querySelectorAll('select').forEach((select) => select.addEventListener('change', () => form.requestSubmit()));
  root.querySelector('[data-activity-reset]').onclick = () => { reset(); firstPage(); };
  root.querySelector('[data-activity-clear-user]')?.addEventListener('click', () => { update({ ...current, userId: '' }); firstPage(); });
  root.querySelectorAll('[data-activity-user]').forEach((b) => {
    b.onclick = () => { update({ ...current, user: '', userId: b.dataset.activityUser }); firstPage(); };
  });
}

function bindActions(root, find, env) {
  const { reload, open, deleteListing } = env;
  root.querySelectorAll('[data-activity-action]').forEach((b) => {
    b.onclick = () => {
      const item = find(b.dataset.key);
      if (!item) return;
      const action = b.dataset.activityAction;
      const c = item.comment || (item.commentSource ? item : null);
      if (COMMENT_ACTIONS[action] && c) moderateComments([c], action, reload);
      else if (action === 'history' && c) showHistory(c);
      else if (action === 'user') moderateUser(obj(item.actor || item.author), reload);
      else if (action === 'delete-listing') deleteListing(item.listing, reload);
      else if (action === 'feedback') open('feedback');
      else if (action === 'remove-activity') {
        formDialog({
          title: item.category === 'polls' ? 'Remove poll vote' : 'Remove reaction',
          content: `<p class="dialog-copy">Remove this activity by <strong>${esc(obj(item.actor).name)}</strong> on <strong>${esc(obj(item.target).title)}</strong>?</p>
            <label class="field"><span>Reason (optional)</span><textarea name="reason" rows="3" maxlength="1000"></textarea></label>`,
          submit: 'Remove', danger: true,
          onSubmit: async (form) => {
            await adminApi('/admin/activity/remove', {
              category: item.category, area: item.area, targetId: item.target.id, userId: item.actor.id,
              blockId: item.blockId, reason: String(form.get('reason') || '').trim(),
            });
            showToast('Activity removed.');
            await reload();
          },
        });
      } else if (action === 'dismiss-report' || action === 'remove-report') {
        const remove = action === 'remove-report';
        formDialog({
          title: remove ? (item.kind === 'comment' ? 'Delete reported comment' : 'Hide reported challenge') : 'Dismiss report',
          content: `<p class="dialog-copy">${esc(obj(item.target).title)}</p>
            ${item.area === 'community' ? `<label class="field"><span>Reason${remove ? ' *' : ' (optional)'}</span><textarea name="reason" rows="3" maxlength="1000" ${remove ? 'required' : ''}></textarea></label>` : ''}`,
          submit: remove ? 'Remove content' : 'Dismiss report', danger: remove,
          onSubmit: async (form) => {
            const path = item.area === 'community' ? `/admin/reports/${enc(item.recordId)}` : `/announcement-feed/moderation/${enc(item.recordId)}`;
            await adminApi(path, { action: remove ? 'remove' : 'dismiss', reason: String(form.get('reason') || '').trim() });
            showToast('Report resolved.');
            await reload();
          },
        });
      }
    };
  });
}

export function bindActivity(root, data, env) {
  const items = arr(data.items);
  bindFilters(root, activity, (next) => { activity = next; }, () => { activity = emptyActivity(); }, env.firstPage);
  root.querySelectorAll('[data-activity-category]').forEach((b) => {
    b.onclick = () => { activity = { ...activity, category: b.dataset.activityCategory }; env.firstPage(); };
  });
  bindActions(root, (key) => items.find((item) => item.id === key), env);
  env.bindModeration(root, items.map((item) => item.listing).filter(Boolean), env.reload);
  bindListExport(root, {
    name: 'user-activity', path: '/admin/activity', params: { ...activity },
    columns: [
      ['Date (UTC)', (i) => i.createdAt], ['Type', (i) => i.category], ['Action', (i) => i.kind],
      ['User', (i) => obj(i.actor).name], ['User ID', (i) => obj(i.actor).id],
      ['Source', (i) => SOURCE_LABELS[i.source] || i.source], ['Content', (i) => obj(i.target).title],
      ['Content ID', (i) => obj(i.target).id], ['Text', (i) => i.body], ['Status', (i) => i.comment?.status || obj(i.target).status],
    ],
  });
}

export function bindComments(root, data, env) {
  const items = arr(data.items);
  bindFilters(root, comments, (next) => { comments = next; }, () => { comments = emptyComments(); }, env.firstPage);
  root.querySelectorAll('[data-comment-source]').forEach((b) => {
    b.onclick = () => { comments = { ...comments, source: b.dataset.commentSource }; env.firstPage(); };
  });
  bindActions(root, (key) => items.find((c) => c.key === key), env);
  const toolbar = root.querySelector('[data-comment-bulk]');
  if (toolbar) {
    const boxes = [...root.querySelectorAll('[data-bulk-select]')];
    const all = toolbar.querySelector('[data-comment-bulk-all]');
    const action = toolbar.querySelector('[data-comment-bulk-action]');
    const apply = toolbar.querySelector('[data-comment-bulk-apply]');
    const count = toolbar.querySelector('[data-comment-bulk-count]');
    const selected = () => items.filter((c) => boxes.some((b) => b.checked && b.dataset.bulkSelect === c.key));
    const sync = () => {
      const n = selected().length;
      count.textContent = `${n} selected`;
      all.checked = n > 0 && n === boxes.length;
      all.indeterminate = n > 0 && n < boxes.length;
      apply.disabled = !n || !action.value;
      boxes.forEach((b) => b.closest('.community-admin-row')?.classList.toggle('admin-is-selected', b.checked));
    };
    all.onchange = () => { boxes.forEach((b) => { b.checked = all.checked; }); sync(); };
    boxes.forEach((b) => { b.onchange = sync; });
    action.onchange = sync;
    apply.onclick = () => {
      const chosen = selected();
      const value = action.value;
      const invalid = chosen.filter((c) => (value === 'hide' && c.status !== 'visible') || (value === 'restore' && c.status !== 'hidden'));
      if (invalid.length) {
        showToast(`${COMMENT_ACTIONS[value][0]} does not apply to ${invalid.length} selected ${invalid.length === 1 ? 'comment' : 'comments'}. Change the selection and try again.`, 'error');
        return;
      }
      moderateComments(chosen, value, env.reload);
    };
    sync();
  }
  bindListExport(root, {
    name: 'comments', path: '/admin/comments', params: { ...comments },
    columns: [
      ['Comment ID', (c) => c.id], ['Date (UTC)', (c) => c.createdAt], ['Author', (c) => obj(c.author).name],
      ['User ID', (c) => obj(c.author).id], ['Anonymous', (c) => c.anonymous ? 'Yes' : 'No'],
      ['Source', (c) => SOURCE_LABELS[c.source] || c.source], ['Content', (c) => obj(c.target).title],
      ['Type', (c) => KINDS[c.kind] || c.kind], ['Status', (c) => c.status], ['Open reports', (c) => num(c.openReports)],
      ['Flags', (c) => arr(c.flags).map((f) => FLAGS[f] || f).join(', ')], ['Text', (c) => c.body],
    ],
  });
}
