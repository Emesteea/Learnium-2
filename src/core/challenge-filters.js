import { escapeHtml as esc, naturalCompare } from './utils.js';
import { getChallengeModuleId, getModule, listDisciplines } from './modules.js';

export const DIFFICULTIES = [
  ['beginner', 'Beginner'],
  ['intermediate', 'Intermediate'],
  ['advanced', 'Advanced'],
];

export const emptyChallengeFilters = () => ({ search: '', module: '', category: '', difficulty: '', dates: '' });

const text = (value) => String(value ?? '').trim();
export const challengeCategory = (challenge) => text(challenge.category);
export const difficultyLabel = (value) => DIFFICULTIES.find(([id]) => id === value)?.[1] || text(value);

export function disciplineName(id) {
  return getModule(id)?.name || listDisciplines().find((item) => item.id === id)?.name || id;
}

export function hasChallengeFilters(filters) {
  return Object.values(filters).some((value) => text(value));
}

function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function filterChallenges(challenges, filters, today = localDate()) {
  const words = text(filters.search).toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return challenges.filter((challenge) => {
    const moduleId = getChallengeModuleId(challenge);
    if (filters.module && moduleId !== filters.module) return false;
    const category = challengeCategory(challenge).toLocaleLowerCase();
    if (filters.category === 'none' && category) return false;
    if (filters.category.startsWith('category:') && category !== filters.category.slice(9)) return false;
    const difficulty = text(challenge.difficulty).toLocaleLowerCase();
    if (filters.difficulty === 'none' && difficulty) return false;
    if (filters.difficulty && filters.difficulty !== 'none' && difficulty !== filters.difficulty) return false;
    if (filters.dates === 'overdue' && !(challenge.targetDate && challenge.targetDate < today && !challenge.completed)) return false;
    if (filters.dates === 'scheduled' && !challenge.targetDate) return false;
    if (filters.dates === 'unscheduled' && challenge.targetDate) return false;
    if (filters.dates === 'community' && !challenge.community?.listingId) return false;
    if (words.length) {
      const haystack = [challenge.title, challenge.description, challenge.objective, challenge.category, disciplineName(moduleId)]
        .map(text).join(' ').toLocaleLowerCase();
      if (!words.every((word) => haystack.includes(word))) return false;
    }
    return true;
  });
}

export function options(items, selected) {
  return items.map(([value, label]) =>
    `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`).join('');
}

// Choices for the homepage and explorer filters, based on the challenges in use.
export function challengeFilterChoices(challenges, filters) {
  const modules = [...new Set(challenges.map(getChallengeModuleId))];
  if (filters.module && !modules.includes(filters.module)) modules.push(filters.module);
  modules.sort((a, b) => naturalCompare(disciplineName(a), disciplineName(b)));
  const categories = new Map();
  for (const challenge of challenges) {
    const category = challengeCategory(challenge);
    if (category && !categories.has(category.toLocaleLowerCase())) categories.set(category.toLocaleLowerCase(), category);
  }
  if (filters.category.startsWith('category:')) {
    const key = filters.category.slice(9);
    if (!categories.has(key)) categories.set(key, key);
  }
  const categoryOptions = [...categories].sort((a, b) => naturalCompare(a[1], b[1]))
    .map(([key, label]) => [`category:${key}`, label]);
  return {
    module: [['', 'All disciplines'], ...modules.map((id) => [id, disciplineName(id)])],
    category: [['', 'All categories'], ...categoryOptions, ['none', 'Uncategorised']],
    difficulty: [['', 'All levels'], ...DIFFICULTIES, ['none', 'Not specified']],
    dates: [['', 'All challenges'], ['overdue', 'Past target date'], ['scheduled', 'Has a target date'], ['unscheduled', 'No target date'], ['community', 'From Community']],
  };
}

export function challengeFilterMarkup(challenges, filters, group) {
  const choices = challengeFilterChoices(challenges, filters);
  const advanced = ['category', 'difficulty', 'dates'].filter((key) => filters[key]).length;
  return `<div class="challenge-filters" role="search" aria-label="Filter challenges">
    <div class="challenge-filter-row">
      <label class="challenge-search"><span class="visually-hidden">Search challenges</span><input type="search" id="challenge-filter-search" data-challenge-filter="search" placeholder="Search challenges…" value="${esc(filters.search)}"></label>
      <label class="challenge-filter-option"><span class="visually-hidden">Discipline</span><select id="challenge-filter-module" data-challenge-filter="module">${options(choices.module, filters.module)}</select></label>
      <label class="challenge-filter-option"><span class="visually-hidden">Group challenges</span><select id="challenge-group" data-challenge-group>${options([['', 'No grouping'], ['module', 'Group by discipline'], ['category', 'Group by category'], ['difficulty', 'Group by difficulty']], group)}</select></label>
      <button type="button" class="button button-secondary challenge-more-filters" id="challenge-more-filters" data-more-challenge-filters aria-expanded="${filtersOpen}" aria-controls="challenge-advanced-filters">More filters${advanced ? ` (${advanced})` : ''}</button>
        <div class="challenge-advanced-filters" id="challenge-advanced-filters" ${filtersOpen ? '' : 'hidden'}>
          <label class="field"><span>Category</span><select id="challenge-filter-category" data-challenge-filter="category">${options(choices.category, filters.category)}</select></label>
          <label class="field"><span>Difficulty</span><select id="challenge-filter-difficulty" data-challenge-filter="difficulty">${options(choices.difficulty, filters.difficulty)}</select></label>
          <label class="field"><span>Other</span><select id="challenge-filter-dates" data-challenge-filter="dates">${options(choices.dates, filters.dates)}</select></label>
        </div>
      ${hasChallengeFilters(filters) ? '<button type="button" class="text-button" data-clear-challenge-filters>Clear filters</button>' : ''}
    </div>
  </div>`;
}

let filtersOpen = false;
export function setChallengeFiltersOpen(open) { filtersOpen = open; }

export function groupedChallengesMarkup(challenges, group, renderCard) {
  if (!group) return `<div class="challenge-grid">${challenges.map(renderCard).join('')}</div>`;
  const groups = new Map();
  for (const challenge of challenges) {
    let key;
    let label;
    if (group === 'module') {
      key = getChallengeModuleId(challenge);
      label = disciplineName(key);
    } else if (group === 'category') {
      label = challengeCategory(challenge) || 'Uncategorised';
      key = label.toLocaleLowerCase();
    } else {
      key = text(challenge.difficulty).toLocaleLowerCase();
      label = difficultyLabel(key) || 'Difficulty not specified';
    }
    if (!groups.has(key)) groups.set(key, { label, items: [] });
    groups.get(key).items.push(challenge);
  }
  return [...groups.values()].sort((a, b) => naturalCompare(a.label, b.label)).map((item) =>
    `<section class="challenge-group"><h3>${esc(item.label)} <span>${item.items.length}</span></h3><div class="challenge-grid">${item.items.map(renderCard).join('')}</div></section>`
  ).join('');
}

export function challengeClassificationFields(challenge = {}) {
  return `<label class="field"><span>Category</span><input name="category" maxlength="80" value="${esc(challenge.category || '')}" placeholder="Optional, for example Languages"></label>
  <label class="field"><span>Difficulty</span><select name="difficulty">${options([['', 'Not specified'], ...DIFFICULTIES], text(challenge.difficulty).toLocaleLowerCase())}</select></label>`;
}
