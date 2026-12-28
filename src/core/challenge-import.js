import { restoreExportedFile } from './storage-manager.js';
import { getModule, unavailableDisciplineMessage } from './modules.js';
import { prepareChallengeImport, saveChallengeImport } from './module-guide/import.js';

const MAX_FILE = 15 * 1024 * 1024;

function refresh() {
  window.dispatchEvent(new Event('learnium-storage-data-changed'));
}

export async function importChallengeFile(file) {
  if (!file) throw new Error('Choose a challenge file.');
  if (file.size > MAX_FILE) throw new Error('This file is too large to import.');
  const text = await file.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { parsed = null; }

  const backup = parsed && ['chess-notebook-backup', 'learnium-2-profiles-backup'].includes(parsed.format);
  if (backup) {
    try {
      const result = await restoreExportedFile(new File([text], file.name || 'challenge.json', { type: 'application/json' }));
      refresh();
      return { kind: 'restore', ...result };
    } catch (error) {
      const single = parsed.format === 'chess-notebook-backup' && Array.isArray(parsed.data?.challenges) && parsed.data.challenges.length === 1;
      if (!single) throw error;
    }
  }

  const moduleId = parsed?.data?.challenges?.[0]?.moduleId || 'chess';
  const module = getModule(moduleId);
  if (!module) throw new Error(unavailableDisciplineMessage(moduleId));
  const prepared = prepareChallengeImport(text, module);
  const challenge = await saveChallengeImport(prepared);
  refresh();
  return { kind: 'import', challenge, restored: 1, copied: 0, skipped: 0 };
}
