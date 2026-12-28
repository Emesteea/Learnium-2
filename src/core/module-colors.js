import { getChallengeModuleId, getModule } from './modules.js';
import { escapeHtml as esc } from './utils.js';

// Purple marks official challenges, green marks completed ones, and red marks errors and deletion.
// tests/module-colors.test.js rejects any module colour close to these.
export const RESERVED_COLORS = { official: '#5b45ad', completed: '#27845e', danger: '#bb4e4e' };

export const MODULE_COLORS = {
  'general-learning': '#3d6ea8',
  chess: '#b8860b',
  'web-development': '#cc6d1f',
  'rubiks-cube': '#c2487f',
  mathematics: '#1f7f8c',
  music: '#7a7a1f',
};

// For challenges whose module is not part of this version of Learnium.
export const FALLBACK_COLORS = ['#8a6242', '#5d6b7e', '#2a8bbf'];

export function moduleColor(id) {
  if (Object.hasOwn(MODULE_COLORS, id)) return MODULE_COLORS[id];
  let hash = 0;
  for (const character of String(id || '')) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
}

export function moduleIcon(id) {
  return `<span class="module-icon" aria-hidden="true">${esc(getModule(id)?.guide?.icon || '◆')}</span>`;
}

// Copies added before the source was recorded are recognised by their creator.
// Only the Learnium team can publish under the name Learnium.
export function challengeOrigin(challenge) {
  const source = challenge?.community;
  if (!source?.listingId) return 'own';
  if (source.source) return source.source === 'official' ? 'official' : 'community';
  return source.creatorName === 'Learnium' ? 'official' : 'community';
}

export function challengeTileAttributes(moduleId, origin) {
  return `data-origin="${origin}"${origin === 'official' ? '' : ` style="--module-color:${moduleColor(moduleId)}"`}`;
}

export function challengeIconColor(challenge) {
  return challengeOrigin(challenge) === 'official' ? 'var(--official)' : moduleColor(getChallengeModuleId(challenge));
}
