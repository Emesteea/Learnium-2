import { copyText, dateNow, esc, makeFile } from '../utils/index.js';
import { button, loadEditor } from '../components/ui.js';
import { createRunner } from './runner.js';

const LANGS = [
  { id: 'html', path: 'index.html', label: 'HTML' },
  { id: 'css', path: 'style.css', label: 'CSS' },
  { id: 'javascript', path: 'script.js', label: 'JavaScript' },
];

export function defaultSnippet() {
  return {
    html: '<h1>Hello, snippet</h1>\n<p>Edit the HTML, CSS, and JavaScript, then run the preview.</p>\n',
    css: 'body {\n  font-family: Arial, sans-serif;\n  padding: 24px;\n}\n',
    javascript: 'console.log("Snippet ready");\n',
    mode: 'combined',
    expectedOutput: '',
    explanation: '',
    tags: [],
    theme: 'dark',
  };
}

export function snippetOf(entry) {
  return { ...defaultSnippet(), ...(entry?.web?.snippet || {}) };
}

function wrapHtml(snippet) {
  const mode = snippet.mode || 'combined';
  if (mode === 'css') {
    return '<!doctype html><html><head><meta charset="UTF-8"><link rel="stylesheet" href="style.css"></head><body><h1>CSS preview</h1></body></html>\n';
  }
  if (mode === 'javascript') {
    return '<!doctype html><html><head><meta charset="UTF-8"></head><body><script src="script.js"></script></body></html>\n';
  }
  const source = snippet.html || '';
  if (/<html[\s>]/i.test(source)) return source;
  const links = mode === 'combined' ? '<link rel="stylesheet" href="style.css">' : '';
  const script = mode === 'combined' ? '<script src="script.js"></script>' : '';
  return `<!doctype html><html><head><meta charset="UTF-8">${links}</head><body>${source}${script}</body></html>`;
}

export function snippetWorkspace(entry) {
  const snippet = snippetOf(entry);
  const files = [];
  const mode = snippet.mode || 'combined';
  files.push(makeFile('index.html', wrapHtml(snippet)));
  if (mode === 'css' || mode === 'combined' || /style\.css/.test(snippet.html || '')) {
    files.push(makeFile('style.css', snippet.css || ''));
  }
  if (mode === 'javascript' || mode === 'combined' || /script\.js/.test(snippet.html || '')) {
    files.push(makeFile('script.js', snippet.javascript || ''));
  }
  return { id: entry.id, title: entry.title, files, inputs: '{}', network: false };
}

export function snippetMarkup(entry) {
  const snippet = snippetOf(entry);
  const theme = ['dark', 'light', 'warm'].includes(snippet.theme) ? snippet.theme : 'dark';
  return `<div class="web-development wd-snippet" data-snippet>
    <div class="wd-editor-shell" data-snippet-shell>
    <div class="wd-toolbar wd-studio-heading">
      <div>
        <strong>${esc(entry.title)}</strong>
        ${entry.description ? `<p class="small-muted">${esc(entry.description)}</p>` : ''}
      </div>
      <div class="wd-row">
        ${button('▶ Run', 'snippet-run', '', 'primary')}
        ${button('Copy', 'snippet-copy')}
        ${button('Expand', 'snippet-expand')}
        <span class="small-muted" data-snippet-status role="status">Saved</span>
      </div>
    </div>
    <div class="wd-snippet-meta">
      <label class="wd-inline-select"><span>Preview</span>
        <select data-snippet-mode>
          ${[['combined', 'HTML, CSS, and JavaScript'], ['html', 'HTML'], ['css', 'CSS'], ['javascript', 'JavaScript']].map(([id, label]) => `<option value="${id}" ${snippet.mode === id ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
      </label>
      <label class="wd-inline-select"><span>Code theme</span>
        <select data-snippet-theme>
          ${[['dark', 'Dark'], ['light', 'Light'], ['warm', 'Warm']].map(([id, label]) => `<option value="${id}" ${theme === id ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
      </label>
    </div>
    <div class="wd-studio" data-snippet-studio>
      <div class="wd-split">
        <div class="wd-editor-side">
          <div class="wd-editor-main wd-theme-${esc(theme)}" data-snippet-theme-host>
            <div class="wd-file-tabs" data-snippet-tabs>
              ${LANGS.map((lang, index) => `<button type="button" class="wd-file-tab ${index === 0 ? 'active' : ''}" data-snippet-lang="${lang.id}">${lang.label}</button>`).join('')}
            </div>
            <div class="wd-editor" data-snippet-editor><div class="loading-state">Loading editor…</div></div>
          </div>
        </div>
        <div class="wd-output-side">
          <div class="wd-output-toolbar"><strong>Live output</strong></div>
          <div class="wd-preview" data-snippet-preview><div class="wd-preview-placeholder">Click <strong>Run</strong> to see the result.</div></div>
          <div class="wd-console-panel">
            <div class="wd-row wd-between wd-console-head"><strong>Console</strong></div>
            <div class="wd-console" data-snippet-console role="log"></div>
          </div>
        </div>
      </div>
    </div>
    </div>
    <div class="wd-snippet-notes">
      ${snippet.expectedOutput ? `<section><h3>Expected output</h3><pre>${esc(snippet.expectedOutput)}</pre></section>` : ''}
      ${snippet.explanation ? `<section><h3>Explanation</h3><p>${esc(snippet.explanation)}</p></section>` : ''}
      ${snippet.tags?.length ? `<p class="small-muted">Tags: ${esc(snippet.tags.join(', '))}</p>` : ''}
    </div>
  </div>`;
}

export function mountSnippet(root, entry, api) {
  const host = root.querySelector('[data-snippet]');
  if (!host) return () => {};
  const snippet = snippetOf(entry);
  const files = {
    html: { id: 'html', path: 'index.html', content: snippet.html || '' },
    css: { id: 'css', path: 'style.css', content: snippet.css || '' },
    javascript: { id: 'javascript', path: 'script.js', content: snippet.javascript || '' },
  };
  let active = 'html';
  let editor = null;
  let saveTimer = null;
  let expanded = false;
  const runner = createRunner();
  const status = host.querySelector('[data-snippet-status]');

  const currentSnippet = () => ({
    ...snippetOf(api.entry(entry.id) || entry),
    html: files.html.content,
    css: files.css.content,
    javascript: files.javascript.content,
  });

  async function save() {
    const latest = api.entry(entry.id) || entry;
    const next = {
      ...latest,
      web: { ...(latest.web || {}), snippet: currentSnippet() },
      updatedAt: dateNow(),
    };
    await api.save({ entries: [next] });
    if (status) status.textContent = 'Saved';
  }

  function scheduleSave() {
    if (status) status.textContent = 'Saving…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { void save(); }, 400);
  }

  async function run() {
    const preview = host.querySelector('[data-snippet-preview]');
    const consoleHost = host.querySelector('[data-snippet-console]');
    consoleHost.innerHTML = '';
    try {
      await runner.run(preview, snippetWorkspace({ ...entry, web: { snippet: currentSnippet() } }), {
        onConsole(log) {
          consoleHost.insertAdjacentHTML('beforeend', `<div class="wd-log wd-log-${esc(log.level)}"><span>${esc(log.level)}</span><div>${esc(log.text)}</div></div>`);
        },
        onClear() { consoleHost.innerHTML = ''; },
      });
    } catch (error) {
      preview.innerHTML = `<div class="wd-preview-placeholder">${esc(error.message || 'The preview could not run.')}</div>`;
    }
  }

  function setExpanded(next) {
    expanded = next;
    host.querySelector('[data-snippet-shell]')?.classList.toggle('wd-studio-expanded', expanded);
    const buttonEl = host.querySelector('[data-action="snippet-expand"]');
    if (buttonEl) buttonEl.textContent = expanded ? 'Restore' : 'Expand';
    document.body.classList.toggle('wd-studio-expanded-open', expanded);
  }

  host.addEventListener('click', async (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    const lang = event.target.closest('[data-snippet-lang]')?.dataset.snippetLang;
    if (lang) {
      active = lang;
      host.querySelectorAll('[data-snippet-lang]').forEach((tab) => tab.classList.toggle('active', tab.dataset.snippetLang === lang));
      editor?.show(files[lang]);
      return;
    }
    if (action === 'snippet-run') await run();
    if (action === 'snippet-copy') {
      try {
        await copyText(files[active].content);
        api.context.ui.showToast('Code copied.');
      } catch (error) {
        api.context.ui.showToast(error.message || 'Could not copy the code.', 'error');
      }
    }
    if (action === 'snippet-expand') setExpanded(!expanded);
  });

  host.querySelector('[data-snippet-mode]')?.addEventListener('change', (event) => {
    snippet.mode = event.currentTarget.value;
    scheduleSave();
    void run();
  });
  host.querySelector('[data-snippet-theme]')?.addEventListener('change', (event) => {
    snippet.theme = event.currentTarget.value;
    host.querySelector('[data-snippet-theme-host]').className = `wd-editor-main wd-theme-${snippet.theme}`;
    scheduleSave();
  });

  const onKey = (event) => {
    if (event.key === 'Escape' && expanded) setExpanded(false);
  };
  document.addEventListener('keydown', onKey);

  loadEditor().then((module) => {
    const editorHost = host.querySelector('[data-snippet-editor]');
    if (!editorHost?.isConnected) return;
    editorHost.replaceChildren();
    editor = module.createEditor(editorHost, {
      onChange(fileId, content) {
        if (files[fileId]) files[fileId].content = content;
        scheduleSave();
      },
      onRun: () => { void run(); },
      onSave: () => { void save(); },
    });
    editor.show(files.html);
  }).catch(() => {
    const editorHost = host.querySelector('[data-snippet-editor]');
    if (!editorHost) return;
    editorHost.innerHTML = '<textarea class="wd-fallback-editor" aria-label="Code editor"></textarea>';
    const area = editorHost.querySelector('textarea');
    area.value = files.html.content;
    area.addEventListener('input', () => {
      files[active].content = area.value;
      scheduleSave();
    });
    host.querySelectorAll('[data-snippet-lang]').forEach((tab) => {
      tab.addEventListener('click', () => {
        files[active].content = area.value;
        active = tab.dataset.snippetLang;
        area.value = files[active].content;
      });
    });
  });

  void run();

  return () => {
    const pending = Boolean(saveTimer);
    clearTimeout(saveTimer);
    saveTimer = null;
    document.removeEventListener('keydown', onKey);
    setExpanded(false);
    if (pending) void save();
    editor?.destroy();
    runner.stop();
  };
}
