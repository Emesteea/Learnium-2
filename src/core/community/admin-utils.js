import { api } from './api.js';
import { openDialog, showToast } from '../dom.js';
import { esc, options, formDialog, toastError } from './shared.js';

export const arr = (value) => (Array.isArray(value) ? value.filter((item) => item != null) : []);
export const obj = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
export const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
export const fmt = (value) => num(value).toLocaleString();
export const utcToday = () => new Date().toISOString().slice(0, 10);

export function offsetDay(day, offset) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

export function validDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}

export function utc(value, fallback = '—') {
  if (!value) return fallback;
  const d = new Date(value);
  if (Number.isNaN(d.valueOf())) return fallback;
  return `${new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(d)} UTC`;
}

export function query(params = {}) {
  const result = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') result.set(key, String(value));
  }
  return result.toString();
}

export function outdatedError() {
  return Object.assign(
    new Error('This administration feature requires an updated Community service. Deploy the latest Cloudflare Worker and try again. Other administration sections remain available.'),
    { code: 'service_outdated' },
  );
}

export function isOutdated(error) {
  return error?.code === 'service_outdated' || error?.code === 'not_configured' ||
    error?.status === 405 ||
    (error?.status === 404 && (!error.message || /unknown|not found/i.test(error.message)));
}

export function adminError(error) {
  if (isOutdated(error)) return outdatedError();
  if (error instanceof SyntaxError) return outdatedError();
  return error instanceof Error ? error : new Error(error?.message || 'Something went wrong. Please try again.');
}

export async function adminApi(path, body, validate) {
  try {
    const data = body === undefined ? await api(path) : await api(path, { method: 'POST', body });
    if (validate && !validate(data)) throw outdatedError();
    return data;
  } catch (error) {
    throw adminError(error);
  }
}

export const hasItems = (data) => Boolean(data && Array.isArray(data.items));

export function heading(title, description = '', actions = '') {
  return `<div class="admin-heading"><div><h2>${esc(title)}</h2>${description ? `<p class="small-muted">${esc(description)}</p>` : ''}</div>${actions ? `<div class="community-actions">${actions}</div>` : ''}</div>`;
}

export function empty(title, description = '') {
  return `<div class="empty-state compact-empty"><h3>${esc(title)}</h3>${description ? `<p>${esc(description)}</p>` : ''}</div>`;
}

export function badge(label, tone = '') {
  return `<span class="community-badge ${tone ? `admin-tone-${esc(tone)}` : ''}">${esc(label)}</span>`;
}

export function field(label, name, value = '', { type = 'text', max = 200, placeholder = '', required = false, extra = '' } = {}) {
  return `<label class="field"><span>${esc(label)}</span><input name="${esc(name)}" type="${esc(type)}" value="${esc(value)}" ${['text', 'search'].includes(type) ? `maxlength="${Number(max)}"` : ''} ${placeholder ? `placeholder="${esc(placeholder)}"` : ''} ${required ? 'required' : ''} ${extra}></label>`;
}

export function selectField(label, name, values, selected = '', extra = '') {
  return `<label class="field"><span>${esc(label)}</span><select name="${esc(name)}" ${extra}>${options(values, selected)}</select></label>`;
}

export function cards(items) {
  return `<div class="admin-metrics">${items.map(([label, value, note = '']) => `<div class="admin-metric"><span>${esc(label)}</span><strong>${esc(value === null || value === undefined ? '—' : typeof value === 'number' ? fmt(value) : value)}</strong>${note ? `<small>${esc(note)}</small>` : ''}</div>`).join('')}</div>`;
}

export function table(headers, rows, caption = '') {
  if (!rows.length) return '<p class="admin-no-data">No data for this period.</p>';
  return `<div class="admin-table-wrap" tabindex="0" role="region" aria-label="${esc(caption || 'Data table')}"><table class="admin-table">${caption ? `<caption class="community-sr">${esc(caption)}</caption>` : ''}<thead><tr>${headers.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell, i) => `<td data-label="${esc(headers[i] || '')}">${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

export function confirmDelete({ title, message, submit = 'Delete', onConfirm }) {
  formDialog({
    title,
    content: `<p class="dialog-copy">${esc(message)}</p>`,
    submit,
    danger: true,
    onSubmit: onConfirm,
  });
}

export function loadingDialog(title) {
  return openDialog({ title, wide: true, body: '<div class="admin-dialog"><div class="loading-state" role="status">Loading…</div></div>' });
}

export function csvCell(value) {
  if (value === null || value === undefined) return '""';
  let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  // Spreadsheet programs may interpret these cells as formulas, even after leading whitespace.
  if (/^[\s\u0000-\u001f\u007f-\u009f\ufeff]*[=+\-@＝＋－＠]/u.test(text) || /^[\t\r\n]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

export function toCSV(rows) {
  return '\ufeff' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function downloadCSV(name, rows) {
  const blob = new Blob([toCSV(rows)], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `learnium-${name}-${utcToday()}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const EXPORT_PAGE_LIMIT = 50;

export async function collectPages(path, params = {}, { maxPages = EXPORT_PAGE_LIMIT, progress } = {}) {
  const items = [];
  const seen = new Set();
  let truncated = false;
  for (let page = 1; page <= maxPages; page++) {
    const data = await adminApi(`${path}?${query({ ...params, page })}`, undefined, hasItems);
    const pageItems = arr(data.items);
    let added = 0;
    for (const item of pageItems) {
      const key = item.id;
      if (key !== undefined && seen.has(key)) continue;
      if (key !== undefined) seen.add(key);
      items.push(item);
      added++;
    }
    progress?.(items.length);
    if (!data.hasMore) return { items, truncated: false };
    if (!pageItems.length || !added) {
      throw new Error('The Community service returned an incomplete or repeated page. The export was stopped; please try again.');
    }
    if (page === maxPages) truncated = true;
  }
  return { items, truncated };
}

export function exportButton(label = 'Export CSV') {
  return `<button type="button" class="button button-secondary" data-admin-export>${esc(label)}</button>`;
}

export async function runExport(button, task) {
  if (button.disabled) return;
  const original = button.textContent;
  button.disabled = true;
  button.textContent = 'Exporting…';
  try {
    await task((count) => { button.textContent = `Exporting… ${fmt(count)}`; });
  } catch (error) {
    toastError(adminError(error));
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}

export function bindListExport(root, { name, path, params, columns, filter, sort }) {
  const button = root.querySelector('[data-admin-export]');
  if (!button) return;
  button.onclick = () => runExport(button, async (progress) => {
    const { items, truncated } = await collectPages(path, params, { progress });
    const filtered = filter ? items.filter(filter) : items;
    const selected = sort ? sort(filtered) : filtered;
    downloadCSV(name, [columns.map(([label]) => label), ...selected.map((item) => columns.map(([, get]) => get(item)))]);
    if (truncated) {
      showToast(`Exported the first ${fmt(items.length)} matching records, which is the export limit. Narrow the filters to export other records.`, 'info');
    } else {
      showToast(`Exported ${fmt(selected.length)} ${selected.length === 1 ? 'record' : 'records'}.`);
    }
  });
}

export function announceAccountChange(detail = {}) {
  window.dispatchEvent(new CustomEvent('learnium:account-state', { detail }));
}
