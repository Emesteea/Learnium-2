import test from 'node:test';
import assert from 'node:assert/strict';
import { orderDisciplines } from '../src/core/discipline-order.js';
import { COMMON_TYPES, PRACTICE_TYPES, typeMenuMarkup } from '../src/core/syllabus/utils/index.js';
const CHESS_SPECIALISED_TYPES = [
  { id: 'puzzle', label: 'Puzzle', plural: 'Puzzles', icon: '♟', specialised: true },
];

test('Common Tools are Item, Note, Lesson, and Reference', () => {
  assert.deepEqual(COMMON_TYPES.map((type) => type.id), ['item', 'note', 'lesson', 'material']);
  assert.equal(COMMON_TYPES.find((type) => type.id === 'material').label, 'Reference');
  assert.deepEqual(PRACTICE_TYPES.map((type) => type.id), ['quiz', 'flashcards', 'exercise']);
  assert.ok(PRACTICE_TYPES.every((type) => type.specialised));
});

test('Add and Import menus place Common Tools beside Specialised Materials', () => {
  const markup = typeMenuMarkup([...COMMON_TYPES, ...CHESS_SPECIALISED_TYPES], 'add');
  assert.match(markup, /Common Tools/);
  assert.match(markup, /Specialised Materials/);
  assert.match(markup, />Item</);
  assert.match(markup, />Note</);
  assert.match(markup, />Lesson</);
  assert.match(markup, />Reference</);
  assert.match(markup, />Puzzle</);
  assert.doesNotMatch(markup, />Quiz</);
  const importMarkup = typeMenuMarkup([...COMMON_TYPES, ...PRACTICE_TYPES], 'import');
  assert.match(importMarkup, />References</);
  assert.match(importMarkup, />Quizzes</);
});

test('discipline lists put General first and sort the rest alphabetically', () => {
  const ordered = orderDisciplines([
    { id: 'chess', name: 'Chess' },
    { id: 'web-development', name: 'Web Development' },
    { id: 'general-learning', name: 'General' },
    { id: 'mathematics', name: 'Mathematics' },
    { id: 'rubiks-cube', name: "Rubik's Cube" },
    { id: 'music', name: 'Music' },
    { id: 'astronomy', name: 'Astronomy' },
  ]);
  assert.deepEqual(
    ordered.map((discipline) => discipline.name),
    ['General', 'Astronomy', 'Chess', 'Mathematics', 'Music', "Rubik's Cube", 'Web Development'],
  );
});
