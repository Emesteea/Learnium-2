// Platform-wide Common Tools. Every registered module must provide this collection
// through the shared syllabus implementation. Specialised Materials stay on the module.

export const REQUIRED_COMMON_TOOL_IDS = [
  'item',
  'note',
  'lesson',
  'material',
  'link',
  'task',
  'milestone',
  'timetable',
  'drawing',
];

export const COMMON_ACTIVITY_IDS = ['quiz', 'flashcards', 'exercise'];

export const COMMON_TYPES = [
  { id: 'item', label: 'Item', plural: 'Items', icon: '▤', category: 'container', menu: 'tools' },
  { id: 'note', label: 'Note', plural: 'Notes', icon: '✎', category: 'content', menu: 'tools' },
  { id: 'lesson', label: 'Lesson', plural: 'Lessons', icon: '▤', category: 'content', menu: 'tools' },
  { id: 'quiz', label: 'Quiz', plural: 'Quizzes', icon: '☑', category: 'activity', menu: 'tools' },
  { id: 'flashcards', label: 'Flashcards', plural: 'Flashcard decks', icon: '▣', category: 'activity', menu: 'tools' },
  { id: 'exercise', label: 'Exercise', plural: 'Exercises', icon: '✍', category: 'activity', menu: 'tools' },
  { id: 'link', label: 'Links', plural: 'Link collections', icon: '↗', category: 'content', menu: 'tools' },
  { id: 'task', label: 'Tasks', plural: 'Task lists', icon: '☑', category: 'activity', menu: 'tools' },
  { id: 'milestone', label: 'Milestones', plural: 'Milestone timelines', icon: '◆', category: 'content', menu: 'tools' },
  { id: 'timetable', label: 'Timetable', plural: 'Timetables', icon: '▦', category: 'content', menu: 'tools' },
  { id: 'drawing', label: 'Drawing', plural: 'Drawings', icon: '✎', category: 'activity', menu: 'tools' },
  { id: 'material', label: 'Reference', plural: 'References', icon: '▧', category: 'content', menu: 'materials' },
];

export const COMMON_TYPE_IDS = COMMON_TYPES.map((type) => type.id);

export const CHESS_SPECIALISED_TYPES = [
  { id: 'puzzle', label: 'Puzzle', plural: 'Puzzles', icon: '♟', specialised: true, menu: 'materials' },
  { id: 'line', label: 'Line', plural: 'Lines', icon: '♜', specialised: true, menu: 'materials' },
  { id: 'diagram', label: 'Diagram', plural: 'Diagrams', icon: '▦', specialised: true, menu: 'materials' },
  { id: 'game', label: 'Game', plural: 'Games', icon: '♞', specialised: true, menu: 'materials' },
];

export function commonType(id) {
  return COMMON_TYPES.find((type) => type.id === id) || null;
}

export function isCommonTool(type) {
  return COMMON_TYPE_IDS.includes(type);
}

export function isRequiredCommonTool(type) {
  return REQUIRED_COMMON_TOOL_IDS.includes(type);
}

export function moduleCommonTools(module) {
  const declared = Array.isArray(module?.commonTools) ? module.commonTools : [];
  return declared;
}

export function missingCommonTools(module) {
  const declared = new Set(moduleCommonTools(module));
  return REQUIRED_COMMON_TOOL_IDS.filter((id) => !declared.has(id));
}

export function assertModuleCommonTools(module) {
  const missing = missingCommonTools(module);
  if (missing.length) {
    throw new Error(
      `Module ${module.id} is missing required Common Tools: ${missing.join(', ')}.`,
    );
  }
}

export function menuColumns(types, action = 'add') {
  const available = types.filter(
    (type) => !(action === 'add' && type.importOnly) && !(action === 'import' && type.addOnly),
  );
  const tools = available.filter((type) => (type.menu || (type.specialised ? 'materials' : 'tools')) === 'tools');
  const materials = available.filter((type) => (type.menu || (type.specialised ? 'materials' : 'tools')) === 'materials');
  return { tools, materials };
}

export function typeMenuMarkup(types, action, options = {}) {
  const { tools, materials } = menuColumns(types, action);
  const button = (type) =>
    `<button type="button" data-type="${type.id}"><span>${type.icon}</span>${action === 'import' ? type.plural : type.label}</button>`;
  return `<div class="type-menu-heading"><strong>${action === 'add' ? 'Add content' : 'Import in bulk'}</strong><small>${options.subtitle || 'Choose a tool or material'}</small></div>
    <div class="type-menu-columns">
      <div class="type-menu-column"><div class="type-menu-column-heading">Tools</div>${tools.map(button).join('')}</div>
      <div class="type-menu-column"><div class="type-menu-column-heading">${options.materialsLabel || 'Materials'}</div>${materials.map(button).join('')}</div>
    </div>`;
}
