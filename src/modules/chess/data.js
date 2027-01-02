import { sanitizeRichText } from '../../core/utils.js';
import { cleanReadingEntry } from '../../core/syllabus/reading.js';
import { syllabusTypes } from '../../core/syllabus/utils/index.js';
import { createSyllabusData } from '../../core/syllabus/data/storage.js';

const syllabusData = createSyllabusData('chess');

export const CHESS_SPECIALISED_TYPES = [
  { id: 'puzzle', label: 'Puzzle', plural: 'Puzzles', icon: '♟', specialised: true },
  { id: 'line', label: 'Line', plural: 'Lines', icon: '♜', specialised: true },
  { id: 'diagram', label: 'Diagram', plural: 'Diagrams', icon: '▦', specialised: true },
  { id: 'game', label: 'Game', plural: 'Games', icon: '♞', specialised: true },
];

export const TYPES = syllabusTypes('chess', CHESS_SPECIALISED_TYPES);

export const TYPE_LABELS = Object.fromEntries(
  TYPES.map((t) => [t.id, t.label]),
);

export function typeMeta(type) {
  return (
    TYPES.find((item) => item.id === type) || {
      id: type,
      label: type,
      icon: '•',
    }
  );
}

export const chessData = {
  stores: ['entries', 'sessions', 'annotations', 'imports', 'settings'],
  settingsPrefixes: ['sort:', 'chess-asset:'],
  prepareRestore(data) {
    syllabusData.prepareRestore(data);
    const chessChallenges = new Set(
      data.challenges
        .filter((challenge) => !challenge.moduleId || challenge.moduleId === 'chess')
        .map((challenge) => challenge.id),
    );
    data.entries = data.entries.map((entry) =>
      chessChallenges.has(entry.challengeId) && ['note', 'lesson'].includes(entry.type)
        ? cleanReadingEntry(entry, sanitizeRichText)
        : entry,
    );
  },
};
