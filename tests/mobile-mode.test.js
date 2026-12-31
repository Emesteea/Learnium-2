import test from 'node:test';
import assert from 'node:assert/strict';
import { mobileNeedsBackTrap, modeForWidth } from '../src/core/mobile-mode.js';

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

test('mobile system back steps through in-app pages and leaves hash routes to the browser', () => {
  assert.equal(mobileNeedsBackTrap({ mobile: true, admin: false, hash: '', overlay: false, hasBack: true }), true);
  assert.equal(mobileNeedsBackTrap({ mobile: true, admin: false, hash: '', overlay: true, hasBack: false }), true);
  assert.equal(mobileNeedsBackTrap({ mobile: true, admin: false, hash: '#/community/challenge/1', overlay: false, hasBack: true }), false);
  assert.equal(mobileNeedsBackTrap({ mobile: false, admin: false, hash: '', overlay: false, hasBack: true }), false);
  assert.equal(mobileNeedsBackTrap({ mobile: true, admin: true, hash: '', overlay: false, hasBack: true }), false);
});
