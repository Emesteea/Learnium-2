import { escapeHtml as esc, naturalCompare } from './utils.js';
import { CATEGORY_LIMIT, categoryKey, findCategory, listCategories } from './categories.js';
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

// Choices for the homepage and explorer filters, based on the challenges in use and saved categories.
export function challengeFilterChoices(challenges, filters, saved = []) {
  const modules = [...new Set(challenges.map(getChallengeModuleId))];
  if (filters.module && !modules.includes(filters.module)) modules.push(filters.module);
  modules.sort((a, b) => naturalCompare(disciplineName(a), disciplineName(b)));
  const categories = new Map(listCategories(saved, challenges).map((item) => [item.key, item.name]));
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

const GEAR = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M10.3 2.5h3.4l.5 2.6 1.6.9 2.5-.9 1.7 3-2 1.7v1.8l2 1.7-1.7 3-2.5-.9-1.6.9-.5 2.6h-3.4l-.5-2.6-1.6-.9-2.5.9-1.7-3 2-1.7V9.8l-2-1.7 1.7-3 2.5.9 1.6-.9z" transform="translate(0 1.3)"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
export const manageCategoriesButton = (label = '') => `<button type="button" class="button button-secondary manage-categories" id="manage-categories" title="Manage categories" aria-label="Manage categories" aria-haspopup="dialog">${GEAR}${label}</button>`;

export function challengeFilterMarkup(challenges, filters, group, saved = []) {
  const choices = challengeFilterChoices(challenges, filters, saved);
  const select = (key, label) => `<label class="challenge-filter-option"><span class="visually-hidden">${label}</span><select id="challenge-filter-${key}" data-challenge-filter="${key}">${options(choices[key], filters[key])}</select></label>`;
  return `<div class="challenge-filters" role="search" aria-label="Filter challenges">
    <div class="challenge-filter-row">
      <label class="challenge-search"><span class="visually-hidden">Search challenges</span><input type="search" id="challenge-filter-search" data-challenge-filter="search" placeholder="Search challenges…" value="${esc(filters.search)}"></label>
      ${select('module', 'Discipline')}
      <div class="category-filter">${select('category', 'Category')}${manageCategoriesButton()}</div>
      ${select('difficulty', 'Difficulty')}
      ${select('dates', 'Other filters')}
      <label class="challenge-filter-option"><span class="visually-hidden">Group challenges</span><select id="challenge-group" data-challenge-group>${options([['', 'No grouping'], ['module', 'Group by discipline'], ['category', 'Group by category'], ['difficulty', 'Group by difficulty']], group)}</select></label>
      ${hasChallengeFilters(filters) ? '<button type="button" class="text-button" data-clear-challenge-filters>Clear filters</button>' : ''}
    </div>
  </div>`;
}

export function groupedChallengesMarkup(challenges, group, renderCard, head = '') {
  if (!group) return `<div class="challenge-grid">${head}${challenges.map(renderCard).join('')}</div>`;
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
    `<section class="challenge-group"><h3>${esc(item.label)} <span>${item.items.length}</span></h3><div class="challenge-grid">${head}${item.items.map(renderCard).join('')}</div></section>`
  ).join('');
}

const NEW_CATEGORY = 'new';

export function challengeClassificationFields(challenge = {}, categories = []) {
  const current = findCategory(categories, challenge.category)?.key || '';
  const choices = [['', 'Uncategorised'], ...categories.map((item) => [`category:${item.key}`, item.name]), [NEW_CATEGORY, '＋ New category…']];
  return `<div class="category-field"><label class="field"><span>Category</span><select name="categoryChoice">${options(choices, current ? `category:${current}` : '')}</select></label>
  <label class="field" data-new-category hidden><span>New category name</span><input name="newCategory" maxlength="${CATEGORY_LIMIT}" placeholder="For example, Languages" autocomplete="off"></label></div>
  <label class="field"><span>Difficulty</span><select name="difficulty">${options([['', 'Not specified'], ...DIFFICULTIES], text(challenge.difficulty).toLocaleLowerCase())}</select></label>`;
}

// Connects the category dropdown and returns a function that reads the chosen name.
export function bindCategoryField(form, categories = []) {
  const select = form.elements.categoryChoice;
  const input = form.elements.newCategory;
  const box = form.querySelector('[data-new-category]');
  select.addEventListener('change', () => {
    box.hidden = select.value !== NEW_CATEGORY;
    input.required = !box.hidden;
    if (!box.hidden) input.focus();
  });
  return () => {
    if (select.value === NEW_CATEGORY) {
      const name = text(input.value);
      if (!name) throw new Error('Enter a name for the new category.');
      if (categoryKey(name) === 'uncategorised') return '';
      return findCategory(categories, name)?.name || name;
    }
    return categories.find((item) => `category:${item.key}` === select.value)?.name || '';
  };
}
