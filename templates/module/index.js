import './styles.css';
import { dateNow, escapeHtml, uid } from '../../core/utils.js';
import { renderModuleDashboard } from '../../core/module-dashboard.js';
import { getDashboardData, getLearningProgress } from './dashboard.js';

export default {
  id: 'example-discipline',
  name: 'Example Discipline',

  // Core stores, backs up, and restores this module's data.
  data: {
    stores: ['settings'],
    validate(value) {
      if (!value || !Array.isArray(value.items)) {
        throw new Error('The backup contains invalid data for Example Discipline.');
      }
    },
  },

  getProgress(challenge, data) {
    return getLearningProgress(data.moduleData?.[`module:example-discipline:${challenge.id}`] || { items: [] });
  },

  async open(context) {
    const { challenge, root, goHome, showChallengeSettings, toggleChallengeComplete, storage, ui } = context;
    ui.setAppContent('<section class="contents-page"><div class="loading-state" role="status">Loading…</div></section>');
    const loading = root.firstElementChild;
    let saved;
    try {
      saved = (await storage.load()) || { items: [] };
    } catch (error) {
      if (root.firstElementChild !== loading) return;
      ui.setAppContent(`<section class="contents-page"><div class="empty-state"><h2>Unable to load this workspace</h2><p>${escapeHtml(error.message)}</p><button type="button" class="button button-primary" data-home>Back to challenges</button></div></section>`);
      root.querySelector('[data-home]').addEventListener('click', goHome);
      return;
    }
    // The user may have left this workspace while its data was loading.
    if (root.firstElementChild !== loading) return;

    let tab = 'all';

    function render() {
      const items = saved.items.filter((item) => tab === 'all' || !item.completed);
      ui.setAppContent(`<section class="contents-page example-discipline">
        <div class="contents-navigation">
          <button type="button" class="back-link back-link-strong" data-home>← All challenges</button>
          <div class="breadcrumbs"><button type="button" class="crumb" data-home>Challenges</button><span>›</span><span>${escapeHtml(challenge.title)}</span></div>
        </div>
        <div class="page-heading-row challenge-heading">
          <div><div class="eyebrow">Challenge</div><h1>${escapeHtml(challenge.title)}</h1><p class="page-lede">${escapeHtml(challenge.description || challenge.objective || '')}</p></div>
          <div class="heading-actions">
            <button class="button button-secondary" type="button" data-settings>⚙ Challenge settings</button>
            <button class="button ${challenge.completed ? 'button-complete' : 'button-quiet'}" type="button" data-complete>${challenge.completed ? '✓ Completed' : 'Mark complete'}</button>
            <button class="button button-primary" type="button" data-add>＋ Add</button>
          </div>
        </div>
        ${renderModuleDashboard(getDashboardData(saved))}
        <div class="challenge-tabs" role="tablist" aria-label="Content status">
          <button type="button" class="challenge-tab ${tab === 'all' ? 'is-active' : ''}" role="tab" aria-selected="${tab === 'all'}" data-tab="all">All</button>
          <button type="button" class="challenge-tab ${tab === 'active' ? 'is-active' : ''}" role="tab" aria-selected="${tab === 'active'}" data-tab="active">Incomplete</button>
        </div>
        <div class="entry-list">
          ${items.length ? items.map((item) => `<article class="entry-tile">
            <div class="entry-main"><div class="entry-copy"><strong>${escapeHtml(item.title)}</strong></div></div>
            <div class="entry-actions">
              <button type="button" class="button ${item.completed ? 'button-complete' : 'button-quiet'} button-small" data-toggle="${escapeHtml(item.id)}">${item.completed ? '✓ Completed' : 'Mark complete'}</button>
              <button type="button" class="icon-button danger-icon" data-delete="${escapeHtml(item.id)}" aria-label="Delete ${escapeHtml(item.title)}">⌫</button>
            </div>
          </article>`).join('') : '<div class="empty-state compact-empty"><h2>No content yet</h2><p>Add content to begin learning.</p></div>'}
        </div>
      </section>`);

      root.querySelectorAll('[data-home]').forEach((button) => button.addEventListener('click', goHome));
      root.querySelector('[data-settings]').addEventListener('click', showChallengeSettings);
      root.querySelector('[data-complete]').addEventListener('click', async () => {
        try { await toggleChallengeComplete(); render(); }
        catch (error) { ui.showToast(error.message, 'error'); }
      });
      root.querySelectorAll('[data-tab]').forEach((button) => button.addEventListener('click', () => {
        tab = button.dataset.tab;
        render();
      }));
      root.querySelector('[data-add]').addEventListener('click', addItem);
      root.querySelectorAll('[data-toggle]').forEach((button) => button.addEventListener('click', () => {
        update(saved.items.map((item) => item.id === button.dataset.toggle ? { ...item, completed: !item.completed, updatedAt: dateNow() } : item));
      }));
      root.querySelectorAll('[data-delete]').forEach((button) => button.addEventListener('click', async () => {
        const item = saved.items.find((row) => row.id === button.dataset.delete);
        const ok = await ui.confirmAction({ title: 'Delete this item?', message: `This will remove “${item.title}”.` });
        if (ok) await update(saved.items.filter((row) => row.id !== item.id));
      }));
    }

    async function update(items) {
      const next = { ...saved, items, updatedAt: dateNow() };
      try {
        await storage.save(next);
        saved = next;
        render();
        ui.showToast('Changes saved.');
        return true;
      } catch (error) {
        ui.showToast(error.message || 'Could not save changes.', 'error');
        return false;
      }
    }

    function addItem() {
      const body = ui.openDialog({
        title: 'Add content',
        body: `<form class="challenge-form">
          <label class="field"><span>Title *</span><input name="title" required></label>
          <div class="form-error" data-error role="alert"></div>
          <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-primary">Create</button></div>
        </form>`,
      });
      body.querySelector('[data-cancel]').addEventListener('click', ui.closeDialog);
      body.querySelector('form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const title = String(new FormData(event.currentTarget).get('title') || '').trim();
        if (!title) {
          body.querySelector('[data-error]').textContent = 'Title is required.';
          return;
        }
        if (await update([...saved.items, { id: uid(), title, completed: false, updatedAt: dateNow() }])) ui.closeDialog();
      });
    }

    render();
  },

  // Optional: remove document-level listeners and timers when Core leaves the module.
  close() {},
};
