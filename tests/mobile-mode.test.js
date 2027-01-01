import test from 'node:test';
import assert from 'node:assert/strict';
import { modeForWidth } from '../src/core/mobile-mode.js';

test('desktop widths do not enter Study or Prepare', () => {
  assert.equal(modeForWidth(861, 'study'), null);
  assert.equal(modeForWidth(1440, 'prepare'), null);
});

test('phones and tablets default to Study and can remember Prepare', () => {
  assert.equal(modeForWidth(390, 'study'), 'study');
  assert.equal(modeForWidth(860, ''), 'study');
  assert.equal(modeForWidth(760, 'prepare'), 'prepare');
});

test('admin stays outside Study and Prepare', () => {
  assert.equal(modeForWidth(390, 'study', '#/admin'), null);
  assert.equal(modeForWidth(390, 'prepare', '#/admin/announcements'), null);
});
