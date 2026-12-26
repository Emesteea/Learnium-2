import { createWorkspace, removeItem, setCompletion } from '../data/storage.js';
import { badge, button, empty, loadEditor, openForm } from '../components/ui.js';
import { clone, dateLabel, dateNow, downloadFile, esc, explainError, files, languageOf, makeFile, stamp, uid, validateFiles, validatePath, LIMITS } from '../utils/index.js';
import { createRunner, standaloneHtml } from './runner.js';
import { sanitizeRichText as cleanHtml } from '../../../core/utils.js';

function state(app) {
  app.studio ||= { editor: null, runner: createRunner(), timer: null, logs: [], workspaceId: '', output: 'preview', mobile: 'code', width: '100%', instructions: true, results: null };
  return app.studio;
}

function current(app) {
  return app.find('workspaces', app.view.id);
}

function hasJavaScript(workspace) {
  return workspace.files.some((file) => languageOf(file.path) === 'javascript'
    || (languageOf(file.path) === 'html' && /<script\b|\son[a-z]+\s*=/i.test(file.content)));
}

function automatic(workspace) {
  return workspace.autoRun == null ? !hasJavaScript(workspace) : Boolean(workspace.autoRun);
}

function sourceInfo(app, workspace) {
  if (!workspace.source) return null;
  const item = app.find(workspace.source.type, workspace.source.id);
  if (!item) return null;
  const page = { lessons: 'lesson', exercises: 'exercise', projects: 'project', library: 'libraryItem' }[workspace.source.type];
  return page ? { item, page } : null;
}

function instructions(app, workspace) {
  const source = sourceInfo(app, workspace);
  if (!source) return '';
  const { item, page } = source;
  let body = '';
  if (page === 'lesson') {
    body = (item.content ? `<div class="rich-content">${cleanHtml(item.content)}</div>` : '')
      + (item.blocks || []).filter((block) => block.type === 'text').map((block) =>
      `${block.title ? `<h3>${esc(block.title)}</h3>` : ''}<div class="wd-prose">${esc(block.content || '')}</div>`).join('');
    if (item.prediction) body += `<p class="wd-callout"><strong>Predict before running:</strong> ${esc(item.prediction)}</p>`;
  } else if (page === 'exercise') {
    const hints = item.hints || [];
    const used = Math.min(Number(item.usedHints) || 0, hints.length);
    body = `<div class="wd-prose">${esc(item.instructions || '')}</div>
      ${hints.slice(0, used).map((hint, index) => `<p class="wd-callout"><strong>Hint ${index + 1}:</strong> ${esc(hint)}</p>`).join('')}
      <div class="wd-row wd-section-small">
        ${used < hints.length ? button(`Show hint ${used + 1}`, 'exercise-hint', item.id) : ''}
        ${item.solution?.length ? button('View reference solution', 'exercise-solution', item.id) : ''}
        ${!item.tests.length ? button(item.completed ? 'Mark incomplete' : 'Mark exercise complete', 'exercise-manual', item.id) : ''}
      </div>`;
  } else {
    body = `<div class="wd-prose">${esc(item.description || '')}</div>`;
    if (page === 'project' && item.tasks?.length) {
      body += `<ul>${item.tasks.map((task) => `<li>${task.completed ? '✓ ' : ''}${esc(task.title)}</li>`).join('')}</ul>`;
    }
  }
  if (page === 'project') return '';
  return `<details class="wd-panel wd-instructions" ${state(app).instructions ? 'open' : ''} data-instructions>
    <summary>${esc({ lesson: 'Lesson', exercise: 'Exercise', project: 'Project', libraryItem: 'Library item' }[page])}: ${esc(item.title)}</summary>
    <div class="wd-instructions-body">${body}${['exercises', 'projects'].includes(workspace.source?.type) ? '' : `<div class="wd-section-small">${button('Open related content', 'go', item.id, 'quiet', `data-page="${page}"`)}</div>`}</div>
  </details>`;
}

function explorer(workspace) {
  const sorted = [...workspace.files].sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  let previousFolder = null;
  return sorted.map((file) => {
    const parts = file.path.split('/');
    const name = parts.pop();
    const folder = parts.join('/');
    const heading = folder !== previousFolder && folder ? `<div class="wd-folder">📁 ${esc(folder)}/</div>` : '';
    previousFolder = folder;
    return `${heading}<button type="button" class="wd-file ${file.id === workspace.activeFileId ? 'active' : ''}" data-action="file-select" data-id="${esc(file.id)}" title="${esc(file.path)}"><span class="wd-file-type">${esc(languageOf(file.path).slice(0, 2).toUpperCase())}</span>${esc(name)}</button>`;
  }).join('');
}

export const studio = {
  list(app) {
    const workspaces = [...app.data.workspaces].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    return `<div class="wd-toolbar"><div><h2>Coding Studio</h2><p class="small-muted">Experiment with a small piece of code or build a workspace with multiple files.</p></div>
      <div class="wd-row">${button('＋ Quick experiment', 'quick-new', '', 'primary')}${button('＋ Multi-file workspace', 'workspace-new')}</div></div>
      ${workspaces.length ? `<div class="wd-grid">${workspaces.map((workspace) => {
        const source = sourceInfo(app, workspace);
        return `<article class="wd-panel wd-card"><div class="wd-row wd-between">${badge(workspace.mode === 'quick' ? 'Quick experiment' : 'Multi-file workspace')}<span class="small-muted">${esc(dateLabel(workspace.updatedAt))}</span></div>
          <h3>${esc(workspace.title)}</h3>
          <p class="small-muted wd-break">${workspace.files.map((file) => esc(file.path)).join(' · ')}</p>
          ${source ? `<p class="small-muted">From: ${esc(source.item.title)}</p>` : ''}
          <div class="wd-card-actions">${button('Open', 'go', workspace.id, 'primary', 'data-page="workspace"')}${button('Duplicate', 'workspace-duplicate', workspace.id)}${button('Delete', 'workspace-delete', workspace.id, 'quiet')}</div>
        </article>`;
      }).join('')}</div>` : empty('No experiments yet', 'Create a quick JavaScript experiment or a workspace with HTML, CSS, and JavaScript files.', button('＋ Quick experiment', 'quick-new', '', 'primary'))}`;
  },

  detail(app) {
    const workspace = current(app);
    const s = state(app);
    const active = workspace.files.find((file) => file.id === workspace.activeFileId) || workspace.files[0];
    const exercise = workspace.source?.type === 'exercises' ? app.find('exercises', workspace.source.id) : null;
    const split = Math.max(25, Math.min(75, Number(app.data.preferences?.split) || 50));
    const theme = app.data.preferences?.codeTheme || 'dark';
    return `<div class="wd-toolbar wd-studio-heading">
        <div class="wd-row">
          ${button('▶ Run', 'run', '', 'primary', 'title="Run (Ctrl+Enter)"')}
          ${button('Stop', 'stop')}
          ${exercise?.tests.length ? button('Check solution', 'check-solution', exercise.id, 'secondary') : ''}
        </div>
        <div class="wd-row">
          <span class="small-muted" data-save-status role="status">Saved</span>
          ${button('Save as note', 'workspace-snippet')}
        </div>
      </div>
      ${instructions(app, workspace)}
      <div class="wd-studio" data-studio data-mobile="${esc(s.mobile)}">
        <details class="wd-more-options" ${state(app).more ? 'open' : ''} data-more-options>
          <summary>More options</summary>
          <div class="wd-studio-toolbar">
          <div class="wd-row">
            ${button('Save checkpoint', 'workspace-checkpoint', '', 'secondary', 'title="Save a version you can restore (Ctrl+S)"')}
            ${button('Reset', 'workspace-reset')}
            ${button('Indent code', 'workspace-indent')}
            ${button('＋ Add file', 'file-add')}
            ${workspace.mode === 'quick' ? button('Use multiple files', 'workspace-expand') : ''}
          </div>
          <div class="wd-row">
            <label class="wd-check"><input type="checkbox" data-studio-option="autoRun" ${automatic(workspace) ? 'checked' : ''}> Auto-run</label>
            <label class="wd-check" title="Allow this workspace to load HTTPS images, styles, fonts, and API data"><input type="checkbox" data-studio-option="network" ${workspace.network ? 'checked' : ''}> External network</label>
            <label class="wd-inline-select"><span>Code theme</span><select data-studio-option="theme">
              ${[['dark', 'Dark'], ['light', 'Light'], ['warm', 'Warm']].map(([key, label]) => `<option value="${key}" ${theme === key ? 'selected' : ''}>${label}</option>`).join('')}
            </select></label>
          </div>
          </div>
        </details>
        <div class="wd-mobile-tabs" role="group" aria-label="Studio view">
          ${[['code', 'Code'], ['preview', 'Preview'], ['console', 'Console']].map(([key, label]) => `<button type="button" data-action="mobile-view" data-id="${key}" class="${s.mobile === key ? 'active' : ''}">${label}</button>`).join('')}
        </div>
        <div class="wd-split" data-split style="--wd-split:${split}%">
          <div class="wd-editor-side">
            ${workspace.mode !== 'quick' ? `<aside class="wd-explorer" aria-label="File explorer"><div class="wd-row wd-between"><strong>Files</strong>${button('＋', 'file-add', '', 'quiet', 'aria-label="Add file"')}</div><div data-file-tree>${explorer(workspace)}</div></aside>` : ''}
            <div class="wd-editor-main wd-theme-${esc(theme)}" data-editor-theme>
              <div class="wd-file-tabs" data-file-tabs>${fileTabs(workspace)}</div>
              <div class="wd-editor" data-editor><div class="loading-state">Loading editor…</div></div>
              <div class="wd-editor-footer"><span>${esc(active.path)}</span><div class="wd-row">
                ${button('Rename file', 'file-rename', active.id, 'quiet')}
                ${button('Download file', 'file-download', active.id, 'quiet')}
                ${workspace.files.length > 1 ? button('Delete file', 'file-delete', active.id, 'quiet') : ''}
              </div></div>
            </div>
          </div>
          <div class="wd-divider" data-divider role="separator" aria-label="Resize editor and preview" aria-orientation="vertical" aria-valuemin="25" aria-valuemax="75" aria-valuenow="${split}" tabindex="0"></div>
          <div class="wd-output-side">
            <div class="wd-output-toolbar">
              <div class="wd-row" role="group" aria-label="Output">
                ${button('Preview', 'output-view', 'preview', s.output === 'preview' ? 'secondary' : 'quiet', 'data-output-tab="preview"')}
                ${button('Console', 'output-view', 'console', s.output === 'console' ? 'secondary' : 'quiet', 'data-output-tab="console"')}
                ${exercise ? button('Tests', 'output-view', 'tests', s.output === 'tests' ? 'secondary' : 'quiet', 'data-output-tab="tests"') : ''}
              </div>
              <label class="wd-inline-select"><span class="wd-sr-only">Preview size</span><select data-preview-width aria-label="Preview size">
                ${[['100%', 'Fill'], ['1280px', 'Desktop · 1280'], ['768px', 'Tablet · 768'], ['375px', 'Mobile · 375']].map(([value, label]) => `<option value="${value}" ${s.width === value ? 'selected' : ''}>${label}</option>`).join('')}
              </select></label>
            </div>
            <div class="wd-preview" data-preview-panel><div class="wd-preview-inner" data-preview style="width:${esc(s.width)}"><div class="wd-preview-placeholder">Click <strong>Run</strong> to see the result.</div></div></div>
            <div class="wd-console-panel" data-console-panel>
              <div class="wd-row wd-between wd-console-head"><strong>Console</strong>${button('Clear', 'console-clear', '', 'quiet')}</div>
              <div class="wd-console" data-console role="log" aria-live="polite"></div>
            </div>
            <div class="wd-tests-panel" data-tests-panel hidden></div>
          </div>
        </div>
        <details class="wd-inputs"><summary>Inputs and file options</summary>
          <div class="wd-inputs-body">
            <label class="field"><span>Input values (JSON object)</span><textarea class="wd-mono" rows="3" data-inputs spellcheck="false">${esc(workspace.inputs || '{}')}</textarea>
            <small>Read values in JavaScript with inputs.name. prompt() returns these values in order, or the value whose key matches its message.</small></label>
            <div class="wd-row">${button('＋ Add file', 'file-add')}${button('Import files', 'file-import')}${button('Download as single HTML page', 'workspace-download')}</div>
            <input type="file" multiple accept=".html,.htm,.css,.js,.mjs,.json,.md,.txt,.svg" data-import-files hidden>
          </div>
        </details>
      </div>
      <p class="small-muted wd-section-small">Changes are saved automatically. Use Ctrl+Enter (⌘+Enter on Mac) to run. Press Escape and then Tab to leave the editor with the keyboard.</p>`;
  },

  mount(app) {
    const s = state(app);
    const workspace = current(app);
    const root = app.root;
    const id = workspace.id;
    if (s.workspaceId !== id) {
      s.logs = [];
      s.results = null;
      s.outputChosen = false;
      s.mobile = 'code';
      s.workspaceId = id;
    }
    s.logs = [];
    const host = root.querySelector('[data-editor]');
    let disposed = false;
    s.disposed = () => disposed;
    s.dispose = () => { disposed = true; };

    const active = workspace.files.find((file) => file.id === workspace.activeFileId) || workspace.files[0];
    loadEditor().then((module) => {
      if (disposed || !host.isConnected) return;
      host.replaceChildren();
      s.editor = module.createEditor(host, {
        onChange(fileId, content) {
          const ws = app.find('workspaces', id);
          const file = ws?.files.find((item) => item.id === fileId);
          if (!file) return;
          if (new TextEncoder().encode(content).length > LIMITS.fileBytes) {
            app.ui.showToast('This file exceeds the 200 KB limit. Reduce its size to continue saving.', 'error');
          }
          file.content = content;
          file && (ws.updatedAt = dateNow());
          app.edit({ kind: 'file', workspaceId: id, fileId, value: content, time: ws.updatedAt });
          scheduleAuto(app);
        },
        onRun: () => run(app),
        onSave: () => app.actions['workspace-checkpoint'](),
      });
      const ws = app.find('workspaces', id);
      s.editor.show(ws.files.find((file) => file.id === ws.activeFileId) || ws.files[0] || active);
    }).catch(() => {
      if (disposed || !host.isConnected) return;
      // Keep editing available if the editor bundle cannot be loaded.
      const ws = app.find('workspaces', id);
      const file = ws.files.find((item) => item.id === ws.activeFileId) || ws.files[0];
      host.innerHTML = '<textarea class="wd-fallback-editor" aria-label="Code editor" spellcheck="false"></textarea>';
      const area = host.querySelector('textarea');
      let selected = file.id;
      area.value = file.content;
      area.addEventListener('input', () => {
        const workspaceNow = app.find('workspaces', id);
        const target = workspaceNow.files.find((item) => item.id === selected);
        target.content = area.value;
        app.edit({ kind: 'file', workspaceId: id, fileId: selected, value: area.value, time: dateNow() });
        scheduleAuto(app);
      });
      s.editor = {
        show(next) { selected = next.id; area.value = next.content; },
        indent() {},
        destroy() {},
      };
    });

    root.querySelectorAll('[data-studio-option]').forEach((input) => {
      input.addEventListener('change', () => {
        const ws = app.find('workspaces', id);
        const option = input.dataset.studioOption;
        if (option === 'theme') {
          app.data.preferences = { ...app.data.preferences, codeTheme: input.value };
          app.edit({ kind: 'preference', field: 'codeTheme', value: input.value });
          root.querySelector('[data-editor-theme]').className = `wd-editor-main wd-theme-${input.value}`;
        } else {
          ws[option] = input.checked;
          app.edit({ kind: 'workspace', workspaceId: id, field: option, value: input.checked });
          if (option === 'network') app.ui.showToast(input.checked ? 'External network access enabled. Run the code to apply.' : 'External network access disabled. Run the code to apply.', 'info');
          if (option === 'autoRun' && input.checked) scheduleAuto(app);
          if (option === 'autoRun' && !input.checked) clearTimeout(s.timer);
        }
      });
    });

    root.querySelector('[data-inputs]').addEventListener('input', (event) => {
      const ws = app.find('workspaces', id);
      ws.inputs = event.target.value;
      app.edit({ kind: 'workspace', workspaceId: id, field: 'inputs', value: event.target.value });
    });

    root.querySelector('[data-preview-width]').addEventListener('change', (event) => {
      s.width = event.target.value;
      root.querySelector('[data-preview]').style.width = s.width;
    });

    root.querySelector('[data-more-options]')?.addEventListener('toggle', (event) => {
      s.more = event.target.open;
    });

    root.querySelector('[data-instructions]')?.addEventListener('toggle', (event) => {
      s.instructions = event.target.open;
    });

    root.querySelector('[data-import-files]').addEventListener('change', async (event) => {
      try {
        const selected = [...event.target.files];
        const ws = app.find('workspaces', id);
        const added = [];
        for (const file of selected) {
          validatePath(file.name);
          if (file.size > LIMITS.fileBytes) throw new Error(`“${file.name}” is larger than the 200 KB limit.`);
          added.push(makeFile(file.name, await file.text()));
        }
        validateFiles([...ws.files, ...added]);
        await app.change((next) => {
          const target = next.workspaces.find((item) => item.id === id);
          target.files.push(...added);
          target.activeFileId = added[0]?.id || target.activeFileId;
          if (target.files.length > 1) target.mode = 'project';
          target.updatedAt = dateNow();
        }, { message: 'Files imported.' });
      } catch (error) {
        app.ui.showToast(error.message, 'error');
      }
    });

    const divider = root.querySelector('[data-divider]');
    const split = root.querySelector('[data-split]');
    const setSplit = (value, save = true) => {
      const percent = Math.round(Math.max(25, Math.min(75, value)));
      split.style.setProperty('--wd-split', `${percent}%`);
      divider.setAttribute('aria-valuenow', String(percent));
      if (save) {
        app.data.preferences = { ...app.data.preferences, split: percent };
        app.edit({ kind: 'preference', field: 'split', value: percent });
      }
    };
    divider.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      divider.setPointerCapture(event.pointerId);
      split.classList.add('wd-resizing');
    });
    divider.addEventListener('pointermove', (event) => {
      if (!divider.hasPointerCapture(event.pointerId)) return;
      const rect = split.getBoundingClientRect();
      setSplit(((event.clientX - rect.left) / rect.width) * 100);
    });
    const end = () => split.classList.remove('wd-resizing');
    divider.addEventListener('pointerup', end);
    divider.addEventListener('pointercancel', end);
    divider.addEventListener('keydown', (event) => {
      const value = Number(divider.getAttribute('aria-valuenow')) || 50;
      if (event.key === 'ArrowLeft') { event.preventDefault(); setSplit(value - 5); }
      if (event.key === 'ArrowRight') { event.preventDefault(); setSplit(value + 5); }
    });

    // JavaScript-only experiments start with the console visible.
    if (!workspace.files.some((file) => languageOf(file.path) === 'html') && !s.outputChosen) s.output = 'console';
    if (workspace.files.some((file) => languageOf(file.path) === 'html') && !s.outputChosen) s.output = 'preview';
    showOutput(app);
    renderTests(app);

    if (app.autoRun) {
      app.autoRun = false;
      run(app);
    }
  },

  cleanup(app) {
    const s = app.studio;
    if (!s) return;
    clearTimeout(s.timer);
    s.timer = null;
    s.dispose?.();
    s.editor?.destroy();
    s.editor = null;
    s.runner.stop();
  },

  register(app) {
    const { actions, ui } = app;

    async function create(mode, title, initial) {
      const workspace = createWorkspace({ title, mode, files: initial });
      if (await app.change((next) => { next.workspaces.push(workspace); }, { render: false })) {
        await app.navigate('workspace', workspace.id);
      }
    }

    async function reset(kind) {
      const ws = current(app);
      const id = ws.id;
      ui.closeDialog();
      await app.change((next) => {
        const target = next.workspaces.find((item) => item.id === id);
        target.files = clone(kind === 'original' ? target.original : target.checkpoint);
        target.activeFileId = target.files[0].id;
        target.updatedAt = dateNow();
      }, { message: kind === 'original' ? 'Original code restored.' : 'Checkpoint restored.' });
    }

    Object.assign(actions, {
      'quick-new': () => {
        openForm(ui, {
          title: 'New quick experiment',
          values: { title: 'Quick experiment', type: 'javascript' },
          fields: [
            { name: 'title', label: 'Title', required: true, full: true },
            { name: 'type', label: 'Start with', type: 'select', full: true, options: [
              ['javascript', 'JavaScript'], ['web', 'HTML, CSS, and JavaScript'], ['html', 'HTML and CSS'],
            ] },
          ],
          submit: 'Create experiment',
          onSubmit: async (values) => {
            const initial = values.type === 'javascript'
              ? files('script.js', 'function greet(name) {\n  return `Hello, ${name}!`;\n}\n\nconsole.log(greet("world"));\n')
              : values.type === 'html'
                ? files('index.html', '<h1>Hello, web!</h1>\n', 'style.css', 'h1 {\n  color: #1d3558;\n}\n')
                : starterWeb();
            await create('quick', values.title, initial);
          },
        });
      },
      'workspace-new': () => openForm(ui, {
        title: 'New multi-file workspace',
        values: { title: 'New workspace' },
        fields: [{ name: 'title', label: 'Title', required: true, full: true }],
        submit: 'Create workspace',
        onSubmit: (values) => create('project', values.title, starterWeb()),
      }),
      run: () => run(app),
      stop: () => {
        const s = state(app);
        clearTimeout(s.timer);
        s.runner.stop();
        const preview = app.root.querySelector('[data-preview]');
        if (preview) preview.innerHTML = '<div class="wd-preview-placeholder">Execution stopped.</div>';
      },
      'workspace-rename': () => {
        const ws = current(app);
        openForm(ui, {
          title: 'Rename workspace', values: ws,
          fields: [{ name: 'title', label: 'Title', required: true, full: true }],
          onSubmit: (values) => app.commit((next) => {
            Object.assign(next.workspaces.find((item) => item.id === ws.id), { title: values.title, updatedAt: dateNow() });
          }),
        });
      },
      'workspace-duplicate': async (id) => {
        const ws = app.find('workspaces', id);
        const copy = createWorkspace({ title: `${ws.title} (copy)`, mode: ws.mode, files: clone(ws.files), topicId: ws.topicId || '' });
        await app.change((next) => { next.workspaces.push(copy); }, { message: 'Workspace duplicated.' });
      },
      'workspace-delete': async (id) => {
        const ws = app.find('workspaces', id);
        if (!await ui.confirmAction({ title: 'Delete this workspace?', message: `“${ws.title}” and its files will be deleted. Linked projects and exercises will remain.` })) return;
        await app.change((next) => removeItem(next, 'workspaces', id), { message: 'Workspace deleted.' });
      },
      'workspace-checkpoint': async () => {
        const id = current(app).id;
        await app.change((next) => {
          const ws = next.workspaces.find((item) => item.id === id);
          ws.checkpoint = clone(ws.files);
        }, { render: false, message: 'Checkpoint saved.' });
      },
      'workspace-reset': () => {
        const body = ui.openDialog({
          title: 'Reset workspace',
          body: `<div class="web-development"><p class="dialog-copy">Choose which version to restore. Your current code will be replaced.</p>
            <div class="wd-stack">
              <button type="button" class="button button-secondary" data-reset="checkpoint">Restore last checkpoint</button>
              <button type="button" class="button button-danger" data-reset="original">Restore original code</button>
            </div><div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button></div></div>`,
        });
        body.querySelector('[data-cancel]').addEventListener('click', ui.closeDialog);
        body.querySelectorAll('[data-reset]').forEach((btn) => btn.addEventListener('click', () => reset(btn.dataset.reset)));
      },
      'workspace-indent': () => state(app).editor?.indent(),
      'workspace-expand': () => {
        const id = current(app).id;
        return app.change((next) => { next.workspaces.find((item) => item.id === id).mode = 'project'; });
      },
      'workspace-snippet': () => {
        const ws = current(app);
        app.actions['library-from-workspace'](ws.id);
      },
      'file-select': (id) => {
        const ws = current(app);
        const file = ws.files.find((item) => item.id === id);
        if (!file) return;
        ws.activeFileId = id;
        app.edit({ kind: 'workspace', workspaceId: ws.id, field: 'activeFileId', value: id });
        state(app).editor?.show(file);
        app.root.querySelector('[data-file-tabs]').innerHTML = fileTabs(ws);
        const tree = app.root.querySelector('[data-file-tree]');
        if (tree) tree.innerHTML = explorer(ws);
        const footer = app.root.querySelector('.wd-editor-footer');
        footer.querySelector('span').textContent = file.path;
        footer.querySelectorAll('[data-action]').forEach((btn) => { btn.dataset.id = id; });
      },
      'file-add': () => {
        const ws = current(app);
        const used = new Set(ws.files.map((file) => file.path.toLowerCase()));
        const suggestion = ['index.html', 'style.css', 'script.js'].find((name) => !used.has(name)) || `file-${ws.files.length + 1}.js`;
        openForm(ui, {
          title: 'Add file', values: { path: suggestion },
          fields: [{ name: 'path', label: 'File path', required: true, full: true, hint: 'Use folders by entering a path such as css/style.css.' }],
          submit: 'Add file',
          onSubmit: (values) => app.commit((next) => {
            const target = next.workspaces.find((item) => item.id === ws.id);
            const file = makeFile(validatePath(values.path), '');
            validateFiles([...target.files, file]);
            target.files.push(file);
            target.activeFileId = file.id;
            target.mode = 'project';
            target.updatedAt = dateNow();
          }),
        });
      },
      'file-rename': (id) => {
        const ws = current(app);
        const file = ws.files.find((item) => item.id === id);
        openForm(ui, {
          title: 'Rename file', values: { path: file.path },
          fields: [{ name: 'path', label: 'File path', required: true, full: true, hint: 'Update any HTML or JavaScript references to this file after renaming it.' }],
          onSubmit: (values) => app.commit((next) => {
            const target = next.workspaces.find((item) => item.id === ws.id);
            target.files.find((item) => item.id === id).path = validatePath(values.path);
            validateFiles(target.files);
            target.updatedAt = dateNow();
          }),
        });
      },
      'file-delete': async (id) => {
        const ws = current(app);
        if (ws.files.length <= 1) return;
        const file = ws.files.find((item) => item.id === id);
        if (!await ui.confirmAction({ title: 'Delete this file?', message: `“${file.path}” will be removed from this workspace.` })) return;
        await app.change((next) => {
          const target = next.workspaces.find((item) => item.id === ws.id);
          target.files = target.files.filter((item) => item.id !== id);
          target.activeFileId = target.files[0].id;
          target.updatedAt = dateNow();
        });
      },
      'file-download': (id) => {
        const file = current(app).files.find((item) => item.id === id);
        downloadFile(file.path, file.content);
      },
      'file-import': () => app.root.querySelector('[data-import-files]').click(),
      'workspace-download': () => {
        const ws = current(app);
        downloadFile(`${ws.title.replace(/[^\w-]+/g, '-') || 'webpage'}.html`, standaloneHtml(ws), 'text/html;charset=utf-8');
      },
      'output-view': (id) => {
        const s = state(app);
        s.output = id;
        s.outputChosen = true;
        showOutput(app);
      },
      'mobile-view': (id) => {
        const s = state(app);
        s.mobile = id;
        app.root.querySelector('[data-studio]').dataset.mobile = id;
        app.root.querySelectorAll('[data-action="mobile-view"]').forEach((btn) => btn.classList.toggle('active', btn.dataset.id === id));
        if (id !== 'code') {
          s.output = id;
          s.outputChosen = true;
          showOutput(app);
        }
      },
      'console-clear': () => {
        state(app).logs = [];
        renderConsole(app);
      },
      'check-solution': (id) => run(app, app.find('exercises', id)),
    });
  },
};

function starterWeb() {
  return files(
    'index.html', '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>My page</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <h1>Hello, web!</h1>\n  <button id="hello">Click me</button>\n  <script src="script.js"></script>\n</body>\n</html>\n',
    'style.css', 'body {\n  font-family: Arial, sans-serif;\n  padding: 24px;\n}\n',
    'script.js', 'document.querySelector("#hello").addEventListener("click", () => {\n  console.log("Button clicked");\n});\n',
  );
}

function fileTabs(workspace) {
  return workspace.files.map((file) => `<button type="button" class="wd-file-tab ${file.id === workspace.activeFileId ? 'active' : ''}" data-action="file-select" data-id="${esc(file.id)}" aria-pressed="${file.id === workspace.activeFileId}">${esc(file.path)}</button>`).join('');
}

function scheduleAuto(app) {
  const s = state(app);
  clearTimeout(s.timer);
  const ws = current(app);
  if (ws && automatic(ws)) s.timer = setTimeout(() => run(app), 650);
}

function showOutput(app) {
  const s = state(app);
  const root = app.root;
  const preview = root.querySelector('[data-preview-panel]');
  const consolePanel = root.querySelector('[data-console-panel]');
  const tests = root.querySelector('[data-tests-panel]');
  if (!preview) return;
  preview.hidden = s.output !== 'preview';
  consolePanel.hidden = s.output === 'tests';
  consolePanel.classList.toggle('wd-console-expanded', s.output === 'console');
  tests.hidden = s.output !== 'tests';
  root.querySelectorAll('[data-output-tab]').forEach((btn) => {
    const active = btn.dataset.outputTab === s.output;
    btn.classList.toggle('button-secondary', active);
    btn.classList.toggle('button-quiet', !active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function renderConsole(app) {
  const node = app.root.querySelector('[data-console]');
  if (!node) return;
  const logs = state(app).logs;
  node.innerHTML = logs.length ? logs.map((log) => {
    const explanation = log.level === 'error' ? explainError(log.text) : '';
    return `<div class="wd-log wd-log-${esc(log.level)}"><span>${esc(log.level === 'result' ? '←' : log.level)}</span><div>${esc(log.text)}${explanation ? `<small>${esc(explanation)}</small>` : ''}</div></div>`;
  }).join('') : '<div class="wd-console-empty">Console messages will appear here.</div>';
  node.scrollTop = node.scrollHeight;
}

export function resultsHtml(results) {
  if (!results?.length) return '<p class="small-muted">No test results yet.</p>';
  const passed = results.filter((result) => result.passed).length;
  return `<h3>${passed} of ${results.length} tests passed</h3><ul class="wd-results">${results.map((result) => `<li class="${result.passed ? 'passed' : 'failed'}">
    <strong>${result.passed ? '✓' : '✕'} ${esc(result.label)}</strong>
    ${result.error ? `<div>${esc(result.error)}</div>` : !result.passed ? `<div>Expected: <code>${esc(result.expected)}</code></div><div>Actual: <code>${esc(result.actual)}</code></div>` : ''}
  </li>`).join('')}</ul>`;
}

function renderTests(app) {
  const node = app.root.querySelector('[data-tests-panel]');
  if (node) node.innerHTML = resultsHtml(state(app).results);
}

async function run(app, exercise = null) {
  const s = state(app);
  const ws = current(app);
  if (!ws) return;
  clearTimeout(s.timer);
  const preview = app.root.querySelector('[data-preview]');
  if (!preview) return;
  s.logs = [];
  renderConsole(app);
  const snapshot = clone(ws);
  let received = 0;
  try {
    const result = await s.runner.run(preview, snapshot, {
      tests: exercise ? clone(exercise.tests) : null,
      onConsole(log) {
        received++;
        if (received > 205) return;
        s.logs.push(log);
        renderConsole(app);
      },
      onClear() {
        s.logs = [];
        renderConsole(app);
      },
    });
    if (exercise && !app.closed) {
      const passed = result.results.length === exercise.tests.length && result.results.length > 0 && result.results.every((item) => item.passed);
      s.results = result.results;
      const saved = await app.change((next) => {
        const target = next.exercises.find((item) => item.id === exercise.id);
        if (!target) throw new Error('This exercise no longer exists.');
        next.attempts.unshift(stamp({
          id: uid(), exerciseId: target.id, files: clone(snapshot.files),
          results: result.results, passed, manual: false,
          usedHints: Number(target.usedHints) || 0,
          usedSolution: Boolean(target.usedSolution),
        }));
        // Retain up to 10 attempts per exercise.
        let retained = 0;
        next.attempts = next.attempts.filter((attempt) => attempt.exerciseId !== target.id || ++retained <= 10);
        if (passed) setCompletion(next, target, true, 'exercise');
      }, { render: false });
      if (!app.closed && app.view.page === 'workspace' && app.view.id === ws.id) {
        s.output = 'tests';
        s.outputChosen = true;
        showOutput(app);
        renderTests(app);
        const studioNode = app.root.querySelector('[data-studio]');
        if (studioNode && window.matchMedia('(max-width: 860px)').matches) {
          s.mobile = 'console';
          studioNode.dataset.mobile = 'console';
          showOutput(app);
        }
      }
      if (saved) app.ui.showToast(passed ? 'All tests passed. Exercise completed.' : 'Some tests did not pass. Review the results and try again.', passed ? 'success' : 'info');
    }
  } catch (error) {
    if (error.message !== 'Execution stopped.') {
      s.logs.push({ level: 'error', text: error.message || 'Could not run this code.' });
      renderConsole(app);
    }
  }
}
