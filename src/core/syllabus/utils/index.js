import {
  autoScrollDuringDrag,
  countDirect,
  dateNow,
  escapeHtml,
  naturalCompare,
  nextOrder,
  plainText,
  sanitizeRichText,
  sortEntries,
  uid,
} from '../../utils.js';
import { COMMON_TYPES } from '../common-tools.js';

export {
  autoScrollDuringDrag,
  countDirect as count,
  dateNow as now,
  escapeHtml as esc,
  naturalCompare as natural,
  nextOrder,
  plainText as textContent,
  sanitizeRichText as cleanHtml,
  sortEntries as sortRows,
  uid,
};

export const TYPES = COMMON_TYPES;

export function duration(seconds = 0) {
  const n = Math.max(0, Math.floor(seconds));
  return n >= 3600
    ? `${Math.floor(n / 3600)}h ${Math.floor((n % 3600) / 60)}m`
    : n >= 60
      ? `${Math.floor(n / 60)}m ${n % 60}s`
      : `${n}s`;
}
