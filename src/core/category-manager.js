import { CATEGORY_LIMIT, categoryKey, categoryProblem, changeCategory, cleanCategory, keepCategories, listCategories, savedCategories } from './categories.js';
import { deleteRecord, getAll, putMany } from './db.js';
import { closeDialog, openDialog } from './dom.js';
import { escapeHtml as esc } from './utils.js';

const usage = (n) => (n ? `${n} ${n === 1 ? 'challenge' : 'challenges'}` : 'Not used');

// onChange receives the saved categories, the changed challenges, and any { from, to } move.
export function showCategoryManager({ saved, challenges, onChange }) {
  let list = listCategories(saved, challenges);
  let mode = null;
  let busy = false;
  const body = openDialog({ title: 'Manage categories', body: `
    <form class="category-add" data-add-category>
      <label class="field"><span>New category</span><input name="name" maxlength="${CATEGORY_LIMIT}" placeholder="For example, Languages" autocomplete="off" required></label>
      <button type="submit" class="button button-primary">Add</button>
    </form>
    <div class="form-error" data-error role="alert"></div>
    <ul class="category-list"></ul>
    <div class="dialog-actions"><button type="button" class="button button-secondary" data-done>Done</button></div>` });
  const add = body.querySelector('[data-add-category]');
  const rows = body.querySelector('.category-list');
  const error = body.querySelector('[data-error]');

  const row = (item, i) => {
    const name = esc(item.name);
    if (mode?.key === item.key && mode.type === 'rename') {
      return `<li><form class="category-rename" data-rename><input name="name" value="${name}" maxlength="${CATEGORY_LIMIT}" aria-label="New name for ${name}" autocomplete="off" required>
        <button type="submit" class="button button-primary button-small">Save</button><button type="button" class="button button-quiet button-small" data-cancel>Cancel</button></form></li>`;
    }
    if (mode?.key === item.key) {
      const effect = item.count ? `${usage(item.count)} will become uncategorised. The challenges themselves are kept.` : 'No challenges use it.';
      return `<li class="category-confirm"><p>Delete <strong>${name}</strong>? ${effect}</p>
        <button type="button" class="button button-danger button-small" data-confirm>Delete</button><button type="button" class="button button-quiet button-small" data-cancel>Cancel</button></li>`;
    }
    return `<li><span class="category-name"><strong>${name}</strong><small class="small-muted">${usage(item.count)}</small></span>
      <button type="button" class="button button-secondary button-small" data-mode="rename" data-index="${i}" aria-label="Rename ${name}">Rename</button>
      <button type="button" class="button button-quiet button-small" data-mode="delete" data-index="${i}" aria-label="Delete ${name}">Delete</button></li>`;
  };

  function draw(focus) {
    rows.innerHTML = list.length ? list.map(row).join('') : '<li class="category-empty small-muted">No categories yet. Add one above to organise your challenges.</li>';
    const target = focus && rows.querySelector(focus);
    if (target) { target.focus(); target.select?.(); }
  }

  async function load() {
    const [settings, stored] = await Promise.all([getAll('settings'), getAll('challenges')]);
    saved = savedCategories(settings);
    challenges = stored;
    list = listCategories(saved, challenges);
  }

  // Reads the latest data first, in case another device changed it while the dialog was open.
  async function save(build) {
    if (busy) return;
    busy = true;
    error.textContent = '';
    try {
      await load();
      const change = build();
      if (typeof change === 'string') { error.textContent = change; return; }
      const { challenges: moved = [], settings = [], remove = [], move } = change;
      if (moved.length || settings.length) await putMany({ challenges: moved, settings });
      for (const key of remove) await deleteRecord('settings', key);
      await load();
      mode = null;
      onChange(saved, moved, move);
      draw();
      add.elements.name.focus();
    } catch (problem) {
      error.textContent = problem.message || 'Could not save the category.';
    } finally { busy = false; }
  }

  add.onsubmit = (event) => {
    event.preventDefault();
    const name = cleanCategory(add.elements.name.value);
    void save(() => {
      const problem = categoryProblem(list, name);
      if (problem) return problem;
      add.reset();
      return { settings: keepCategories(saved, [name]) };
    });
  };
  rows.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.mode) {
      mode = { type: button.dataset.mode, key: list[Number(button.dataset.index)].key };
      error.textContent = '';
      draw(mode.type === 'rename' ? '[data-rename] input' : '[data-cancel]');
    } else if (button.hasAttribute('data-cancel')) {
      const { key, type } = mode;
      mode = null;
      error.textContent = '';
      draw(`[data-mode="${type}"][data-index="${list.findIndex((item) => item.key === key)}"]`);
    } else if (button.hasAttribute('data-confirm')) {
      const { key } = mode;
      void save(() => ({ ...changeCategory(saved, challenges, key), move: { from: key, to: '' } }));
    }
  });
  rows.addEventListener('submit', (event) => {
    event.preventDefault();
    const { key } = mode;
    const name = cleanCategory(event.target.elements.name.value);
    void save(() => {
      if (!list.some((item) => item.key === key)) return 'This category no longer exists.';
      return categoryProblem(list, name, key) || { ...changeCategory(saved, challenges, key, name), move: { from: key, to: categoryKey(name) } };
    });
  });
  body.querySelector('[data-done]').onclick = closeDialog;
  draw();
  add.elements.name.focus();
}
