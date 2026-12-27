import { sanitizeRichText } from '../../core/utils.js';
import { CHESS_SPECIALISED_TYPES, COMMON_TYPES } from '../../core/syllabus/common-tools.js';
import { createSyllabusData } from '../../core/syllabus/data/storage.js';

const syllabusData = createSyllabusData('chess');

export const TYPES = [
  ...COMMON_TYPES,
  ...CHESS_SPECIALISED_TYPES,
];

export const TYPE_LABELS = Object.fromEntries(
  TYPES.map((t) => [t.id, t.label]),
);

export function typeMeta(type) {
  return (
    TYPES.find((item) => item.id === type) || {
      id: type,
      label: type,
      icon: "•",
    }
  );
}

export const chessData = {
  stores: ['entries', 'sessions', 'annotations', 'imports', 'settings'],
  settingsPrefixes: ['sort:', 'chess-asset:'],
  prepareRestore(data) {
    syllabusData.prepareRestore(data);
    data.entries = data.entries.map((entry) =>
      ['note', 'lesson'].includes(entry.type)
        ? { ...entry, content: sanitizeRichText(entry.content || '') }
        : entry,
    );
  },
};
