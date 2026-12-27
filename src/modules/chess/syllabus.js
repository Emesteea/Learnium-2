import '../../core/syllabus/styles.css';
import { createSyllabus } from '../../core/syllabus/features/workspace.js';
import { CHESS_SPECIALISED_TYPES } from '../../core/syllabus/common-tools.js';
import { dashboardPanel } from './dashboard.js';
import { openEntryForm } from './forms.js';
import { openActivity } from './trainer.js';
import { TYPES, typeMeta } from './data.js';
import { dateNow, escapeHtml, nextOrder, uid } from '../../core/utils.js';
import { getSetting } from '../../core/db.js';
import { lastRememberedChessEntry, rememberChessEntry } from './resume.js';

const CHESS_TYPES = new Set(CHESS_SPECIALISED_TYPES.map((type) => type.id));
let chessApi = null;

function missedPuzzles(api) {
  const puzzleIds = new Set(api.entries.filter((entry) => entry.type === 'puzzle').map((entry) => entry.id));
  const missed = new Map();
  for (const session of api.sessions || []) {
    if (!puzzleIds.has(session.entryId) || !(session.mistakes > 0)) continue;
    missed.set(session.entryId, (missed.get(session.entryId) || 0) + session.mistakes);
  }
  return [...missed.entries()]
    .map(([id, mistakes]) => ({ entry: api.entry(id), mistakes }))
    .filter((row) => row.entry);
}

function chessListExtra(api, parent) {
  if (parent) return '';
  const lastId = lastRememberedChessEntry();
  const last = lastId ? api.entry(lastId) : null;
  const missed = missedPuzzles(api);
  if (!last && !missed.length) return '';
  const resume = last
    ? `<button type="button" class="button button-secondary" data-chess-open="${escapeHtml(last.id)}">Continue ${escapeHtml(last.title)}</button>`
    : '';
  const missedList = missed.length
    ? `<div class="chess-missed-list"><strong>Practise missed puzzles</strong>${missed
        .map((row) => `<button type="button" class="practice-row" data-chess-open="${escapeHtml(row.entry.id)}"><span>${escapeHtml(row.entry.title)}</span><small>${row.mistakes} earlier mistake${row.mistakes === 1 ? '' : 's'}</small></button>`)
        .join('')}</div>`
    : '';
  return `<section class="chess-resume-panel">${resume}${missedList}</section>`;
}

function bindChessExtras() {
  document.querySelectorAll('[data-chess-open]').forEach((button) => {
    button.onclick = () => chessApi?.openEntry(button.dataset.chessOpen);
  });
}

if (!globalThis.__learniumChessOpenBound) {
  globalThis.__learniumChessOpenBound = true;
  document.addEventListener('click', (event) => {
    const button = event.target.closest?.('[data-chess-open]');
    if (button) chessApi?.openEntry(button.dataset.chessOpen);
  });
}

function chessDashboard(entries, title, sessions) {
  return dashboardPanel(entries, title, sessions, TYPES);
}

async function openChessForm(type, existing, parentTitle, save, api) {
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
  if (!CHESS_TYPES.has(type) && type !== 'item' && type !== 'note') return false;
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
        ? `<details class="import-issues" open><summary>${result.issues.length} warning or issue${result.issues.length === 1 ? '' : 's'}</summary><ul>${result.issues.map((issue) => `<li><b>${issue.sheet}${issue.row ? ` row ${issue.row}` : ''}:</b> ${issue.message}</li>`).join('')}</ul></details>`
        : '<p class="success-note">No validation issues found.</p>';
      previewRoot.innerHTML = `<div class="import-result"><div class="import-result-summary"><strong>${result.accepted.length} ${typeMeta(type).label} record${result.accepted.length === 1 ? '' : 's'} ready</strong><span>${file.name}</span></div>${issueList}${result.accepted.length ? `<button class="button button-primary" type="button" data-commit-import>Import ${result.accepted.length} records</button>` : '<p class="error-note">No valid records are ready to import.</p>'}</div>`;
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
      previewRoot.innerHTML = `<p class="error-note">${error.message || 'The workbook could not be read.'}</p>`;
    }
  });
  body.querySelector('.dialog-copy')?.insertAdjacentHTML('afterend', `<p class="selected-import-type">Importing: <strong>${typeMeta(type).label}</strong>. Only that sheet will be processed.</p>`);
  return true;
}

function chessActivity(entry, api) {
  if (!CHESS_TYPES.has(entry.type)) return null;
  return {
    wide: true,
    content: '<div class="loading-state" role="status">Loading chess activity…</div>',
    mount() {
      const siblings = api.entries
        .filter((row) => (row.parentId || null) === (entry.parentId || null) && row.type !== 'item')
        .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
      const index = siblings.findIndex((row) => row.id === entry.id);
      openActivity(entry, {
        breadcrumb: api.context.challenge.title,
        previousSibling: index > 0 ? siblings[index - 1] : null,
        nextSibling: index >= 0 && index < siblings.length - 1 ? siblings[index + 1] : null,
        siblingPosition: index + 1,
        siblingCount: siblings.length,
        onBack: () => api.showList(),
        onNavigate: (sibling) => api.openEntry(sibling.id),
        onEdit: (item) => api.editEntry(item.id),
        onDelete: (item) => api.deleteEntry(item.id),
        onToggleCompleted: async (value) => {
          const current = api.entry(entry.id);
          if (!current) return;
          await api.save({ entries: [{ ...current, completed: value, updatedAt: dateNow() }] });
        },
        onSessionSaved: async () => {
          await api.reload();
        },
      });
      return () => {};
    },
  };
}

const syllabus = createSyllabus({
  moduleId: 'chess',
  systemId: 'chess',
  name: 'Chess',
  challengeLabel: 'Chess Challenge',
  specialisedLabel: 'Materials',
  types: CHESS_SPECIALISED_TYPES,
  dashboard: chessDashboard,
  listExtra: chessListExtra,
  emptyText: 'This container can hold Items, Common Tools, Puzzles, Lines, Diagrams, and Games.',
  async initialize(api) {
    chessApi = api;
    rememberChessEntry((await getSetting(`chess-last:${api.context.challenge.id}`)) || null);
  },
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

export async function open(context) {
  await syllabus.open(context);
  bindChessExtras();
}

export async function renderCurrent() {
  if (chessApi?.context?.challenge?.id) {
    rememberChessEntry((await getSetting(`chess-last:${chessApi.context.challenge.id}`)) || lastRememberedChessEntry());
  }
  await syllabus.renderCurrent();
  bindChessExtras();
}

export const { close, flush } = syllabus;
