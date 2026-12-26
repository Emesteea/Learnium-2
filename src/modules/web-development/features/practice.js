import { createWorkspace, removeItem, setCompletion, topicPath, validateTests } from '../data/storage.js';
import { badge, button, codeBlock, empty, fileEditor, openForm, options, testEditor } from '../components/ui.js';
import { clone, dateNow, esc, files, stamp, uid } from '../utils/index.js';
import { relatedLibrary } from './learning.js';
import { resultsHtml } from './studio.js';

export const practice = {
  list(app) {
    const f = app.filters.practice || {};
    const items = app.data.exercises.filter((item) =>
      (!f.difficulty || item.difficulty === f.difficulty)
      && (!f.status || (f.status === 'completed' ? item.completed : !item.completed))
      && (!f.topic || item.topicId === f.topic));
    return `<div class="wd-toolbar"><div><h2>Practice</h2><p class="small-muted">Write code, fix bugs, and check your solutions.</p></div>
      ${button('＋ Add exercise', 'exercise-add', '', 'primary')}</div>
      <div class="wd-filters wd-filters-small">
        <label class="field"><span>Difficulty</span><select data-practice-filter="difficulty">${options([['', 'All levels'], ['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']], f.difficulty)}</select></label>
        <label class="field"><span>Status</span><select data-practice-filter="status">${options([['', 'All exercises'], ['incomplete', 'Incomplete'], ['completed', 'Completed']], f.status)}</select></label>
        <label class="field"><span>Topic</span><select data-practice-filter="topic">${options([['', 'All topics'], ...app.data.topics.map((topic) => [topic.id, topicPath(app.data, topic.id)])], f.topic)}</select></label>
      </div>
      ${items.length ? `<div class="wd-list">${items.map((item) => `<article class="wd-list-item">
        <div><button type="button" class="wd-title-button" data-action="go" data-page="exercise" data-id="${esc(item.id)}">${esc(item.title)}</button>
        <div class="wd-row wd-meta">${badge(item.kind === 'debugging' ? 'Debugging' : 'Coding')}${badge(capitalize(item.difficulty || 'beginner'))}
        <span class="small-muted">${esc(topicPath(app.data, item.topicId))}</span>${item.completed ? badge('Completed', 'success') : ''}</div></div>
        ${button(item.workspaceId && app.find('workspaces', item.workspaceId) ? 'Continue' : 'Start', 'exercise-start', item.id, 'primary')}
      </article>`).join('')}</div>` : empty('No exercises found', 'Add an exercise or change the filters.', button('＋ Add exercise', 'exercise-add', '', 'primary'))}`;
  },

  detail(app) {
    const item = app.find('exercises', app.view.id);
    const attempts = app.data.attempts.filter((attempt) => attempt.exerciseId === item.id);
    const lesson = app.find('lessons', item.lessonId);
    return `<div class="wd-toolbar">${button('← Back', 'back', '', 'quiet')}
      <div class="wd-row">${button('Edit exercise', 'exercise-edit', item.id)}${button('Delete', 'exercise-delete', item.id, 'quiet')}
      ${button(item.workspaceId && app.find('workspaces', item.workspaceId) ? 'Continue exercise' : 'Start exercise', 'exercise-start', item.id, 'primary')}</div></div>
      <article class="wd-panel wd-reading">
        <div class="wd-row">${badge(item.kind === 'debugging' ? 'Debugging' : 'Coding')}${badge(capitalize(item.difficulty || 'beginner'))}${item.completed ? badge('Completed', 'success') : ''}</div>
        <h2 class="wd-detail-title">${esc(item.title)}</h2>
        <div class="wd-prose">${esc(item.instructions || '')}</div>
        <p class="small-muted wd-section-small">${item.tests.length ? `${item.tests.length} automated ${item.tests.length === 1 ? 'test' : 'tests'}` : 'Complete this exercise manually.'}</p>
        <div class="wd-row">
          ${lesson ? button('Open related lesson', 'go', lesson.id, 'quiet', 'data-page="lesson"') : ''}
          ${item.solution?.length ? button('View reference solution', 'exercise-solution', item.id) : ''}
          ${!item.tests.length || item.completed ? button(item.completed ? 'Mark incomplete' : 'Mark exercise complete', 'exercise-manual', item.id) : ''}
        </div>
      </article>
      <section class="wd-section"><h2>Saved attempts</h2>
        ${attempts.length ? `<div class="wd-list">${attempts.map((attempt) => `<details class="wd-panel wd-attempt">
          <summary>${attempt.passed ? badge('Passed', 'success') : badge(attempt.manual ? 'Manual' : 'Not passed')}
          ${esc(new Date(attempt.createdAt).toLocaleString())}
          ${attempt.usedSolution ? '<span class="small-muted"> · Reference solution viewed</span>' : attempt.usedHints ? `<span class="small-muted"> · ${Number(attempt.usedHints)} hints used</span>` : ''}</summary>
          <div class="wd-section-small">${attempt.results.length ? resultsHtml(attempt.results) : ''}
          ${attempt.files.map((file) => codeBlock(file, { theme: app.data.preferences?.codeTheme || 'dark' })).join('')}
          ${button('Restore this attempt', 'attempt-restore', attempt.id)}</div>
        </details>`).join('')}</div>` : '<p class="small-muted">Run Check solution in Studio to save an attempt.</p>'}
      </section>
      ${relatedLibrary(app, 'exercises', item.id)}`;
  },

  register(app) {
    const { actions, ui } = app;
    const filter = (event) => {
      const input = event.target.closest?.('[data-practice-filter]');
      if (!input || app.closed) return;
      app.filters.practice = { ...app.filters.practice, [input.dataset.practiceFilter]: input.value };
      app.render();
    };
    app.root.addEventListener('change', filter);
    const previousClose = app.removeLibraryListeners;
    app.removeLibraryListeners = () => {
      previousClose?.();
      app.root.removeEventListener('change', filter);
    };

    function form(item = null) {
      const data = app.data;
      openForm(ui, {
        title: item ? 'Edit exercise' : 'Add exercise',
        wide: true,
        values: item ? { ...item, hintsText: (item.hints || []).join('\n') } : { kind: 'coding', difficulty: 'beginner', topicId: app.filters.topic || '' },
        fields: [
          { name: 'title', label: 'Exercise title', required: true, full: true },
          { name: 'topicId', label: 'Topic', type: 'select', options: [['', 'No topic'], ...data.topics.map((topic) => [topic.id, topicPath(data, topic.id)])] },
          { name: 'lessonId', label: 'Related lesson', type: 'select', options: [['', 'No lesson'], ...data.lessons.map((lesson) => [lesson.id, lesson.title])] },
          { name: 'kind', label: 'Exercise type', type: 'select', options: [['coding', 'Coding'], ['debugging', 'Debugging']] },
          { name: 'difficulty', label: 'Difficulty', type: 'select', options: [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']] },
          { name: 'instructions', label: 'Instructions', type: 'textarea', rows: 4, required: true },
          { name: 'hintsText', label: 'Hints', type: 'textarea', rows: 3, hint: 'Enter one hint per line.' },
        ],
        extra: fileEditor('starter', item?.files || files('script.js', ''), { label: 'Starter files' })
          + testEditor(item?.tests || [])
          + fileEditor('solution', item?.solution || [], { label: 'Reference solution (optional)', allowEmpty: true }),
        onSubmit: async (values) => {
          validateTests(values.tests);
          const id = item?.id || uid();
          await app.commit((next) => {
            const fields = {
              title: values.title, topicId: values.topicId, lessonId: values.lessonId,
              kind: values.kind, difficulty: values.difficulty, instructions: values.instructions,
              hints: values.hintsText.split('\n').map((line) => line.trim()).filter(Boolean),
              files: values.fileSets.starter, solution: values.fileSets.solution, tests: values.tests,
            };
            if (item) {
              Object.assign(next.exercises.find((row) => row.id === id), fields, { updatedAt: dateNow() });
              const workspace = next.workspaces.find((ws) => ws.id === item.workspaceId);
              if (workspace) workspace.original = clone(fields.files);
            } else {
              next.exercises.push(stamp({ id, ...fields, completed: false, workspaceId: '', usedHints: 0, usedSolution: false }));
            }
          }, { render: false, message: 'Exercise saved.' });
          if (item) app.render();
          else await app.navigate('exercise', id);
        },
      });
    }

    async function start(id) {
      const item = app.find('exercises', id);
      const existing = app.find('workspaces', item.workspaceId);
      if (existing) {
        await app.navigate('workspace', existing.id);
        return;
      }
      const ws = createWorkspace({
        title: item.title, mode: item.files.length > 1 ? 'project' : 'quick',
        files: clone(item.files), source: { type: 'exercises', id }, topicId: item.topicId || '',
      });
      const ok = await app.change((next) => {
        next.workspaces.push(ws);
        next.exercises.find((row) => row.id === id).workspaceId = ws.id;
      }, { render: false });
      if (ok) await app.navigate('workspace', ws.id);
    }

    Object.assign(actions, {
      'exercise-add': () => form(),
      'exercise-edit': (id) => form(app.find('exercises', id)),
      'exercise-start': start,
      'exercise-delete': async (id) => {
        const item = app.find('exercises', id);
        if (!await ui.confirmAction({ title: 'Delete this exercise?', message: `“${item.title}” and its saved attempts will be deleted. Its workspace will remain in Studio.` })) return;
        if (await app.change((next) => removeItem(next, 'exercises', id), { render: false })) app.navigate('practice');
      },
      'exercise-manual': (id) => app.change((next) => {
        const item = next.exercises.find((row) => row.id === id);
        setCompletion(next, item, !item.completed, 'exercise');
      }),
      'exercise-hint': (id) => app.change((next) => {
        const item = next.exercises.find((row) => row.id === id);
        item.usedHints = Math.min((item.hints || []).length, (Number(item.usedHints) || 0) + 1);
      }),
      'exercise-solution': async (id) => {
        const item = app.find('exercises', id);
        if (!item.usedSolution) {
          const ok = await app.change((next) => {
            next.exercises.find((row) => row.id === id).usedSolution = true;
          }, { render: false });
          if (!ok) return;
        }
        const ws = app.find('workspaces', item.workspaceId);
        const body = ui.openDialog({
          title: 'Reference solution', wide: true,
          body: `<div class="web-development"><p class="dialog-copy">This is one possible solution. Other solutions can also pass the tests.</p>
            <div class="wd-comparison">
              <section><h3>Reference solution</h3>${item.solution.map((file) => codeBlock(file, { theme: app.data.preferences?.codeTheme || 'dark' })).join('')}</section>
              ${ws ? `<section><h3>Your current code</h3>${ws.files.map((file) => codeBlock(file, { theme: app.data.preferences?.codeTheme || 'dark' })).join('')}</section>` : ''}
            </div>
            <div class="dialog-actions"><button type="button" class="button button-secondary" data-done>Close</button></div></div>`,
        });
        body.querySelector('[data-done]').addEventListener('click', ui.closeDialog);
        const { enhanceCode } = await import('../components/ui.js');
        enhanceCode(body, ui);
      },
      'attempt-restore': async (id) => {
        const attempt = app.find('attempts', id);
        const item = app.find('exercises', attempt.exerciseId);
        const existing = app.find('workspaces', item.workspaceId);
        if (existing && !await ui.confirmAction({ title: 'Restore this attempt?', message: 'The current code in this exercise workspace will be replaced by the selected attempt.', confirmText: 'Restore attempt', danger: false })) return;
        let workspaceId = existing?.id;
        const ok = await app.change((next) => {
          if (workspaceId) {
            const ws = next.workspaces.find((row) => row.id === workspaceId);
            ws.files = clone(attempt.files);
            ws.activeFileId = ws.files[0].id;
            ws.updatedAt = dateNow();
          } else {
            const ws = createWorkspace({ title: item.title, mode: attempt.files.length > 1 ? 'project' : 'quick', files: clone(attempt.files), source: { type: 'exercises', id: item.id }, topicId: item.topicId || '' });
            workspaceId = ws.id;
            next.workspaces.push(ws);
            next.exercises.find((row) => row.id === item.id).workspaceId = ws.id;
          }
        }, { render: false });
        if (ok) await app.navigate('workspace', workspaceId);
      },
    });
  },
};

function capitalize(value) {
  return String(value).charAt(0).toUpperCase() + String(value).slice(1);
}
