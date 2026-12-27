import test from 'node:test';
import assert from 'node:assert/strict';
import { CHALLENGE_PACKAGE_FORMAT, readChallengePackage } from '../src/core/challenge-package-read.js';

test('challenge packages reject unknown formats and damaged files', () => {
  assert.throws(() => readChallengePackage({ format: 'other' }), /not a Learnium challenge package/);
  assert.throws(
    () => readChallengePackage({ format: CHALLENGE_PACKAGE_FORMAT, formatVersion: 99, moduleId: 'chess', data: { challenges: [{ id: 'a' }] } }),
    /newer version/,
  );
});
