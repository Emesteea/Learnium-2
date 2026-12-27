import { copyChallengeData, selectChallenges } from './challenge-data.js';
import { getModule } from './modules.js';
import { getCurrentProfileId, getWorkspaceId } from './profiles.js';
import { workspaceTransaction } from './workspace-data.js';
import { DATA_STORES, isPortable, notifyChange, primaryKey, queueRow } from './sync/tracking.js';
import { CHALLENGE_PACKAGE_FORMAT, CHALLENGE_PACKAGE_VERSION, readChallengePackage } from './challenge-package-read.js';

export { CHALLENGE_PACKAGE_FORMAT, CHALLENGE_PACKAGE_VERSION, readChallengePackage };

export function buildChallengePackage(data, challengeId) {
  const selected = selectChallenges(data, [challengeId]);
  const challenge = selected.challenges.find((row) => row.id === challengeId && !row.deletedAt);
  if (!challenge) throw new Error('This challenge is no longer available.');
  const moduleId = challenge.moduleId || 'chess';
  if (!getModule(moduleId)) throw new Error('This challenge belongs to a discipline that is not available.');
  return {
    format: CHALLENGE_PACKAGE_FORMAT,
    formatVersion: CHALLENGE_PACKAGE_VERSION,
    exportedAt: new Date().toISOString(),
    moduleId,
    challenge: {
      title: challenge.title || 'Untitled challenge',
      description: challenge.description || '',
      objective: challenge.objective || '',
    },
    data: selected,
  };
}

export async function importChallengePackage(input, expectedModuleId = '') {
  const pack = readChallengePackage(input);
  if (!getModule(pack.moduleId)) {
    throw new Error('This package belongs to a discipline that is not available in this version of Learnium.');
  }
  if (expectedModuleId && pack.moduleId !== expectedModuleId) {
    throw new Error('Import this challenge into the matching discipline.');
  }
  const copied = copyChallengeData(pack.data, pack.challenge.id);
  for (const challenge of copied.challenges) {
    challenge.title = String(pack.preview.title || challenge.title || 'Imported challenge').replace(/ \(restored copy\)$/, '');
    challenge.moduleId = pack.moduleId;
    delete challenge.community;
    delete challenge.communityPublication;
  }
  const workspace = getWorkspaceId();
  const profile = getCurrentProfileId();
  await workspaceTransaction(workspace, profile, 'readwrite', (data, tx) => {
    for (const store of DATA_STORES) {
      for (const row of copied[store] || []) {
        const id = primaryKey(store, row);
        const existing = (data[store] || []).some((item) => primaryKey(store, item) === id);
        if (existing) throw new Error('The imported challenge conflicts with existing content. Your existing data has been kept.');
        tx.objectStore(store).put(row);
        if (isPortable(store, id)) tx.objectStore('settings').put(queueRow(store, id));
      }
    }
    return copied.challenges[0]?.id;
  });
  notifyChange({ type: 'local' });
  return copied.challenges[0];
}

export function downloadChallengePackage(pack, fileName) {
  const blob = new Blob([JSON.stringify(pack)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
