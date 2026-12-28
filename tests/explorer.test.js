import test from 'node:test';
import assert from 'node:assert/strict';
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
