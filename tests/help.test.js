import test from 'node:test';
import assert from 'node:assert/strict';
import { filterHelpTopics } from '../src/core/help.js';

test('help search finds matching topics and ignores unrelated ones', () => {
  const backup = filterHelpTopics('backup');
  assert.equal(backup.some((topic) => topic.id === 'backup'), true);
  assert.equal(filterHelpTopics('zzzz-not-a-topic').length, 0);
  assert.equal(filterHelpTopics('').length > 3, true);
  assert.equal(filterHelpTopics('snippet').some((topic) => topic.id === 'web'), true);
  assert.equal(filterHelpTopics('analyse').some((topic) => topic.id === 'chess'), true);
});
