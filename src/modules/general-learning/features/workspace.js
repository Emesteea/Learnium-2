import { createSyllabus } from '../../../core/syllabus/features/workspace.js';
import { showLegacyImport } from './legacy-import.js';

export const { open, renderCurrent, close, flush } = createSyllabus({
  moduleId: 'general-learning',
  showLegacyImport,
});
