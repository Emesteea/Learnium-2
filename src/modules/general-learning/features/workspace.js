import { createSyllabus } from '../../../core/syllabus/features/workspace.js';
import { showLegacyImport } from './legacy-import.js';

export const { open, renderCurrent, close, flush } = createSyllabus({
  moduleId: 'general-learning',
  emptyText: 'This container can hold Items, Notes, Lessons, References, Quizzes, Flashcards, and Exercises.',
  showLegacyImport,
});
