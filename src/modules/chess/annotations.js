export const COMMENT_TYPES = [
  { id: 'note', label: 'Note' },
  { id: 'question', label: 'Question' },
  { id: 'idea', label: 'Idea' },
  { id: 'plan', label: 'Plan' },
  { id: 'alternative', label: 'Alternative' },
];

const TYPE_IDS = new Set(COMMENT_TYPES.map((item) => item.id));

export function commentType(row) {
  return TYPE_IDS.has(row?.annotationType) ? row.annotationType : 'note';
}

export function commentTypeLabel(row) {
  return COMMENT_TYPES.find((item) => item.id === commentType(row))?.label || 'Note';
}

export function commentOrderValue(row) {
  if (Number.isFinite(row?.order)) return row.order;
  const time = Date.parse(row?.createdAt || row?.updatedAt || '');
  return Number.isFinite(time) ? time : 0;
}

export function sortComments(rows, direction = 'oldest') {
  const sorted = [...rows].sort((a, b) => {
    const order = commentOrderValue(a) - commentOrderValue(b);
    if (order) return direction === 'newest' ? -order : order;
    if (a.source === 'pgn' && b.source === 'pgn') return (a.pgnIndex || 0) - (b.pgnIndex || 0);
    return 0;
  });
  return sorted;
}

export function groupCommentsByType(rows) {
  return COMMENT_TYPES.map((type) => ({
    ...type,
    comments: rows.filter((row) => commentType(row) === type.id),
  })).filter((group) => group.comments.length);
}

export function nextCommentOrder(rows) {
  return rows.reduce((max, row) => Math.max(max, commentOrderValue(row)), Date.now()) + 1;
}

export function annotationsForChallenge(rows, challengeId) {
  return (rows || []).filter((row) => row.challengeId === challengeId);
}
