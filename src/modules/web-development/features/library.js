import { createWorkspace, removeItem, topicPath, validateData } from '../data/storage.js';
import { badge, button, codeBlock, empty, enhanceCode, fileEditor, metaDates, openForm, options } from '../components/ui.js';
import { clone, dateNow, esc, explainError, files, languageOf, safeUrl, splitList, stamp, uid } from '../utils/index.js';
import { libraryLabel } from './learning.js';
import { createRunner } from './runner.js';
import { createModuleStorage } from '../../../core/module-data.js';
import { getAll, getSetting } from '../../../core/db.js';

const TYPES = [['snippet', 'Code snippet'], ['note', 'Note'], ['glossary', 'Glossary term'], ['bookmark', 'Bookmark']];

function filtered(app) {
  const f = app.filters.library || {};
  const query = String(f.query || '').trim().toLowerCase();
  return app.data.library.filter((item) => {
    if (f.type && item.type !== f.type) return false;
    if (f.language && item.language !== f.language) return false;
    if (f.category && item.category !== f.category) return false;
    if (f.topic && item.topicId !== f.topic) return false;
    if (!query) return true;
    return [item.title, item.description, item.explanation, item.language, item.category, ...(item.tags || []), ...(item.files || []).map((file) => file.content)]
      .join('\n').toLowerCase().includes(query);
  }).sort((a, b) => f.sort === 'title'
    ? a.title.localeCompare(b.title)
    : String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

function cards(app) {
  const items = filtered(app);
  if (!items.length) {
    return app.data.library.length
      ? empty('No matching items', 'Change your search or filters.')
      : empty('Your library is empty', 'Save code snippets, notes, terminology, and useful resources here.', button('＋ Add to library', 'library-add', '', 'primary'));
  }
  return `<div class="wd-grid wd-grid-two">${items.map((item) => `<article class="wd-panel wd-card">
    <div class="wd-row wd-between"><div class="wd-row">${badge(libraryLabel(item.type))}${item.language ? badge(item.language) : ''}</div>
    ${item.category ? `<span class="small-muted">${esc(item.category)}</span>` : ''}</div>
    <h3><button type="button" class="wd-title-button" data-action="go" data-page="libraryItem" data-id="${esc(item.id)}">${esc(item.title)}</button></h3>
    ${item.description ? `<p class="wd-prose wd-clamp">${esc(item.description)}</p>` : ''}
    ${item.type === 'snippet' && item.files?.length ? codeBlock(item.files[0], { theme: item.theme || 'dark', limit: 8 }) : ''}
    <div class="wd-tags">${(item.tags || []).map((tag) => `<span>#${esc(tag)}</span>`).join('')}</div>
    <div class="wd-card-actions">
      ${button('Open', 'go', item.id, 'secondary', 'data-page="libraryItem"')}
      ${item.type === 'snippet' ? button('Open in Studio', 'library-studio', item.id) + button('Preview', 'library-preview', item.id, 'quiet') : ''}
      ${button('Edit', 'library-edit', item.id, 'quiet')}
    </div>
  </article>`).join('')}</div>`;
}

function linkOptions(data) {
  return [
    ...data.lessons.map((item) => [`lessons:${item.id}`, `Lesson: ${item.title}`]),
    ...data.exercises.map((item) => [`exercises:${item.id}`, `Exercise: ${item.title}`]),
    ...data.projects.map((item) => [`projects:${item.id}`, `Project: ${item.title}`]),
  ];
}

export function editLibraryItem(app, item = null, defaults = {}) {
  const data = app.data;
  const values = item || { type: 'snippet', language: 'javascript', theme: data.preferences?.codeTheme || 'dark', files: files('script.js', ''), tags: [], links: [], ...defaults };
  const links = linkOptions(data);
  openForm(app.ui, {
    title: item ? 'Edit library item' : 'Add to library',
    wide: true,
    values: { ...values, tagsText: (values.tags || []).join(', ') },
    fields: [
      { name: 'title', label: 'Title', required: true },
      { name: 'type', label: 'Type', type: 'select', options: TYPES },
      { name: 'language', label: 'Language or technology', placeholder: 'javascript, css, html, sql…' },
      { name: 'topicId', label: 'Related topic', type: 'select', options: [['', 'No topic'], ...data.topics.map((topic) => [topic.id, topicPath(data, topic.id)])] },
      { name: 'description', label: 'Description or content', type: 'textarea', rows: 3 },
      { name: 'url', label: 'Web address', type: 'url', full: true, placeholder: 'https://' },
      { name: 'expectedOutput', label: 'Expected output', type: 'textarea', rows: 2, code: true },
      { name: 'explanation', label: 'Personal explanation', type: 'textarea', rows: 3 },
      { name: 'tagsText', label: 'Tags', hint: 'Separate tags with commas.' },
      { name: 'category', label: 'Category or collection' },
      { name: 'theme', label: 'Code background', type: 'select', options: [['dark', 'Dark'], ['light', 'Light'], ['warm', 'Warm']] },
    ],
    extra: `${fileEditor('library', values.files || [], { label: 'Code files', allowEmpty: true })}
      ${links.length ? `<details class="wd-fieldset full-width"><summary>Link to lessons, exercises, and projects</summary>
        <div class="wd-link-choices">${links.map(([key, label]) => `<label class="checkbox-field"><input type="checkbox" data-link-choice value="${esc(key)}" ${(values.links || []).includes(key) ? 'checked' : ''}>${esc(label)}</label>`).join('')}</div>
      </details>` : ''}`,
    onMount(form) {
      const update = () => {
        const type = form.elements.type.value;
        const snippet = type === 'snippet';
        form.querySelector('[data-file-editor]').hidden = !snippet;
        form.elements.url.closest('label').hidden = type !== 'bookmark';
        form.elements.expectedOutput.closest('label').hidden = !snippet;
        form.elements.theme.closest('label').hidden = !snippet;
      };
      form.elements.type.addEventListener('change', update);
      update();
    },
    onSubmit: async (result) => {
      if (result.type === 'snippet' && !result.fileSets.library.length) throw new Error('Add at least one code file to the snippet.');
      if (result.type === 'bookmark' && !safeUrl(result.url)) throw new Error('Enter a valid http or https web address.');
      const fields = {
        title: result.title, type: result.type, language: result.language,
        topicId: result.topicId, description: result.description,
        url: result.type === 'bookmark' ? safeUrl(result.url) : '',
        expectedOutput: result.expectedOutput, explanation: result.explanation,
        tags: splitList(result.tagsText), category: result.category,
        theme: result.theme,
        files: result.type === 'snippet' ? result.fileSets.library : [],
        links: result.links || [],
      };
      await app.commit((next) => {
        if (item) Object.assign(next.library.find((row) => row.id === item.id), fields, { updatedAt: dateNow() });
        else next.library.unshift(stamp({ ...fields, source: defaults.source || null }));
      }, { message: 'Library item saved.' });
    },
  });
}

export const library = {
  list(app) {
    const data = app.data;
    const f = app.filters.library || {};
    const languages = [...new Set(data.library.map((item) => item.language).filter(Boolean))].sort();
    const categories = [...new Set(data.library.map((item) => item.category).filter(Boolean))].sort();
    return `<div class="wd-toolbar"><div><h2>Knowledge library</h2><p class="small-muted">Keep code snippets, notes, terminology, and bookmarks for this challenge.</p></div>
      ${button('＋ Add to library', 'library-add', '', 'primary')}</div>
      <div class="wd-filters">
        <label class="field wd-search"><span>Search</span><input type="search" data-library-filter="query" value="${esc(f.query || '')}" placeholder="Search titles, notes, tags, or code"></label>
        <label class="field"><span>Type</span><select data-library-filter="type">${options([['', 'All types'], ...TYPES], f.type)}</select></label>
        <label class="field"><span>Language</span><select data-library-filter="language">${options([['', 'All languages'], ...languages.map((item) => [item, item])], f.language)}</select></label>
        <label class="field"><span>Collection</span><select data-library-filter="category">${options([['', 'All collections'], ...categories.map((item) => [item, item])], f.category)}</select></label>
        <label class="field"><span>Topic</span><select data-library-filter="topic">${options([['', 'All topics'], ...data.topics.map((item) => [item.id, topicPath(data, item.id)])], f.topic)}</select></label>
        <label class="field"><span>Sort</span><select data-library-filter="sort">${options([['updated', 'Recently updated'], ['title', 'Title A–Z']], f.sort || 'updated')}</select></label>
      </div>
      <div data-library-results>${cards(app)}</div>`;
  },

  detail(app) {
    const item = app.find('library', app.view.id);
    const links = linkOptions(app.data).filter(([key]) => (item.links || []).includes(key));
    return `<div class="wd-toolbar">${button('← Back', 'back', '', 'quiet')}
      <div class="wd-row">${button('Edit', 'library-edit', item.id)}${button('Copy to another challenge', 'library-copy', item.id)}${button('Delete', 'library-delete', item.id, 'quiet')}
      ${item.type === 'snippet' ? button('Open in Studio', 'library-studio', item.id, 'primary') : ''}</div></div>
      <article class="wd-panel wd-reading">
        <div class="wd-row">${badge(libraryLabel(item.type))}${item.language ? badge(item.language) : ''}${item.category ? badge(item.category) : ''}</div>
        <h2 class="wd-detail-title">${esc(item.title)}</h2>
        ${item.description ? `<div class="wd-prose">${esc(item.description)}</div>` : ''}
        ${item.url ? `<p><a href="${esc(safeUrl(item.url))}" target="_blank" rel="noopener noreferrer">${esc(item.url)} ↗</a></p>` : ''}
        ${(item.files || []).map((file) => codeBlock(file, { theme: item.theme || 'dark' })).join('')}
        ${item.type === 'snippet' ? `<div class="wd-section-small">${button('Run preview', 'library-preview', item.id)}</div>` : ''}
        ${item.expectedOutput ? `<section class="wd-section"><h3>Expected output</h3><pre class="wd-output">${esc(item.expectedOutput)}</pre></section>` : ''}
        ${item.explanation ? `<section class="wd-section"><h3>Personal explanation</h3><div class="wd-prose">${esc(item.explanation)}</div></section>` : ''}
        <div class="wd-tags">${(item.tags || []).map((tag) => `<span>#${esc(tag)}</span>`).join('')}</div>
        ${item.topicId ? `<p class="small-muted">Topic: ${esc(topicPath(app.data, item.topicId))}</p>` : ''}
        ${links.length ? `<section class="wd-section"><h3>Linked content</h3><div class="wd-list">${links.map(([key, label]) => {
          const separator = key.indexOf(':');
          const collection = key.slice(0, separator);
          const id = key.slice(separator + 1);
          const page = { lessons: 'lesson', exercises: 'exercise', projects: 'project' }[collection];
          return `<div class="wd-list-item"><span>${esc(label)}</span>${button('Open', 'go', id, 'quiet', `data-page="${page}"`)}</div>`;
        }).join('')}</div></section>` : ''}
        <div class="wd-section">${metaDates(item)}</div>
      </article>`;
  },

  cleanup(app) {
    app.libraryRunner?.stop();
    app.libraryRunner = null;
  },

  register(app) {
    const { actions, ui } = app;
    // Delegate filter events through the application root, which persists across renders.
    const onFilter = (event) => {
      const input = event.target.closest?.('[data-library-filter]');
      if (!input || app.closed || app.view.page !== 'library') return;
      app.filters.library = { ...app.filters.library, [input.dataset.libraryFilter]: input.value };
      const results = app.root.querySelector('[data-library-results]');
      if (results) {
        results.innerHTML = cards(app);
        enhanceCode(results, ui);
      }
    };
    app.root.addEventListener('input', onFilter);
    app.root.addEventListener('change', onFilter);
    app.removeLibraryListeners = () => {
      app.root.removeEventListener('input', onFilter);
      app.root.removeEventListener('change', onFilter);
    };

    Object.assign(actions, {
      'library-add': () => editLibraryItem(app),
      'library-edit': (id) => editLibraryItem(app, app.find('library', id)),
      'library-delete': async (id) => {
        const item = app.find('library', id);
        if (!await ui.confirmAction({ title: 'Delete this library item?', message: `“${item.title}” will be deleted.` })) return;
        const detail = app.view.page === 'libraryItem';
        const ok = await app.change((next) => removeItem(next, 'library', id), { render: !detail, message: 'Library item deleted.' });
        if (ok && detail) app.navigate('library');
      },
      'library-from-workspace': (id) => {
        const ws = app.find('workspaces', id);
        const source = ws.source;
        const links = [];
        if (source && ['lessons', 'exercises', 'projects'].includes(source.type)) links.push(`${source.type}:${source.id}`);
        const logs = app.studio?.logs || [];
        const primary = ws.files.find((file) => file.id === ws.activeFileId) || ws.files[0];
        editLibraryItem(app, null, {
          title: ws.title,
          type: 'snippet',
          language: languageOf(primary.path),
          files: clone(ws.files),
          topicId: ws.topicId || '',
          links,
          expectedOutput: logs.filter((log) => log.level === 'log' || log.level === 'info').map((log) => log.text).join('\n'),
          source: { type: 'workspaces', id: ws.id },
        });
      },
      'library-studio': async (id) => {
        const item = app.find('library', id);
        const ws = createWorkspace({
          title: item.title,
          mode: item.files.length > 1 ? 'project' : 'quick',
          files: clone(item.files),
          source: { type: 'library', id: item.id },
          topicId: item.topicId || '',
        });
        if (await app.change((next) => { next.workspaces.push(ws); }, { render: false })) {
          await app.navigate('workspace', ws.id);
        }
      },
      'library-preview': async (id) => {
        const item = app.find('library', id);
        library.cleanup(app);
        const runner = createRunner();
        app.libraryRunner = runner;
        const body = ui.openDialog({
          title: item.title, wide: true,
          body: `<div class="web-development"><div class="wd-dialog-preview" data-library-preview></div><div class="wd-console wd-dialog-console" data-library-console></div>
          <div class="dialog-actions"><button type="button" class="button button-secondary" data-close-preview>Close</button></div></div>`,
        });
        const preview = body.querySelector('[data-library-preview]');
        const consoleNode = body.querySelector('[data-library-console]');
        const stop = () => {
          runner.stop();
          observer.disconnect();
        };
        const observer = new MutationObserver(() => {
          if (!preview.isConnected) stop();
        });
        observer.observe(document.querySelector('#modal-root'), { childList: true, subtree: true });
        body.querySelector('[data-close-preview]').addEventListener('click', () => {
          stop();
          ui.closeDialog();
        });
        let count = 0;
        try {
          await runner.run(preview, { files: item.files, inputs: '{}', network: false }, {
            onConsole(log) {
              if (++count > 205) return;
              const line = document.createElement('div');
              line.className = `wd-log wd-log-${log.level}`;
              const explanation = log.level === 'error' ? explainError(log.text) : '';
              line.textContent = `${log.text}${explanation ? ` — ${explanation}` : ''}`;
              consoleNode.append(line);
            },
            onClear() { consoleNode.replaceChildren(); },
          });
        } catch (error) {
          if (error.message !== 'Execution stopped.') consoleNode.textContent = error.message;
        }
      },
      'library-copy': async (id) => {
        const item = app.find('library', id);
        const challenges = (await getAll('challenges')).filter((challenge) =>
          !challenge.deletedAt && challenge.moduleId === 'web-development' && challenge.id !== app.challenge.id);
        const available = [];
        for (const challenge of challenges) {
          if (await getSetting(`module:web-development:${challenge.id}`)) available.push(challenge);
        }
        if (!available.length) {
          ui.showToast('Create and open another Web Development challenge before copying items to it.', 'info');
          return;
        }
        openForm(ui, {
          title: 'Copy to another challenge',
          fields: [{ name: 'target', label: 'Destination challenge', type: 'select', full: true, options: available.map((challenge) => [challenge.id, challenge.title]) }],
          submit: 'Copy item',
          onSubmit: async ({ target }) => {
            // Use Core storage so the copied item remains part of Learnium backups.
            const storage = createModuleStorage('web-development', target);
            const data = await storage.load();
            validateData(data);
            const next = clone(data);
            const now = dateNow();
            next.library.unshift({ ...clone(item), id: uid(), topicId: '', links: [], source: null, createdAt: now, updatedAt: now });
            next.writeId = uid();
            next.revision = (Number(next.revision) || 0) + 1;
            await storage.save(next);
            ui.showToast('Item copied to the other challenge.');
          },
        });
      },
    });
  },
};
