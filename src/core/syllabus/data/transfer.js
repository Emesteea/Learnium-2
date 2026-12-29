import { dateNow, nextOrder, sortEntries, uid } from '../../utils.js';
import { isSharedType } from '../utils/index.js';

// Plans for moving and duplicating syllabus entries. Each plan is a set of writes and
// deletes that the caller saves in one transaction.

const ASSET_KEY = /^[a-z][a-z0-9-]*-asset:/;
const moduleOf = (challenge) => challenge?.moduleId || 'chess';
const assetKeyFor = (moduleId, challengeId, assetId) => `${moduleId}-asset:${encodeURIComponent(challengeId)}:${encodeURIComponent(assetId)}`;
const isAsset = (row) => ASSET_KEY.test(row.key) && row.value && typeof row.value === 'object';

// Readable names for entry types that no module registers, such as older imported content.
const LEGACY = { link: '↗', drawing: '✐', task: '☐', milestone: '⚑' };
export function fallbackType(type) {
  const words = String(type || 'entry').replace(/[-_]+/g, ' ').trim() || 'entry';
  const label = words[0].toUpperCase() + words.slice(1);
  const plural = /[^aeiou]y$/i.test(label) ? `${label.slice(0, -1)}ies` : /(s|x|ch|sh)$/i.test(label) ? `${label}es` : `${label}s`;
  return { id: type, label, plural, icon: LEGACY[type] || '•' };
}

function childrenIndex(entries) {
  const index = new Map();
  for (const entry of entries) {
    if (!entry.parentId) continue;
    if (!index.has(entry.parentId)) index.set(entry.parentId, []);
    index.get(entry.parentId).push(entry);
  }
  return index;
}

// The chosen entries without those inside another chosen entry, and everything beneath them.
export function collectBranch(entries, ids, { includeDeleted = false } = {}) {
  const usable = entries.filter((entry) => includeDeleted || !entry.deletedAt);
  const byId = new Map(usable.map((entry) => [entry.id, entry]));
  const chosen = new Set(ids.filter((id) => byId.has(id) && !byId.get(id).deletedAt));
  const nested = (entry) => {
    const seen = new Set();
    for (let up = byId.get(entry.parentId); up && !seen.has(up.id); up = byId.get(up.parentId)) {
      if (chosen.has(up.id)) return true;
      seen.add(up.id);
    }
    return false;
  };
  const roots = [...chosen].map((id) => byId.get(id)).filter((entry) => !nested(entry));
  const index = childrenIndex(usable);
  const all = [];
  const seen = new Set();
  const visit = (entry) => {
    if (seen.has(entry.id)) return;
    seen.add(entry.id);
    all.push(entry);
    for (const child of index.get(entry.id) || []) if (child.challengeId === entry.challengeId) visit(child);
  };
  roots.forEach(visit);
  return { roots, all, ids: seen };
}

// Why a branch cannot go to another challenge, or ''.
export function incompatibility(branch, source, target, { moduleName = (id) => id, typeName = (type) => fallbackType(type).label, supports = () => true } = {}) {
  const from = moduleOf(source);
  const to = moduleOf(target);
  if (!supports(to)) return `${moduleName(to)} challenges cannot hold these entries.`;
  if (from === to) return '';
  const special = branch.all.find((entry) => !entry.deletedAt && !isSharedType(entry.type));
  if (!special) return '';
  const holder = branch.roots.includes(special) ? `“${special.title || 'Untitled'}” is a ${typeName(special.type)}` : `This selection contains a ${typeName(special.type)} (“${special.title || 'Untitled'}”)`;
  return `${holder}, which only works in ${moduleName(from)} challenges.`;
}

export function destinationProblem(branch, entries, source, target, parentId, rules) {
  const copying = Boolean(rules?.copy);
  if (!branch.roots.length) return 'These entries are no longer available.';
  if (!target || target.deletedAt) return 'That challenge is no longer available.';
  if (source.id !== target.id) {
    const reason = incompatibility(branch, source, target, rules);
    if (reason) return reason;
  }
  if (parentId) {
    if (!copying && branch.ids.has(parentId)) return 'An Item cannot be moved inside itself.';
    const parent = entries.find((entry) => entry.id === parentId);
    if (!parent || parent.deletedAt || parent.type !== 'item' || parent.challengeId !== target.id) return 'That Item is no longer available.';
  }
  if (!copying && source.id === target.id && branch.roots.every((entry) => (entry.parentId || null) === (parentId || null))) return 'Already here.';
  return '';
}

export function planMove(data, ids, { challengeId, parentId = null }, rules = {}) {
  const entries = data.entries || [];
  // Deleted descendants travel too, because backups require a parent and child in one challenge.
  const branch = collectBranch(entries, ids, { includeDeleted: true });
  const source = data.challenges.find((row) => row.id === branch.roots[0]?.challengeId);
  const target = data.challenges.find((row) => row.id === challengeId);
  if (!source) throw new Error('These entries are no longer available.');
  if (branch.roots.some((entry) => entry.challengeId !== source.id)) throw new Error('Move entries from one challenge at a time.');
  const problem = destinationProblem(branch, entries, source, target, parentId, rules);
  if (problem) throw new Error(problem);

  const now = dateNow();
  const crossing = source.id !== target.id;
  const moduleId = moduleOf(target);
  const identity = crossing ? { moduleId, systemId: rules.systemId?.(moduleId) || moduleId } : {};
  const siblings = entries.filter((entry) => entry.challengeId === target.id && (entry.parentId || null) === (parentId || null) && !entry.deletedAt && !branch.ids.has(entry.id));
  const order = nextOrder(siblings, 'sortOrder');
  const original = nextOrder(siblings, 'originalOrder');
  const roots = new Map(branch.roots.map((entry, index) => [entry.id, index]));

  const writes = { entries: [], sessions: [], annotations: [], settings: [] };
  const deletes = { settings: [] };
  for (const entry of branch.all) {
    const index = roots.get(entry.id);
    if (index === undefined && !crossing) continue;
    const placed = index === undefined ? {} : { parentId: parentId || null, sortOrder: order + index, originalOrder: original + index };
    writes.entries.push({ ...entry, ...placed, ...(crossing ? { challengeId: target.id, ...identity } : {}), updatedAt: now });
  }
  if (crossing) {
    for (const session of data.sessions || []) {
      if (branch.ids.has(session.entryId)) writes.sessions.push({ ...session, challengeId: target.id, moduleId, ...(session.systemId ? { systemId: identity.systemId } : {}) });
    }
    for (const row of data.annotations || []) {
      if (branch.ids.has(row.entryId) && row.challengeId) writes.annotations.push({ ...row, challengeId: target.id });
    }
    const settings = data.settings || [];
    for (const row of settings) {
      if (!isAsset(row) || row.value.challengeId !== source.id || !branch.ids.has(row.value.entryId)) continue;
      deletes.settings.push(row.key);
      writes.settings.push({ key: assetKeyFor(moduleId, target.id, row.value.id), value: { ...row.value, challengeId: target.id } });
    }
    // Nested sorting choices follow their Items when the destination already keeps settings.
    const from = settings.find((row) => row.key === `module:${moduleOf(source)}:${source.id}`)?.value?.sorts || {};
    const kept = Object.entries(from).filter(([id]) => branch.ids.has(id));
    const to = settings.find((row) => row.key === `module:${moduleId}:${target.id}`);
    if (kept.length && to?.value && typeof to.value === 'object') {
      writes.settings.push({ key: to.key, value: { ...to.value, sorts: { ...(to.value.sorts || {}), ...Object.fromEntries(kept) } } });
    }
  }
  return { writes, deletes, moved: branch.roots.map((entry) => entry.id) };
}

function remapper(mapping) {
  const long = [...mapping].filter(([from]) => from.length >= 8).sort((a, b) => b[0].length - a[0].length);
  const text = (value) => {
    if (mapping.has(value)) return mapping.get(value);
    let result = value;
    for (const [from, to] of long) {
      if (result.includes(from)) result = result.split(from).join(to);
      const encoded = encodeURIComponent(from);
      if (encoded !== from && result.includes(encoded)) result = result.split(encoded).join(to);
    }
    return result;
  };
  const walk = (value) => {
    if (typeof value === 'string') return text(value);
    if (Array.isArray(value)) return value.map(walk);
    if (!value || typeof value !== 'object') return value;
    if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return structuredClone(value);
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [text(key), walk(item)]));
  };
  return walk;
}

// New copies of a branch with its attachments and annotations. Copies start incomplete
// and leave practice history with the originals.
function copyBranch(data, branch, challengeId, identity = {}) {
  const sourceId = branch.roots[0].challengeId;
  const crossing = sourceId !== challengeId;
  const assets = (data.settings || []).filter((row) => isAsset(row) && row.value.challengeId === sourceId && branch.ids.has(row.value.entryId));
  const annotations = (data.annotations || []).filter((row) => branch.ids.has(row.entryId));
  const mapping = new Map();
  for (const row of [...branch.all, ...assets.map((row) => row.value), ...annotations]) mapping.set(row.id, uid());
  const copy = remapper(mapping);
  const now = dateNow();
  const copies = new Map(branch.all.map((entry) => [entry.id, { ...copy(entry), challengeId, ...identity, completed: false, createdAt: now, updatedAt: now, version: 1 }]));
  return {
    mapping, copies,
    annotations: annotations.map((row) => ({ ...copy(row), ...(row.challengeId ? { challengeId } : {}) })),
    settings: assets.map((row) => {
      const { base64, ...rest } = row.value;
      const value = { ...copy(rest), challengeId, ...(base64 === undefined ? {} : { base64 }) };
      const prefix = crossing && identity.moduleId ? `${identity.moduleId}-asset:` : ASSET_KEY.exec(row.key)[0];
      return { key: `${prefix}${encodeURIComponent(challengeId)}:${encodeURIComponent(value.id)}`, value };
    }),
  };
}

// Duplicates sit right after their originals.
export function planDuplicate(data, ids) {
  const entries = data.entries || [];
  const branch = collectBranch(entries, ids);
  if (!branch.roots.length) throw new Error('These entries are no longer available.');
  const challengeId = branch.roots[0].challengeId;
  const { mapping, copies, annotations, settings } = copyBranch(data, branch, challengeId);
  const writes = { entries: [], annotations, settings };
  const parents = new Set(branch.roots.map((entry) => entry.parentId || null));
  for (const parentId of parents) {
    const level = sortEntries(entries.filter((entry) => entry.challengeId === challengeId && (entry.parentId || null) === parentId && !entry.deletedAt), 'manual');
    let original = nextOrder(level, 'originalOrder');
    let index = 0;
    for (const entry of level) {
      if (entry.sortOrder !== index) writes.entries.push({ ...entry, sortOrder: index });
      index += 1;
      const twin = copies.get(entry.id);
      if (twin) Object.assign(twin, { parentId, title: `${entry.title || 'Untitled'} (copy)`, sortOrder: index++, originalOrder: original++ });
    }
  }
  writes.entries.push(...copies.values());
  return { writes, deletes: {}, created: branch.roots.map((entry) => mapping.get(entry.id)) };
}

// Copies go to the end of the chosen level and keep their titles.
export function planCopy(data, ids, { challengeId, parentId = null }, rules = {}) {
  const entries = data.entries || [];
  const branch = collectBranch(entries, ids);
  const source = data.challenges.find((row) => row.id === branch.roots[0]?.challengeId);
  const target = data.challenges.find((row) => row.id === challengeId);
  if (!source) throw new Error('These entries are no longer available.');
  if (branch.roots.some((entry) => entry.challengeId !== source.id)) throw new Error('Copy entries from one challenge at a time.');
  const problem = destinationProblem(branch, entries, source, target, parentId, { ...rules, copy: true });
  if (problem) throw new Error(problem);
  const moduleId = moduleOf(target);
  const identity = source.id !== target.id ? { moduleId, systemId: rules.systemId?.(moduleId) || moduleId } : {};
  const { mapping, copies, annotations, settings } = copyBranch(data, branch, target.id, identity);
  const siblings = entries.filter((entry) => entry.challengeId === target.id && (entry.parentId || null) === (parentId || null) && !entry.deletedAt);
  const order = nextOrder(siblings, 'sortOrder');
  const original = nextOrder(siblings, 'originalOrder');
  branch.roots.forEach((entry, index) => Object.assign(copies.get(entry.id), { parentId: parentId || null, sortOrder: order + index, originalOrder: original + index }));
  const from = (data.settings || []).find((row) => row.key === `module:${moduleOf(source)}:${source.id}`)?.value?.sorts || {};
  const kept = Object.entries(from).filter(([id]) => branch.ids.has(id)).map(([id, mode]) => [mapping.get(id), mode]);
  const key = `module:${moduleId}:${target.id}`;
  const to = (data.settings || []).find((row) => row.key === key);
  if (kept.length && to?.value && typeof to.value === 'object') {
    settings.push({ key, value: { ...to.value, sorts: { ...(to.value.sorts || {}), ...Object.fromEntries(kept) } } });
  }
  return { writes: { entries: [...copies.values()], annotations, settings }, deletes: {}, created: branch.roots.map((entry) => mapping.get(entry.id)) };
}

// Fresh copies of whole challenges, each placed after its original.
export function planChallengeDuplicate(data, ids) {
  const challenges = (data.challenges || []).filter((row) => !row.deletedAt);
  const chosen = new Set(ids);
  const sources = challenges.filter((row) => chosen.has(row.id));
  if (!sources.length) throw new Error('These challenges are no longer available.');
  const entries = data.entries || [];
  const settings = data.settings || [];
  const now = dateNow();
  const writes = { challenges: [], entries: [], annotations: [], settings: [] };
  const created = new Map();
  for (const source of sources) {
    const id = uid();
    const roots = entries.filter((entry) => entry.challengeId === source.id && !entry.parentId && !entry.deletedAt).map((entry) => entry.id);
    const branch = collectBranch(entries, roots);
    const copied = roots.length ? copyBranch(data, branch, id) : { mapping: new Map(), copies: new Map(), annotations: [], settings: [] };
    const remap = remapper(new Map([...copied.mapping, [source.id, id]]));
    const twin = { ...remap(source), id, title: `${source.title || 'Untitled'} (copy)`, completed: false, completedAt: null, createdAt: now, updatedAt: now, version: 1 };
    delete twin.pinned;
    delete twin.communityPublication;
    created.set(source.id, twin);
    writes.entries.push(...copied.copies.values());
    writes.annotations.push(...copied.annotations);
    writes.settings.push(...copied.settings);
    for (const row of settings) {
      const doc = /^module:[^:]+:/.exec(row.key);
      const legacy = `sort:${source.id}:`;
      if (doc && row.key.slice(doc[0].length) === source.id) writes.settings.push({ key: `${doc[0]}${id}`, value: remap(row.value) });
      else if (row.key.startsWith(legacy)) writes.settings.push({ key: `sort:${id}:${remap(row.key.slice(legacy.length))}`, value: row.value });
    }
  }
  let original = nextOrder(challenges, 'originalOrder');
  let index = 0;
  for (const row of [...challenges].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))) {
    if (row.sortOrder !== index) writes.challenges.push({ ...row, sortOrder: index });
    index += 1;
    const twin = created.get(row.id);
    if (twin) writes.challenges.push({ ...twin, sortOrder: index++, originalOrder: original++ });
  }
  return { writes, deletes: {}, created: [...created.values()].map((row) => row.id) };
}
