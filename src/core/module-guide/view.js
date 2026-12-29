import '../../module-guide.css';
import { showToast } from '../dom.js';
import { getModule, listDisciplines } from '../modules.js';
import { getCurrentProfile } from '../profiles.js';
import { escapeHtml as esc } from '../utils.js';
import { moduleColor } from '../module-colors.js';
import { bindSelection, currentSelection, fillSide, quickOpen, showShortcuts, sideFacts, sideHead, withSide } from '../selection.js';
import { bindViewSwitcher, viewOf, viewSwitcher, viewTableHead } from '../views.js';
import { browseModules, MODULE_SORTS } from './browse.js';
import { prepareChallengeImport, saveChallengeImport } from './import.js';
import { challengePrompt, guideGroups } from './template.js';

let root = null;
const browse = { search: '', sort: 'default' };

export function closeModules() {
  root = null;
}

function availableModules() {
  return listDisciplines().filter((item) => item.available).map((item) => getModule(item.id)).filter((module) => module.guide);
}

function icon(module) {
  return `<span class="module-guide-icon" style="--module-color:${moduleColor(module.id)}" aria-hidden="true">${esc(module.guide.icon || module.name.slice(0, 1))}</span>`;
}

const href = (id) => `#/modules/${esc(id)}`;
const toolsOf = (module) => module.guide.tools || [];
const toolsText = (count) => (count ? `${count} Specialised ${count === 1 ? 'Tool' : 'Tools'}` : 'Common and Quiz & Practice Tools');

function listMarkup() {
  return `<div class="page-sticky"><div class="page-heading-row"><h1>Modules</h1>
    <div class="module-guide-controls" role="search" aria-label="Find modules">
      <input type="search" id="module-search" placeholder="Search modules…" aria-label="Search modules" value="${esc(browse.search)}">
      <select id="module-sort" aria-label="Sort modules" title="Sort">${MODULE_SORTS.map(([id, label]) => `<option value="${id}" ${browse.sort === id ? 'selected' : ''}>${label}</option>`).join('')}</select>
      ${viewSwitcher('modules')}
    </div></div></div>`;
}

const intro = '<p class="page-lede module-guide-intro">Learn what each module offers and get a template you can give to an AI assistant to build a challenge.</p>';

function tileMarkup(module) {
  const tools = toolsOf(module);
  return `<article class="module-guide-tile" data-module-tile="${esc(module.id)}">
      ${icon(module)}
      <a class="module-guide-open" href="${href(module.id)}"><h2>${esc(module.name)}</h2><p>${esc(module.guide.summary)}</p></a>
      <span class="module-guide-meta">${esc(toolsText(tools.length))}</span>
      <span class="view-cell">${tools.length}</span>
      <span class="view-cell" title="${esc(tools.map((tool) => tool.label).join(', '))}">${esc(tools.map((tool) => tool.label).join(', ') || '—')}</span>
      <span class="module-guide-foot">${quickOpen(module.name, href(module.id))}</span>
    </article>`;
}

async function copyTemplate(id) {
  if (await copy(challengePrompt(getModule(id)))) showToast('Template copied.');
  else showToast('Could not copy the template. Open the module to copy it there.', 'error');
}

function renderList() {
  const results = root.querySelector('.module-guide-results');
  const every = availableModules();
  const shown = browseModules(every, browse);
  currentSelection()?.dispose();
  if (!shown.length) {
    results.innerHTML = '<div class="empty-state compact-empty"><h2>No matching modules</h2><p>Try another name or tool.</p><button type="button" class="button button-secondary" data-clear-search>Clear search</button></div>';
    results.querySelector('[data-clear-search]').onclick = () => {
      const input = root.querySelector('#module-search');
      input.value = browse.search = '';
      renderList();
      input.focus();
    };
    return;
  }
  results.innerHTML = withSide(`<div class="module-guide-grid">${viewTableHead(['', 'Module', 'Tools', 'Specialised tools', ''])}${shown.map(tileMarkup).join('')}</div>`);
  const side = results.querySelector('.syllabus-side');
  const selection = bindSelection({
    key: 'modules', root: results.querySelector('.page-main'), item: '[data-module-tile]', id: (el) => el.dataset.moduleTile, handle: '.module-guide-open',
    grid: () => viewOf('modules') === 'grid',
    open: (moduleId) => { location.hash = `#/modules/${moduleId}`; },
    menu: (moduleId) => [
      { label: 'Open', key: 'Enter', run: () => selection.open(moduleId) },
      { label: 'Open in new tab', run: () => { window.open(`#/modules/${moduleId}`, '_blank', 'noopener'); } },
      { label: 'Copy AI template', run: () => copyTemplate(moduleId) },
    ],
    changed([id]) {
      const module = id && getModule(id);
      if (!module) {
        fillSide(side, `<h2>All modules</h2>${shown.length < every.length ? `<p class="small-muted">Showing ${shown.length} of ${every.length} modules.</p>` : ''}
          ${sideFacts([['Modules', String(shown.length)], ['Specialised tools', String(shown.reduce((sum, m) => sum + toolsOf(m).length, 0))]])}
          <p class="side-hint">Click to preview, double-click to open. <button type="button" class="text-button" data-side="help">Shortcuts</button></p>`, { help: showShortcuts });
        return;
      }
      const tools = toolsOf(module);
      fillSide(side, `${sideHead(`${esc(module.guide.icon || '')} Module`)}<h2>${esc(module.name)}</h2><p>${esc(module.guide.purpose || module.guide.summary)}</p>
        <h3>Tools</h3>${tools.length ? `<ul class="module-guide-side-tools">${tools.map((tool) => `<li>${esc(tool.label)}</li>`).join('')}</ul><p class="small-muted">Plus the Common and Quiz &amp; Practice Tools.</p>` : '<p>Common and Quiz &amp; Practice Tools.</p>'}
        <div class="side-actions"><button type="button" class="button button-primary button-small" data-side="open">Open</button><button type="button" class="button button-secondary button-small" data-side="copy">Copy AI template</button></div>`,
      { open: () => selection.open(id), copy: () => copyTemplate(id) });
    },
  });
}

function toolsMarkup(module) {
  return guideGroups(module).map((group) => `<h3>${esc(group.label)}</h3><ul>${group.tools.map((tool) =>
    `<li><strong>${esc(tool.label)}</strong>: ${esc(tool.description)}</li>`).join('')}${group.id === 'common'
    ? '<li><strong>Reference</strong>: A file you upload, such as a PDF or document. Add these yourself after importing.</li>' : ''}</ul>`).join('');
}

function pageMarkup(module, prompt) {
  const guide = module.guide;
  const profile = getCurrentProfile().name;
  return `<a class="module-guide-back" href="#/modules">← All modules</a>
    <div class="module-guide-layout">
      <article class="module-guide-content">
        <header class="module-guide-header">${icon(module)}<h1>${esc(module.name)}</h1></header>
        <p class="page-lede">${esc(guide.introduction)}</p>
        <h2>Purpose</h2>
        <p>${esc(guide.purpose)}</p>
        <h2>How to use it</h2>
        <ol>${guide.steps.map((step) => `<li>${esc(step)}</li>`).join('')}</ol>
        ${guide.tips?.length ? `<h3>Tips</h3><ul>${guide.tips.map((tip) => `<li>${esc(tip)}</li>`).join('')}</ul>` : ''}
        <h2>Available tools</h2>
        ${toolsMarkup(module)}
        <h2>Build a challenge with AI</h2>
        <ol>
          <li>Copy or download the AI template.</li>
          <li>Give it to an AI assistant of your choice and describe the subject and lessons you want.</li>
          <li>Paste the AI's response into Import a challenge, or upload it as a file.</li>
          <li>Review the preview and add the challenge to your profile.</li>
          <li>Open the challenge and follow its Next steps to add any images or files yourself.</li>
        </ol>
        <p class="module-guide-note">Learnium checks the structure of the file. AI assistants can make mistakes, so review the content yourself.</p>
      </article>
      <div class="module-guide-tools">
        <aside class="module-guide-template" aria-labelledby="module-template-title">
          <div class="module-guide-template-head">
            <h2 id="module-template-title">AI template</h2>
            <div class="module-guide-actions">
              <button type="button" class="button button-secondary" data-template-copy>Copy</button>
              <button type="button" class="button button-primary" data-template-download>Download</button>
            </div>
          </div>
          <pre tabindex="0" aria-label="${esc(module.name)} AI template"><code data-template>${esc(prompt)}</code></pre>
        </aside>
        <section class="module-guide-import" aria-labelledby="module-import-title">
          <h2 id="module-import-title">Import a challenge</h2>
          <label class="field"><span>Paste the challenge JSON</span><textarea rows="8" data-import-text spellcheck="false" placeholder="Paste the AI's response here"></textarea></label>
          <label class="field"><span>Or choose a file</span><input type="file" accept=".json,.txt,application/json,text/plain" data-import-file></label>
          <div class="form-error" data-import-error role="alert"></div>
          <div class="module-guide-actions">
            <button type="button" class="button button-primary" data-import-check>Preview challenge</button>
            <button type="button" class="button button-secondary" data-import-clear>Clear</button>
          </div>
          <div data-import-preview hidden></div>
          ${profile ? `<p class="small-muted">The challenge will be added to the ${esc(profile)} profile.</p>` : ''}
        </section>
      </div>
    </div>`;
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  }
}

function download(text, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bindPage(container, module, prompt, host) {
  const find = (selector) => container.querySelector(selector);
  find('[data-template-copy]').addEventListener('click', async () => {
    if (await copy(prompt)) showToast('AI template copied.');
    else showToast('Could not copy the template. Download it instead.', 'error');
  });
  find('[data-template-download]').addEventListener('click', () => {
    download(prompt, `learnium-2-${module.id}-ai-template.txt`);
    showToast('AI template downloaded.');
  });

  const input = find('[data-import-text]');
  const file = find('[data-import-file]');
  const error = find('[data-import-error]');
  const preview = find('[data-import-preview]');
  const check = find('[data-import-check]');
  const clear = find('[data-import-clear]');
  const reset = () => {
    error.textContent = '';
    preview.hidden = true;
    preview.innerHTML = '';
  };
  input.addEventListener('input', reset);
  clear.addEventListener('click', () => {
    input.value = '';
    file.value = '';
    reset();
    input.focus();
  });
  file.addEventListener('change', async () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    reset();
    try {
      if (chosen.size > 5 * 1024 * 1024) throw new Error('This file is too large to import.');
      input.value = await chosen.text();
      check.click();
    } catch (problem) {
      error.textContent = problem.message || 'Could not read this file.';
    } finally {
      file.value = '';
    }
  });
  check.addEventListener('click', () => {
    reset();
    let prepared;
    try {
      prepared = prepareChallengeImport(input.value, module);
    } catch (problem) {
      error.textContent = problem.message;
      return;
    }
    const challenge = prepared.data.challenges[0];
    preview.innerHTML = `<div class="module-guide-preview">
      <h3>${esc(challenge.title)}</h3>
      ${challenge.description ? `<p>${esc(challenge.description)}</p>` : ''}
      <ul>${prepared.counts.map((item) => `<li>${esc(item.label)}: ${item.count}</li>`).join('')}</ul>
      <div class="module-guide-actions"><button type="button" class="button button-primary" data-import-save>Add challenge</button></div>
    </div>`;
    preview.hidden = false;
    const save = preview.querySelector('[data-import-save]');
    save.addEventListener('click', async () => {
      save.disabled = true;
      check.disabled = true;
      input.disabled = true;
      file.disabled = true;
      clear.disabled = true;
      try {
        const saved = await saveChallengeImport(prepared);
        await host.localChanged();
        showToast('Challenge added.');
        if (root !== container) return;
        input.value = '';
        preview.innerHTML = `<div class="module-guide-preview" role="status"><h3>${esc(saved.title)} was added.</h3>
          <div class="module-guide-actions"><button type="button" class="button button-primary" data-import-open>Open challenge</button></div></div>`;
        preview.querySelector('[data-import-open]').addEventListener('click', () => {
          host.openChallenge(saved.id).catch((problem) => showToast(problem.message, 'error'));
        });
      } catch (problem) {
        error.textContent = problem.message || 'Could not add this challenge.';
        save.disabled = false;
      } finally {
        check.disabled = false;
        input.disabled = false;
        file.disabled = false;
        clear.disabled = false;
      }
    });
  });
}

export function renderModules(host) {
  const id = location.hash.replace(/^#\/modules\/?/, '');
  const module = id ? getModule(id) : null;
  host.root.innerHTML = '<section class="home-page module-guide-page"></section>';
  root = host.root.querySelector('.module-guide-page');
  if (!module?.guide) {
    root.dataset.view = viewOf('modules');
    root.innerHTML = `${listMarkup()}${id ? '<p class="module-guide-note" role="status">That module is not available.</p>' : ''}${intro}<div class="module-guide-results"></div>`;
    const search = root.querySelector('#module-search');
    const sort = root.querySelector('#module-sort');
    search.oninput = () => { browse.search = search.value; renderList(); };
    search.onkeydown = (event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'Enter') return;
      const first = root.querySelector('.module-guide-open');
      if (!first) return;
      event.preventDefault();
      event.stopPropagation();
      const id = first.closest('[data-module-tile]').dataset.moduleTile;
      currentSelection()?.select(id);
      currentSelection()?.focus(id);
    };
    sort.onchange = () => { browse.sort = sort.value; renderList(); };
    bindViewSwitcher(root, 'modules', (view) => { root.dataset.view = view; });
    renderList();
    return;
  }
  const prompt = challengePrompt(module);
  root.innerHTML = pageMarkup(module, prompt);
  bindPage(root, module, prompt, host);
}
