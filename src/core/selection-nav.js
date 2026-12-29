import { escapeHtml as esc } from './utils.js';

// Finds the next item for an arrow key. `boxes` are rectangles in reading order.
export function nextIndex(boxes, index, key, grid = false) {
  const last = boxes.length - 1;
  if (last < 0) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  if (index < 0) return key === 'ArrowUp' || key === 'ArrowLeft' ? last : 0;
  const step = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1;
  const clamp = (value) => Math.max(0, Math.min(last, value));
  if (!grid) return key === 'ArrowUp' || key === 'ArrowDown' ? clamp(index + step) : index;
  if (key === 'ArrowLeft' || key === 'ArrowRight') return clamp(index + step);

  const from = boxes[index];
  const centre = (box) => box.left + box.width / 2;
  const candidates = boxes.map((box, i) => ({ box, i }))
    .filter(({ box }) => (step > 0 ? box.top >= from.bottom - 4 : box.bottom <= from.top + 4));
  if (!candidates.length) return index;
  const gap = ({ box }) => (step > 0 ? box.top - from.bottom : from.top - box.bottom);
  const nearest = Math.min(...candidates.map(gap));
  const row = candidates.filter((item) => gap(item) - nearest < 12);
  row.sort((a, b) => Math.abs(centre(a.box) - centre(from)) - Math.abs(centre(b.box) - centre(from)));
  return row[0].i;
}

export function rangeBetween(ids, from, to) {
  const a = ids.indexOf(from);
  const b = ids.indexOf(to);
  if (b < 0) return [];
  if (a < 0) return [to];
  return ids.slice(Math.min(a, b), Math.max(a, b) + 1);
}

// How far to scroll so that an item sits clear of the edges of the visible area.
// `extent` is the bottom of anything shown beneath the item, such as expanded contents.
// The item itself always stays in view.
export function revealDelta({ top, bottom, extent = bottom }, view, margin = 0) {
  const room = view.bottom - view.top;
  const pad = Math.max(0, Math.min(margin, (room - (bottom - top)) / 2));
  const upper = view.top + pad;
  const lower = view.bottom - pad;
  if (top < upper) return top - upper;
  const wanted = Math.max(bottom, extent);
  if (wanted <= lower) return 0;
  return Math.min(wanted - lower, top - upper);
}

// A small button that opens its item with one click.
export const quickOpen = (title, href = '') => {
  const label = `class="quick-open" data-quick-open title="Open" aria-label="Open ${esc(title || '')}"`;
  const body = '<span>Open</span><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8h9M9 4.5 12.5 8 9 11.5"/></svg>';
  return href ? `<a ${label} href="${href}">${body}</a>` : `<button type="button" ${label}>${body}</button>`;
};
