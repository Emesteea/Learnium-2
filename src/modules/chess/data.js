import { sanitizeRichText } from '../../core/utils.js';

export const TYPES = [
  { id: "item", label: "Item", icon: "▤" },
  { id: "puzzle", label: "Puzzle", icon: "♟" },
  { id: "line", label: "Line", icon: "♜" },
  { id: "diagram", label: "Diagram", icon: "▦" },
  { id: "game", label: "Game", icon: "♞" },
  { id: "note", label: "Note", icon: "✎" },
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
  stores: ['entries', 'sessions', 'annotations', 'imports'],
  settingsPrefixes: ['sort:'],
  prepareRestore(data) {
    data.entries = data.entries.map((entry) => entry.type === 'note' ? { ...entry, content: sanitizeRichText(entry.content || '') } : entry);
  },
};
