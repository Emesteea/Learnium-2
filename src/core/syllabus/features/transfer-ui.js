import { getAll } from '../../db.js';
import { scheduleAutomaticBackup } from '../../backup.js';
import { closeDialog, openDialog, showToast } from '../../dom.js';
import { getChallengeModuleId, getModule } from '../../modules.js';
import { disciplineName } from '../../challenge-filters.js';
import { entryIcon } from '../../explorer/icons.js';
import { indexEntries, orderChallenges } from '../../explorer/tree.js';
import { commit } from '../data/storage.js';
import { collectBranch, destinationProblem, fallbackType, incompatibility, planChallengeDuplicate, planCopy, planDuplicate, planMove } from '../data/transfer.js';
import { esc, sortRows, TYPES } from '../utils/index.js';

const syllabi = new Map();
export function registerSyllabus(moduleId, systemId, types) {
  syllabi.set(moduleId, { systemId, types });
}

export const typeLabel = (moduleId, type) =>
  (syllabi.get(moduleId)?.types || TYPES).find((row) => row.id === type)?.label || fallbackType(type).label;

const rulesFor = (source) => ({
  supports: (id) => syllabi.has(id) && Boolean(getModule(id)),
  systemId: (id) => syllabi.get(id)?.systemId,
  moduleName: disciplineName,
  typeName: (type) => typeLabel(getChallengeModuleId(source), type),
});

async function loadAll() {
  const names = ['challenges', 'entries', 'sessions', 'annotations', 'settings'];
  const rows = await Promise.all(names.map((name) => getAll(name)));
  return Object.fromEntries(names.map((name, i) => [name, rows[i]]));
}

async function apply({ writes, deletes }) {
  await commit(writes, deletes);
  scheduleAutomaticBackup();
}

const describe = (roots) => (roots.length === 1 ? `“${roots[0].title || 'Untitled'}”` : `${roots.length} entries`);

// Checks a drop target against the records already in memory.
export function moveProblem(data, ids, { challengeId, parentId = null }) {
  const branch = collectBranch(data.entries, ids);
  const source = data.challenges.find((row) => row.id === branch.roots[0]?.challengeId);
  if (!source) return 'These entries are no longer available.';
  return destinationProblem(branch, data.entries, source, data.challenges.find((row) => row.id === challengeId), parentId, rulesFor(source));
}

export async function moveEntries(ids, destination) {
  const data = await loadAll();
  const branch = collectBranch(data.entries, ids);
  const source = data.challenges.find((row) => row.id === branch.roots[0]?.challengeId);
  const plan = planMove(data, ids, destination, rulesFor(source));
  await apply(plan);
  const place = destination.parentId ? data.entries.find((row) => row.id === destination.parentId) : data.challenges.find((row) => row.id === destination.challengeId);
  showToast(`Moved ${describe(branch.roots)} to “${place?.title || 'Untitled'}”.`);
  return plan;
}

export async function duplicateEntries(ids) {
  const plan = planDuplicate(await loadAll(), ids);
  await apply(plan);
  showToast(plan.created.length === 1 ? 'Duplicate created.' : `${plan.created.length} duplicates created.`);
  return plan;
}

export async function copyEntries(ids, destination) {
  const data = await loadAll();
  const branch = collectBranch(data.entries, ids);
  const source = data.challenges.find((row) => row.id === branch.roots[0]?.challengeId);
  const plan = planCopy(data, ids, destination, rulesFor(source));
  await apply(plan);
  const place = destination.parentId ? data.entries.find((row) => row.id === destination.parentId) : data.challenges.find((row) => row.id === destination.challengeId);
  showToast(`Copied ${describe(branch.roots)} to “${place?.title || 'Untitled'}”.`);
  return plan;
}

export async function duplicateChallenges(ids) {
  const plan = planChallengeDuplicate(await loadAll(), ids);
  await apply(plan);
  showToast(plan.created.length === 1 ? 'Challenge duplicated.' : `${plan.created.length} challenges duplicated.`);
  return plan;
}

/* ---------- Clipboard for entries ---------- */

// Held in memory only. Cut entries stay where they are until a paste succeeds.
let clipboard = null;
let pasting = false;
const announce = () => document.dispatchEvent(new Event('learnium-clipboard'));

export const heldEntries = () => clipboard;
export const isCut = (id) => clipboard?.mode === 'cut' && clipboard.ids.includes(id);

export function holdEntries(mode, entries, ids) {
  const { roots } = collectBranch(entries, ids);
  if (!roots.length) return;
  clipboard = { mode, ids: roots.map((row) => row.id), label: describe(roots) };
  announce();
  showToast(`${mode === 'cut' ? 'Cut' : 'Copied'} ${clipboard.label}. Paste in another Item or challenge.`);
}

export function releaseEntries() {
  if (!clipboard) return;
  clipboard = null;
  announce();
}

// Returns the ids now at the destination. A refused paste leaves the clipboard as it was.
export async function pasteEntries(destination) {
  const held = clipboard;
  if (!held || pasting) return null;
  pasting = true;
  try {
    if (held.mode === 'copy') return (await copyEntries(held.ids, destination)).created;
    const { moved } = await moveEntries(held.ids, destination);
    if (clipboard === held) releaseEntries();
    return moved;
  } finally { pasting = false; }
}

export async function showMoveDialog(ids, done, { copy = false } = {}) {
  const data = await loadAll();
  const branch = collectBranch(data.entries, ids);
  const source = data.challenges.find((row) => row.id === branch.roots[0]?.challengeId);
  if (!source) return;
  const rules = { ...rulesFor(source), copy };
  const verb = copy ? 'Copy' : 'Move';
  const childrenOf = indexEntries(data.entries);
  const others = orderChallenges(data.challenges.filter((row) => !row.deletedAt && row.id !== source.id), 'manual');
  const open = new Set([source.id]);
  const byId = new Map(data.entries.map((row) => [row.id, row]));
  for (let up = byId.get(branch.roots[0].parentId); up; up = byId.get(up.parentId)) open.add(up.id);
  let chosen = null;

  const body = openDialog({
    title: `${verb} to…`,
    body: `<p class="dialog-copy">${copy
      ? `Choose where to put a copy of ${esc(describe(branch.roots))}. Copies include contents and attachments and start incomplete.`
      : `Choose where to put ${esc(describe(branch.roots))}. Contents, attachments, and practice history move with ${branch.roots.length === 1 ? 'it' : 'them'}.`}</p>
      <input type="search" class="move-search" placeholder="Find a challenge or Item…" aria-label="Find a destination">
      <div class="move-tree" role="radiogroup" aria-label="Destination"></div>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="button" class="button button-primary" data-move disabled>${verb} here</button></div>`,
  });
  const tree = body.querySelector('.move-tree');
  const search = body.querySelector('.move-search');
  const confirm = body.querySelector('[data-move]');
  const items = (challengeId, parentId) => sortRows(childrenOf(challengeId, parentId).filter((row) => row.type === 'item' && (copy || !branch.ids.has(row.id))), 'manual');

  function draw() {
    const query = search.value.trim().toLocaleLowerCase();
    const matches = (row) => String(row.title || '').toLocaleLowerCase().includes(query);
    const within = (challengeId, row) => matches(row) || items(challengeId, row.id).some((child) => within(challengeId, child));
    const line = (challenge, parentId, depth, title, icon, hasKids, key, reason = '') => {
      const here = !reason && destinationProblem(branch, data.entries, source, challenge, parentId, rules);
      const checked = chosen && chosen.challengeId === challenge.id && chosen.parentId === parentId;
      const off = Boolean(reason || here);
      return `<div class="move-row${off ? ' is-off' : ''}${checked ? ' is-chosen' : ''}" style="--depth:${depth}">
        ${hasKids && !query ? `<button type="button" class="move-twisty" data-twist="${esc(key)}" aria-expanded="${open.has(key)}" aria-label="${open.has(key) ? 'Collapse' : 'Expand'} ${esc(title)}">${open.has(key) ? '▾' : '▸'}</button>` : '<span class="move-twisty"></span>'}
        <label><input type="radio" name="destination" data-challenge-id="${esc(challenge.id)}" data-parent-id="${esc(parentId || '')}" ${off ? 'disabled' : ''} ${checked ? 'checked' : ''}>${icon}<span>${esc(title)}${reason ? `<small>${esc(reason)}</small>` : here ? '<small>Current location</small>' : ''}</span></label></div>`;
    };
    const level = (challenge, parentId, depth, all) => items(challenge.id, parentId).map((row) => {
      if (query && !all && !within(challenge.id, row)) return '';
      const kids = items(challenge.id, row.id).length > 0;
      return line(challenge, row.id, depth, row.title || 'Untitled', entryIcon(getChallengeModuleId(challenge), 'item'), kids, row.id)
        + (kids && (query || open.has(row.id)) ? level(challenge, row.id, depth + 1, all || (query && matches(row))) : '');
    }).join('');
    tree.innerHTML = [source, ...others].map((challenge) => {
      const all = !query || matches(challenge);
      if (!all && !items(challenge.id, null).some((row) => within(challenge.id, row))) return '';
      const reason = challenge === source ? '' : incompatibility(branch, source, challenge, rules);
      const kids = !reason && items(challenge.id, null).length > 0;
      const icon = `<span class="move-module" title="${esc(disciplineName(getChallengeModuleId(challenge)))}" aria-hidden="true">${esc(getModule(getChallengeModuleId(challenge))?.guide?.icon || '◆')}</span>`;
      return `<div class="move-group">${line(challenge, null, 0, challenge.title || 'Untitled', icon, kids, challenge.id, reason)}${kids && (query || open.has(challenge.id)) ? level(challenge, null, 1, all) : ''}</div>`;
    }).join('') || '<p class="small-muted">No matching destinations.</p>';
  }

  tree.addEventListener('click', (event) => {
    const key = event.target.closest('[data-twist]')?.dataset.twist;
    if (!key) return;
    if (open.has(key)) open.delete(key); else open.add(key);
    draw();
    [...tree.querySelectorAll('[data-twist]')].find((node) => node.dataset.twist === key)?.focus();
  });
  tree.addEventListener('change', (event) => {
    chosen = { challengeId: event.target.dataset.challengeId, parentId: event.target.dataset.parentId || null };
    tree.querySelectorAll('.is-chosen').forEach((node) => node.classList.remove('is-chosen'));
    event.target.closest('.move-row').classList.add('is-chosen');
    confirm.disabled = false;
  });
  search.addEventListener('input', draw);
  body.querySelector('[data-cancel]').onclick = closeDialog;
  confirm.onclick = async () => {
    if (!chosen) return;
    confirm.disabled = true;
    let plan;
    try {
      plan = await (copy ? copyEntries : moveEntries)(ids, chosen);
    } catch (error) {
      body.querySelector('[data-error]').textContent = error.message || `Could not ${verb.toLowerCase()} these entries.`;
      confirm.disabled = false;
      return;
    }
    closeDialog();
    await done?.(chosen, plan);
  };
  draw();
  search.focus({ preventScroll: true });
}
