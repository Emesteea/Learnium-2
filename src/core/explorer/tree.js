import { escapeHtml as esc, sortEntries } from '../utils.js';
import { UI_ICONS, entryIcon } from './icons.js';

export const challengeKey = (id) => `challenge:${id}`;

export function indexEntries(entries) {
  const index = new Map();
  for (const entry of entries) {
    if (entry.deletedAt) continue;
    const key = `${entry.challengeId}|${entry.parentId || ''}`;
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(entry);
  }
  return (challengeId, parentId = null) => index.get(`${challengeId}|${parentId || ''}`) || [];
}

export function entryPath(entries, id) {
  const byId = new Map(entries.filter((entry) => !entry.deletedAt).map((entry) => [entry.id, entry]));
  const path = [];
  for (let entry = byId.get(id); entry && !path.includes(entry.id); entry = byId.get(entry.parentId)) path.unshift(entry.id);
  return path;
}

// Each challenge keeps its list order in its module document.
export function savedSort(moduleData, moduleId, challengeId, parentId) {
  return moduleData?.[`module:${moduleId}:${challengeId}`]?.sorts?.[parentId || 'root'] || 'manual';
}

export function orderChallenges(challenges, mode) {
  const rows = sortEntries(challenges, mode);
  return [...rows.filter((row) => row.pinned), ...rows.filter((row) => !row.pinned)];
}

export function expandableKeys(challenges, childrenOf) {
  const keys = [];
  const visit = (challengeId, parentId) => {
    for (const entry of childrenOf(challengeId, parentId)) {
      if (entry.type !== 'item') continue;
      keys.push(entry.id);
      visit(challengeId, entry.id);
    }
  };
  for (const challenge of challenges) {
    keys.push(challengeKey(challenge.id));
    visit(challenge.id, null);
  }
  return keys;
}

export function treeMarkup({ challenges, childrenOf, sortFor, moduleIdOf, challengeIcon, expanded, current, single = false, linked = null, isCut = () => false }) {
  const row = ({ depth, key, open, title, icon, target, active, className = '' }) => `
    <div class="explorer-row ${className} ${active ? 'is-current' : ''}" style="--depth:${depth}">
      ${key ? `<button type="button" class="explorer-twisty ${open ? 'is-open' : ''}" data-explorer-toggle="${esc(key)}" aria-expanded="${open}" aria-label="${open ? 'Collapse' : 'Expand'} ${esc(title)}">${UI_ICONS.chevron}</button>` : '<span class="explorer-twisty"></span>'}
      <button type="button" class="explorer-link" ${target} title="${esc(title)}" ${active ? `aria-current="${current.highlight ? 'true' : 'page'}"` : ''}>${icon}<span class="explorer-label">${esc(title)}</span></button>
    </div>`;

  const level = (challenge, parentId, depth) => {
    const rows = sortEntries(childrenOf(challenge.id, parentId), sortFor(challenge, parentId));
    if (!rows.length) return '';
    return `<ul>${rows.map((entry) => {
      const isItem = entry.type === 'item';
      const open = isItem && expanded.has(entry.id);
      return `<li>${row({
        depth, open, title: entry.title || 'Untitled',
        key: isItem ? entry.id : '',
        className: `${isItem ? 'is-container' : ''}${isCut(entry.id) ? ' is-cut' : ''}`,
        icon: entryIcon(moduleIdOf(challenge), entry.type),
        target: `data-explorer-challenge="${esc(challenge.id)}" data-explorer-entry="${esc(entry.id)}"`,
        active: current?.challengeId === challenge.id && current.entryId === entry.id,
      })}${open ? level(challenge, entry.id, depth + 1) : ''}</li>`;
    }).join('')}</ul>`;
  };

  return `<ul>${challenges.map((challenge) => {
    const open = single || expanded.has(challengeKey(challenge.id));
    return `<li${linked === challenge.id ? ' class="is-linked"' : ''}>${row({
      depth: 0, open, title: challenge.title || 'Untitled', className: 'is-challenge',
      key: single ? '' : challengeKey(challenge.id),
      icon: challengeIcon(challenge),
      target: `data-explorer-challenge="${esc(challenge.id)}"`,
      active: current?.challengeId === challenge.id && !current.entryId,
    })}${open ? level(challenge, null, 1) || '<p class="explorer-empty">No entries yet.</p>' : ''}</li>`;
  }).join('')}</ul>`;
}
