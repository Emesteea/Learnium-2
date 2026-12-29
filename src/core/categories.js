// Personal challenge categories. Each saved category is one settings record, so categories
// created on different devices are both kept. Categories used by challenges are always listed.
import { dateNow, naturalCompare } from './utils.js';

export const CATEGORY_PREFIX = 'challenge-category:';
export const CATEGORY_LIMIT = 80;

export const cleanCategory = (value) => String(value ?? '').trim();
export const categoryKey = (value) => cleanCategory(value).toLocaleLowerCase();
export const categoryRecord = (name) => ({ key: `${CATEGORY_PREFIX}${categoryKey(name)}`, value: cleanCategory(name) });

export function savedCategories(settings) {
  return settings.filter((row) => typeof row.key === 'string' && row.key.startsWith(CATEGORY_PREFIX) && typeof row.value === 'string' && cleanCategory(row.value));
}

export function listCategories(saved = [], challenges = []) {
  const found = new Map();
  const add = (name) => {
    const key = categoryKey(name);
    if (key && !found.has(key)) found.set(key, { key, name: cleanCategory(name), count: 0 });
    return found.get(key);
  };
  saved.forEach((row) => add(row.value));
  challenges.forEach((challenge) => {
    if (!challenge.deletedAt && categoryKey(challenge.category)) add(challenge.category).count += 1;
  });
  return [...found.values()].sort((a, b) => naturalCompare(a.name, b.name));
}

export function findCategory(categories, name) {
  return categories.find((item) => item.key === categoryKey(name));
}

// Returns an error message for a new or renamed category, or ''.
export function categoryProblem(categories, name, current = '') {
  const key = categoryKey(name);
  if (!key) return 'Enter a category name.';
  if (cleanCategory(name).length > CATEGORY_LIMIT) return `Use ${CATEGORY_LIMIT} characters or fewer.`;
  if (key === 'uncategorised') return '“Uncategorised” is reserved for challenges without a category.';
  if (key !== current && findCategory(categories, name)) return `“${findCategory(categories, name).name}” already exists.`;
  return '';
}

// Records that keep categories after their challenges stop using them.
export function keepCategories(saved = [], names) {
  const known = new Set(saved.map((row) => categoryKey(row.value)));
  const records = [];
  for (const name of names) {
    const key = categoryKey(name);
    if (!key || known.has(key)) continue;
    known.add(key);
    records.push(categoryRecord(name));
  }
  return records;
}

// Moves every challenge in a category to another name, or to none when `name` is empty.
export function changeCategory(saved, challenges, key, name = '') {
  const now = dateNow();
  const next = cleanCategory(name);
  const moved = challenges.filter((c) => !c.deletedAt && categoryKey(c.category) === key)
    .map((c) => ({ ...c, category: next, updatedAt: now, version: (c.version || 1) + 1 }));
  const settings = next ? [categoryRecord(next)] : [];
  const remove = saved.filter((row) => categoryKey(row.value) === key && row.key !== settings[0]?.key).map((row) => row.key);
  return { challenges: moved, settings, remove };
}
