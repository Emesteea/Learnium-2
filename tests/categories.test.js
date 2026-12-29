import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryProblem, categoryRecord, changeCategory, keepCategories, listCategories, savedCategories } from '../src/core/categories.js';

const challenges = [
  { id: '1', category: 'Games', version: 1 },
  { id: '2', category: ' games ' },
  { id: '3', category: 'Gone', deletedAt: '2026-01-01' },
  { id: '4' },
];

test('categories combine saved records with those used by challenges', () => {
  const saved = savedCategories([categoryRecord('Art'), { key: 'other', value: 'x' }, { key: 'challenge-category:bad', value: 3 }]);
  assert.deepEqual(listCategories(saved, challenges), [
    { key: 'art', name: 'Art', count: 0 },
    { key: 'games', name: 'Games', count: 2 },
  ]);
  assert.deepEqual(keepCategories(saved, ['art', 'Music', 'music', '', undefined]), [categoryRecord('Music')]);
});

test('category names are checked', () => {
  const list = listCategories([], challenges);
  assert.match(categoryProblem(list, ' '), /Enter/);
  assert.match(categoryProblem(list, 'GAMES'), /already exists/);
  assert.match(categoryProblem(list, 'Uncategorised'), /reserved/);
  assert.equal(categoryProblem(list, 'GAMES', 'games'), '');
});

test('renaming and deleting a category moves its challenges', () => {
  const saved = [categoryRecord('Games')];
  const renamed = changeCategory(saved, challenges, 'games', 'Play');
  assert.deepEqual(renamed.challenges.map((c) => [c.id, c.category, c.version]), [['1', 'Play', 2], ['2', 'Play', 2]]);
  assert.deepEqual(renamed.settings, [categoryRecord('Play')]);
  assert.deepEqual(renamed.remove, ['challenge-category:games']);
  assert.deepEqual(changeCategory(saved, challenges, 'games', 'GAMES').remove, []);
  const removed = changeCategory(saved, challenges, 'games');
  assert.deepEqual(removed.challenges.map((c) => c.category), ['', '']);
  assert.deepEqual(removed.settings, []);
});
