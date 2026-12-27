import { createSyllabus } from '../../../core/syllabus/features/workspace.js';
import { PRACTICE_TYPES } from '../../../core/syllabus/utils/index.js';
import { showLegacyImport } from './legacy-import.js';

export const { open, renderCurrent, close, flush } = createSyllabus({
  moduleId: 'general-learning',
  specialisedLabel: 'Specialised Materials',
  types: PRACTICE_TYPES,
  emptyText: 'This container can hold Items, Notes, Lessons, References, Quizzes, Flashcards, and Exercises.',
  showLegacyImport,
});
