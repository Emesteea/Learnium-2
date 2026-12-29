import { closeDialog, openDialog, showToast } from '../../dom.js';
import { getChallengeModuleId, getModule } from '../../modules.js';
import { entryIcon } from '../../explorer/icons.js';
import { MAX_ITEM_LENGTH, wrapInItem } from '../../module-guide/import.js';
import { bindRepair, outlineMarkup, repairButton, templatePanel } from '../../module-guide/panel.js';
import { prepareItemImport, saveItemImport } from '../data/item-transfer.js';
import { esc, sortRows } from '../utils/index.js';
import { typeLabel } from './transfer-ui.js';

export function showItemImport(challenge, existing, done) {
  const moduleId = getChallengeModuleId(challenge);
  const module = getModule(moduleId);
  const items = existing.filter((row) => row.type === 'item' && !row.deletedAt && row.challengeId === challenge.id);
  const childrenOf = (id) => sortRows(items.filter((row) => (row.parentId || null) === id), 'manual');
  const label = (type) => typeLabel(moduleId, type);

  const body = openDialog({
    title: 'Import item', wide: true,
    body: `<div class="item-import"><div class="item-import-side">
      <div data-step="input">
        <p class="dialog-copy">Create one topic with an AI assistant, or bring in an Item exported from Learnium.</p>
        <label class="field"><span>Paste the Item JSON</span><textarea rows="12" data-item-text spellcheck="false" placeholder="Paste the AI's response here"></textarea></label>
        <label class="field"><span>Or choose a file</span><input type="file" accept=".json,.txt,application/json,text/plain" data-item-file></label>
        <p class="small-muted" data-item-chosen hidden></p>
        <div class="form-error" data-error role="alert"></div>
        <div data-repair-slot></div>
        <div class="item-import-actions"><button type="button" class="button button-quiet" data-clear>Clear</button><button type="button" class="button button-primary" data-item-check>Preview item</button></div>
      </div>
      <div data-step="preview" hidden></div>
    </div></div>`,
  });
  const find = (selector) => body.querySelector(selector);
  const covered = childrenOf(null).flatMap((row) => [row.title, ...childrenOf(row.id).map((child) => child.title)]);
  find('.item-import').prepend(templatePanel(module, {
    scope: 'topic',
    context: { title: challenge.title, objective: challenge.objective, description: challenge.description, covered },
    details: { level: String(challenge.difficulty || '').toLowerCase() },
  }));

  const input = find('[data-item-text]');
  const file = find('[data-item-file]');
  const error = find('[data-error]');
  const repair = find('[data-repair-slot]');
  const chosen = find('[data-item-chosen]');
  const check = find('[data-item-check]');
  const first = find('[data-step="input"]');
  const preview = find('[data-step="preview"]');
  // Large files stay out of the text area, which would be slow to fill.
  let held = '';
  const clearError = () => { error.textContent = ''; repair.innerHTML = ''; };
  const release = () => { held = ''; chosen.hidden = true; };
  const show = (step) => { first.hidden = step !== first; preview.hidden = step !== preview; };

  input.oninput = () => { release(); clearError(); };
  find('[data-clear]').onclick = () => { input.value = ''; release(); clearError(); input.focus(); };
  file.onchange = async () => {
    const picked = file.files?.[0];
    file.value = '';
    if (!picked) return;
    clearError();
    release();
    input.value = '';
    if (picked.size > MAX_ITEM_LENGTH) { error.textContent = 'This file is too large to import.'; return; }
    try {
      const text = await picked.text();
      if (text.length > 200000) { held = text; chosen.textContent = `File: ${picked.name}`; chosen.hidden = false; } else input.value = text;
      check.click();
    } catch (problem) { error.textContent = problem.message || 'Could not read this file.'; }
  };
  check.onclick = async () => {
    clearError();
    const text = held || input.value;
    if (!text.trim()) { error.textContent = 'Paste the Item JSON or choose a file first.'; return; }
    check.disabled = true;
    try {
      const prepared = await prepareItemImport(text, challenge);
      if (body.isConnected) drawPreview(prepared);
    } catch (problem) {
      error.textContent = problem.message || 'Could not read this Item.';
      if (!/"kind"\s*:\s*"exported"/.test(text)) { repair.innerHTML = repairButton; bindRepair(repair, error.textContent); }
    } finally { check.disabled = false; }
  };

  function drawPreview(prepared) {
    const entries = prepared.needsWrap ? wrapInItem(prepared.entries, module, 'Imported topic') : prepared.entries;
    const root = entries.find((entry) => !entry.parentId);
    const counts = new Map();
    for (const entry of entries) counts.set(entry.type, (counts.get(entry.type) || 0) + 1);
    const plural = (n, word) => n && `${n} ${word}${n === 1 ? '' : 's'}`;
    const extras = [plural(prepared.settings.length, 'attached file'), plural(prepared.annotations.length, 'annotation')].filter(Boolean);
    preview.innerHTML = `${prepared.needsWrap ? '<p class="import-warning">This content does not have a single main Item. Importing will put all of it inside one new Item.</p>' : ''}
      <label class="field"><span>Item name</span><input data-item-title value="${esc(root.title)}" required></label>
      <div class="import-contents" style="margin:0"><span class="small-muted">${esc([...[...counts].map(([type, n]) => `${label(type)}: ${n}`), ...extras].join(' · '))}</span>${outlineMarkup(entries, label)}</div>
      ${items.length ? `<strong>Where to put it</strong><input type="search" class="move-search" placeholder="Find an Item…" aria-label="Find a destination"><div class="move-tree" role="radiogroup" aria-label="Destination"></div>` : ''}
      <div class="form-error" data-save-error role="alert"></div>
      <div class="item-import-actions"><button type="button" class="button button-quiet" data-item-back>Back</button><button type="button" class="button button-primary" data-item-save>${prepared.needsWrap ? 'Wrap and import' : 'Import here'}</button></div>`;
    let parentId = null;
    const tree = preview.querySelector('.move-tree');
    if (tree) {
      const search = preview.querySelector('.move-search');
      const open = new Set();
      const draw = () => {
        const query = search.value.trim().toLocaleLowerCase();
        const matches = (row) => String(row.title || '').toLocaleLowerCase().includes(query);
        const within = (row) => matches(row) || childrenOf(row.id).some(within);
        const line = (id, depth, title, icon, kids) => `<div class="move-row${parentId === id ? ' is-chosen' : ''}" style="--depth:${depth}">
          ${kids && !query ? `<button type="button" class="move-twisty" data-twist="${esc(id)}" aria-expanded="${open.has(id)}" aria-label="${open.has(id) ? 'Collapse' : 'Expand'} ${esc(title)}">${open.has(id) ? '▾' : '▸'}</button>` : '<span class="move-twisty"></span>'}
          <label><input type="radio" name="item-destination" data-parent-id="${esc(id || '')}" ${parentId === id ? 'checked' : ''}>${icon}<span>${esc(title)}</span></label></div>`;
        const level = (id, depth, all) => childrenOf(id).map((row) => {
          if (query && !all && !within(row)) return '';
          const kids = childrenOf(row.id).length > 0;
          return line(row.id, depth, row.title || 'Untitled', entryIcon(moduleId, 'item'), kids) + (kids && (query || open.has(row.id)) ? level(row.id, depth + 1, all || (query && matches(row))) : '');
        }).join('');
        tree.innerHTML = `<div class="move-group">${line(null, 0, `${challenge.title || 'Challenge'} (top level)`, `<span class="move-module" aria-hidden="true">${esc(module.guide?.icon || '◆')}</span>`, false)}${level(null, 1, false)}</div>`;
      };
      tree.onclick = (event) => {
        const key = event.target.closest('[data-twist]')?.dataset.twist;
        if (!key) return;
        if (open.has(key)) open.delete(key); else open.add(key);
        draw();
      };
      tree.onchange = (event) => {
        parentId = event.target.dataset.parentId || null;
        tree.querySelectorAll('.is-chosen').forEach((node) => node.classList.remove('is-chosen'));
        event.target.closest('.move-row').classList.add('is-chosen');
      };
      search.oninput = draw;
      draw();
    }
    const save = preview.querySelector('[data-item-save]');
    const back = preview.querySelector('[data-item-back]');
    const failure = preview.querySelector('[data-save-error]');
    back.onclick = () => show(first);
    save.onclick = async () => {
      const title = preview.querySelector('[data-item-title]').value.trim();
      if (!title) { failure.textContent = 'Enter a name for the Item.'; return; }
      save.disabled = back.disabled = true;
      let id;
      try {
        id = await saveItemImport({ ...prepared, entries }, challenge.id, parentId, title);
      } catch (problem) {
        failure.textContent = problem.message || 'Could not import this Item.';
        save.disabled = back.disabled = false;
        return;
      }
      if (body.isConnected) closeDialog();
      showToast(`Imported “${title}”.`);
      await done(parentId, id);
    };
    show(preview);
    save.focus({ preventScroll: true });
  }
}
