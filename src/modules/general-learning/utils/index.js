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
} from '../../../core/utils.js';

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

export const TYPES = [
  { id: 'item', label: 'Item', plural: 'Items', icon: '▤', category: 'container' },
  { id: 'lesson', label: 'Lesson', plural: 'Lessons', icon: '▤', category: 'content' },
  { id: 'note', label: 'Note', plural: 'Notes', icon: '✎', category: 'content' },
  { id: 'quiz', label: 'Quiz', plural: 'Quizzes', icon: '☑', category: 'activity' },
  { id: 'flashcards', label: 'Flashcards', plural: 'Flashcard decks', icon: '▣', category: 'activity' },
  { id: 'exercise', label: 'Exercise', plural: 'Exercises', icon: '✍', category: 'activity' },
  { id: 'material', label: 'Material', plural: 'Materials', icon: '▧', category: 'content' },
];

export function duration(seconds = 0) {
  const n = Math.max(0, Math.floor(seconds));
  return n >= 3600
    ? `${Math.floor(n / 3600)}h ${Math.floor((n % 3600) / 60)}m`
    : n >= 60
      ? `${Math.floor(n / 60)}m ${n % 60}s`
      : `${n}s`;
}
