import { isSharedType } from '../utils/index.js';

// Removes module-specific data that older versions attached to shared tools.
// The result depends only on the records themselves, so running it again changes nothing.
export function cleanSharedEntry(entry, rules) {
  if (!rules || !entry || !isSharedType(entry.type)) return entry;
  const fields = (rules.fields || []).filter((field) => Object.hasOwn(entry, field));
  if (!fields.length) return entry;
  const cleaned = { ...entry };
  for (const field of fields) delete cleaned[field];
  return cleaned;
}

export function cleanSharedTools(data, moduleId, rules) {
  if (!rules) return data;
  const challenges = new Set((data.challenges || []).filter((row) => row.moduleId === moduleId).map((row) => row.id));
  if (!challenges.size) return data;
  const entries = data.entries || [];
  const byId = new Map(entries.filter((row) => challenges.has(row.challengeId)).map((row) => [row.id, row]));
  data.entries = entries.map((row) => (challenges.has(row.challengeId) ? cleanSharedEntry(row, rules) : row));
  if (rules.sessions?.length && data.sessions) {
    data.sessions = data.sessions.filter((session) => {
      if (!challenges.has(session.challengeId)) return true;
      const owner = byId.get(session.entryId);
      if (!owner || owner.challengeId !== session.challengeId) return true;
      return !rules.sessions.some((rule) => session.kind === rule.kind && owner.type === rule.entryType);
    });
  }
  return data;
}

export function cleanModuleData(data, modules) {
  for (const module of modules) {
    if (module.data?.outdatedSharedTools) cleanSharedTools(data, module.id, module.data.outdatedSharedTools);
  }
  return data;
}
