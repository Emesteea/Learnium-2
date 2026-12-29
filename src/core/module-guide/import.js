import { dateNow, nextOrder, uid } from '../utils.js';
import { checkJson } from '../community/content.js';
import { fail, isObject, list, str } from './fields.js';
import { EXPORT_FORMAT, EXPORT_VERSION, guideTools, ITEM_ELSEWHERE, ITEM_FORMAT, ITEM_VERSION } from './template.js';

const MAX_ENTRIES = 2000;
const MAX_LENGTH = 5 * 1024 * 1024;
const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'];

function jsonObjectAt(text, start) {
  if (text[start] !== '{') return null;
  let depth = 0;
  let quote = false;
  let escape = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') quote = false;
      continue;
    }
    if (ch === '"') { quote = true; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

function challengeJson(text) {
  const marker = /\{\s*"format"\s*:/.exec(text);
  if (marker) {
    const object = jsonObjectAt(text, marker.index);
    if (object) return object;
  }
  if (text.startsWith('{')) return text;
  const start = text.indexOf('{');
  const object = start === -1 ? null : jsonObjectAt(text, start);
  if (object) return object;
  const end = text.lastIndexOf('}');
  return start !== -1 && end > start ? text.slice(start, end + 1) : text;
}

export const MAX_ITEM_LENGTH = 15 * 1024 * 1024;

export function parseChallengeText(input, limit = MAX_LENGTH) {
  const text = String(input || '').trim();
  if (!text) fail('Paste the challenge JSON or choose a file first.');
  if (text.length > limit) fail(limit === MAX_LENGTH ? 'This challenge is too large to import.' : 'This Item is too large to import.');
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const body = challengeJson(fenced ? fenced[1].trim() : text);
  try {
    return JSON.parse(body);
  } catch (error) {
    fail(`This is not valid JSON. Make sure the whole response was copied. (${error.message})`);
  }
}

function date(source, key) {
  const value = str(source, key);
  if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(`"${key}" must use the YYYY-MM-DD format.`);
  return value;
}

function label(entry, index) {
  const title = isObject(entry) && typeof entry.title === 'string' && entry.title.trim() ? ` "${entry.title.trim()}"` : '';
  return `Entry ${index + 1}${title}`;
}

// Convert a challenge in the export format into new records for this profile.
// With `lenient`, fixable challenge details are left empty and listed in `warnings`.
export function prepareChallengeImport(input, module, { lenient = false } = {}) {
  const source = typeof input === 'string' ? parseChallengeText(input) : input;
  if (!isObject(source)) fail('The challenge must be a JSON object.');
  checkJson(source);
  if (source.format === ITEM_FORMAT) fail(ITEM_ELSEWHERE);
  if (source.format !== EXPORT_FORMAT) fail(`"format" must be "${EXPORT_FORMAT}". Use the template on this page.`);
  if (source.formatVersion !== EXPORT_VERSION) fail(`"formatVersion" must be ${EXPORT_VERSION}.`);
  if (!isObject(source.data)) fail('"data" must be an object.');
  const challenges = list(source.data, 'challenges', { required: true });
  if (challenges.length !== 1) fail('Import one challenge at a time. Use Restore in Storage Manager for a full backup.');
  const original = challenges[0];
  if (!isObject(original)) fail('The challenge must be an object.');
  if (original.moduleId !== module.id) {
    fail(`This challenge uses the module "${original.moduleId || 'unknown'}". Open that module's page, or set "moduleId" to "${module.id}".`);
  }
  const now = dateNow();
  const warnings = [];
  const detail = (name, read) => {
    if (!lenient) return read();
    try { return read(); } catch { warnings.push(name); return ''; }
  };
  const day = (key) => {
    const value = date(original, key);
    if (lenient && value && Number.isNaN(Date.parse(value))) fail('Invalid date.');
    return value;
  };
  let challenge;
  try {
    const category = detail('category', () => str(original, 'category'));
    const difficulty = detail('difficulty', () => {
      const value = str(original, 'difficulty').toLowerCase();
      if (value && !DIFFICULTIES.includes(value)) fail(`"difficulty" must be one of: ${DIFFICULTIES.join(', ')}.`);
      return value;
    });
    challenge = {
      id: uid(), moduleId: module.id,
      title: detail('name', () => str(original, 'title', { required: true })),
      description: detail('description', () => str(original, 'description')),
      objective: detail('objective', () => str(original, 'objective')),
      startDate: detail('start date', () => day('startDate')),
      targetDate: detail('target date', () => day('targetDate')),
      completed: false, completedAt: null, sortOrder: 0, originalOrder: 0,
      createdAt: now, updatedAt: now, version: 1,
      ...(category ? { category } : {}),
      ...(difficulty ? { difficulty } : {}),
    };
  } catch (error) {
    fail(`Challenge: ${error.message}`);
  }

  const { entries, counts } = prepareEntries(source.data, module, challenge.id, { id: original.id }, now);
  return {
    data: {
      challenges: [challenge], entries, sessions: [], annotations: [], imports: [],
      settings: module.community?.document?.(challenge.id) || [],
    },
    counts,
    warnings,
  };
}

// Applies the details chosen in the creation form.
export function withChallengeDetails(prepared, fields) {
  const data = structuredClone(prepared.data);
  const challenge = data.challenges[0];
  for (const key of ['title', 'description', 'objective', 'startDate', 'targetDate']) challenge[key] = String(fields[key] || '').trim();
  if (!challenge.title) fail('Challenge name is required.');
  for (const key of ['category', 'difficulty']) {
    const value = String(fields[key] || '').trim();
    if (value) challenge[key] = value; else delete challenge[key];
  }
  return { ...prepared, data };
}

// Reads the envelope of an Item file.
export function readItemFile(input) {
  const source = typeof input === 'string' ? parseChallengeText(input, MAX_ITEM_LENGTH) : input;
  if (!isObject(source)) fail('The Item must be a JSON object.');
  checkJson(source);
  if (source.format === EXPORT_FORMAT || source.format === 'learnium-2-profiles-backup') fail('This file contains whole challenges. Use Import challenge on My challenges, or ask the AI for a single topic.');
  if (source.format !== ITEM_FORMAT) fail(`"format" must be "${ITEM_FORMAT}". Use the single-topic template.`);
  if (source.formatVersion !== ITEM_VERSION) fail(`"formatVersion" must be ${ITEM_VERSION}.`);
  if (!['generated', 'exported'].includes(source.kind)) fail('"kind" must be "generated".');
  if (!isObject(source.data)) fail('"data" must be an object.');
  return source;
}

// Entries for one generated topic. `needsWrap` is true when there is not exactly one main Item.
export function prepareTopicImport(input, module, challengeId) {
  const source = readItemFile(input);
  if (source.kind !== 'generated') fail('"kind" must be "generated".');
  if (source.moduleId !== module.id) fail(`This topic was made for the module "${source.moduleId || 'unknown'}". Use the template in this challenge, which expects "${module.id}".`);
  const { entries, counts } = prepareEntries(source.data, module, challengeId, null, dateNow());
  const roots = entries.filter((entry) => !entry.parentId);
  return { entries, counts, needsWrap: roots.length !== 1 || roots[0].type !== 'item' };
}

// Puts every top-level entry inside one new Item.
export function wrapInItem(entries, module, title) {
  const now = dateNow();
  const main = { id: uid(), challengeId: entries[0].challengeId, parentId: null, type: 'item', title, description: '', completed: false, sortOrder: 0, originalOrder: 0, createdAt: now, updatedAt: now, version: 1 };
  return [{ ...main, ...(module.community?.identify?.(main) || { moduleId: module.id }) }, ...entries.map((entry) => (entry.parentId ? entry : { ...entry, parentId: main.id }))];
}

function prepareEntries(data, module, challengeId, original, now) {
  const rows = list(data, 'entries', { required: true }).filter((row) => !(isObject(row) && row.deletedAt));
  if (!rows.length) fail('"entries" must contain at least one item.');
  if (rows.length > MAX_ENTRIES) fail(`A challenge can contain up to ${MAX_ENTRIES} entries.`);
  const tools = new Map(guideTools(module).map((tool) => [tool.id, tool]));
  const byId = new Map();
  rows.forEach((row, index) => {
    const name = label(row, index);
    if (!isObject(row)) fail(`${name}: must be an object.`);
    if ((typeof row.id !== 'string' && typeof row.id !== 'number') || row.id === '') fail(`${name}: "id" is required.`);
    const id = String(row.id);
    if (byId.has(id)) fail(`${name}: the "id" "${id}" is used more than once.`);
    if (original && row.challengeId != null && String(row.challengeId) !== String(original.id)) fail(`${name}: "challengeId" does not match the challenge "id".`);
    byId.set(id, { row, index, id: uid() });
  });

  const orders = new Map();
  const entries = rows.map((row, index) => {
    const name = label(row, index);
    try {
      const tool = tools.get(row.type);
      if (!tool) {
        if (row.type === 'material') fail('Reference files must be added by hand after importing.');
        fail(`"type" "${row.type || ''}" is not available in ${module.name}. Use one of: ${[...tools.keys()].join(', ')}.`);
      }
      let parentId = null;
      if (row.parentId != null && row.parentId !== '') {
        const parent = byId.get(String(row.parentId));
        if (!parent) fail(`"parentId" "${row.parentId}" does not match any entry.`);
        if (parent.row.type !== 'item') fail('"parentId" must point to an "item" entry.');
        const seen = new Set([String(row.id)]);
        for (let current = parent; current;) {
          const key = String(current.row.id);
          if (seen.has(key)) fail('the "parentId" values form a loop.');
          seen.add(key);
          current = current.row.parentId != null ? byId.get(String(current.row.parentId)) : null;
        }
        parentId = parent.id;
      }
      const order = orders.get(parentId) || 0;
      orders.set(parentId, order + 1);
      const title = str(row, 'title', { required: true });
      const content = tool.normalize(row);
      module.community?.entry({ ...content, type: row.type, title }, { entries: new Map(), assets: new Map(), options: {} });
      const entry = {
        ...content,
        id: byId.get(String(row.id)).id,
        challengeId,
        parentId,
        type: row.type,
        title,
        completed: false,
        sortOrder: order, originalOrder: order,
        createdAt: now, updatedAt: now, version: 1,
      };
      return { ...entry, ...(module.community?.identify?.(entry) || { moduleId: module.id }) };
    } catch (error) {
      fail(`${name}: ${error.message}`);
    }
  });

  // Exported files may list entries out of order and record their order in sortOrder.
  if (rows.some((row) => Number.isFinite(row.sortOrder))) {
    const ranked = entries.map((entry, index) => ({ entry, rank: Number.isFinite(rows[index].sortOrder) ? rows[index].sortOrder : index, index }))
      .sort((a, b) => a.rank - b.rank || a.index - b.index);
    orders.clear();
    for (const { entry } of ranked) {
      const order = orders.get(entry.parentId) || 0;
      orders.set(entry.parentId, order + 1);
      entry.sortOrder = entry.originalOrder = order;
    }
  }

  return {
    entries,
    counts: [...tools.values()]
      .map((tool) => ({ label: tool.label, count: entries.filter((entry) => entry.type === tool.id).length }))
      .filter((item) => item.count),
  };
}

export async function saveChallengeImport(prepared) {
  const [{ validateProfileData, scheduleAutomaticBackup }, { restoreChallenges }, { withAccountSyncLock }, { getAll }, { getProfile }] = await Promise.all([
    import('../backup.js'), import('../challenge-restore.js'), import('../sync/profiles.js'), import('../db.js'), import('../profiles.js'),
  ]);
  if (getProfile()?.deleted) fail('This profile has been deleted.');
  const data = await validateProfileData(structuredClone(prepared.data));
  await withAccountSyncLock(async () => {
    const existing = (await getAll('challenges')).filter((row) => !row.deletedAt);
    data.challenges[0].sortOrder = nextOrder(existing, 'sortOrder');
    data.challenges[0].originalOrder = nextOrder(existing, 'originalOrder');
    await restoreChallenges(data);
  });
  scheduleAutomaticBackup();
  return data.challenges[0];
}
