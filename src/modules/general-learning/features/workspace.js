import { createSyllabus } from '../../../core/syllabus/features/workspace.js';
import { showLegacyImport } from './legacy-import.js';

export const { open, renderCurrent, close } = createSyllabus({
  moduleId: 'general-learning',
  showLegacyImport,
});
