import '../../core/syllabus/styles.css';
import './styles.css';
import { createSyllabus } from '../../core/syllabus/features/workspace.js';
import { createSyllabusData } from '../../core/syllabus/data/storage.js';
import { createSyllabusCommunity } from '../../core/syllabus/data/community.js';
import { escapeHtml } from '../../core/utils.js';
import { getLearningProgress } from './dashboard.js';

const MODULE_ID = 'example-discipline';

// Core automatically provides Common Tools and Quiz & Practice Tools.
// Do not re-register, copy, or override those shared tools. The hooks below
// (openForm, activity, preview, importHeaders, importRow) run only for the
// Specialised Tools listed in `types`.
const syllabus = createSyllabus({
  moduleId: MODULE_ID,
  systemId: MODULE_ID,
  name: 'Example Discipline',
  challengeLabel: 'Example Discipline Challenge',
  // Register only this discipline's Specialised Tools here.
  types: [
    {
      id: 'interactive-practice',
      label: 'Interactive Practice',
      plural: 'Interactive Practices',
      icon: '▶',
      category: 'activity',
    },
  ],

  openForm(type, existing, parentTitle, save, api) {
    if (type !== 'interactive-practice') return false;
    const ui = api.context.ui;
    const body = ui.openDialog({
      title: `${existing ? 'Edit' : 'Add'} Interactive Practice`,
      body: `<p class="dialog-copy">Inside <strong>${escapeHtml(parentTitle)}</strong>.</p>
        <form class="challenge-form">
          <label class="field"><span>Title *</span><input name="title" required value="${escapeHtml(existing?.title || '')}"></label>
          <label class="field"><span>Instructions</span><textarea name="instructions" rows="4">${escapeHtml(existing?.instructions || '')}</textarea></label>
          <div class="form-error" data-error role="alert"></div>
          <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-primary">Save</button></div>
        </form>`,
    });
    body.classList.add('general-learning');
    body.querySelector('[data-cancel]').addEventListener('click', ui.closeDialog);
    body.querySelector('form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      try {
        const title = form.elements.title.value.trim();
        if (!title) throw new Error('A title is required.');
        await save({
          title,
          instructions: form.elements.instructions.value.trim(),
          completed: existing?.completed || false,
        });
      } catch (error) {
        body.querySelector('[data-error]').textContent = error.message;
      }
    });
    return true;
  },

  preview(entry) {
    return entry.type === 'interactive-practice' ? entry.instructions || '' : '';
  },

  activity(entry) {
    if (entry.type !== 'interactive-practice') return null;
    return {
      content: `<section class="study-intro example-discipline"><h2>Interactive Practice</h2>
        <p>${escapeHtml(entry.instructions || 'Practise this topic.')}</p>
        <button type="button" class="button button-primary" data-practise>Start practice</button>
        <p data-practice-result aria-live="polite"></p></section>`,
      mount(root) {
        root.querySelector('[data-practise]').addEventListener('click', () => {
          root.querySelector('[data-practice-result]').textContent =
            'Replace this example with your discipline’s interactive tool.';
        });
      },
    };
  },

  importHeaders: {
    'interactive-practice': ['Title', 'Parent Path', 'Order', 'Instructions'],
  },
  importPrefix: MODULE_ID,
  importRow(type, row) {
    return { instructions: row.Instructions || '', detail: row.Instructions || '' };
  },
});

export default {
  id: MODULE_ID,
  name: 'Example Discipline',
  cardLabel: 'Example Discipline challenge',
  data: createSyllabusData(MODULE_ID),
  // Only these fields are published to Community. Add specialised content fields here.
  community: createSyllabusCommunity(MODULE_ID, {
    types: [{ id: 'interactive-practice', label: 'Interactive Practice' }],
  }),

  getProgress(challenge, data) {
    return getLearningProgress((data.entries || []).filter((entry) => entry.challengeId === challenge.id));
  },

  open: syllabus.open,
  render: syllabus.renderCurrent,
  close: syllabus.close,
};
