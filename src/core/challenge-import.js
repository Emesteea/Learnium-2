import { restoreExportedFile } from './storage-manager.js';
import { getModule, unavailableDisciplineMessage } from './modules.js';
import { prepareChallengeImport } from './module-guide/import.js';
import { ITEM_ELSEWHERE, ITEM_FORMAT } from './module-guide/template.js';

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

  if (parsed?.format === ITEM_FORMAT) throw new Error(ITEM_ELSEWHERE);
  // Files written from the AI template carry none of the marks Learnium adds to its own exports.
  const rows = parsed?.data?.challenges;
  const generated = parsed?.format === 'chess-notebook-backup' && !parsed.appVersion && !parsed.createdAt && !parsed.profile
    && Array.isArray(rows) && rows.length === 1 && rows[0]?.moduleId && !rows[0].createdAt && !parsed.data.sessions;
  const backup = parsed && !generated && ['chess-notebook-backup', 'learnium-2-profiles-backup'].includes(parsed.format);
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
  // The caller confirms the details before anything is saved.
  return { kind: 'review', prepared: prepareChallengeImport(text, module, { lenient: true }) };
}
