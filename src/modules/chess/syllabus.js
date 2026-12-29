import '../../core/syllabus/styles.css';
import { createSyllabus } from '../../core/syllabus/features/workspace.js';
import { isPracticeType } from '../../core/syllabus/utils/index.js';
import { dashboardPanel } from './dashboard.js';
import { openEntryForm } from './forms.js';
import { openActivity } from './trainer.js';
import { CHESS_SPECIALISED_TYPES, TYPES, typeMeta } from './data.js';
import { dateNow, escapeHtml, nextOrder, uid } from '../../core/utils.js';

const CHESS_TYPES = new Set(CHESS_SPECIALISED_TYPES.map((type) => type.id));

function chessDashboard(entries, title, sessions) {
  return dashboardPanel(entries, title, sessions, TYPES.filter((type) => !isPracticeType(type.id)));
}

function openChessForm(type, existing, parentTitle, save, api) {
  if (!CHESS_TYPES.has(type)) return false;
  openEntryForm(type, existing, { challengeId: api.context.challenge.id, parentId: existing?.parentId || api.parentId }, async (payload) => {
    await save({
      ...(existing || {}),
      ...payload,
      title: payload.title,
      type,
    });
  });
  return true;
}

async function importChessEntries(type, parentId, api) {
  if (!CHESS_TYPES.has(type)) return false;
  const importer = await import('./importer.js');
  const { showImportDialog } = await import('./forms.js');
  const challenge = api.context.challenge;
  const body = showImportDialog(importer.downloadImportTemplate, async (file, previewRoot) => {
    previewRoot.innerHTML = '<div class="loading-state">Reading workbook and validating rows…</div>';
    try {
      const result = await importer.previewWorkbook(file, {
        challenge,
        parentId,
        currentEntries: api.entries,
        selectedType: type,
      });
      const issueList = result.issues.length
        ? `<details class="import-issues" open><summary>${result.issues.length} warning or issue${result.issues.length === 1 ? '' : 's'}</summary><ul>${result.issues.map((issue) => `<li><b>${escapeHtml(issue.sheet)}${issue.row ? ` row ${issue.row}` : ''}:</b> ${escapeHtml(issue.message)}</li>`).join('')}</ul></details>`
        : '<p class="success-note">No validation issues found.</p>';
      previewRoot.innerHTML = `<div class="import-result"><div class="import-result-summary"><strong>${result.accepted.length} ${escapeHtml(typeMeta(type).label)} record${result.accepted.length === 1 ? '' : 's'} ready</strong><span>${escapeHtml(file.name)}</span></div>${issueList}${result.accepted.length ? `<button class="button button-primary" type="button" data-commit-import>Import ${result.accepted.length} records</button>` : '<p class="error-note">No valid records are ready to import.</p>'}</div>`;
      previewRoot.querySelector('[data-commit-import]')?.addEventListener('click', async () => {
        const now = dateNow();
        const records = result.accepted.map((entry, index) => ({
          ...entry,
          sortOrder: nextOrder(api.entries.filter((row) => (row.parentId || null) === (entry.parentId || null))) + index,
          originalOrder: entry.originalOrder ?? index,
          createdAt: entry.createdAt || now,
          updatedAt: now,
        }));
        await api.save({
          entries: records,
          imports: [{ id: uid(), challengeId: challenge.id, fileName: file.name, type, importedCount: records.length, issueCount: result.issues.length, createdAt: now }],
        });
        api.context.ui.closeDialog();
        await api.reload();
      });
    } catch (error) {
      previewRoot.innerHTML = `<p class="error-note">${escapeHtml(error.message || 'The workbook could not be read.')}</p>`;
    }
  });
  body.querySelector('.dialog-copy')?.insertAdjacentHTML('afterend', `<p class="selected-import-type">Importing: <strong>${escapeHtml(typeMeta(type).label)}</strong>. Only that sheet will be processed.</p>`);
  return true;
}

function chessActivity(entry, api) {
  if (!CHESS_TYPES.has(entry.type)) return null;
  let board = null;
  return {
    wide: true,
    content: '<div class="loading-state" role="status">Loading chess activity…</div>',
    leave: () => board?.leave(),
    mount() {
      const siblings = api.entries
        .filter((row) => (row.parentId || null) === (entry.parentId || null) && row.type !== 'item')
        .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
      const index = siblings.findIndex((row) => row.id === entry.id);
      openActivity(entry, {
        onOpen: (controls) => { board = controls; },
        locationPath: api.locationPath(entry.id),
        onRendered: api.watchLocationPath,
        previousSibling: index > 0 ? siblings[index - 1] : null,
        nextSibling: index >= 0 && index < siblings.length - 1 ? siblings[index + 1] : null,
        siblingPosition: index + 1,
        siblingCount: siblings.length,
        onBack: async () => {
          await api.showList();
          await api.reload();
        },
        onNavigate: (sibling) => api.openEntry(sibling.id),
        onEdit: (item) => api.editEntry(item.id),
        onDelete: (item) => api.deleteEntry(item.id),
        onToggleCompleted: async (value) => {
          const current = api.entry(entry.id);
          if (!current) return;
          await api.save({ entries: [{ ...current, completed: value, updatedAt: dateNow() }] });
        },
        onSessionSaved: async () => {},
      });
      return () => board?.close();
    },
  };
}

const syllabus = createSyllabus({
  moduleId: 'chess',
  systemId: 'chess',
  name: 'Chess',
  challengeLabel: 'Chess Challenge',
  types: CHESS_SPECIALISED_TYPES,
  dashboard: chessDashboard,
  emptyText: 'This container can hold Items, Notes, Lessons, References, Puzzles, Lines, Diagrams, Games, Quizzes, Flashcards, and Exercises.',
  retainPracticeOnDelete: true,
  openForm: openChessForm,
  importEntries: importChessEntries,
  activity: chessActivity,
  isWide: (entry) => CHESS_TYPES.has(entry.type),
  preview(entry) {
    if (entry.type === 'puzzle') return entry.theme || 'Interactive position';
    if (entry.type === 'line') return `${entry.moveCount || 0} half-moves · Train or analyse`;
    if (entry.type === 'game') return `${entry.whiteName || 'White'} vs ${entry.blackName || 'Black'}`;
    if (entry.type === 'diagram') return entry.caption || 'Static FEN position';
    return '';
  },
});

export const { open, renderCurrent, close, flush } = syllabus;
