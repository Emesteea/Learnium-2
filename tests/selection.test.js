import test from 'node:test';
import assert from 'node:assert/strict';
import { nextIndex, rangeBetween, revealDelta } from '../src/core/selection-nav.js';
import { collectBranch, fallbackType, planChallengeDuplicate, planCopy, planDuplicate, planMove } from '../src/core/syllabus/data/transfer.js';

const entry = (id, type, challengeId, parentId = null, extra = {}) => ({ id, type, challengeId, parentId, title: id, sortOrder: 0, originalOrder: 0, ...extra });
const data = {
  challenges: [{ id: 'c1', moduleId: 'chess' }, { id: 'c2', moduleId: 'chess' }, { id: 'g1', moduleId: 'general-learning' }],
  entries: [
    entry('folder-001', 'item', 'c1'),
    entry('note-00001', 'note', 'c1', 'folder-001', { completed: true, assetId: 'asset-0001' }),
    entry('gone-00001', 'note', 'c1', 'folder-001', { deletedAt: '2026-01-01' }),
    entry('folder-002', 'item', 'c1', null, { sortOrder: 1 }),
    entry('puzzle-001', 'puzzle', 'c1', 'folder-002'),
    entry('target-001', 'item', 'g1'),
  ],
  sessions: [{ id: 's1', entryId: 'note-00001', challengeId: 'c1', moduleId: 'chess' }],
  annotations: [{ id: 'annotation-1', entryId: 'note-00001', challengeId: 'c1' }],
  settings: [{ key: 'chess-asset:c1:asset-0001', value: { id: 'asset-0001', challengeId: 'c1', entryId: 'note-00001', base64: 'AAAA' } }],
};

test('arrow keys follow lists and grids', () => {
  const boxes = Array.from({ length: 5 }, (_, i) => ({ left: (i % 3) * 100, top: Math.floor(i / 3) * 100, width: 90, height: 90, bottom: Math.floor(i / 3) * 100 + 90 }));
  assert.equal(nextIndex(boxes, 1, 'ArrowDown'), 2);
  assert.equal(nextIndex(boxes, 1, 'ArrowRight'), 1);
  assert.equal(nextIndex(boxes, 1, 'ArrowRight', true), 2);
  assert.equal(nextIndex(boxes, 1, 'ArrowDown', true), 4);
  assert.equal(nextIndex(boxes, 2, 'ArrowDown', true), 4);
  assert.equal(nextIndex(boxes, 3, 'ArrowUp', true), 0);
  assert.equal(nextIndex(boxes, 3, 'End', true), 4);
  assert.deepEqual(rangeBetween(['a', 'b', 'c'], 'c', 'a'), ['a', 'b', 'c']);
});

test('moving carries contents, history, and attachments', () => {
  assert.deepEqual(collectBranch(data.entries, ['folder-001', 'note-00001']).roots.map((e) => e.id), ['folder-001']);
  const plan = planMove(data, ['folder-001'], { challengeId: 'g1', parentId: 'target-001' });
  assert.equal(plan.writes.entries.length, 3);
  assert.ok(plan.writes.entries.every((e) => e.challengeId === 'g1' && e.moduleId === 'general-learning'));
  assert.equal(plan.writes.entries[0].parentId, 'target-001');
  assert.equal(plan.writes.sessions[0].challengeId, 'g1');
  assert.equal(plan.writes.annotations[0].challengeId, 'g1');
  assert.deepEqual(plan.deletes.settings, ['chess-asset:c1:asset-0001']);
  assert.equal(plan.writes.settings[0].key, 'general-learning-asset:g1:asset-0001');
});

test('specialised tools stay in their module and Items cannot enter themselves', () => {
  assert.throws(() => planMove(data, ['folder-002'], { challengeId: 'g1' }), /only works in chess/);
  assert.equal(planMove(data, ['folder-002'], { challengeId: 'c2' }).writes.entries.length, 2);
  assert.throws(() => planMove(data, ['folder-001'], { challengeId: 'c1', parentId: 'folder-001' }), /inside itself/);
});

test('duplicates get new identities and start incomplete', () => {
  const plan = planDuplicate(data, ['folder-001']);
  const [copy] = plan.created;
  const root = plan.writes.entries.find((e) => e.id === copy);
  const child = plan.writes.entries.find((e) => e.parentId === copy);
  const asset = plan.writes.settings[0].value;
  assert.equal(root.title, 'folder-001 (copy)');
  assert.equal(root.sortOrder, 1);
  assert.equal(child.completed, false);
  assert.equal(child.assetId, asset.id);
  assert.equal(asset.entryId, child.id);
  assert.equal(plan.writes.annotations[0].entryId, child.id);
  assert.equal(plan.writes.sessions, undefined);
});

test('unknown types get readable labels', () => {
  assert.equal(fallbackType('study_task').label, 'Study task');
  assert.equal(fallbackType('activity').plural, 'Activities');
});

test('copies go to another challenge under the same rules as moves', () => {
  const plan = planCopy(data, ['folder-001'], { challengeId: 'g1', parentId: 'target-001' });
  const [root, child] = plan.writes.entries;
  assert.ok(!root.title.includes('(copy)'));
  assert.equal(root.parentId, 'target-001');
  assert.equal(child.challengeId, 'g1');
  assert.equal(child.moduleId, 'general-learning');
  assert.equal(child.completed, false);
  assert.match(plan.writes.settings[0].key, /^general-learning-asset:g1:/);
  assert.equal(plan.writes.annotations[0].challengeId, 'g1');
  assert.throws(() => planCopy(data, ['folder-002'], { challengeId: 'g1' }), /only works in chess/);
  assert.equal(planCopy(data, ['folder-001'], { challengeId: 'c1' }).created.length, 1);
});

test('a duplicated challenge starts fresh and independent', () => {
  const source = {
    ...data,
    challenges: [{ id: 'c1', moduleId: 'chess', title: 'Openings', pinned: true, completed: true, completedAt: 'x', communityPublication: { listingId: 'l' }, sortOrder: 0 }],
    settings: [...data.settings, { key: 'module:chess:c1', value: { version: 1, sorts: { root: 'manual', 'folder-001': 'title-asc' } } }],
  };
  const plan = planChallengeDuplicate(source, ['c1']);
  const twin = plan.writes.challenges[0];
  assert.equal(twin.title, 'Openings (copy)');
  assert.equal(twin.completed, false);
  assert.ok(!twin.pinned && !twin.communityPublication && !twin.completedAt);
  assert.equal(plan.writes.entries.length, 4);
  assert.ok(plan.writes.entries.every((e) => e.challengeId === twin.id && !e.completed));
  const doc = plan.writes.settings.find((row) => row.key === `module:chess:${twin.id}`);
  assert.equal(doc.value.sorts[plan.writes.entries[0].id], 'title-asc');
  assert.equal(plan.writes.sessions, undefined);
});

test('revealing leaves room at the edges and shows contents', () => {
  const view = { top: 0, bottom: 500 };
  assert.equal(revealDelta({ top: 100, bottom: 140 }, view, 50), 0);
  assert.equal(revealDelta({ top: 440, bottom: 480 }, view, 50), 30);
  assert.equal(revealDelta({ top: 20, bottom: 60 }, view, 50), -30);
  assert.equal(revealDelta({ top: 300, bottom: 340, extent: 500 }, view, 50), 50);
  assert.equal(revealDelta({ top: 300, bottom: 340, extent: 2000 }, view, 50), 250);
});
