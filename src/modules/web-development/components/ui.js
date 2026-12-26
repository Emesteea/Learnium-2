import { copyText, dateLabel, esc, languageOf, makeFile, uid, validateFiles } from '../utils/index.js';
import { topicPath } from '../data/storage.js';

let editorPromise;
let editorModule;
export function loadEditor() {
  editorPromise ||= import('./codemirror.js').then((module) => {
    editorModule = module;
    return module;
  }).catch((error) => {
    editorPromise = null;
    throw error;
  });
  return editorPromise;
}

export function button(label, action, id = '', kind = 'secondary', extra = '') {
  return `<button type="button" class="button button-${kind} button-small" data-action="${esc(action)}" data-id="${esc(id)}" ${extra}>${label}</button>`;
}

export function empty(title, description, action = '') {
  return `<div class="empty-state compact-empty"><h2>${esc(title)}</h2><p>${esc(description)}</p>${action}</div>`;
}

export function badge(text, tone = '') {
  return `<span class="wd-badge ${tone ? `wd-badge-${tone}` : ''}">${esc(text)}</span>`;
}

export function codeBlock(file, { theme = 'dark', limit = 0, copy = true } = {}) {
  const content = String(file?.content || '');
  const lines = content.split('\n');
  const shown = limit && lines.length > limit ? lines.slice(0, limit).join('\n') : content;
  const safeTheme = ['dark', 'light', 'warm'].includes(theme) ? theme : 'dark';
  return `<div class="wd-code wd-theme-${safeTheme}">
    <div class="wd-code-head"><span>${esc(file?.path || 'Code')}</span>${copy ? `<button type="button" class="wd-copy" data-copy-code>Copy</button>` : ''}</div>
    <pre><code data-highlight="${esc(file?.path || '')}">${esc(shown)}</code></pre>
    ${shown !== content ? '<div class="wd-code-more">More lines in the full snippet</div>' : ''}
    <textarea hidden data-copy-source>${esc(content)}</textarea>
  </div>`;
}

export function enhanceCode(root, ui) {
  const nodes = [...root.querySelectorAll('code[data-highlight]')];
  root.querySelectorAll('[data-copy-code]').forEach((btn) => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = 'true';
    btn.addEventListener('click', async () => {
      try {
        await copyText(btn.closest('.wd-code').querySelector('[data-copy-source]').value);
        ui.showToast('Code copied.');
      } catch (error) { ui.showToast(error.message, 'error'); }
    });
  });
  if (!nodes.length) return;
  const apply = (module) => {
    for (const node of nodes) {
      if (!node.isConnected || node.dataset.highlighted) continue;
      const text = node.textContent;
      if (text.length <= 30000) node.innerHTML = module.highlight(text, node.dataset.highlight);
      node.dataset.highlighted = 'true';
    }
  };
  if (editorModule) apply(editorModule);
  else loadEditor().then(apply).catch(() => { /* Plain code remains readable. */ });
}

export function options(list, selected = '') {
  return list.map(([value, label]) => `<option value="${esc(value)}" ${String(value) === String(selected ?? '') ? 'selected' : ''}>${esc(label)}</option>`).join('');
}

export function topicOptions(data, selected = '', emptyLabel = 'No topic') {
  return options([['', emptyLabel], ...data.topics.map((topic) => [topic.id, topicPath(data, topic.id)])], selected);
}

export function field(def, value) {
  const { name, label, type = 'text', required = false, hint = '', full = false, rows = 4, placeholder = '' } = def;
  const cls = `field ${full || type === 'textarea' ? 'full-width' : ''}`;
  const help = hint ? `<small>${esc(hint)}</small>` : '';
  const req = required ? 'required' : '';
  if (type === 'checkbox') {
    return `<label class="checkbox-field ${full ? 'full-width' : ''}"><input type="checkbox" name="${name}" ${value ? 'checked' : ''}>${esc(label)}</label>`;
  }
  if (type === 'select') {
    return `<label class="${cls}"><span>${esc(label)}</span><select name="${name}">${options(def.options || [], value)}</select>${help}</label>`;
  }
  if (type === 'textarea') {
    return `<label class="${cls}"><span>${esc(label)}${required ? ' *' : ''}</span><textarea name="${name}" rows="${rows}" ${req} placeholder="${esc(placeholder)}" ${def.code ? 'class="wd-mono" spellcheck="false"' : ''}>${esc(value ?? '')}</textarea>${help}</label>`;
  }
  return `<label class="${cls}"><span>${esc(label)}${required ? ' *' : ''}</span><input type="${type}" name="${name}" value="${esc(value ?? '')}" ${req} placeholder="${esc(placeholder)}">${help}</label>`;
}

export function fileEditor(name, list, { label = 'Files', allowEmpty = false } = {}) {
  return `<fieldset class="wd-fieldset full-width" data-file-editor="${esc(name)}" data-allow-empty="${allowEmpty}">
    <legend>${esc(label)}</legend>
    <div data-file-list>${(list || []).map(fileRow).join('')}</div>
    <button type="button" class="button button-secondary button-small" data-add-file>＋ Add file</button>
  </fieldset>`;
}

function fileRow(file) {
  return `<div class="wd-file-edit" data-file-row data-file-id="${esc(file.id)}">
    <div class="wd-row"><label class="field wd-grow"><span>File name</span><input data-file-path value="${esc(file.path)}" required></label>
    <button type="button" class="button button-quiet button-small" data-remove-file>Remove file</button></div>
    <label class="field"><span>Code</span><textarea class="wd-mono" data-file-content rows="7" spellcheck="false">${esc(file.content)}</textarea></label>
  </div>`;
}

export function testEditor(tests = []) {
  return `<fieldset class="wd-fieldset full-width" data-test-editor>
    <legend>Automated tests</legend>
    <p class="small-muted">Leave this empty for an exercise that the learner completes manually.</p>
    <div data-test-list>${tests.map(testRow).join('')}</div>
    <button type="button" class="button button-secondary button-small" data-add-test>＋ Add test</button>
  </fieldset>`;
}

function testInput(label, key, value, placeholder = '') {
  return `<label class="field"><span>${label}</span><input data-test="${key}" value="${esc(value ?? '')}" placeholder="${esc(placeholder)}"></label>`;
}

function testRow(test = { type: 'function', args: '[]', expected: '' }) {
  const type = test.type || 'function';
  let specific = '';
  if (type === 'function') {
    specific = testInput('Function name', 'functionName', test.functionName, 'add')
      + testInput('Arguments (JSON array)', 'args', test.args ?? '[]', '[2, 3]')
      + testInput('Expected result (JSON)', 'expected', test.expected ?? '', '5');
  } else if (type === 'console') {
    specific = `<label class="field"><span>Match</span><select data-test="check">${options([['equals', 'Exact output'], ['contains', 'Contains text']], test.check || 'equals')}</select></label>`
      + `<label class="field full-width"><span>Expected console output</span><textarea data-test="expected" rows="2">${esc(test.expected || '')}</textarea></label>`;
  } else if (type === 'dom') {
    specific = testInput('CSS selector', 'selector', test.selector, 'h1')
      + `<label class="field"><span>Check</span><select data-test="check">${options([
        ['exists', 'Element exists'], ['text', 'Text equals'], ['contains', 'Text contains'],
        ['count', 'Number of elements'], ['attribute', 'Attribute equals'], ['value', 'Input value equals'],
      ], test.check || 'exists')}</select></label>`
      + testInput('Attribute name (for attribute checks)', 'property', test.property, 'href')
      + testInput('Expected value', 'expected', test.expected);
  } else if (type === 'style') {
    specific = testInput('CSS selector', 'selector', test.selector, '.cards')
      + testInput('CSS property', 'property', test.property, 'display')
      + testInput('Expected value', 'expected', test.expected, 'flex');
  }
  return `<div class="wd-test-edit" data-test-row>
    <div class="wd-row"><label class="field wd-grow"><span>Test type</span><select data-test-type>${options([
      ['function', 'JavaScript function'], ['console', 'Console output'], ['dom', 'HTML element'], ['style', 'CSS style'],
    ], type)}</select></label><button type="button" class="button button-quiet button-small" data-remove-test>Remove test</button></div>
    <div class="form-grid">${testInput('Description (optional)', 'label', test.label)}${type === 'dom' || type === 'style' ? testInput('Click before checking (optional selector)', 'click', test.click, '#button') : ''}${specific}</div>
  </div>`;
}

function blockRow(block) {
  let content = '';
  if (block.type === 'text') {
    content = `<label class="field"><span>Explanation</span><textarea data-block="content" rows="5">${esc(block.content || '')}</textarea></label>`;
  } else if (block.type === 'link') {
    content = `<label class="field"><span>Web address</span><input type="url" data-block="url" value="${esc(block.url || '')}" required placeholder="https://"></label>`;
  } else {
    content = fileEditor(`block-${block.id}`, block.files || [makeFile('index.html', '')]);
  }
  return `<div class="wd-block-edit" data-block-row data-block-id="${esc(block.id)}" data-block-type="${esc(block.type)}">
    <div class="wd-row wd-between"><strong>${{ text: 'Explanation', code: 'Code example', link: 'External resource' }[block.type]}</strong>
    <div class="wd-row"><button type="button" class="button button-quiet button-small" data-block-move="-1" aria-label="Move section up">↑</button>
    <button type="button" class="button button-quiet button-small" data-block-move="1" aria-label="Move section down">↓</button>
    <button type="button" class="button button-quiet button-small" data-remove-block>Remove</button></div></div>
    <label class="field"><span>${block.type === 'link' ? 'Link title' : 'Section title (optional)'}</span><input data-block="title" value="${esc(block.title || '')}"></label>
    ${content}
  </div>`;
}

export function blocksEditor(blocks, label = 'Lesson content') {
  return `<fieldset class="wd-fieldset full-width" data-blocks-editor><legend>${esc(label)}</legend>
    <div data-block-list>${blocks.map(blockRow).join('')}</div>
    <div class="wd-row">
      <button type="button" class="button button-secondary button-small" data-add-block="text">＋ Explanation</button>
      <button type="button" class="button button-secondary button-small" data-add-block="code">＋ Code example</button>
      <button type="button" class="button button-secondary button-small" data-add-block="link">＋ Resource link</button>
    </div></fieldset>`;
}

export function readFiles(container) {
  const result = [...container.querySelectorAll('[data-file-row]')].map((row) => ({
    id: row.dataset.fileId,
    path: row.querySelector('[data-file-path]').value.trim(),
    content: row.querySelector('[data-file-content]').value,
  }));
  validateFiles(result, { allowEmpty: container.dataset.allowEmpty === 'true' });
  return result;
}

export function bindEditors(form) {
  form.addEventListener('click', (event) => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.hasAttribute('data-add-file')) {
      const list = target.closest('[data-file-editor]').querySelector('[data-file-list]');
      const used = new Set([...list.querySelectorAll('[data-file-path]')].map((input) => input.value));
      const path = ['index.html', 'style.css', 'script.js'].find((name) => !used.has(name)) || `file-${used.size + 1}.js`;
      list.insertAdjacentHTML('beforeend', fileRow(makeFile(path, '')));
    } else if (target.hasAttribute('data-remove-file')) {
      target.closest('[data-file-row]').remove();
    } else if (target.hasAttribute('data-add-test')) {
      form.querySelector('[data-test-list]').insertAdjacentHTML('beforeend', testRow());
    } else if (target.hasAttribute('data-remove-test')) {
      target.closest('[data-test-row]').remove();
    } else if (target.hasAttribute('data-add-block')) {
      const type = target.dataset.addBlock;
      form.querySelector('[data-block-list]').insertAdjacentHTML('beforeend', blockRow({
        id: uid(), type, title: '', content: '', url: '',
        files: type === 'code' ? [makeFile('index.html', '')] : undefined,
      }));
    } else if (target.hasAttribute('data-remove-block')) {
      target.closest('[data-block-row]').remove();
    } else if (target.hasAttribute('data-block-move')) {
      const row = target.closest('[data-block-row]');
      if (target.dataset.blockMove === '-1' && row.previousElementSibling) row.parentElement.insertBefore(row, row.previousElementSibling);
      if (target.dataset.blockMove === '1' && row.nextElementSibling) row.parentElement.insertBefore(row.nextElementSibling, row);
    }
  });

}

export function openForm(ui, { title, fields = [], values = {}, extra = '', submit = 'Save', wide = false, onSubmit, onMount }) {
  const body = ui.openDialog({
    title,
    wide,
    body: `<form class="challenge-form web-development wd-form"><div class="form-grid">
      ${fields.map((def) => field(def, values[def.name] ?? def.default ?? '')).join('')}
      ${extra}
    </div><div class="form-error" data-error role="alert"></div>
    <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-primary">${esc(submit)}</button></div></form>`,
  });
  const form = body.querySelector('form');
  body.querySelector('[data-cancel]').addEventListener('click', ui.closeDialog);

  bindEditors(form);

  form.addEventListener('change', (event) => {
    if (!event.target.matches('[data-test-type]')) return;
    const row = event.target.closest('[data-test-row]');
    const label = row.querySelector('[data-test="label"]')?.value || '';
    row.outerHTML = testRow({ type: event.target.value, label, args: '[]', expected: '' });
  });

  let busy = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    const submitButton = form.querySelector('[type="submit"]');
    submitButton.disabled = true;
    form.querySelector('[data-error]').textContent = '';
    try {
      const result = {};
      for (const def of fields) {
        const input = form.elements.namedItem(def.name);
        if (!input) continue;
        result[def.name] = def.type === 'checkbox' ? input.checked : def.code ? input.value : input.value.trim();
        if (def.required && !result[def.name]) throw new Error(`${def.label} is required.`);
      }
      result.fileSets = {};
      form.querySelectorAll('[data-file-editor]').forEach((container) => {
        result.fileSets[container.dataset.fileEditor] = readFiles(container);
      });
      if (form.querySelector('[data-test-editor]')) {
        result.tests = [...form.querySelectorAll('[data-test-row]')].map((row) => {
          const test = { type: row.querySelector('[data-test-type]').value };
          row.querySelectorAll('[data-test]').forEach((input) => { test[input.dataset.test] = input.value; });
          return test;
        });
      }
      if (form.querySelector('[data-blocks-editor]')) {
        result.blocks = [...form.querySelectorAll('[data-block-row]')].map((row) => {
          const block = { id: row.dataset.blockId, type: row.dataset.blockType };
          row.querySelectorAll('[data-block]').forEach((input) => { block[input.dataset.block] = input.value; });
          if (block.type === 'code') block.files = readFiles(row.querySelector('[data-file-editor]'));
          return block;
        });
      }
      for (const link of form.querySelectorAll('[data-link-choice]')) {
        result.links ||= [];
        if (link.checked) result.links.push(link.value);
      }
      const keepOpen = await onSubmit(result);
      if (keepOpen !== false && form.isConnected) ui.closeDialog();
    } catch (error) {
      if (form.isConnected) form.querySelector('[data-error]').textContent = error.message || 'Could not save changes.';
    } finally {
      busy = false;
      submitButton.disabled = false;
    }
  });
  onMount?.(form);
  return form;
}

export function metaDates(item) {
  return `<span class="small-muted">Created ${esc(dateLabel(item.createdAt))}${item.updatedAt && item.updatedAt !== item.createdAt ? ` · Updated ${esc(dateLabel(item.updatedAt))}` : ''}</span>`;
}

export function defaultPath(language) {
  return ({ html: 'index.html', css: 'style.css', javascript: 'script.js', json: 'data.json', markdown: 'README.md' })[language] || 'script.js';
}

export { languageOf };

export function readBlocks(root) {
  return [...root.querySelectorAll('[data-block-row]')].map((row) => {
    const block = { id: row.dataset.blockId, type: row.dataset.blockType };
    row.querySelectorAll('[data-block]').forEach((input) => { block[input.dataset.block] = input.value; });
    if (block.type === 'code') block.files = readFiles(row.querySelector('[data-file-editor]'));
    return block;
  });
}
