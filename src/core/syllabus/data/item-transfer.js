import { getAll } from '../../db.js';
import { downloadBackupPayload, scheduleAutomaticBackup, validateProfileData } from '../../backup.js';
import { exportBranch, importBranch, loadPublishableChallenge, MAX_PACKAGE_BYTES } from '../../community/package.js';
import { disciplineName } from '../../challenge-filters.js';
import { getChallengeModuleId, getModule } from '../../modules.js';
import { getProfile } from '../../profiles.js';
import { dateNow, nextOrder, safeFilename } from '../../utils.js';
import { prepareTopicImport, readItemFile } from '../../module-guide/import.js';
import { ITEM_FORMAT, ITEM_VERSION } from '../../module-guide/template.js';
import { commit } from './storage.js';
import { collectBranch, incompatibility } from './transfer.js';

// Exporting one Item to a file and importing an Item file into a challenge.

export async function exportItem(challengeId, id) {
  const loaded = await loadPublishableChallenge(challengeId);
  const branch = collectBranch(loaded.data.entries, [id]);
  const root = branch.roots[0];
  if (root?.type !== 'item') throw new Error('This Item is no longer available.');
  const payload = { format: ITEM_FORMAT, formatVersion: ITEM_VERSION, kind: 'exported', moduleId: loaded.module.id, exportedAt: dateNow(), data: await exportBranch(loaded, branch) };
  if (new TextEncoder().encode(JSON.stringify(payload)).length > MAX_PACKAGE_BYTES - 1024 * 1024) throw new Error('This Item is too large to export. Export a smaller Item inside it.');
  downloadBackupPayload(payload, `learnium-2-item-${safeFilename(root.title || 'item')}.json`);
  return payload;
}

export async function prepareItemImport(text, challenge) {
  const module = getModule(getChallengeModuleId(challenge));
  const source = readItemFile(text);
  if (source.kind === 'generated') return { kind: 'generated', annotations: [], settings: [], ...prepareTopicImport(source, module, challenge.id) };
  const from = getModule(source.moduleId);
  if (!from?.community) throw new Error('This Item comes from a discipline that is not available.');
  const content = await importBranch(from.id, source.data, challenge.id);
  const roots = content.entries.filter((entry) => !entry.parentId);
  if (roots.length !== 1 || roots[0].type !== 'item') throw new Error('An Item file must contain exactly one main Item.');
  const reason = incompatibility({ roots, all: content.entries }, { moduleId: from.id }, challenge, {
    moduleName: disciplineName,
    typeName: (type) => from.community.types.find((row) => row.id === type)?.label || type,
  });
  if (reason) throw new Error(reason);
  if (from.id !== module.id) {
    content.entries = content.entries.map(({ systemId, ...entry }) => ({ ...entry, ...(module.community?.identify?.(entry) || { moduleId: module.id }) }));
    content.settings = content.settings.map((row) => ({ ...row, key: row.key.replace(/^[^:]+:/, `${module.id}-asset:`) }));
  }
  return { kind: 'exported', needsWrap: false, ...content };
}

export async function saveItemImport(prepared, challengeId, parentId, title) {
  if (getProfile()?.deleted) throw new Error('This profile has been deleted.');
  const [challenges, existing] = await Promise.all([getAll('challenges'), getAll('entries')]);
  const challenge = challenges.find((row) => row.id === challengeId && !row.deletedAt);
  if (!challenge) throw new Error('That challenge is no longer available.');
  const parent = parentId ? existing.find((row) => row.id === parentId && !row.deletedAt && row.type === 'item' && row.challengeId === challengeId) : null;
  if (parentId && !parent) throw new Error('That Item is no longer available.');
  const siblings = existing.filter((row) => row.challengeId === challengeId && (row.parentId || null) === (parentId || null) && !row.deletedAt);
  const root = prepared.entries.find((entry) => !entry.parentId);
  const entries = prepared.entries.map((entry) => (entry === root
    ? { ...entry, title: title.trim() || entry.title, parentId: parentId || null, sortOrder: nextOrder(siblings, 'sortOrder'), originalOrder: nextOrder(siblings, 'originalOrder') }
    : entry));
  // Validate with the destination's ancestors so that the tree is complete.
  const ancestors = [];
  for (let up = parent; up && !ancestors.includes(up); up = existing.find((row) => row.id === up.parentId)) ancestors.push(up);
  const checked = await validateProfileData(structuredClone({
    challenges: [challenge], entries: [...ancestors.map(({ assetId, ...row }) => row), ...entries],
    annotations: prepared.annotations, settings: prepared.settings,
  }));
  const ids = new Set(entries.map((entry) => entry.id));
  await commit({ entries: checked.entries.filter((row) => ids.has(row.id)), annotations: checked.annotations, settings: checked.settings });
  scheduleAutomaticBackup();
  return root.id;
}
