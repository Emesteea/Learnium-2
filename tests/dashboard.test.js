import test from 'node:test';
import assert from 'node:assert/strict';
import { globalDashboard, moduleColor } from '../src/core/dashboard.js';

test('homepage module progress uses coloured circles in a wrapping list', () => {
  const html = globalDashboard([
    { id: 'c1', moduleId: 'chess', completed: true },
    { id: 'c2', moduleId: 'chess', completed: false },
    { id: 'g1', moduleId: 'general-learning', completed: false },
  ], { challenges: [], entries: [], sessions: [] });

  assert.match(html, /dashboard-module-circles/);
  assert.match(html, /dashboard-ring-module/);
  assert.match(html, /--module-color:#2f6f4e/);
  assert.match(html, /--module-color:#3d6ea8/);
  assert.doesNotMatch(html, /type-stat-track/);
  assert.equal(moduleColor('chess'), '#2f6f4e');
  assert.equal(moduleColor('unknown-module').startsWith('hsl('), true);
});
