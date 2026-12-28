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

// Quiz & Practice Tools are the second shared group. Every module receives them.
export const PRACTICE_TYPES = [
  { id: 'quiz', label: 'Quiz', plural: 'Quizzes', icon: '☑', category: 'activity' },
  { id: 'flashcards', label: 'Flashcards', plural: 'Flashcard decks', icon: '▣', category: 'activity' },
  { id: 'exercise', label: 'Exercise', plural: 'Exercises', icon: '✍', category: 'activity' },
];

export const TYPES = [...COMMON_TYPES, ...PRACTICE_TYPES];

const SHARED_IDS = new Set(TYPES.map((type) => type.id));
const COMMON_IDS = new Set(COMMON_TYPES.map((type) => type.id));
const PRACTICE_IDS = new Set(PRACTICE_TYPES.map((type) => type.id));

export const isSharedType = (id) => SHARED_IDS.has(id);
export const isPracticeType = (id) => PRACTICE_IDS.has(id);

// Modules without a Specialised Tools group.
const SHARED_ONLY_MODULES = new Set(['general-learning']);

export function syllabusTypes(moduleId, specialised = []) {
  if (SHARED_ONLY_MODULES.has(moduleId)) {
    if (specialised.length) throw new Error(`${moduleId} cannot register Specialised Tools.`);
    return [...TYPES];
  }
  const seen = new Set();
  const own = specialised.map((type) => {
    if (isSharedType(type.id)) throw new Error(`“${type.id}” is a shared tool and cannot be registered as a Specialised Tool.`);
    if (seen.has(type.id)) throw new Error(`Specialised Tool “${type.id}” is registered more than once.`);
    seen.add(type.id);
    return { ...type, specialised: true };
  });
  return [...COMMON_TYPES, ...own, ...PRACTICE_TYPES];
}

export function typeMenuMarkup(types, action) {
  const available = types.filter(
    (type) => !(action === 'add' && type.importOnly) && !(action === 'import' && type.addOnly),
  );
  const groups = [
    ['common', 'Common Tools', available.filter((type) => COMMON_IDS.has(type.id))],
    ['specialised', 'Specialised Tools', available.filter((type) => !isSharedType(type.id))],
    ['practice', 'Quiz & Practice Tools', available.filter((type) => PRACTICE_IDS.has(type.id))],
  ].filter(([, , rows]) => rows.length);
  const button = (type) =>
    `<button type="button" data-type="${type.id}"><span>${type.icon}</span>${action === 'import' ? type.plural : type.label}</button>`;
  return `<div class="type-menu-heading"><strong>${action === 'add' ? 'Add content' : 'Import in bulk'}</strong><small>Choose a tool</small></div>
    <div class="type-menu-columns" data-groups="${groups.length}">
      ${groups.map(([id, label, rows]) => `<div class="type-menu-column" data-tool-group="${id}" role="group" aria-label="${escapeHtml(label)}"><div class="type-menu-column-heading">${escapeHtml(label)}</div>${rows.map(button).join('')}</div>`).join('')}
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
