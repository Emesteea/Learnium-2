import test from 'node:test';
import assert from 'node:assert/strict';
import { jumpDirection, jumpTarget } from '../src/core/explorer/jump.js';
import { registerEntryIcons } from '../src/core/explorer/icons.js';
import {
  challengeKey, entryPath, expandableKeys, indexEntries, orderChallenges, savedSort, treeMarkup,
} from '../src/core/explorer/tree.js';

const challenges = [
  { id: 'c1', title: 'Openings & <traps>', sortOrder: 0 },
  { id: 'c2', title: 'Algebra', sortOrder: 1, pinned: true },
];
const entries = [
  { id: 'unit', challengeId: 'c1', parentId: null, type: 'item', title: 'Unit 1', sortOrder: 0 },
  { id: 'inner', challengeId: 'c1', parentId: 'unit', type: 'item', title: 'Inner', sortOrder: 0 },
  { id: 'puzzle', challengeId: 'c1', parentId: 'inner', type: 'puzzle', title: 'Mate in two', sortOrder: 0 },
  { id: 'b', challengeId: 'c1', parentId: 'unit', type: 'note', title: 'B note', sortOrder: 1 },
  { id: 'a', challengeId: 'c1', parentId: 'unit', type: 'lesson', title: 'A lesson', sortOrder: 2 },
  { id: 'gone', challengeId: 'c1', parentId: 'unit', type: 'note', title: 'Deleted', deletedAt: 'x' },
];
registerEntryIcons('chess', [{ id: 'item', label: 'Item' }, { id: 'puzzle', label: 'Puzzle', icon: '♟' }]);

const render = (options = {}) => treeMarkup({
  challenges,
  childrenOf: indexEntries(entries),
  sortFor: () => 'manual',
  moduleIdOf: () => 'chess',
  challengeIcon: () => '<i></i>',
  expanded: new Set(),
  current: null,
  ...options,
});

test('the explorer shows only challenges until they are expanded', () => {
  const html = render();
  assert.match(html, /Openings &amp; &lt;traps&gt;/);
  assert.match(html, /is-challenge/);
  assert.doesNotMatch(html, /Unit 1/);
});

test('expanding everything shows nested contents and an icon for each type', () => {
  const expanded = new Set(expandableKeys(challenges, indexEntries(entries)));
  assert.deepEqual([...expanded], [challengeKey('c1'), 'unit', 'inner', challengeKey('c2')]);
  const html = render({ expanded, current: { challengeId: 'c1', entryId: 'puzzle' } });
  assert.match(html, /Mate in two/);
  assert.match(html, /title="Puzzle"[^>]*>♟/);
  assert.match(html, /data-explorer-entry="puzzle"[^>]*aria-current="page"/);
  assert.match(html, /No entries yet/);
  assert.doesNotMatch(html, /Deleted/);
  const icons = [...html.matchAll(/class="explorer-icon"[^>]*>(.*?)<\/span>/g)].map((match) => match[1]);
  assert.equal(new Set(icons).size, 4);
});

test('a single challenge is always open and keeps its saved order', () => {
  const moduleData = { 'module:chess:c1': { sorts: { unit: 'title-asc' } } };
  const html = render({
    challenges: [challenges[0]],
    single: true,
    expanded: new Set(['unit']),
    sortFor: (challenge, parentId) => savedSort(moduleData, 'chess', challenge.id, parentId),
  });
  assert.doesNotMatch(html, /data-explorer-toggle="challenge:/);
  assert.ok(html.indexOf('A lesson') < html.indexOf('B note'));
  assert.equal(savedSort(moduleData, 'chess', 'c1', null), 'manual');
});

test('pinned challenges stay first in every explorer order', () => {
  assert.deepEqual(orderChallenges(challenges, 'manual').map((row) => row.id), ['c2', 'c1']);
  assert.deepEqual(orderChallenges(challenges, 'title-desc').map((row) => row.id), ['c2', 'c1']);
});

test('entry paths stop when stored parents form a loop', () => {
  assert.deepEqual(entryPath(entries, 'puzzle'), ['unit', 'inner', 'puzzle']);
  const loop = [{ id: 'x', parentId: 'y' }, { id: 'y', parentId: 'x' }];
  assert.deepEqual(entryPath(loop, 'x'), ['y', 'x']);
});

const pressed = (key, keys = {}) => ({ key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...keys });

test('jump keys accept Ctrl everywhere and Option only on a Mac', () => {
  assert.equal(jumpDirection(pressed('ArrowRight', { ctrlKey: true })), 'next');
  assert.equal(jumpDirection(pressed('ArrowLeft', { ctrlKey: true, shiftKey: true })), 'up');
  assert.equal(jumpDirection(pressed('ArrowRight', { altKey: true })), null);
  assert.equal(jumpDirection(pressed('ArrowRight', { altKey: true, shiftKey: true }), true), 'down');
  assert.equal(jumpDirection(pressed('ArrowRight', { altKey: true, ctrlKey: true }), true), null);
  assert.equal(jumpDirection(pressed('ArrowRight')), null);
  assert.equal(jumpDirection(pressed('ArrowUp', { ctrlKey: true })), null);
});

test('jumps move between challenges, levels, and neighbouring entries', () => {
  const childrenOf = indexEntries(entries);
  const entry = (id) => entries.find((row) => row.id === id);
  const go = (direction, options = {}) => jumpTarget({ direction, location: null, highlighted: null, challenges, childrenOf, lastVisited: new Map(), ...options });
  const inside = (id, challengeId = 'c1') => ({ location: { challengeId, entry: entry(id) || null } });

  assert.deepEqual(go('next'), { highlight: 'c1' });
  assert.deepEqual(go('previous'), { highlight: 'c2' });
  assert.deepEqual(go('down'), { highlight: 'c1' });
  assert.deepEqual(go('down', { highlighted: 'c2' }), { open: 'c2', entryId: null });
  assert.deepEqual(go('next', { highlighted: 'c2' }), { highlight: 'c1' });
  assert.deepEqual(go('previous', { highlighted: 'c1' }), { highlight: 'c2' });
  assert.equal(go('next', { highlighted: 'c1', challenges: [challenges[0]] }), null);
  assert.equal(go('up', { highlighted: 'c2' }), null);
  assert.equal(go('next', { challenges: [] }), null);

  assert.deepEqual(go('next', inside(null)), { open: 'c2', entryId: null });
  assert.deepEqual(go('up', inside(null, 'c2')), { home: true, highlight: 'c2' });
  assert.deepEqual(go('up', inside(null, 'completed')), { home: true, highlight: 'c1' });
  assert.deepEqual(go('down', inside(null)), { open: 'c1', entryId: 'unit' });
  assert.equal(go('down', inside(null, 'c2')), null);

  assert.deepEqual(go('down', inside('unit')), { open: 'c1', entryId: 'inner' });
  assert.deepEqual(go('down', { ...inside('unit'), lastVisited: new Map([['unit', 'b']]) }), { open: 'c1', entryId: 'b' });
  assert.deepEqual(go('down', { ...inside('unit'), lastVisited: new Map([['unit', 'gone']]) }), { open: 'c1', entryId: 'inner' });
  assert.equal(go('down', inside('puzzle')), null);
  assert.deepEqual(go('up', inside('puzzle')), { open: 'c1', entryId: 'inner' });
  assert.deepEqual(go('up', inside('unit')), { open: 'c1', entryId: null });
  assert.deepEqual(go('next', inside('b')), { open: 'c1', entryId: 'a' });
  assert.deepEqual(go('next', inside('a')), { open: 'c1', entryId: 'inner' });
  assert.deepEqual(go('previous', inside('inner')), { open: 'c1', entryId: 'a' });
  assert.equal(go('next', inside('puzzle')), null);
  assert.deepEqual(go('next', inside(null, 'c2')), { open: 'c1', entryId: null });
  assert.deepEqual(go('previous', inside(null, 'c1')), { open: 'c2', entryId: null });
});
