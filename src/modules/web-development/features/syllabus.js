import { createSyllabus } from '../../../core/syllabus/features/workspace.js';
import { plainText as textContent } from '../../../core/utils.js';
import { getAll, getById } from '../../../core/db.js';
import { createStorage } from '../../../core/syllabus/data/storage.js';
import {
  bindEditors,
  blocksEditor,
  button,
  codeBlock,
  enhanceCode,
  field,
  fileEditor,
  openForm,
  readBlocks,
  testEditor,
} from '../components/ui.js';
import { starterData } from '../data/starter-content.js';
import { validateTests } from '../data/storage.js';
import { initializeSyllabus, isCoding, newCode, paragraphs, starterFor, starterWeb } from '../data/syllabus-data.js';
import {
  clone,
  dateNow,
  esc,
  files,
  makeFile,
  safeUrl,
  uid,
  validateFiles,
  validatePath,
  LIMITS,
} from '../utils/index.js';
import { resultsHtml, studio } from './studio.js';
import { defaultSnippet, mountSnippet, snippetMarkup } from './snippet.js';
import { mountUtilities, UTILITY_OPTIONS, utilityHtml } from './utilities.js';
import { dashboardPanel } from '../dashboard.js';

export const SPECIAL_TYPES = [
  {
    id: 'coding-workspace',
    label: 'Coding Workspace',
    plural: 'Coding Workspaces',
    icon: '⌨',
    category: 'activity',
    specialised: true,
  },
  { id: 'project', label: 'Project', plural: 'Projects', icon: '◆', category: 'activity', specialised: true },
  {
    id: 'developer-utility',
    label: 'Developer Utility',
    plural: 'Developer Utilities',
    icon: '⚙',
    category: 'activity',
    specialised: true,
  },
  {
    id: 'code-snippet',
    label: 'Code Snippet',
    plural: 'Code Snippets',
    icon: '</>',
    category: 'activity',
    specialised: true,
  },
  {
    id: 'code-files',
    label: 'Code files',
    plural: 'Code files',
    icon: '⇧',
    category: 'activity',
    specialised: true,
    importOnly: true,
  },
];

let drafts = new Set();
let queue = Promise.resolve();
let preferences = { split: 50, codeTheme: 'dark' };
let autoRunEntry = null;

function uiFor(api) {
  const ui = api.context.ui;
  return {
    ...ui,
    openDialog(options) {
      const body = ui.openDialog(options);
      body.classList.add('general-learning');
      return body;
    },
  };
}

function isCurrent(d) {
  return d.api.active && d.api.storage === d.storage;
}

async function write(api, writes, deletes = {}) {
  await api.save(writes, deletes);
}

function createDraft(api, entryId) {
  const d = {
    api,
    storage: api.storage,
    entryId,
    patch: {},
    completion: undefined,
    sessions: [],
    dirty: false,
    timer: null,
    status: null,
  };
  drafts.add(d);
  return d;
}

function setStatus(d, text, error = false) {
  if (!d.status?.isConnected) return;
  const node = d.status.querySelector('[data-save-status]');
  if (node) {
    node.textContent = text;
    node.classList.toggle('wd-error-text', error);
  }
  const banner = d.status.querySelector('[data-save-error]');
  if (banner) {
    banner.hidden = !error;
    banner.querySelector('[data-save-message]').textContent = error ? d.error || '' : '';
  }
}

function mark(d, patch = {}, completion = undefined) {
  Object.assign(d.patch, clone(patch));
  if (completion !== undefined) d.completion = completion;
  d.dirty = true;
  clearTimeout(d.timer);
  setStatus(d, 'Saving…');
  d.timer = setTimeout(() => {
    flushDraft(d);
  }, 650);
}

function flushDraft(d) {
  clearTimeout(d.timer);
  d.timer = null;
  const task = queue.then(async () => {
    if (!d.dirty) return true;
    const patch = d.patch;
    const completion = d.completion;
    const sessions = d.sessions;
    d.patch = {};
    d.completion = undefined;
    d.sessions = [];
    d.dirty = false;
    try {
      const latest = await getById('entries', d.entryId);
      if (!latest || latest.deletedAt) throw new Error('This entry is no longer available.');
      if (patch.code) validateFiles(patch.code.files);
      const next = {
        ...latest,
        web: { ...(latest.web || {}), ...clone(patch) },
        updatedAt: dateNow(),
      };
      if (completion !== undefined) next.completed = completion;
      const writes = { entries: [next] };
      const deletes = {};
      if (sessions.length) {
        writes.sessions = sessions;
        const existing = (await getAll('sessions'))
          .filter((session) => session.entryId === d.entryId && session.kind === 'coding')
          .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
        const remove = existing.slice(Math.max(0, 10 - sessions.length)).map((session) => session.id);
        if (remove.length) deletes.sessions = remove;
      }
      if (isCurrent(d)) await d.api.save(writes, deletes);
      else await d.storage.save(writes, deletes);
      d.error = '';
      setStatus(d, d.dirty ? 'Saving…' : 'Saved');
      if (isCurrent(d) && d.api.entryId === d.entryId) d.api.setCompletionButton(next.completed);
      return true;
    } catch (error) {
      d.patch = { ...patch, ...d.patch };
      if (d.completion === undefined) d.completion = completion;
      d.sessions = [...sessions, ...d.sessions];
      d.dirty = true;
      d.error = error.message || 'Could not save changes.';
      setStatus(d, 'Save failed', true);
      d.api.context?.ui?.showToast(d.error, 'error');
      return false;
    }
  });
  queue = task.catch(() => false);
  return task;
}

async function flushAll() {
  let ok = true;
  for (const d of [...drafts]) {
    if (d.dirty || d.timer) {
      if (!(await flushDraft(d))) ok = false;
    }
  }
  await queue;
  for (const d of drafts) {
    if (d.dirty) {
      // A change may have arrived while the previous write was in progress.
      if (!(await flushDraft(d))) ok = false;
    }
  }
  return ok;
}

async function updateEntry(api, id, mutate) {
  if (!(await flushAll())) throw new Error('Save your current changes before continuing.');
  const latest = await getById('entries', id);
  if (!latest || latest.deletedAt) throw new Error('This entry is no longer available.');
  const next = clone(latest);
  next.web ||= {};
  mutate(next);
  next.updatedAt = dateNow();
  await write(api, { entries: [next] });
  return next;
}

function codeOf(ws) {
  const code = clone(ws);
  delete code.id;
  delete code.title;
  delete code.topicId;
  delete code.createdAt;
  delete code.updatedAt;
  delete code.studioSource;
  if ('storedSource' in code) {
    code.source = code.storedSource;
    delete code.storedSource;
  }
  return code;
}

function runnable(list = []) {
  return list.some((file) => /\.(html?|css|m?js)$/i.test(file.path));
}

function blocksHtml(e) {
  const blocks = e.web?.blocks || [];
  return (
    blocks
      .map((block) => {
        if (block.type === 'text') {
          return `<section class="wd-lesson-block">${block.title ? `<h3>${esc(block.title)}</h3>` : ''}<div class="wd-prose">${esc(block.content || '')}</div></section>`;
        }
        if (block.type === 'link') {
          return `<section class="wd-lesson-block"><a href="${esc(safeUrl(block.url))}" target="_blank" rel="noopener noreferrer">${esc(block.title || block.url)} ↗</a></section>`;
        }
        return `<section class="wd-lesson-block"><div class="wd-row wd-between"><h3>${esc(block.title || 'Code example')}</h3>
      ${runnable(block.files) ? button('Try this example →', 'try-example', block.id, 'primary') : ''}</div>
      ${block.files.map((file) => codeBlock(file, { theme: preferences.codeTheme || 'dark' })).join('')}</section>`;
      })
      .join('') +
    (e.web?.prediction
      ? `<section class="wd-callout"><h3>Predict before running</h3><p class="wd-prose">${esc(e.web.prediction)}</p></section>`
      : '')
  );
}

function relatedHtml(e, api) {
  const ids = new Set(e.web?.related || []);
  for (const other of api.entries) {
    if (other.web?.related?.includes(e.id)) ids.add(other.id);
  }
  const related = [...ids].map((id) => api.entry(id)).filter(Boolean);
  if (!related.length) return '';
  return `<section class="wd-section"><h3>Related content</h3><div class="wd-list">${related
    .map(
      (item) =>
        `<div class="wd-list-item"><strong>${esc(item.title)}</strong>${button('Open', 'open-related', item.id, 'quiet')}</div>`,
    )
    .join('')}</div></section>`;
}

function bindActions(root, actions, ui) {
  root.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-action]');
    if (!target || !root.contains(target) || target.disabled) return;
    const action = actions[target.dataset.action];
    if (!action) return;
    try {
      await action(target.dataset.id || '', target, event);
    } catch (error) {
      ui.showToast(error.message || 'Something went wrong.', 'error');
    }
  });
}

async function tryExample(api, e, blockId) {
  const block = e.web?.blocks?.find((item) => item.id === blockId);
  if (!block) return;
  const existing = api.entries.find(
    (item) =>
      item.type === 'coding-workspace' &&
      item.web?.code?.source?.entryId === e.id &&
      item.web.code.source.blockId === blockId,
  );
  if (existing) {
    autoRunEntry = existing.id;
    await api.openEntry(existing.id);
    return;
  }
  const created = api.makeEntry('coding-workspace', e.parentId, {
    title: block.title || e.title,
    web: { code: newCode(block.files, { entryId: e.id, blockId }) },
  });
  await api.save({ entries: [created] });
  autoRunEntry = created.id;
  await api.openEntry(created.id);
}

function mountStudio(host, e, api) {
  const ui = uiFor(api);
  const d = createDraft(api, e.id);
  d.status = host;
  const initial = e.web?.code || newCode(e.type === 'exercise' ? e.web.files : starterWeb());
  const ws = { ...clone(initial), id: e.id, title: e.title };
  ws.storedSource = clone(initial.source || null);
  ws.source = null;

  const data = {
    workspaces: [ws],
    lessons: [],
    exercises: [],
    projects: [],
    library: [],
    attempts: [],
    activity: [],
    preferences: {
      split: initial.split || preferences.split || 50,
      codeTheme: initial.codeTheme || preferences.codeTheme || 'dark',
    },
  };

  if (isCoding(e)) {
    ws.source = { type: 'exercises', id: e.id };
    data.exercises.push({
      id: e.id,
      title: e.title,
      instructions: e.instructions || '',
      hints: clone(e.web.hints || []),
      usedHints: Number(e.web.usedHints) || 0,
      usedSolution: Boolean(e.web.usedSolution),
      solution: clone(e.web.solution || []),
      tests: clone(e.web.tests || []),
      completed: Boolean(e.completed),
    });
  } else if (e.type === 'project') {
    ws.source = { type: 'projects', id: e.id };
    data.projects.push({ id: e.id, title: e.title, description: e.description || '', tasks: clone(e.web.tasks || []) });
  } else if (initial.source?.entryId) {
    const source = api.entry(initial.source.entryId);
    if (source && ['lesson', 'note'].includes(source.type)) {
      const collection = source.type === 'lesson' ? 'lessons' : 'library';
      ws.source = { type: collection, id: source.id, blockId: initial.source.blockId };
      data[collection].push({
        id: source.id,
        title: source.title,
        content: source.content || '',
        blocks: source.web?.blocks || [],
        prediction: source.web?.prediction || '',
        description: '',
      });
      if (source.type === 'note') data.library[0].description = '';
    }
  }

  let disposed = false;
  const app = {
    syllabus: true,
    root: host,
    ui,
    context: api.context,
    challenge: api.context.challenge,
    data,
    view: { page: 'workspace', id: e.id },
    actions: {},
    filters: {},
    closed: false,
    autoRun:
      autoRunEntry === e.id ||
      (initial.autoRun == null &&
        !initial.files.some(
          (file) => /\.(m?js)$/i.test(file.path) || (/\.html?$/i.test(file.path) && /<script\b/i.test(file.content)),
        )),
    find(collection, id) {
      return this.data[collection]?.find((item) => item.id === id);
    },
  };
  autoRunEntry = null;

  function snapshotPatch() {
    const current = app.data.workspaces[0];
    const code = codeOf(current);
    code.split = app.data.preferences.split;
    code.codeTheme = app.data.preferences.codeTheme;
    const patch = { code };
    const exercise = app.data.exercises[0];
    if (exercise) {
      patch.usedHints = exercise.usedHints || 0;
      patch.usedSolution = Boolean(exercise.usedSolution);
    }
    return patch;
  }

  app.edit = () => {
    preferences = { ...preferences, ...app.data.preferences };
    mark(d, snapshotPatch());
  };

  app.change = async (mutator, { render = true, message = '' } = {}) => {
    try {
      const next = clone(app.data);
      await mutator(next);
      validateFiles(next.workspaces[0].files);
      const before = app.data.exercises[0];
      const after = next.exercises[0];
      app.data = next;
      preferences = { ...preferences, ...next.preferences };
      const completion =
        after && before && Boolean(after.completed) !== Boolean(before.completed)
          ? Boolean(after.completed)
          : undefined;
      for (const attempt of next.attempts || []) {
        d.sessions.push({
          id: attempt.id,
          entryId: e.id,
          challengeId: e.challengeId,
          systemId: 'web-development',
          kind: 'coding',
          startedAt: attempt.createdAt,
          completedAt: attempt.createdAt,
          status: 'completed',
          durationSeconds: 0,
          selfCompleted: Boolean(attempt.passed),
          files: clone(attempt.files),
          results: clone(attempt.results),
          manual: Boolean(attempt.manual),
          usedHints: Number(attempt.usedHints) || 0,
          usedSolution: Boolean(attempt.usedSolution),
        });
      }
      next.attempts = [];
      mark(d, snapshotPatch(), completion);
      const ok = await flushDraft(d);
      if (!ok) throw new Error(d.error || 'Could not save changes.');
      if (render && !disposed) renderStudio();
      else if (!disposed) updateAttempts();
      if (message) ui.showToast(message);
      return true;
    } catch (error) {
      app.lastError = error;
      ui.showToast(error.message || 'Could not save changes.', 'error');
      return false;
    }
  };
  app.commit = async (mutator, options) => {
    if (!(await app.change(mutator, options))) throw app.lastError || new Error('Could not save changes.');
    return true;
  };
  app.navigate = async (page, id) => {
    if (await flushAll()) await api.openEntry(id);
  };
  app.back = () => api.showList();

  studio.register(app);
  app.actions['workspace-snippet'] = () => {
    const current = app.data.workspaces[0];
    const snapshot = clone(current.files);
    openForm(ui, {
      title: 'Save as note',
      values: { title: `${current.title} — notes`, description: '' },
      fields: [
        { name: 'title', label: 'Note title', required: true, full: true },
        { name: 'description', label: 'Your notes (optional)', type: 'textarea', rows: 4 },
      ],
      submit: 'Save note',
      onSubmit: async (values) => {
        if (!(await flushAll())) throw new Error('Could not save the current code.');
        const owner = api.entry(e.id) || e;
        const note = api.makeEntry('note', owner.parentId, {
          title: values.title,
          content: paragraphs(values.description),
          web: {
            blocks: [{ id: uid(), type: 'code', title: 'Saved code', files: snapshot }],
            related: [owner.id],
          },
        });
        await api.save({ entries: [note] });
        ui.showToast('Note saved in the same Item.');
      },
    });
  };
  app.actions['retry-save'] = () => flushDraft(d);

  function renderStudio() {
    if (disposed) return;
    studio.cleanup(app);
    host.innerHTML = `<div class="wd-save-error" data-save-error role="alert" ${d.error ? '' : 'hidden'}>
      <span data-save-message>${esc(d.error || '')}</span>${button('Retry saving', 'retry-save')}</div>
      ${studio.detail(app)}`;
    studio.mount(app);
    if (d.dirty) setStatus(d, d.error ? 'Save failed' : 'Saving…', Boolean(d.error));
  }

  bindActions(host, app.actions, ui);
  renderStudio();

  return {
    draft: d,
    app,
    cleanup() {
      disposed = true;
      app.closed = true;
      studio.cleanup(app);
      if (d.dirty)
        flushDraft(d).then((ok) => {
          if (ok && !d.dirty) drafts.delete(d);
        });
      else drafts.delete(d);
    },
  };
}

let updateAttempts = () => {};

function attemptsHtml(e, api) {
  const attempts = api.sessions
    .filter((session) => session.entryId === e.id && session.kind === 'coding')
    .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
  return `<details class="wd-panel wd-section"><summary>Saved attempts (${attempts.length})</summary>
    ${
      attempts.length
        ? `<div class="wd-list wd-section-small">${attempts
            .map(
              (attempt) => `<details class="wd-panel">
      <summary>${attempt.selfCompleted ? 'Passed' : attempt.manual ? 'Completed manually' : 'Not passed'} · ${esc(new Date(attempt.completedAt).toLocaleString())}</summary>
      <div class="wd-section-small">${attempt.results?.length ? resultsHtml(attempt.results) : ''}
      ${(attempt.files || []).map((file) => codeBlock(file, { theme: preferences.codeTheme || 'dark' })).join('')}
      ${attempt.files?.length ? button('Restore this attempt', 'restore-attempt', attempt.id) : ''}</div>
    </details>`,
            )
            .join('')}</div>`
        : '<p class="small-muted wd-section-small">Use Check solution to check your code and save an attempt.</p>'
    }
  </details>`;
}

function projectHtml(e) {
  const web = e.web || {};
  const tasks = web.tasks || [];
  const groups = [...new Set(tasks.map((task) => task.milestone || ''))];
  return `<section class="wd-panel">
    ${e.description ? `<div class="wd-prose">${esc(e.description)}</div>` : '<p class="small-muted">Use Edit to describe what you want to build.</p>'}
    <div class="wd-row wd-section-small">
      ${web.repositoryUrl ? `<a href="${esc(safeUrl(web.repositoryUrl))}" target="_blank" rel="noopener noreferrer">Repository ↗</a>` : ''}
      ${web.deploymentUrl ? `<a href="${esc(safeUrl(web.deploymentUrl))}" target="_blank" rel="noopener noreferrer">Deployed website ↗</a>` : ''}
    </div>
    <div class="wd-row wd-between wd-section"><h2>Tasks (${tasks.filter((task) => task.completed).length}/${tasks.length})</h2>${button('＋ Add task', 'task-add')}</div>
    ${
      tasks.length
        ? groups
            .map(
              (group) => `<div class="wd-section-small">${group ? `<h3>${esc(group)}</h3>` : ''}<div class="wd-list">
      ${tasks
        .filter((task) => (task.milestone || '') === group)
        .map(
          (task) => `<div class="wd-list-item">
        <label class="checkbox-field wd-task"><input type="checkbox" data-action="task-toggle" data-id="${esc(task.id)}" ${task.completed ? 'checked' : ''}><span class="${task.completed ? 'wd-done' : ''}">${esc(task.title)}</span></label>
        <div class="wd-row">${button('Edit', 'task-edit', task.id, 'quiet')}${button('Delete', 'task-delete', task.id, 'quiet')}</div>
      </div>`,
        )
        .join('')}</div></div>`,
            )
            .join('')
        : '<p class="small-muted wd-section-small">Break your project into small tasks.</p>'
    }
  </section>
  <details class="wd-panel wd-section" ${web.documentation ? 'open' : ''}><summary>Project documentation</summary>
    <div class="wd-section-small">${web.documentation ? `<div class="wd-prose">${esc(web.documentation)}</div>` : '<p class="small-muted">Record decisions and what you learned while building this project.</p>'}
    <div class="wd-section-small">${button(web.documentation ? 'Edit documentation' : 'Add documentation', 'project-docs')}</div></div>
  </details>`;
}

async function copyNote(api, e) {
  const ui = uiFor(api);
  const challenges = (await getAll('challenges')).filter(
    (challenge) =>
      !challenge.deletedAt && challenge.moduleId === 'web-development' && challenge.id !== api.context.challenge.id,
  );
  if (!challenges.length) {
    ui.showToast('Create another Web Development challenge to copy this note.', 'info');
    return;
  }
  openForm(ui, {
    title: 'Copy to another challenge',
    fields: [
      {
        name: 'target',
        label: 'Destination challenge',
        type: 'select',
        full: true,
        options: challenges.map((challenge) => [challenge.id, challenge.title]),
      },
    ],
    submit: 'Copy note',
    onSubmit: async ({ target }) => {
      const challenge = challenges.find((item) => item.id === target);
      const initialized = await initializeSyllabus(target);
      const storage = createStorage({ challenge, shared: api.context.shared }, 'web-development');
      if (initialized) storage.sync(initialized.writes);
      const siblings = (await getAll('entries')).filter(
        (item) => item.challengeId === target && !item.parentId && !item.deletedAt,
      );
      const order = siblings.reduce((max, item) => Math.max(max, Number(item.sortOrder) || 0), -1) + 1;
      const t = dateNow();
      const copy = {
        ...clone(api.entry(e.id) || e),
        id: uid(),
        challengeId: target,
        parentId: null,
        completed: false,
        sortOrder: order,
        originalOrder: order,
        createdAt: t,
        updatedAt: t,
      };
      if (copy.web) copy.web.related = [];
      await storage.save({ entries: [copy] });
      ui.showToast('Note copied to the other challenge.');
    },
  });
}

function activity(e, api) {
  const ui = uiFor(api);
  if (e.type === 'lesson' || e.type === 'note') {
    const extra = blocksHtml(e);
    const related = relatedHtml(e, api);
    const copy =
      e.type === 'note'
        ? `<div class="wd-row wd-section">${button('Copy to another challenge', 'copy-note', '', 'quiet')}</div>`
        : '';
    if (!extra && !related && !copy) return null;
    return {
      append: `<div class="web-development wd-syllabus-content">${extra}${related}${copy}</div>`,
      mount(root) {
        const container = root.querySelector('.wd-syllabus-content');
        bindActions(
          container,
          {
            'try-example': (id) => tryExample(api, api.entry(e.id) || e, id),
            'open-related': (id) => api.openEntry(id),
            'copy-note': () => copyNote(api, e),
          },
          ui,
        );
        enhanceCode(container, ui);
      },
    };
  }

  if (e.type === 'code-snippet') {
    return {
      wide: true,
      content: snippetMarkup(e),
      mount(root) {
        return mountSnippet(root, api.entry(e.id) || e, api);
      },
    };
  }

  const coding = e.type === 'coding-workspace' || isCoding(e);
  if (coding || e.type === 'project') {
    const project = e.type === 'project';
    const showCode = !project || e.web?.kind !== 'external';
    return {
      wide: true,
      content: `<div class="web-development wd-syllabus-content">
        ${project ? projectHtml(e) : ''}
        ${showCode ? `<div class="${project ? 'wd-section' : ''}" data-code-host></div>` : ''}
        ${isCoding(e) ? `<div data-attempts>${attemptsHtml(e, api)}</div>` : ''}
        ${relatedHtml(e, api)}
      </div>`,
      mount(root) {
        const container = root.querySelector('.wd-syllabus-content');
        const host = container.querySelector('[data-code-host]');
        const mounted = host ? mountStudio(host, api.entry(e.id) || e, api) : null;
        const attempts = container.querySelector('[data-attempts]');
        const refreshAttempts = () => {
          if (!attempts) return;
          const open = attempts.querySelector('details')?.open;
          attempts.innerHTML = attemptsHtml(e, api);
          if (open && attempts.querySelector('details')) attempts.querySelector('details').open = true;
          enhanceCode(attempts, ui);
        };
        updateAttempts = refreshAttempts;

        const taskForm = (task = null) =>
          openForm(ui, {
            title: task ? 'Edit task' : 'Add task',
            values: task || {},
            fields: [
              { name: 'title', label: 'Task', required: true, full: true },
              {
                name: 'milestone',
                label: 'Milestone (optional)',
                full: true,
                placeholder: 'For example, First version',
              },
            ],
            onSubmit: async (values) => {
              await updateEntry(api, e.id, (next) => {
                next.web.tasks ||= [];
                if (task)
                  Object.assign(
                    next.web.tasks.find((item) => item.id === task.id),
                    { title: values.title, milestone: values.milestone },
                  );
                else
                  next.web.tasks.push({
                    id: uid(),
                    title: values.title,
                    milestone: values.milestone,
                    completed: false,
                  });
              });
              ui.closeDialog();
              await api.refresh();
            },
          });

        bindActions(
          container,
          {
            'open-related': (id) => api.openEntry(id),
            'task-add': () => taskForm(),
            'task-edit': (id) => taskForm(api.entry(e.id).web.tasks.find((task) => task.id === id)),
            'task-toggle': async (id, target) => {
              const completed = target.checked;
              await updateEntry(api, e.id, (next) => {
                next.web.tasks.find((task) => task.id === id).completed = completed;
              });
              await api.refresh();
            },
            'task-delete': async (id) => {
              if (
                !(await ui.confirmAction({
                  title: 'Delete this task?',
                  message: 'This task will be removed from the project.',
                }))
              )
                return;
              await updateEntry(api, e.id, (next) => {
                next.web.tasks = next.web.tasks.filter((task) => task.id !== id);
              });
              await api.refresh();
            },
            'project-docs': () =>
              openForm(ui, {
                title: 'Project documentation',
                wide: true,
                values: { documentation: api.entry(e.id).web.documentation || '' },
                fields: [{ name: 'documentation', label: 'Documentation', type: 'textarea', rows: 12 }],
                onSubmit: async (values) => {
                  await updateEntry(api, e.id, (next) => {
                    next.web.documentation = values.documentation;
                  });
                  ui.closeDialog();
                  await api.refresh();
                },
              }),
            'restore-attempt': async (id) => {
              const attempt = api.sessions.find((session) => session.id === id);
              if (!attempt) return;
              if (
                !(await ui.confirmAction({
                  title: 'Restore this attempt?',
                  message: 'Your current code will be replaced by the selected attempt.',
                  confirmText: 'Restore attempt',
                  danger: false,
                }))
              )
                return;
              await updateEntry(api, e.id, (next) => {
                next.web.code ||= newCode(attempt.files);
                next.web.code.files = clone(attempt.files);
                next.web.code.activeFileId = attempt.files[0].id;
              });
              await api.refresh();
            },
          },
          ui,
        );
        enhanceCode(container, ui);
        return () => {
          mounted?.cleanup();
          if (updateAttempts === refreshAttempts) updateAttempts = () => {};
        };
      },
    };
  }

  if (e.type === 'developer-utility') {
    return {
      wide: true,
      content: `<div class="web-development wd-syllabus-content">${utilityHtml(e.web?.utility || 'json', e.web?.input || '')}</div>`,
      mount(root) {
        const d = createDraft(api, e.id);
        mountUtilities(root, ui, (values) => mark(d, values));
        return () => {
          if (d.dirty)
            flushDraft(d).then((ok) => {
              if (ok && !d.dirty) drafts.delete(d);
            });
          else drafts.delete(d);
        };
      },
    };
  }
  return null;
}

function revealInvalid(form) {
  form.addEventListener(
    'invalid',
    (event) => {
      let parent = event.target.parentElement;
      while (parent && parent !== form) {
        if (parent.tagName === 'DETAILS') parent.open = true;
        parent = parent.parentElement;
      }
    },
    true,
  );
}

const formExtension = {
  html(type, e) {
    if (type !== 'lesson' && type !== 'note') return '';
    const blocks = e.web?.blocks || [];
    return `<details class="wd-extra-fields full-width web-development" ${blocks.length || e.web?.prediction ? 'open' : ''}>
      <summary>${type === 'lesson' ? 'Add code examples or resources (optional)' : 'Add code or resources (optional)'}</summary>
      <div class="wd-section-small">
        ${blocksEditor(blocks, 'Examples and resources')}
        ${type === 'lesson' ? field({ name: 'webPrediction', label: 'Question to think about (optional)', type: 'textarea', rows: 2 }, e.web?.prediction || '') : ''}
      </div>
    </details>`;
  },
  mount(body, type) {
    if (type !== 'lesson' && type !== 'note') return;
    const form = body.querySelector('form');
    bindEditors(form);
    revealInvalid(form);
  },
  allowEmptyContent(body, type) {
    return ['lesson', 'note'].includes(type) && Boolean(body.querySelector('[data-block-row]'));
  },
  read(body, type, e) {
    if (type !== 'lesson' && type !== 'note') return {};
    const blocks = readBlocks(body);
    for (const block of blocks) {
      if (block.type === 'link' && !safeUrl(block.url)) throw new Error('Resource links must use http or https.');
    }
    if (!blocks.length && !e.web && !body.querySelector('[name="webPrediction"]')?.value.trim()) return {};
    const web = { ...(e.web || {}), blocks };
    if (type === 'lesson') web.prediction = body.querySelector('[name="webPrediction"]')?.value.trim() || '';
    return { web };
  },
};

function lines(value) {
  return String(value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function openSpecialForm(type, old, parentTitle, save, api, openCommon) {
  const ui = uiFor(api);
  const label = {
    exercise: 'Exercise',
    'coding-workspace': 'Coding Workspace',
    project: 'Project',
    'developer-utility': 'Developer Utility',
    'code-snippet': 'Code Snippet',
  }[type];
  if (!label) return false;
  if (type === 'exercise' && old && !isCoding(old)) return false;
  const title = `${old ? 'Edit' : 'Add'} ${label}`;
  const intro = `<p class="dialog-copy full-width">${old ? 'Inside' : 'Adding inside'} <strong>${esc(parentTitle)}</strong>.</p>`;
  const web = old?.web || {};

  if (type === 'coding-workspace') {
    const form = openForm(ui, {
      title,
      values: { title: old?.title || '', start: 'web' },
      fields: [
        { name: 'title', label: 'Title', required: true, full: true, placeholder: 'For example, My first web page' },
        ...(old
          ? []
          : [
              {
                name: 'start',
                label: 'Start with',
                type: 'select',
                full: true,
                options: [
                  ['web', 'HTML, CSS, and JavaScript'],
                  ['html', 'HTML and CSS'],
                  ['javascript', 'JavaScript'],
                ],
              },
            ]),
      ],
      extra: intro,
      submit: old ? 'Save changes' : 'Create',
      onSubmit: (values) =>
        save(
          old
            ? { title: values.title }
            : {
                title: values.title,
                completed: false,
                web: { code: newCode(starterFor(values.start)) },
              },
        ),
    });
    form.querySelector('.form-grid').prepend(form.querySelector('.dialog-copy'));
    return true;
  }

  if (type === 'code-snippet') {
    const snippet = old?.web?.snippet || defaultSnippet();
    const form = openForm(ui, {
      title,
      wide: true,
      values: {
        title: old?.title || '',
        description: old?.description || '',
        mode: snippet.mode || 'combined',
        expectedOutput: snippet.expectedOutput || '',
        explanation: snippet.explanation || '',
        tags: (snippet.tags || []).join(', '),
      },
      fields: [
        { name: 'title', label: 'Title', required: true, full: true },
        { name: 'description', label: 'Description', type: 'textarea', rows: 3, full: true },
        {
          name: 'mode',
          label: 'Preview',
          type: 'select',
          full: true,
          options: [
            ['combined', 'HTML, CSS, and JavaScript'],
            ['html', 'HTML'],
            ['css', 'CSS'],
            ['javascript', 'JavaScript'],
          ],
        },
        { name: 'expectedOutput', label: 'Expected output', type: 'textarea', rows: 3, full: true },
        { name: 'explanation', label: 'Explanation', type: 'textarea', rows: 4, full: true },
        { name: 'tags', label: 'Tags', full: true, placeholder: 'Comma-separated' },
      ],
      extra: intro,
      submit: old ? 'Save changes' : 'Create',
      onSubmit: (values) =>
        save({
          title: values.title,
          description: values.description,
          completed: old?.completed || false,
          web: {
            ...(old?.web || {}),
            snippet: {
              ...snippet,
              mode: values.mode,
              expectedOutput: values.expectedOutput,
              explanation: values.explanation,
              tags: String(values.tags || '').split(',').map((tag) => tag.trim()).filter(Boolean),
            },
          },
        }),
    });
    form.querySelector('.form-grid').prepend(form.querySelector('.dialog-copy'));
    return true;
  }

  if (type === 'developer-utility') {
    const form = openForm(ui, {
      title,
      values: { title: old?.title || 'Developer Utility', utility: web.utility || 'json' },
      fields: [
        { name: 'title', label: 'Title', required: true, full: true },
        { name: 'utility', label: 'Utility', type: 'select', full: true, options: UTILITY_OPTIONS },
      ],
      extra: intro,
      submit: old ? 'Save changes' : 'Create',
      onSubmit: (values) =>
        save({
          title: values.title,
          completed: old?.completed || false,
          web: { ...web, utility: values.utility, input: web.input || '' },
        }),
    });
    form.querySelector('.form-grid').prepend(form.querySelector('.dialog-copy'));
    return true;
  }

  if (type === 'project') {
    const form = openForm(ui, {
      title,
      wide: true,
      values: {
        title: old?.title || '',
        description: old?.description || '',
        kind: web.kind || 'internal',
        repositoryUrl: web.repositoryUrl || '',
        deploymentUrl: web.deploymentUrl || '',
        tasksText: '',
      },
      fields: [
        { name: 'title', label: 'Project title', required: true, full: true },
        { name: 'description', label: 'What do you want to build?', type: 'textarea', rows: 3 },
        {
          name: 'kind',
          label: 'Where will you build it?',
          type: 'select',
          full: true,
          options: [
            ['internal', 'Here in Learnium'],
            ['external', 'On my computer'],
          ],
        },
        ...(old
          ? []
          : [
              {
                name: 'tasksText',
                label: 'Tasks (optional)',
                type: 'textarea',
                rows: 3,
                hint: 'Enter one task per line.',
              },
            ]),
      ],
      extra: `${intro}<details class="wd-extra-fields full-width"><summary>Project links (optional)</summary><div class="form-grid wd-section-small">
        ${field({ name: 'repositoryUrl', label: 'Repository link', type: 'url', placeholder: 'https://github.com/…' }, web.repositoryUrl || '')}
        ${field({ name: 'deploymentUrl', label: 'Deployed website', type: 'url', placeholder: 'https://…' }, web.deploymentUrl || '')}
      </div></details>`,
      submit: old ? 'Save changes' : 'Create',
      onMount: revealInvalid,
      onSubmit: async (values) => {
        const repositoryUrl = form.elements.repositoryUrl.value.trim();
        const deploymentUrl = form.elements.deploymentUrl.value.trim();
        for (const link of [repositoryUrl, deploymentUrl]) {
          if (link && !safeUrl(link)) throw new Error('Project links must use http or https.');
        }
        const current = old ? api.entry(old.id)?.web || web : web;
        await save({
          title: values.title,
          description: values.description,
          completed: old?.completed || false,
          web: {
            ...current,
            kind: values.kind,
            repositoryUrl: safeUrl(repositoryUrl),
            deploymentUrl: safeUrl(deploymentUrl),
            tasks: old
              ? current.tasks || []
              : lines(values.tasksText).map((task) => ({ id: uid(), title: task, milestone: '', completed: false })),
            documentation: current.documentation || '',
            code: current.code || (values.kind === 'internal' ? newCode(starterWeb()) : null),
          },
        });
      },
    });
    form.querySelector('.form-grid').prepend(form.querySelector('.dialog-copy'));
    return true;
  }

  const advanced = Boolean(old && (web.hints?.length || web.tests?.length || web.solution?.length));
  const form = openForm(ui, {
    title,
    wide: true,
    values: {
      title: old?.title || '',
      instructions: old?.instructions || '',
      hintsText: (web.hints || []).join('\n'),
      kind: web.kind || 'coding',
      difficulty: web.difficulty || 'beginner',
    },
    fields: [
      { name: 'title', label: 'Exercise title', required: true, full: true },
      { name: 'instructions', label: 'Instructions', type: 'textarea', rows: 4, required: true },
    ],
    extra: `${intro}
      ${!old ? '<div class="full-width wd-row"><span class="small-muted">Write and run code to complete this exercise.</span><button type="button" class="button button-quiet button-small" data-written>Use a written exercise</button></div>' : ''}
      ${fileEditor('starter', web.files || files('script.js', ''), { label: 'Starter code' })}
      <details class="wd-extra-fields full-width" ${advanced ? 'open' : ''}>
        <summary>Hints, automatic checks, and solution (optional)</summary>
        <div class="form-grid wd-section-small">
          ${field({ name: 'hintsText', label: 'Hints', type: 'textarea', rows: 3, hint: 'Enter one hint per line.' }, (web.hints || []).join('\n'))}
          ${field(
            {
              name: 'kind',
              label: 'Exercise type',
              type: 'select',
              options: [
                ['coding', 'Coding'],
                ['debugging', 'Debugging'],
              ],
            },
            web.kind || 'coding',
          )}
          ${field(
            {
              name: 'difficulty',
              label: 'Difficulty',
              type: 'select',
              options: [
                ['beginner', 'Beginner'],
                ['intermediate', 'Intermediate'],
                ['advanced', 'Advanced'],
              ],
            },
            web.difficulty || 'beginner',
          )}
          ${testEditor(web.tests || [])}
          ${fileEditor('solution', web.solution || [], { label: 'Reference solution (optional)', allowEmpty: true })}
        </div>
      </details>`,
    submit: old ? 'Save changes' : 'Create',
    onMount(form) {
      revealInvalid(form);
      form.querySelector('[data-written]')?.addEventListener('click', () => {
        openCommon();
        const common = document.querySelector('#modal-root form');
        if (common) {
          common.elements.title.value = form.elements.title.value;
          if (common.elements.instructions) common.elements.instructions.value = form.elements.instructions.value;
        }
      });
    },
    onSubmit: async (values) => {
      const tests = values.tests || [];
      validateTests(tests);
      const starter = values.fileSets.starter;
      const current = old ? clone(api.entry(old.id)?.web || web) : {};
      let code = current.code || newCode(starter);
      if (old) {
        const unchanged = JSON.stringify(code.files) === JSON.stringify(current.files || []);
        code.original = clone(starter);
        if (unchanged) {
          code.files = clone(starter);
          code.activeFileId = starter[0].id;
          code.mode = starter.length > 1 ? 'project' : 'quick';
        }
      }
      await save({
        title: values.title,
        instructions: values.instructions,
        completed: old?.completed || false,
        referenceAnswer: old?.referenceAnswer || '',
        criteria: old?.criteria || [],
        responseEnabled: false,
        web: {
          ...current,
          coding: true,
          kind: form.elements.kind.value,
          difficulty: form.elements.difficulty.value,
          hints: lines(form.elements.hintsText.value),
          files: starter,
          solution: values.fileSets.solution || [],
          tests,
          usedHints: current.usedHints || 0,
          usedSolution: Boolean(current.usedSolution),
          code,
        },
      });
    },
  });
  form.querySelector('.form-grid').prepend(form.querySelector('.dialog-copy'));
  return true;
}

function importedFiles(row, prefix = '') {
  const result = [];
  for (const [column, path] of [
    ['HTML', 'index.html'],
    ['CSS', 'style.css'],
    ['JavaScript', 'script.js'],
  ]) {
    const value = String(row[prefix + column] || '');
    if (value.trim()) result.push(makeFile(path, value));
  }
  if (result.length) validateFiles(result);
  return result;
}

const baseHeaders = ['Title', 'Parent Path', 'Order'];
const importHeaders = {
  lesson: [...baseHeaders, 'Content', 'HTML', 'CSS', 'JavaScript'],
  note: [...baseHeaders, 'Content', 'HTML', 'CSS', 'JavaScript'],
  exercise: [
    ...baseHeaders,
    'Instructions',
    'Reference Answer',
    'Self-check Criteria',
    'HTML',
    'CSS',
    'JavaScript',
    'Hints',
    'Solution HTML',
    'Solution CSS',
    'Solution JavaScript',
  ],
  'coding-workspace': [...baseHeaders, 'HTML', 'CSS', 'JavaScript'],
  project: [...baseHeaders, 'Description', 'Type', 'Tasks', 'Repository', 'Deployment'],
  'developer-utility': [...baseHeaders, 'Utility', 'Input'],
};

function importRow(type, row) {
  if (type === 'lesson' || type === 'note') {
    const content = paragraphs(row.Content || '');
    const code = importedFiles(row);
    if (!content && !code.length) throw new Error(`${row.Title || type} needs content or code.`);
    return {
      content,
      ...(code.length ? { web: { blocks: [{ id: uid(), type: 'code', title: 'Code example', files: code }] } } : {}),
      detail: String(row.Content || code.map((file) => file.path).join(', ')).slice(0, 80),
    };
  }
  if (type === 'exercise') {
    const code = importedFiles(row);
    if (!code.length) {
      return {
        instructions: row.Instructions || '',
        referenceAnswer: row['Reference Answer'] || '',
        criteria: lines(row['Self-check Criteria']),
        responseEnabled: true,
        detail: 'Exercise',
      };
    }
    if (!String(row.Instructions || '').trim()) throw new Error(`Exercise “${row.Title}” needs instructions.`);
    return {
      instructions: row.Instructions,
      referenceAnswer: row['Reference Answer'] || '',
      criteria: lines(row['Self-check Criteria']),
      responseEnabled: false,
      web: {
        coding: true,
        kind: 'coding',
        difficulty: 'beginner',
        files: code,
        solution: importedFiles(row, 'Solution '),
        tests: [],
        hints: lines(row.Hints),
        usedHints: 0,
        usedSolution: false,
        code: newCode(code),
      },
      detail: 'Coding exercise',
    };
  }
  if (type === 'coding-workspace') {
    const code = importedFiles(row);
    const initial = code.length ? code : starterWeb();
    return { web: { code: newCode(initial) }, detail: initial.map((file) => file.path).join(', ') };
  }
  if (type === 'project') {
    const kind = String(row.Type || 'internal')
      .trim()
      .toLowerCase();
    if (!['internal', 'external', ''].includes(kind))
      throw new Error(`Project “${row.Title}”: Type must be internal or external.`);
    for (const link of [row.Repository, row.Deployment]) {
      if (link && !safeUrl(link)) throw new Error('Project links must use http or https.');
    }
    return {
      description: row.Description || '',
      web: {
        kind: kind === 'external' ? 'external' : 'internal',
        repositoryUrl: safeUrl(row.Repository),
        deploymentUrl: safeUrl(row.Deployment),
        tasks: lines(row.Tasks).map((title) => ({ id: uid(), title, milestone: '', completed: false })),
        documentation: '',
        code: kind === 'external' ? null : newCode(starterWeb()),
      },
      detail: kind === 'external' ? 'Project on your computer' : 'Project in Learnium',
    };
  }
  if (type === 'developer-utility') {
    const raw = String(row.Utility || 'json')
      .trim()
      .toLowerCase();
    const match = UTILITY_OPTIONS.find(([id, label]) => id === raw || label.toLowerCase() === raw);
    if (!match) throw new Error(`Unknown utility “${row.Utility}”. Use json, url, base64, or timestamp.`);
    return { web: { utility: match[0], input: row.Input || '' }, detail: match[1] };
  }
  return {};
}

function importCodeFiles(type, pid, api) {
  if (type !== 'code-files') return false;
  const ui = uiFor(api);
  const parent = api.entry(pid);
  const body = ui.openDialog({
    title: 'Import code files',
    body: `<div class="web-development"><p class="dialog-copy">Choose HTML, CSS, JavaScript, or other text files. They will be added together as one Coding Workspace inside <strong>${esc(parent?.title || api.context.challenge.title)}</strong>.</p>
      <label class="field"><span>Workspace title</span><input data-code-title value="Imported code"></label>
      <label class="field"><span>Code files</span><input type="file" multiple accept=".html,.htm,.css,.js,.mjs,.json,.md,.txt,.svg" data-code-files></label>
      <div class="wd-section-small" data-code-preview></div><div class="form-error" data-error></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="button" class="button button-primary" data-import-code disabled>Import files</button></div></div>`,
  });
  let selected = [];
  const commit = body.querySelector('[data-import-code]');
  const error = body.querySelector('[data-error]');
  body.querySelector('[data-cancel]').onclick = ui.closeDialog;
  body.querySelector('[data-code-files]').onchange = async (event) => {
    commit.disabled = true;
    selected = [];
    error.textContent = '';
    try {
      const list = [...event.target.files];
      for (const file of list) {
        validatePath(file.name);
        if (file.size > LIMITS.fileBytes) throw new Error(`“${file.name}” is larger than the 200 KB limit.`);
      }
      selected = await Promise.all(list.map(async (file) => makeFile(file.name, await file.text())));
      validateFiles(selected);
      body.querySelector('[data-code-preview]').innerHTML =
        `<ul>${selected.map((file) => `<li>${esc(file.path)}</li>`).join('')}</ul>`;
      if (selected.length === 1) body.querySelector('[data-code-title]').value = selected[0].path;
      commit.disabled = false;
    } catch (err) {
      selected = [];
      body.querySelector('[data-code-preview]').innerHTML = '';
      error.textContent = err.message;
    }
  };
  commit.onclick = async () => {
    if (!selected.length || commit.disabled) return;
    const title = body.querySelector('[data-code-title]').value.trim();
    if (!title) {
      error.textContent = 'A title is required.';
      return;
    }
    commit.disabled = true;
    try {
      const entry = api.makeEntry('coding-workspace', pid, { title, web: { code: newCode(selected) } });
      const log = {
        id: uid(),
        challengeId: api.context.challenge.id,
        type: 'coding-workspace',
        fileName: selected.map((file) => file.path).join(', '),
        count: 1,
        createdAt: dateNow(),
      };
      await api.save({ entries: [entry], imports: [log] });
      ui.closeDialog();
      await api.showList();
      ui.showToast('Code files imported.');
    } catch (err) {
      error.textContent = err.message;
      commit.disabled = false;
    }
  };
  return true;
}

async function initialize(api) {
  // Finish writes from a previously closed challenge before loading.
  await flushAll();
  const result = await initializeSyllabus(api.context.challenge.id);
  if (result) api.storage.sync(result.writes);
  const saved = await api.context.storage.load();
  preferences = { split: 50, codeTheme: 'dark', ...(saved?.preferences || {}) };
}

function beforeUnload(event) {
  if ([...drafts].some((d) => d.dirty)) {
    flushAll();
    event.preventDefault();
    event.returnValue = '';
  }
}
function globalClick(event) {
  if (event.target.closest?.('#settings-button, #home-button')) flushAll();
}
function visibility() {
  if (document.visibilityState === 'hidden') flushAll();
}

const syllabus = createSyllabus({
  moduleId: 'web-development',
  systemId: 'web-development',
  name: 'Web Development',
  challengeLabel: 'Web Development Challenge',
  specialisedLabel: 'Web Development tools',
  types: SPECIAL_TYPES,
  dashboard: dashboardPanel,
  emptyText:
    'Use Add to create Items for your topics, then add lessons, notes, exercises, and coding workspaces inside them.',
  initialize,
  formExtension,
  openForm: openSpecialForm,
  openAfterCreate: ['coding-workspace', 'project', 'developer-utility', 'code-snippet'],
  returnToEditedEntry: true,
  activity,
  isWide: (e) => ['coding-workspace', 'project', 'developer-utility', 'code-snippet'].includes(e.type) || isCoding(e),
  preview(e) {
    if (e.type === 'code-snippet') return e.description || e.web?.snippet?.explanation || 'Live HTML, CSS, and JavaScript';
    if (e.type === 'coding-workspace') return (e.web?.code?.files || []).map((file) => file.path).join(' · ');
    if (e.type === 'project') return e.description || `${e.web?.tasks?.length || 0} tasks`;
    if (e.type === 'developer-utility')
      return UTILITY_OPTIONS.find(([id]) => id === e.web?.utility)?.[1] || 'Developer Utility';
    if (isCoding(e)) return e.instructions || 'Coding exercise';
    if (['lesson', 'note'].includes(e.type) && e.content) {
      return textContent(e.content.replace(/<\/?(p|h2|h3|br|li|ul|ol|blockquote)\b[^>]*>/gi, ' ')).slice(0, 110);
    }
    if (['lesson', 'note'].includes(e.type) && !e.content) {
      const block = e.web?.blocks?.[0];
      return block?.title || block?.content?.slice(0, 110) || '';
    }
    return '';
  },
  importHeaders,
  importPrefix: 'web-development',
  importRow,
  importEntries: importCodeFiles,
  listExtra(api, parent) {
    if (parent || api.entries.length) return '';
    return `<section class="web-development wd-panel wd-starter"><div><h2>New to web development?</h2>
      <p>Add starter lessons and exercises for HTML, CSS, and JavaScript, or use <strong>Add</strong> to create your own syllabus.</p></div>
      <button type="button" class="button button-primary" data-add-starter>Add starter lessons</button></section>`;
  },
  bindList(root, api) {
    const btn = root?.querySelector('[data-add-starter]');
    if (!btn) return;
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const result = await initializeSyllabus(api.context.challenge.id, starterData());
        if (result) api.storage.sync(result.writes);
        await api.reload();
        api.context.ui.showToast('Starter lessons added.');
      } catch (error) {
        btn.disabled = false;
        api.context.ui.showToast(error.message || 'Could not add starter lessons.', 'error');
      }
    };
  },
  flush: flushAll,
  close() {
    flushAll();
    window.removeEventListener('beforeunload', beforeUnload);
    document.removeEventListener('click', globalClick, true);
    document.removeEventListener('visibilitychange', visibility);
  },
});

export async function open(context) {
  await flushAll();
  window.addEventListener('beforeunload', beforeUnload);
  document.addEventListener('click', globalClick, true);
  document.addEventListener('visibilitychange', visibility);
  return syllabus.open(context);
}
export const renderCurrent = () => syllabus.renderCurrent();
export const close = () => syllabus.close();
export const flush = () => flushAll();
