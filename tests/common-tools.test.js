import test from 'node:test';
import assert from 'node:assert/strict';
import { orderDisciplines } from '../src/core/discipline-order.js';
import { COMMON_TYPES, PRACTICE_TYPES, syllabusTypes, typeMenuMarkup } from '../src/core/syllabus/utils/index.js';
import { cleanModuleData } from '../src/core/syllabus/data/cleanup.js';
const CHESS_SPECIALISED_TYPES = [
  { id: 'puzzle', label: 'Puzzle', plural: 'Puzzles', icon: '♟', specialised: true },
];

const groups = (markup) => [...markup.matchAll(/data-tool-group="(\w+)"/g)].map((match) => match[1]);

test('Common Tools are Item, Note, Lesson, and Reference', () => {
  assert.deepEqual(COMMON_TYPES.map((type) => type.id), ['item', 'note', 'lesson', 'material']);
  assert.equal(COMMON_TYPES.find((type) => type.id === 'material').label, 'Reference');
  assert.deepEqual(PRACTICE_TYPES.map((type) => type.id), ['quiz', 'flashcards', 'exercise']);
  assert.ok(PRACTICE_TYPES.every((type) => !type.specialised));
});

test('discipline modules show Common, Specialised, and Quiz & Practice Tools in order', () => {
  const types = syllabusTypes('chess', CHESS_SPECIALISED_TYPES);
  for (const action of ['add', 'import']) {
    assert.deepEqual(groups(typeMenuMarkup(types, action)), ['common', 'specialised', 'practice']);
  }
  const markup = typeMenuMarkup(types, 'add');
  assert.match(markup, /Specialised Tools/);
  assert.match(markup, /Quiz &amp; Practice Tools/);
  for (const label of ['Item', 'Note', 'Lesson', 'Reference', 'Puzzle', 'Quiz', 'Flashcards', 'Exercise']) {
    assert.match(markup, new RegExp(`>${label}<`));
  }
  const importMarkup = typeMenuMarkup(types, 'import');
  assert.match(importMarkup, />References</);
  assert.match(importMarkup, />Quizzes</);
});

test('General has only the two shared groups', () => {
  const types = syllabusTypes('general-learning');
  for (const action of ['add', 'import']) {
    assert.deepEqual(groups(typeMenuMarkup(types, action)), ['common', 'practice']);
  }
  assert.throws(() => syllabusTypes('general-learning', CHESS_SPECIALISED_TYPES));
  assert.throws(() => syllabusTypes('chess', [{ id: 'quiz', label: 'Quiz' }]));
});

test('shared-tool cleanup removes only outdated data and is repeatable', () => {
  const modules = [
    { id: 'web-development', data: { outdatedSharedTools: { fields: ['web'], sessions: [{ kind: 'coding', entryType: 'exercise' }] } } },
    { id: 'rubiks-cube', data: { outdatedSharedTools: { fields: ['cube'] } } },
  ];
  const workspace = { id: 'w', challengeId: 'c1', type: 'coding-workspace', web: { code: {} } };
  const other = { id: 'o', challengeId: 'c3', type: 'lesson', web: { keep: true } };
  const data = {
    challenges: [
      { id: 'c1', moduleId: 'web-development' },
      { id: 'c2', moduleId: 'rubiks-cube' },
      { id: 'c3', moduleId: 'general-learning' },
    ],
    entries: [
      { id: 'l', challengeId: 'c1', type: 'lesson', title: 'L', content: '<p>Hi</p>', web: { blocks: [] } },
      { id: 'e', challengeId: 'c1', type: 'exercise', instructions: 'Do', web: { coding: true } },
      workspace,
      { id: 'n', challengeId: 'c2', type: 'note', content: '<p>N</p>', cube: { demonstrations: [] } },
      { id: 'k', challengeId: 'c2', type: 'interactive-cube', cube: { puzzle: '3x3' } },
      other,
    ],
    sessions: [
      { id: 's1', challengeId: 'c1', entryId: 'e', kind: 'coding' },
      { id: 's2', challengeId: 'c1', entryId: 'e', kind: 'exercise' },
      { id: 's3', challengeId: 'c1', entryId: 'w', kind: 'coding' },
      { id: 's4', challengeId: 'c1', entryId: 'missing', kind: 'coding' },
    ],
  };
  cleanModuleData(data, modules);
  assert.equal(data.entries.length, 6);
  assert.deepEqual(data.entries[0], { id: 'l', challengeId: 'c1', type: 'lesson', title: 'L', content: '<p>Hi</p>' });
  assert.equal('web' in data.entries[1], false);
  assert.equal(data.entries[2], workspace);
  assert.equal('cube' in data.entries[3], false);
  assert.deepEqual(data.entries[4].cube, { puzzle: '3x3' });
  assert.equal(data.entries[5], other);
  assert.deepEqual(data.sessions.map((row) => row.id), ['s2', 's3', 's4']);
  const before = [...data.entries];
  cleanModuleData(data, modules);
  data.entries.forEach((row, i) => assert.equal(row, before[i]));
  assert.equal(data.sessions.length, 3);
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
