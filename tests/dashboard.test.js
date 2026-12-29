import test from 'node:test';
import assert from 'node:assert/strict';
import { getLearningProgress } from '../src/core/syllabus/dashboard.js';
import { registerModules } from '../src/core/modules.js';
import { dashboardSummary, globalDashboard } from '../src/core/dashboard.js';
import { MODULE_COLORS } from '../src/core/module-colors.js';

const progress = (challenge, data) => getLearningProgress(data.entries.filter((entry) => entry.challengeId === challenge.id));
registerModules([['general-learning', 'General'], ['chess', 'Chess'], ['web-development', 'Web Development']].map(([id, name]) => ({
  id, name, version: '1.0.0', open() {}, createChallenge() {}, getProgress: progress,
})));

const NOW = Date.parse('2026-12-28T12:00:00.000Z');
const data = (values = {}) => ({ challenges: [], entries: [], sessions: [], annotations: [], moduleData: {}, ...values });
const challenge = (id, moduleId, values = {}) => ({ id, moduleId, title: id, updatedAt: '2026-12-01T00:00:00.000Z', ...values });
const shown = (html) => [...html.matchAll(/data-dashboard-module="([^"]+)"/g)].map((match) => match[1]);

test('a profile without challenges has no dashboard', () => {
  assert.equal(globalDashboard([], data()), '');
});

test('one used module gets a single panel in its own colour', () => {
  const html = globalDashboard([challenge('c1', 'chess')], data());
  assert.match(html, /is-single/);
  assert.match(html, /Chess/);
  assert.ok(html.includes(`--module-color:${MODULE_COLORS.chess}`));
  assert.deepEqual(shown(html), []);
  assert.doesNotMatch(html, /General|Web Development/);
});

test('only used modules appear, including those with only completed challenges', () => {
  const html = globalDashboard([challenge('c1', 'chess', { completed: true }), challenge('g1', 'general-learning')], data());
  assert.deepEqual(shown(html).sort(), ['chess', 'general-learning']);
  assert.match(html, /Overall learning progress/);
  assert.match(html, /1\/1 complete/);
});

test('seven or more modules show the six used most recently until expanded', () => {
  const challenges = Array.from({ length: 7 }, (_, i) => challenge(`c${i}`, `module-${i}`, { updatedAt: `2026-12-0${i + 1}T00:00:00.000Z` }));
  const sessions = [{ id: 's', challengeId: 'c0', startedAt: '2026-12-20T00:00:00.000Z', durationSeconds: 60 }];
  const short = globalDashboard(challenges, data({ sessions }));
  assert.deepEqual(shown(short), ['module-0', 'module-6', 'module-5', 'module-4', 'module-3', 'module-2']);
  assert.match(short, /Show all 7 modules/);
  const full = globalDashboard(challenges, data({ sessions }), { showAll: true });
  assert.equal(shown(full).length, 7);
  assert.match(full, /Show fewer/);
});

test('totals cover entries and practice time for current challenges only', () => {
  const entry = (id, completed) => ({ id, challengeId: 'g1', parentId: null, type: 'note', title: id, completed, sortOrder: 0 });
  const summary = dashboardSummary([challenge('g1', 'general-learning')], data({
    entries: [entry('a', true), entry('b', false)],
    sessions: [
      { id: '1', challengeId: 'g1', completedAt: '2026-12-27T00:00:00.000Z', durationSeconds: 600 },
      { id: '2', entryId: 'a', startedAt: '2026-11-01T00:00:00.000Z', durationSeconds: 1200 },
      { id: '3', challengeId: 'g1', startedAt: '2026-12-27T00:00:00.000Z' },
      { id: '4', challengeId: 'deleted', completedAt: '2026-12-27T00:00:00.000Z', durationSeconds: 5000 },
    ],
  }), NOW);
  assert.deepEqual(summary.entries, { completed: 1, total: 2 });
  assert.deepEqual(summary.practice, { total: 1800, week: 600 });
  assert.equal(summary.percent, 50);
});

test('activity, streaks, and attention come from saved sessions and dates', () => {
  const now = new Date(2026, 11, 28, 12).getTime();
  const ago = (days) => new Date(2026, 11, 28 - days, 10).toISOString();
  const summary = dashboardSummary([
    challenge('late', 'general-learning', { targetDate: '2026-12-25', updatedAt: ago(1) }),
    challenge('soon', 'chess', { targetDate: '2026-12-30', updatedAt: ago(40) }),
    challenge('idle', 'chess', { updatedAt: ago(20) }),
    challenge('done', 'chess', { completed: true, targetDate: '2026-01-01', updatedAt: ago(90) }),
  ], data({
    sessions: [1, 2, 10, 11, 12, 40].map((days) => ({ id: `s${days}`, challengeId: 'late', completedAt: ago(days), durationSeconds: 60 })),
  }), now);
  assert.equal(summary.activity.sessions, 6);
  assert.equal(summary.activity.month, 300);
  assert.equal(summary.activity.activeDays, 5);
  assert.equal(summary.activity.streak, 2);
  assert.equal(summary.activity.longestStreak, 3);
  assert.equal(summary.activity.days.at(-2).sessions, 1);
  assert.equal(summary.activity.recent.length, 5);
  assert.deepEqual(summary.attention.map((row) => [row.id, row.kind]), [['late', 'overdue'], ['soon', 'upcoming'], ['idle', 'idle']]);
  assert.equal(summary.challenges.at(-1).id, 'done');
  assert.equal(summary.modules.find((module) => module.id === 'general-learning').practice, 360);
});
