import { cleanHtml, esc } from '../utils/index.js';
import { showToast } from './ui.js';
import {
  HEADING_NUMBERING,
  NUMBERING_LABELS,
  PAGE_NUMBERING,
  headingNumberingOf,
  lessonPages,
  pageNumberingOf,
  pageTitlePrefix,
  readingHasBody,
} from '../reading.js';
import {
  bindReadingChrome,
  copyText,
  decorateReadingSurface,
  pagePlainText,
  refreshReadingSurface,
  stripReadingChrome,
} from '../reading-chrome.js';

export function readingToolbarMarkup(type) {
  const lesson = type === 'lesson';
  return `<div class="reading-options-stack">
  <div class="editor-toolbar reading-options-bar" role="toolbar" aria-label="Edit mode options bar">
    <button type="button" data-command="bold"><b>B</b></button>
    <button type="button" data-command="italic"><i>I</i></button>
    ${lesson
      ? `<label class="toolbar-select"><span class="visually-hidden">Heading level</span><select data-heading-level aria-label="Heading level"><option value="h2">Heading 1</option><option value="h3">Heading 2</option><option value="h4">Heading 3</option></select></label><button type="button" data-apply-heading>Heading</button>`
      : '<button type="button" data-command="formatBlock" data-value="h2">Heading</button>'}
    <button type="button" data-command="insertUnorderedList">• List</button>
    <button type="button" data-command="insertOrderedList">1. List</button>
    <button type="button" data-insert-link>↗ Link</button>
    <button type="button" data-insert-image>▧ Image</button>
    <label class="toolbar-select"><span class="visually-hidden">Text colour</span><select data-text-colour aria-label="Text colour"><option value="">Colour</option><option value="ink">Ink</option><option value="navy">Navy</option><option value="green">Green</option><option value="red">Red</option><option value="muted">Muted</option></select></label>
    <label class="toolbar-select"><span class="visually-hidden">Font</span><select data-text-font aria-label="Font"><option value="">Font</option><option value="serif">Serif</option><option value="sans">Sans</option><option value="mono">Mono</option></select></label>
    <label class="toolbar-select"><span class="visually-hidden">Paragraph</span><select data-paragraph aria-label="Paragraph"><option value="">Paragraph</option><option value="left">Align left</option><option value="center">Align centre</option><option value="right">Align right</option><option value="justify">Justify</option><option value="open">Open spacing</option><option value="normal">Normal spacing</option></select></label>
    <button type="button" data-columns>Columns</button>
    <span class="toolbar-group image-tools" data-image-tools hidden>
      <button type="button" data-image-width="25">25%</button>
      <button type="button" data-image-width="50">50%</button>
      <button type="button" data-image-width="75">75%</button>
      <button type="button" data-image-width="100">100%</button>
      <button type="button" data-image-align="left">Left</button>
      <button type="button" data-image-align="center">Centre</button>
      <button type="button" data-image-align="right">Right</button>
    </span>
    <button type="button" data-find-toggle>Find</button>
    <button type="button" data-code-block>Code</button>
    <button type="button" class="icon-button reading-copy-page" data-copy-page title="Copy page" aria-label="Copy page">⧉</button>
    <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" data-editor-image hidden>
  </div>
  <div class="reading-find-bar" data-find-bar hidden>
    <input data-find-query placeholder="Find" aria-label="Find">
    <input data-find-replace placeholder="Replace" aria-label="Replace">
    <button type="button" data-find-next>Next</button>
    <button type="button" data-find-replace-one>Replace</button>
    <button type="button" data-find-replace-all>Replace all</button>
  </div>
  </div>`;
}

export function readingFormMarkup(type, entry = {}) {
  const lesson = type === 'lesson';
  const pages = lesson ? lessonPages(entry) : [{ title: '', content: entry.content || '<p></p>' }];
  const numbering = headingNumberingOf(entry.headingNumbering);
  const pageNumbering = pageNumberingOf(entry.pageNumbering);
  const page = pages[0];
  return `${lesson ? `<label class="field"><span>Heading numbering</span><select name="headingNumbering">${HEADING_NUMBERING.map((value) => `<option value="${value}" ${numbering === value ? 'selected' : ''}>${NUMBERING_LABELS[value]}</option>`).join('')}</select></label>
    <label class="field"><span>Page numbering</span><select name="pageNumbering">${PAGE_NUMBERING.map((value) => `<option value="${value}" ${pageNumbering === value ? 'selected' : ''}>${NUMBERING_LABELS[value]}</option>`).join('')}</select></label>
    <div class="lesson-page-editor" data-lesson-pages>
      <div class="lesson-page-tabs" data-page-tabs>${pages.map((item, index) => `<button type="button" class="lesson-page-tab${index === 0 ? ' is-active' : ''}" data-page-tab="${index}">${pageTitlePrefix(index, pageNumbering) ? `${esc(pageTitlePrefix(index, pageNumbering))} ` : ''}${esc(item.title || `Page ${index + 1}`)}</button>`).join('')}</div>
      <div class="lesson-page-actions">
        <button type="button" class="button button-quiet button-small" data-add-page>＋ Page</button>
        <button type="button" class="button button-quiet button-small" data-remove-page>Remove page</button>
      </div>
      <label class="field full-width"><span>Page title</span><input name="pageTitle" data-page-title value="${esc(page.title)}"></label>
    </div>` : ''}
    <div class="field full-width reading-field"><span id="reading-content-label">${lesson ? 'Lesson content' : 'Note content'} *</span>
      ${readingToolbarMarkup(type)}
      <div class="rich-editor" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="reading-content-label" data-rich-editor>${cleanHtml(page.content || '<p></p>')}</div>
      <small>${lesson ? 'Each page is part of this lesson. Images are embedded and included in its backup.' : 'A Note stays one scrollable page. Images are embedded and included in its backup.'}</small>
    </div>`;
}

function currentEditor(root) {
  return root.querySelector('[data-rich-editor]');
}

function selectionIn(editor) {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.commonAncestorContainer)) return null;
  return range;
}

function closestMark(node, editor) {
  const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  const mark = element?.closest?.('mark');
  return mark && editor.contains(mark) ? mark : null;
}

function closestCode(node, editor) {
  const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  const pre = element?.closest?.('pre.rich-code, pre');
  return pre && editor.contains(pre) ? pre : null;
}

function wrapRange(range, node) {
  try {
    range.surroundContents(node);
  } catch {
    const fragment = range.extractContents();
    node.append(fragment);
    range.insertNode(node);
  }
  const selection = window.getSelection();
  selection?.removeAllRanges();
  const next = document.createRange();
  next.selectNodeContents(node);
  next.collapse(false);
  selection?.addRange(next);
}

export function applyHighlight(editor, colour) {
  const range = selectionIn(editor);
  if (!range || range.collapsed) {
    const mark = closestMark(window.getSelection()?.anchorNode, editor);
    if (mark) {
      mark.setAttribute('data-highlight', colour);
      return true;
    }
    showToast('Select the word or passage to highlight.', 'info');
    return false;
  }
  const existing = closestMark(range.commonAncestorContainer, editor);
  if (existing && existing.contains(range.commonAncestorContainer)) {
    existing.setAttribute('data-highlight', colour);
    return true;
  }
  const mark = document.createElement('mark');
  mark.setAttribute('data-highlight', colour);
  wrapRange(range, mark);
  return true;
}

export function applyComment(editor, comment) {
  const text = String(comment || '').replace(/\s+/g, ' ').trim().slice(0, 240);
  if (!text) return false;
  const range = selectionIn(editor);
  let mark = closestMark(range?.commonAncestorContainer || window.getSelection()?.anchorNode, editor);
  if (!mark) {
    if (!range || range.collapsed) {
      showToast('Select the highlighted word or passage first.', 'info');
      return false;
    }
    mark = document.createElement('mark');
    mark.setAttribute('data-highlight', 'yellow');
    wrapRange(range, mark);
  }
  mark.setAttribute('data-comment', text);
  const selection = window.getSelection();
  const after = document.createRange();
  after.setStartAfter(mark);
  after.collapse(true);
  selection?.removeAllRanges();
  selection?.addRange(after);
  return true;
}

export function clearHighlight(editor) {
  const range = selectionIn(editor);
  const mark = closestMark(range?.commonAncestorContainer || window.getSelection()?.anchorNode, editor);
  if (!mark) {
    showToast('Select a highlight to remove it.', 'info');
    return false;
  }
  mark.replaceWith(...mark.childNodes);
  return true;
}

function placeCaret(node, atEnd = true) {
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(node);
  range.collapse(!atEnd);
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export function applyCodeBlock(editor) {
  const range = selectionIn(editor);
  const existing = closestCode(range?.commonAncestorContainer || window.getSelection()?.anchorNode, editor);
  if (existing) {
    const paragraph = document.createElement('p');
    paragraph.innerHTML = '<br>';
    existing.after(paragraph);
    placeCaret(paragraph, false);
    editor.focus();
    return true;
  }
  const pre = document.createElement('pre');
  pre.className = 'rich-code';
  const code = document.createElement('code');
  const mark = closestMark(range?.commonAncestorContainer || window.getSelection()?.anchorNode, editor);
  if (range && !range.collapsed) {
    const text = range.toString();
    range.deleteContents();
    const lines = text.split('\n');
    lines.forEach((line, index) => {
      if (index) code.append(document.createElement('br'));
      code.append(document.createTextNode(line));
    });
    pre.append(code);
    range.insertNode(pre);
  } else {
    code.append(document.createElement('br'));
    pre.append(code);
    if (mark) mark.after(pre);
    else if (range) range.insertNode(pre);
    else editor.append(pre);
  }
  // Keep block code outside phrasing highlights so the browser does not split the mark.
  if (pre.parentElement?.closest('mark')) pre.parentElement.closest('mark').after(pre);
  placeCaret(code, true);
  editor.focus();
  return true;
}

function isEditorBlock(node) {
  return node.nodeType === Node.ELEMENT_NODE && /^(P|H2|H3|H4|BLOCKQUOTE|UL|OL|PRE|TABLE|DIV)$/.test(node.tagName);
}

function ensureEditorBlocks(editor) {
  const flush = (run) => {
    if (!run.length) return;
    if (run.every((node) => node.nodeType === Node.TEXT_NODE && !node.textContent.trim())) {
      run.forEach((node) => node.remove());
      return;
    }
    const paragraph = document.createElement('p');
    run[0].before(paragraph);
    run.forEach((node) => paragraph.append(node));
  };
  let run = [];
  [...editor.childNodes].forEach((node) => {
    if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'DIV' && !node.classList.contains('rich-columns')) {
      flush(run);
      run = [];
      const paragraph = document.createElement('p');
      paragraph.innerHTML = node.innerHTML || '<br>';
      node.replaceWith(paragraph);
      return;
    }
    if (isEditorBlock(node)) {
      flush(run);
      run = [];
      return;
    }
    run.push(node);
  });
  flush(run);
}

function selectedBlock(editor) {
  ensureEditorBlocks(editor);
  const node = window.getSelection()?.anchorNode;
  const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  const block = element?.closest?.('p, h2, h3, h4, blockquote, li');
  if (block && editor.contains(block)) return block;
  return editor.querySelector('p, h2, h3, h4, blockquote, li');
}

function wrapSelection(editor, attrs) {
  const range = selectionIn(editor);
  if (!range || range.collapsed) {
    showToast('Select the text to format.', 'info');
    return false;
  }
  const span = document.createElement('span');
  Object.entries(attrs).forEach(([key, value]) => {
    if (value) span.setAttribute(key, value);
  });
  wrapRange(range, span);
  return true;
}

function selectedImage(editor) {
  const marked = editor.querySelector('img.is-selected');
  if (marked) return marked;
  const node = window.getSelection()?.anchorNode;
  const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  if (element?.closest?.('img')) return element.closest('img');
  return null;
}

function tableFromTsv(text) {
  const rows = String(text || '').replace(/\r/g, '').split('\n').filter((line, index, all) => line.length || index < all.length - 1);
  if (rows.length < 2 || !rows.some((line) => line.includes('\t'))) return '';
  const body = rows.map((line) => `<tr>${line.split('\t').map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('');
  return `<table class="rich-table"><tbody>${body}</tbody></table>`;
}

function insertHtml(editor, html) {
  editor.focus();
  const selection = window.getSelection();
  if (!selection?.rangeCount || !editor.contains(selection.anchorNode)) {
    editor.insertAdjacentHTML('beforeend', html);
    return;
  }
  const range = selection.getRangeAt(0);
  range.deleteContents();
  const holder = document.createElement('div');
  holder.innerHTML = html;
  const fragment = document.createDocumentFragment();
  while (holder.firstChild) fragment.append(holder.firstChild);
  range.insertNode(fragment);
}

export function findMatches(root, query) {
  const needle = String(query || '');
  if (!needle) return [];
  const matches = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  const lower = needle.toLowerCase();
  while ((node = walker.nextNode())) {
    if (node.parentElement?.closest?.('.reading-comment-plate, .reading-comment-icon, .code-copy-button, .heading-number')) continue;
    const hay = node.textContent.toLowerCase();
    let from = 0;
    while (from <= hay.length - lower.length) {
      const index = hay.indexOf(lower, from);
      if (index < 0) break;
      matches.push({ node, index, length: needle.length });
      from = index + Math.max(1, needle.length);
    }
  }
  return matches;
}

export function selectMatch(match) {
  if (!match) return;
  const range = document.createRange();
  range.setStart(match.node, match.index);
  range.setEnd(match.node, match.index + match.length);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  match.node.parentElement?.scrollIntoView?.({ block: 'nearest' });
}

export function replaceMatch(match, replacement) {
  if (!match) return;
  const text = match.node.textContent;
  match.node.textContent = text.slice(0, match.index) + replacement + text.slice(match.index + match.length);
}

export function bindReadingEditor(root, entry = {}) {
  const editorOf = () => currentEditor(root);
  editorOf()?.addEventListener('blur', () => {
    const editor = editorOf();
    if (editor) ensureEditorBlocks(editor);
  });
  root.querySelectorAll('.editor-toolbar button').forEach((btn) =>
    btn.addEventListener('mousedown', (event) => event.preventDefault()),
  );
  const refreshChrome = () => {
    const editor = editorOf();
    if (editor) refreshReadingSurface(editor);
  };
  refreshChrome();
  bindReadingChrome(editorOf() || root, { scrollRoot: editorOf() || root });
  root.querySelector('[data-copy-page]')?.addEventListener('click', () => {
    copyText(pagePlainText(editorOf()), 'Page copied.');
  });
  root.querySelectorAll('[data-command]').forEach((btn) =>
    btn.addEventListener('click', () => {
      document.execCommand(btn.dataset.command, false, btn.dataset.value || null);
      editorOf()?.focus();
    }),
  );
  root.querySelector('[data-apply-heading]')?.addEventListener('click', () => {
    const level = root.querySelector('[data-heading-level]')?.value || 'h2';
    document.execCommand('formatBlock', false, level);
    editorOf()?.focus();
  });
  root.querySelector('[data-insert-link]')?.addEventListener('click', () => {
    const href = window.prompt('Paste a web link (https://...) or email link (mailto:...)');
    if (!href) return;
    document.execCommand('createLink', false, href);
    editorOf()?.focus();
  });
  root.querySelector('[data-code-block]')?.addEventListener('click', () => {
    const editor = editorOf();
    if (editor) applyCodeBlock(editor);
    refreshChrome();
  });
  root.querySelector('[data-text-colour]')?.addEventListener('change', (event) => {
    const editor = editorOf();
    if (editor && event.target.value) wrapSelection(editor, { 'data-colour': event.target.value });
    event.target.value = '';
    editor?.focus();
  });
  root.querySelector('[data-text-font]')?.addEventListener('change', (event) => {
    const editor = editorOf();
    if (editor && event.target.value) wrapSelection(editor, { 'data-font': event.target.value });
    event.target.value = '';
    editor?.focus();
  });
  root.querySelector('[data-paragraph]')?.addEventListener('change', (event) => {
    const editor = editorOf();
    const block = editor && selectedBlock(editor);
    const value = event.target.value;
    event.target.value = '';
    if (!block || !editor.contains(block)) {
      showToast('Place the cursor in the paragraph to format.', 'info');
      return;
    }
    if (['left', 'center', 'right', 'justify'].includes(value)) block.setAttribute('data-align', value);
    if (value === 'open') block.setAttribute('data-spacing', 'open');
    if (value === 'normal') block.removeAttribute('data-spacing');
    editor.focus();
  });
  root.querySelector('[data-columns]')?.addEventListener('click', () => {
    const editor = editorOf();
    const block = editor && (selectedBlock(editor) || editor);
    if (!editor || !block) return;
    const existing = block.closest?.('.rich-columns');
    if (existing && editor.contains(existing)) {
      existing.replaceWith(...existing.childNodes);
      return;
    }
    const range = selectionIn(editor);
    const wrap = document.createElement('div');
    wrap.className = 'rich-columns';
    wrap.dataset.columns = '2';
    if (range && !range.collapsed) wrapRange(range, wrap);
    else if (block !== editor && block.parentElement === editor) {
      block.before(wrap);
      wrap.append(block);
      const extra = document.createElement('p');
      extra.innerHTML = '<br>';
      wrap.append(extra);
    } else {
      wrap.innerHTML = '<p><br></p><p><br></p>';
      if (block !== editor) block.after(wrap);
      else editor.append(wrap);
    }
    editor.focus();
  });
  const syncImageTools = () => {
    const editor = editorOf();
    const tools = root.querySelector('[data-image-tools]');
    if (!editor || !tools) return;
    const image = selectedImage(editor);
    editor.querySelectorAll('img.is-selected').forEach((item) => {
      if (item !== image) item.classList.remove('is-selected');
    });
    tools.hidden = !image;
    image?.classList.add('is-selected');
  };
  root.querySelector('[data-rich-editor]')?.addEventListener('click', (event) => {
    const editor = editorOf();
    editor?.querySelectorAll('img.is-selected').forEach((image) => image.classList.remove('is-selected'));
    if (event.target.closest?.('img')) event.target.closest('img').classList.add('is-selected');
    syncImageTools();
  });
  root.querySelectorAll('[data-image-width]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const image = editorOf() && selectedImage(editorOf());
      if (image) image.setAttribute('data-width', btn.dataset.imageWidth);
    }),
  );
  root.querySelectorAll('[data-image-align]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const image = editorOf() && selectedImage(editorOf());
      if (image) image.setAttribute('data-align', btn.dataset.imageAlign);
    }),
  );
  root.querySelector('[data-rich-editor]')?.addEventListener('paste', (event) => {
    const editor = editorOf();
    if (!editor) return;
    const html = event.clipboardData?.getData('text/html') || '';
    const text = event.clipboardData?.getData('text/plain') || '';
    if (/<table[\s>]/i.test(html)) {
      event.preventDefault();
      insertHtml(editor, cleanHtml(html));
      return;
    }
    const table = tableFromTsv(text);
    if (table) {
      event.preventDefault();
      insertHtml(editor, table);
    }
  });
  const findBar = root.querySelector('[data-find-bar]');
  let findIndex = 0;
  root.querySelector('[data-find-toggle]')?.addEventListener('click', () => {
    if (!findBar) return;
    findBar.hidden = !findBar.hidden;
    if (!findBar.hidden) findBar.querySelector('[data-find-query]')?.focus();
  });
  const currentMatches = () => findMatches(editorOf() || root, findBar?.querySelector('[data-find-query]')?.value || '');
  root.querySelector('[data-find-next]')?.addEventListener('click', () => {
    const matches = currentMatches();
    if (!matches.length) {
      showToast('No matches.', 'info');
      return;
    }
    findIndex = findIndex % matches.length;
    selectMatch(matches[findIndex]);
    findIndex += 1;
  });
  root.querySelector('[data-find-replace-one]')?.addEventListener('click', () => {
    const matches = currentMatches();
    if (!matches.length) return;
    const index = Math.max(0, (findIndex || 1) - 1) % matches.length;
    replaceMatch(matches[index], findBar.querySelector('[data-find-replace]')?.value || '');
  });
  root.querySelector('[data-find-replace-all]')?.addEventListener('click', () => {
    const replacement = findBar.querySelector('[data-find-replace]')?.value || '';
    const query = findBar.querySelector('[data-find-query]')?.value || '';
    let matches = currentMatches();
    while (matches.length) {
      replaceMatch(matches[matches.length - 1], replacement);
      matches = findMatches(editorOf() || root, query);
      if (matches.length && replacement.toLowerCase().includes(query.toLowerCase())) break;
    }
  });

  const imageInput = root.querySelector('[data-editor-image]');
  let savedRange = null;
  root.querySelector('[data-insert-image]')?.addEventListener('click', () => {
    const selection = window.getSelection();
    savedRange = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    imageInput?.click();
  });
  imageInput?.addEventListener('change', () => {
    const file = imageInput.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('Images must be 5 MB or smaller.', 'error');
      imageInput.value = '';
      return;
    }
    const editor = editorOf();
    const reader = new FileReader();
    reader.onload = () => {
      if (!editor) return;
      editor.focus();
      const selection = window.getSelection();
      if (savedRange && selection) {
        selection.removeAllRanges();
        selection.addRange(savedRange);
      }
      const image = document.createElement('img');
      image.src = String(reader.result);
      image.alt = file.name;
      const active = window.getSelection();
      if (active?.rangeCount) active.getRangeAt(0).insertNode(image);
      else editor.append(image);
      savedRange = null;
      imageInput.value = '';
    };
    reader.onerror = () => showToast('Could not read this image. Try again.', 'error');
    reader.readAsDataURL(file);
  });

  const lesson = root.querySelector('[data-lesson-pages]');
  if (!lesson) return { readPages: () => null, numbering: () => 'none', pageNumbering: () => '1' };

  const state = {
    index: 0,
    pages: lessonPages(entry).map((page) => ({
      title: page.title,
      content: page.content || '<p></p>',
    })),
  };

  const currentPageNumbering = () => pageNumberingOf(root.querySelector('[name="pageNumbering"]')?.value);
  const refreshTabs = () => {
    const tabs = lesson.querySelector('[data-page-tabs]');
    const numbering = currentPageNumbering();
    tabs.innerHTML = state.pages
      .map((page, index) => `<button type="button" class="lesson-page-tab${index === state.index ? ' is-active' : ''}" data-page-tab="${index}">${pageTitlePrefix(index, numbering) ? `${esc(pageTitlePrefix(index, numbering))} ` : ''}${esc(page.title || `Page ${index + 1}`)}</button>`)
      .join('');
    lesson.querySelector('[data-remove-page]').disabled = state.pages.length < 2;
  };

  const editorHtml = () => {
    const editor = editorOf();
    if (!editor) return '<p></p>';
    const clone = editor.cloneNode(true);
    stripReadingChrome(clone);
    return clone.innerHTML || '<p></p>';
  };

  const saveCurrent = () => {
    const title = lesson.querySelector('[data-page-title]')?.value.trim() || `Page ${state.index + 1}`;
    state.pages[state.index] = { title, content: editorHtml() };
  };

  const showPage = (index) => {
    saveCurrent();
    state.index = Math.max(0, Math.min(index, state.pages.length - 1));
    const page = state.pages[state.index];
    lesson.querySelector('[data-page-title]').value = page.title;
    editorOf().innerHTML = cleanHtml(page.content || '<p></p>');
    refreshChrome();
    refreshTabs();
  };

  refreshTabs();
  lesson.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-page-tab]');
    if (tab) showPage(Number(tab.dataset.pageTab));
  });
  lesson.querySelector('[data-add-page]')?.addEventListener('click', () => {
    saveCurrent();
    state.pages.push({ title: `Page ${state.pages.length + 1}`, content: '<p></p>' });
    showPage(state.pages.length - 1);
  });
  lesson.querySelector('[data-remove-page]')?.addEventListener('click', () => {
    if (state.pages.length < 2) return;
    saveCurrent();
    state.pages.splice(state.index, 1);
    showPage(Math.min(state.index, state.pages.length - 1));
  });
  lesson.querySelector('[data-page-title]')?.addEventListener('input', (event) => {
    state.pages[state.index].title = event.target.value;
    refreshTabs();
  });
  root.querySelector('[name="pageNumbering"]')?.addEventListener('change', () => refreshTabs());

  return {
    readPages() {
      saveCurrent();
      return state.pages.map((page, index) => ({
        title: String(page.title || '').trim() || `Page ${index + 1}`,
        content: cleanHtml(page.content || ''),
      }));
    },
    numbering() {
      return headingNumberingOf(root.querySelector('[name="headingNumbering"]')?.value);
    },
    pageNumbering() {
      return currentPageNumbering();
    },
  };
}

export function lessonPayloadFromPages(pages, numbering, pageNumbering) {
  const cleaned = pages.map((page, index) => ({
    title: String(page.title || '').trim() || `Page ${index + 1}`,
    content: cleanHtml(page.content || ''),
  }));
  if (!cleaned.length || cleaned.every((page) => !readingHasBody(page.content))) {
    throw new Error('Add text or an image to the content.');
  }
  const content = cleaned.map((page) => page.content).join('');
  const heading = headingNumberingOf(numbering);
  const pagesNumbering = pageNumberingOf(pageNumbering);
  const payload = {
    content,
    headingNumbering: heading === 'none' ? undefined : heading,
    pageNumbering: pagesNumbering === '1' ? undefined : pagesNumbering,
  };
  if (cleaned.length === 1) return { ...payload, pages: undefined };
  return { ...payload, pages: cleaned };
}
