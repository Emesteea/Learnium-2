import { createSyllabus } from '../../../core/syllabus/features/workspace.js';
import { getById } from '../../../core/db.js';
import { button, field, openForm } from '../components/ui.js';
import { initializeSyllabus, newCode, paragraphs, starterFor, starterWeb } from '../data/syllabus-data.js';
import {
  clone,
  dateNow,
  esc,
  makeFile,
  safeUrl,
  uid,
  validateFiles,
  validatePath,
  LIMITS,
} from '../utils/index.js';
import { studio } from './studio.js';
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

function mark(d, patch = {}) {
  Object.assign(d.patch, clone(patch));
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
    d.patch = {};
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
      const writes = { entries: [next] };
      if (isCurrent(d)) await d.api.save(writes);
      else await d.storage.save(writes);
      d.error = '';
      setStatus(d, d.dirty ? 'Saving…' : 'Saved');
      if (isCurrent(d) && d.api.entryId === d.entryId) d.api.setCompletionButton(next.completed);
      return true;
    } catch (error) {
      d.patch = { ...patch, ...d.patch };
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

function mountStudio(host, e, api) {
  const ui = uiFor(api);
  const d = createDraft(api, e.id);
  d.status = host;
  const initial = e.web?.code || newCode(starterWeb());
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

  if (e.type === 'project') {
    ws.source = { type: 'projects', id: e.id };
    data.projects.push({ id: e.id, title: e.title, description: e.description || '', tasks: clone(e.web.tasks || []) });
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
      initial.autoRun == null &&
        !initial.files.some(
          (file) => /\.(m?js)$/i.test(file.path) || (/\.html?$/i.test(file.path) && /<script\b/i.test(file.content)),
        ),
    find(collection, id) {
      return this.data[collection]?.find((item) => item.id === id);
    },
  };

  function snapshotPatch() {
    const current = app.data.workspaces[0];
    const code = codeOf(current);
    code.split = app.data.preferences.split;
    code.codeTheme = app.data.preferences.codeTheme;
    return { code };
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
      app.data = next;
      preferences = { ...preferences, ...next.preferences };
      mark(d, snapshotPatch());
      const ok = await flushDraft(d);
      if (!ok) throw new Error(d.error || 'Could not save changes.');
      if (render && !disposed) renderStudio();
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
        const code = snapshot
          .map((file) => `<h3>${esc(file.path)}</h3><p>${esc(file.content).replace(/\r?\n/g, '<br>')}</p>`)
          .join('');
        const note = api.makeEntry('note', owner.parentId, {
          title: values.title,
          content: paragraphs(values.description) + code,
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

function activity(e, api) {
  const ui = uiFor(api);
  const coding = e.type === 'coding-workspace';
  if (coding || e.type === 'project') {
    const project = e.type === 'project';
    const showCode = !project || e.web?.kind !== 'external';
    return {
      wide: true,
      content: `<div class="web-development wd-syllabus-content">
        ${project ? projectHtml(e) : ''}
        ${showCode ? `<div class="${project ? 'wd-section' : ''}" data-code-host></div>` : ''}
        ${relatedHtml(e, api)}
      </div>`,
      mount(root) {
        const container = root.querySelector('.wd-syllabus-content');
        const host = container.querySelector('[data-code-host]');
        const mounted = host ? mountStudio(host, api.entry(e.id) || e, api) : null;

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
          },
          ui,
        );
        return () => mounted?.cleanup();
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

function lines(value) {
  return String(value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function openSpecialForm(type, old, parentTitle, save, api) {
  const ui = uiFor(api);
  const label = {
    'coding-workspace': 'Coding Workspace',
    project: 'Project',
    'developer-utility': 'Developer Utility',
  }[type];
  if (!label) return false;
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

  return false;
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
  'coding-workspace': [...baseHeaders, 'HTML', 'CSS', 'JavaScript'],
  project: [...baseHeaders, 'Description', 'Type', 'Tasks', 'Repository', 'Deployment'],
  'developer-utility': [...baseHeaders, 'Utility', 'Input'],
};

function importRow(type, row) {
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
  types: SPECIAL_TYPES,
  dashboard: dashboardPanel,
  emptyText:
    'Use Add to create Items for your topics, then add notes, lessons, references, exercises, and coding workspaces inside them.',
  initialize,
  openForm: openSpecialForm,
  openAfterCreate: ['coding-workspace', 'project', 'developer-utility'],
  returnToEditedEntry: true,
  activity,
  isWide: (e) => ['coding-workspace', 'project', 'developer-utility'].includes(e.type),
  preview(e) {
    if (e.type === 'coding-workspace') return (e.web?.code?.files || []).map((file) => file.path).join(' · ');
    if (e.type === 'project') return e.description || `${e.web?.tasks?.length || 0} tasks`;
    if (e.type === 'developer-utility')
      return UTILITY_OPTIONS.find(([id]) => id === e.web?.utility)?.[1] || 'Developer Utility';
    return '';
  },
  importHeaders,
  importPrefix: 'web-development',
  importRow,
  importEntries: importCodeFiles,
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
