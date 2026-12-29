import { openDialog, closeDialog, showToast } from '../dom.js';
import { esc, enc, options, formDialog } from './shared.js';
import { arr, adminApi } from './admin-utils.js';

const ACTIONS = {
  approve: 'Approve',
  reject: 'Reject',
  hide: 'Hide',
  restore: 'Restore',
  feature: 'Feature',
  unfeature: 'Remove featured',
};

function applies(listing, action) {
  if (action === 'approve' || action === 'reject') return listing.status === 'pending' || Boolean(listing.pendingUpdate);
  if (action === 'hide') return ['published', 'pending'].includes(listing.status);
  if (action === 'restore') return ['hidden', 'rejected'].includes(listing.status);
  if (action === 'feature') return listing.status === 'published' && !listing.featured;
  if (action === 'unfeature') return listing.status === 'published' && Boolean(listing.featured);
  return false;
}

export function selectionBox(id, label) {
  return `<label class="admin-select-item"><input type="checkbox" data-bulk-select="${esc(id)}" aria-label="${esc(`Select ${label}`)}"><span>Select</span></label>`;
}

export function bulkToolbar(kind) {
  const reports = kind === 'reports';
  return `<div class="admin-bulk" data-bulk>
    <label class="community-check"><input type="checkbox" data-bulk-all><span>Select all on this page</span></label>
    <span class="small-muted" data-bulk-count aria-live="polite">0 selected</span>
    <div class="admin-bulk-controls">
      <label class="field"><span class="community-sr">Bulk action</span><select data-bulk-action aria-label="Bulk action">${options([
        ['', 'Choose an action'],
        ...(reports ? [['dismiss', 'Dismiss reports'], ['remove', 'Remove reported content']] : Object.entries(ACTIONS)),
      ])}</select></label>
      <button type="button" class="button button-secondary" data-bulk-apply disabled>Apply to selected</button>
    </div>
  </div>`;
}

function showFailures(successes, failures) {
  const body = openDialog({
    title: 'Some items could not be updated',
    body: `<div class="admin-dialog"><p class="dialog-copy">${successes} ${successes === 1 ? 'item was' : 'items were'} updated. ${failures.length} could not be updated.</p>
      <ul class="admin-failures">${failures.map((f) => `<li><strong>${esc(f.title)}</strong><p>${esc(f.message)}</p></li>`).join('')}</ul>
      <div class="dialog-actions"><button type="button" class="button button-primary" data-done>Close</button></div></div>`,
  });
  body.querySelector('[data-done]').onclick = closeDialog;
}

export function bindBulk(root, kind, items, { user, reload, canModerate }) {
  const toolbar = root.querySelector('[data-bulk]');
  if (!toolbar) return;
  const boxes = [...root.querySelectorAll('[data-bulk-select]')];
  const all = toolbar.querySelector('[data-bulk-all]');
  const actionSelect = toolbar.querySelector('[data-bulk-action]');
  const apply = toolbar.querySelector('[data-bulk-apply]');
  const count = toolbar.querySelector('[data-bulk-count]');
  const selected = () => {
    const ids = new Set(boxes.filter((b) => b.checked).map((b) => b.dataset.bulkSelect));
    return arr(items).filter((item) => ids.has(String(item.id)));
  };
  const sync = () => {
    const n = selected().length;
    count.textContent = `${n} selected`;
    all.checked = boxes.length > 0 && n === boxes.length;
    all.indeterminate = n > 0 && n < boxes.length;
    apply.disabled = !n || !actionSelect.value;
    boxes.forEach((b) => b.closest('.community-admin-row')?.classList.toggle('admin-is-selected', b.checked));
  };
  all.onchange = () => { boxes.forEach((b) => { b.checked = all.checked; }); sync(); };
  boxes.forEach((b) => { b.onchange = sync; });
  actionSelect.onchange = sync;

  apply.onclick = () => {
    const chosen = selected();
    const action = actionSelect.value;
    if (!chosen.length || !action) return;
    const reports = kind === 'reports';

    if (!reports) {
      if (chosen.length > 20) {
        showToast('Select up to 20 challenges at a time.', 'error');
        return;
      }
      const forbidden = chosen.filter((l) => !canModerate(user, l));
      if (forbidden.length) {
        showToast('You do not have permission to moderate all selected challenges.', 'error');
        return;
      }
      const invalid = chosen.filter((l) => !applies(l, action));
      if (invalid.length) {
        showToast(`“${ACTIONS[action]}” does not apply to: ${invalid.map((l) => l.title).join(', ')}. Change the selection and try again.`, 'error');
        return;
      }
    }

    const required = reports ? action === 'remove' : ['hide', 'reject'].includes(action);
    const title = reports
      ? (action === 'remove' ? 'Remove reported content' : 'Dismiss reports')
      : `${ACTIONS[action]} ${chosen.length === 1 ? 'challenge' : 'challenges'}`;
    const noun = reports ? (chosen.length === 1 ? 'report' : 'reports') : (chosen.length === 1 ? 'challenge' : 'challenges');

    formDialog({
      title,
      content: `<p class="dialog-copy">Apply this action to ${chosen.length} selected ${noun}?</p>
        <ul class="admin-confirm-list">${chosen.map((item) => `<li>${esc(reports ? item.target?.title || 'Deleted challenge' : item.title)}</li>`).join('')}</ul>
        ${reports && action === 'remove' ? '<p class="small-muted">Reported challenges will be hidden and reported comments will be deleted. Other reports about the same content will also be resolved.</p>' : ''}
        ${!reports && action === 'hide' ? '<p class="small-muted">The challenges will be removed from Community. Learners keep copies they already added, and the files remain in the creators’ Google Drive.</p>' : ''}
        <label class="field"><span>${reports ? 'Reason' : required ? 'Reason for the creators' : action === 'unfeature' ? 'Note' : 'Note for the creators'}${required ? ' *' : ' (optional)'}</span><textarea name="reason" rows="3" maxlength="1000" ${required ? 'required' : ''}></textarea></label>`,
      submit: title,
      danger: required,
      onSubmit: async (form) => {
        const reason = String(form.get('reason') || '').trim();
        if (required && !reason) throw new Error('Enter a reason for this action.');
        let successes = 0;
        const failures = [];

        if (!reports && action !== 'reject') {
          await adminApi('/admin/bulk', { ids: chosen.map((l) => l.id), action, reason });
          successes = chosen.length;
        } else {
          const handled = new Map();
          for (const item of chosen) {
            const key = reports ? JSON.stringify([item.targetType, item.targetId]) : item.id;
            if (reports && handled.has(key)) {
              const previous = handled.get(key);
              if (previous) failures.push({ title: item.target?.title || 'Report', message: previous });
              else successes++;
              continue;
            }
            try {
              if (reports) await adminApi(`/admin/reports/${enc(item.id)}`, { action, reason });
              else await adminApi(`/admin/listings/${enc(item.id)}`, { action: 'reject', reason });
              successes++;
              if (reports) handled.set(key, '');
            } catch (error) {
              const message = error.message || 'The request failed.';
              failures.push({ title: reports ? item.target?.title || 'Report' : item.title, message });
              if (reports) handled.set(key, message);
            }
          }
          if (!successes && failures.length) {
            throw new Error(failures.map((f) => `${f.title}: ${f.message}`).join(' '));
          }
        }
        showToast(`${successes} ${reports ? (successes === 1 ? 'report' : 'reports') : (successes === 1 ? 'challenge' : 'challenges')} updated.`, failures.length ? 'info' : 'success');
        await reload();
        if (failures.length) {
          // formDialog closes its own dialog after onSubmit resolves.
          setTimeout(() => showFailures(successes, failures), 0);
        }
      },
    });
  };
  sync();
}
