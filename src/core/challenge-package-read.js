export const CHALLENGE_PACKAGE_FORMAT = 'learnium-challenge-package';
export const CHALLENGE_PACKAGE_VERSION = 1;

const DATA_STORES = ['challenges', 'entries', 'sessions', 'annotations', 'settings', 'imports'];

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function readChallengePackage(input) {
  if (!isObject(input) || input.format !== CHALLENGE_PACKAGE_FORMAT) {
    throw new Error('This file is not a Learnium challenge package.');
  }
  if (input.formatVersion !== CHALLENGE_PACKAGE_VERSION) {
    throw new Error('This challenge package was created by a newer version of Learnium. Reload the app and try again.');
  }
  if (typeof input.moduleId !== 'string' || !/^[a-z][a-z0-9-]*$/.test(input.moduleId)) {
    throw new Error('This package belongs to a discipline that is not available in this version of Learnium.');
  }
  if (!isObject(input.data) || !Array.isArray(input.data.challenges) || input.data.challenges.length !== 1) {
    throw new Error('This challenge package is incomplete or damaged.');
  }
  const challenge = input.data.challenges[0];
  if (!isObject(challenge) || typeof challenge.id !== 'string' || !challenge.id) {
    throw new Error('This challenge package is missing its challenge record.');
  }
  if ((challenge.moduleId || input.moduleId) !== input.moduleId) {
    throw new Error('This package’s discipline does not match its challenge.');
  }
  for (const store of DATA_STORES) {
    if (input.data[store] != null && !Array.isArray(input.data[store])) {
      throw new Error('This challenge package is incomplete or damaged.');
    }
  }
  const entries = input.data.entries || [];
  if (entries.some((entry) => entry.challengeId && entry.challengeId !== challenge.id)) {
    throw new Error('This package contains content that does not belong to the challenge.');
  }
  return {
    moduleId: input.moduleId,
    challenge,
    data: Object.fromEntries(DATA_STORES.map((store) => [store, input.data[store] || []])),
    preview: {
      title: input.challenge?.title || challenge.title || 'Untitled challenge',
      entries: entries.filter((entry) => !entry.deletedAt).length,
      attachments: (input.data.settings || []).filter((row) => String(row.key || '').includes('-asset:')).length,
    },
  };
}
