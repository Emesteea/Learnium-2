import test from 'node:test';
import assert from 'node:assert/strict';
import { syllabusTreeMarkup, treePathIds } from '../src/core/syllabus/features/tree.js';

const entries = [
  { id: 'unit', challengeId: 'c1', parentId: null, type: 'item', title: 'Unit 1' },
  { id: 'lesson', challengeId: 'c1', parentId: 'unit', type: 'lesson', title: 'Intro' },
  { id: 'note', challengeId: 'c1', parentId: null, type: 'note', title: 'Reminder' },
];

test('syllabus tree shows the challenge hierarchy and current entry', () => {
  const html = syllabusTreeMarkup({
    challenge: { id: 'c1', title: 'Study plan' },
    entries,
    currentId: 'lesson',
    expanded: new Set(['unit']),
    sortRows: (rows) => rows,
    sortMode: 'manual',
    esc: (value) => String(value),
    meta: (type) => ({ icon: type === 'item' ? 'I' : 'L' }),
  });
  assert.match(html, /Study plan/);
  assert.match(html, /data-tree-open="unit"/);
  assert.match(html, /data-tree-open="lesson"[^>]*aria-current="page"/);
  assert.match(html, /Ctrl \+ Left\/Right/);
  assert.deepEqual(treePathIds(entries, 'lesson'), ['unit', 'lesson']);
});
