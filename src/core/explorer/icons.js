import { escapeHtml as esc } from '../utils.js';
import { fallbackType } from '../syllabus/data/transfer.js';

const svg = (body) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const UI_ICONS = {
  // A book whose cover swings open around the spine.
  explorer: '<svg class="book-icon" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g class="book-body"><path class="book-page" d="M10 5.2c2-1.5 5-1.8 8-1.4v11.6c-3-.4-6-.1-8 1.4z" fill="currentColor" fill-opacity=".12"/><path class="book-lines" d="M12.4 7.6c1.1-.4 2.2-.5 3.3-.4M12.4 10.6c1.1-.4 2.2-.5 3.3-.4"/><g class="book-cover"><path class="book-front" d="M10 3.4h6.6a1.4 1.4 0 0 1 1.4 1.4v10.4a1.4 1.4 0 0 1-1.4 1.4H10z" fill="currentColor" fill-opacity=".28"/><path class="book-front" d="M12.6 7.4h3"/><path class="book-back" d="M10 5.2c-2-1.5-5-1.8-8-1.4v11.6c3-.4 6-.1 8 1.4z" fill="currentColor" fill-opacity=".12"/><path class="book-back" d="M7.6 7.6c-1.1-.4-2.2-.5-3.3-.4M7.6 10.6c-1.1-.4-2.2-.5-3.3-.4"/></g></g></svg>',
  filter: svg('<path d="M2 3h12L9.6 8.3v4.2l-3.2 1.3V8.3z"/>'),
  sort: svg('<path d="M4.5 3v10M2.3 10.8 4.5 13l2.2-2.2"/><path d="M8.5 4H14M8.5 8h4M8.5 12h2.2"/>'),
  expand: svg('<rect x="2" y="4.5" width="9.5" height="9.5" rx="1"/><path d="M5 2h8a1 1 0 0 1 1 1v8"/><path d="M4.3 9.2h5M6.8 6.7v5"/>'),
  collapse: svg('<rect x="2" y="4.5" width="9.5" height="9.5" rx="1"/><path d="M5 2h8a1 1 0 0 1 1 1v8"/><path d="M4.3 9.2h5"/>'),
  locked: svg('<rect x="3" y="7" width="10" height="7" rx="1.2" fill="currentColor"/><path d="M5.2 7V4.9a2.8 2.8 0 0 1 5.6 0V7"/>'),
  unlocked: svg('<rect x="3" y="7" width="10" height="7" rx="1.2"/><path d="M5.2 7V4.6a2.8 2.8 0 0 1 5.4-1"/>'),
  linked: svg('<path d="M6.8 9.2a3 3 0 0 0 4.3.2l2-2a3 3 0 0 0-4.3-4.3l-1 1"/><path d="M9.2 6.8a3 3 0 0 0-4.3-.2l-2 2a3 3 0 0 0 4.3 4.3l1-1"/>'),
  unlinked: svg('<path d="m9.6 10 3.5-2.6a3 3 0 0 0-4.3-4.3L7.6 4.4"/><path d="M6.4 6 2.9 8.6a3 3 0 0 0 4.3 4.3l1.2-1.3"/><path d="M2.5 2.5l11 11"/>'),
  chevron: svg('<path d="m6 4 4 4-4 4"/>'),
};

const SHARED_ICONS = {
  item: ['#b7791f', svg('<path d="M1.8 12.5v-9h4.4l1.5 1.8h6.5v7.2z" fill="currentColor" fill-opacity=".22"/>')],
  note: ['#c05621', svg('<path d="M9 2H3v12h10V7.5"/><path d="m7 9.2.4-2L12.6 2l1.5 1.5L9 8.8z"/>')],
  lesson: ['#2b6cb0', svg('<path d="M8 4C6.5 2.9 4.3 2.7 1.8 3v9.5c2.5-.3 4.7-.1 6.2 1 1.5-1.1 3.7-1.3 6.2-1V3C11.7 2.7 9.5 2.9 8 4zM8 4v9.5"/>')],
  material: ['#718096', svg('<path d="m12.8 7.3-5 5a3 3 0 0 1-4.3-4.3l5.3-5.2a2 2 0 0 1 2.9 2.8l-5.2 5.2a1 1 0 0 1-1.4-1.4l4.6-4.7"/>')],
  quiz: ['#6b46c1', svg('<circle cx="8" cy="8" r="6"/><path d="M6.2 6.3a1.8 1.8 0 1 1 2.6 1.7c-.6.3-.8.6-.8 1.2"/><path d="M8 11.3v.1"/>')],
  flashcards: ['#0f8a7e', svg('<rect x="1.8" y="5.5" width="9.5" height="7.5" rx="1"/><path d="M4.5 3h8.7a1 1 0 0 1 1 1v6.5"/>')],
  exercise: ['#2f855a', svg('<rect x="3" y="3" width="10" height="11" rx="1"/><path d="M6 3V1.8h4V3M5.6 8.8l1.7 1.7 3.2-3.5"/>')],
};

// Specialised Tools use the icon registered by their module, coloured by position.
const SPECIAL_COLOURS = ['#b83280', '#c53030', '#2c7a7b', '#805ad5', '#b7791f', '#2b6cb0'];
const moduleIcons = new Map();

export function registerEntryIcons(moduleId, types) {
  const own = types.filter((type) => !SHARED_ICONS[type.id]);
  moduleIcons.set(moduleId, new Map(types.map((type) => {
    const index = own.indexOf(type);
    return [type.id, { label: type.label, icon: type.icon, colour: SPECIAL_COLOURS[index % SPECIAL_COLOURS.length] }];
  })));
}

export function entryIcon(moduleId, typeId) {
  const type = moduleIcons.get(moduleId)?.get(typeId);
  const label = esc(type?.label || fallbackType(typeId).label);
  const [colour, body] = SHARED_ICONS[typeId] || [type?.colour || '#718096', esc(type?.icon || '•')];
  return `<span class="explorer-icon" style="--icon:${colour}" title="${label}" aria-hidden="true">${body}</span>`;
}
