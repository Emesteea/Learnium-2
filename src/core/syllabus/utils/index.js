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

// Common Tools are identical in every module. The stored type id for Reference
// remains `material` so existing entries, imports, and backups stay readable.
export const COMMON_TYPES = [
  { id: 'item', label: 'Item', plural: 'Items', icon: '▤', category: 'container' },
  { id: 'note', label: 'Note', plural: 'Notes', icon: '✎', category: 'content' },
  { id: 'lesson', label: 'Lesson', plural: 'Lessons', icon: '▤', category: 'content' },
  { id: 'material', label: 'Reference', plural: 'References', icon: '▧', category: 'content' },
];

// Quiz, Flashcards, and Exercise are no longer Common Tools. Modules that already
// offered them keep them as Specialised Materials.
export const PRACTICE_TYPES = [
  { id: 'quiz', label: 'Quiz', plural: 'Quizzes', icon: '☑', category: 'activity', specialised: true },
  { id: 'flashcards', label: 'Flashcards', plural: 'Flashcard decks', icon: '▣', category: 'activity', specialised: true },
  { id: 'exercise', label: 'Exercise', plural: 'Exercises', icon: '✍', category: 'activity', specialised: true },
];

export const TYPES = [...COMMON_TYPES, ...PRACTICE_TYPES];

export function typeMenuMarkup(types, action, specialisedLabel = 'Specialised Materials') {
  const available = types.filter(
    (type) => !(action === 'add' && type.importOnly) && !(action === 'import' && type.addOnly),
  );
  const common = available.filter((type) => !type.specialised);
  const specialised = available.filter((type) => type.specialised);
  const button = (type) =>
    `<button type="button" data-type="${type.id}"><span>${type.icon}</span>${action === 'import' ? type.plural : type.label}</button>`;
  return `<div class="type-menu-heading"><strong>${action === 'add' ? 'Add content' : 'Import in bulk'}</strong><small>Choose a Common Tool or Specialised Material</small></div>
    <div class="type-menu-columns">
      <div class="type-menu-column"><div class="type-menu-column-heading">Common Tools</div>${common.map(button).join('')}</div>
      <div class="type-menu-column"><div class="type-menu-column-heading">${specialisedLabel}</div>${specialised.length ? specialised.map(button).join('') : '<p class="type-menu-empty">No specialised materials</p>'}</div>
    </div>`;
}

export function duration(seconds = 0) {
  const n = Math.max(0, Math.floor(seconds));
  return n >= 3600
    ? `${Math.floor(n / 3600)}h ${Math.floor((n % 3600) / 60)}m`
    : n >= 60
      ? `${Math.floor(n / 60)}m ${n % 60}s`
      : `${n}s`;
}
