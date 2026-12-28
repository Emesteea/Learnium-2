import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BRANDING, getBranding } from '../src/core/branding.js';

test('default branding keeps the current Learnium 2 identity', () => {
  assert.equal(DEFAULT_BRANDING.name, 'Learnium 2');
  assert.equal(DEFAULT_BRANDING.tagline, 'Multi-Learning Platform');
  assert.equal(getBranding().name, 'Learnium 2');
});
