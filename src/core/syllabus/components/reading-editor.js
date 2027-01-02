import { cleanHtml, esc } from '../utils/index.js';
import { showToast } from './ui.js';
import {
  HEADING_NUMBERING,
  HIGHLIGHT_COLOURS,
  headingNumberingOf,
  lessonPages,
  readingHasBody,
} from '../reading.js';

const COLOUR_LABELS = { yellow: 'Yellow', green: 'Green', pink: 'Pink', blue: 'Blue' };

export function readingToolbarMarkup(type) {
  const lesson = type === 'lesson';
  return `<div class="editor-toolbar" role="toolbar" aria-label="Text formatting">
    <button type="button" data-command="bold"><b>B</b></button>
    <button type="button" data-command="italic"><i>I</i></button>
    ${lesson
      ? `<label class="toolbar-select"><span class="visually-hidden">Heading level</span><select data-heading-level aria-label="Heading level"><option value="h2">Heading 1</option><option value="h3">Heading 2</option><option value="h4">Heading 3</option></select></label><button type="button" data-apply-heading>Heading</button>`
      : '<button type="button" data-command="formatBlock" data-value="h2">Heading</button>'}
    <button type="button" data-command="insertUnorderedList">• List</button>
    <button type="button" data-command="insertOrderedList">1. List</button>
    <button type="button" data-insert-link>↗ Link</button>
    <button type="button" data-insert-image>▧ Image</button>
    <span class="toolbar-group" role="group" aria-label="Highlight">${HIGHLIGHT_COLOURS.map((colour) => `<button type="button" class="highlight-swatch highlight-${colour}" data-highlight="${colour}" title="Highlight ${COLOUR_LABELS[colour]}" aria-label="Highlight ${COLOUR_LABELS[colour]}"></button>`).join('')}<button type="button" data-clear-highlight title="Remove highlight">Clear</button></span>
    <button type="button" data-add-comment>Comment</button>
    <button type="button" data-code-block>Code</button>
    <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" data-editor-image hidden>
  </div>`;
}

export function readingFormMarkup(type, entry = {}) {
  const lesson = type === 'lesson';
  const pages = lesson ? lessonPages(entry) : [{ title: '', content: entry.content || '<p></p>' }];
  const numbering = headingNumberingOf(entry.headingNumbering);
  const page = pages[0];
  return `${lesson ? `<label class="field"><span>Heading numbering</span><select name="headingNumbering">${HEADING_NUMBERING.map((value) => `<option value="${value}" ${numbering === value ? 'selected' : ''}>${{ none: 'None', 1: '1, 2, 3', '1.1': '1.1, 1.2', A: 'A, B, C' }[value]}</option>`).join('')}</select></label>
    <div class="lesson-page-editor" data-lesson-pages>
      <div class="lesson-page-tabs" data-page-tabs>${pages.map((item, index) => `<button type="button" class="lesson-page-tab${index === 0 ? ' is-active' : ''}" data-page-tab="${index}">${esc(item.title || `Page ${index + 1}`)}</button>`).join('')}</div>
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

export function bindReadingEditor(root, entry = {}) {
  const editorOf = () => currentEditor(root);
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
  root.querySelectorAll('[data-highlight]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const editor = editorOf();
      if (editor) applyHighlight(editor, btn.dataset.highlight);
      editor?.focus();
    }),
  );
  root.querySelector('[data-clear-highlight]')?.addEventListener('click', () => {
    const editor = editorOf();
    if (editor) clearHighlight(editor);
    editor?.focus();
  });
  root.querySelector('[data-add-comment]')?.addEventListener('click', () => {
    const editor = editorOf();
    if (!editor) return;
    const existing = closestMark(window.getSelection()?.anchorNode, editor)?.getAttribute('data-comment') || '';
    const comment = window.prompt('Short comment for this word or passage', existing);
    if (comment == null) return;
    applyComment(editor, comment);
    editor.focus();
  });
  root.querySelector('[data-code-block]')?.addEventListener('click', () => {
    const editor = editorOf();
    if (editor) applyCodeBlock(editor);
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
  if (!lesson) return { readPages: () => null, numbering: () => 'none' };

  const state = {
    index: 0,
    pages: lessonPages(entry).map((page) => ({
      title: page.title,
      content: page.content || '<p></p>',
    })),
  };

  const refreshTabs = () => {
    const tabs = lesson.querySelector('[data-page-tabs]');
    tabs.innerHTML = state.pages
      .map((page, index) => `<button type="button" class="lesson-page-tab${index === state.index ? ' is-active' : ''}" data-page-tab="${index}">${esc(page.title || `Page ${index + 1}`)}</button>`)
      .join('');
    lesson.querySelector('[data-remove-page]').disabled = state.pages.length < 2;
  };

  const saveCurrent = () => {
    const title = lesson.querySelector('[data-page-title]')?.value.trim() || `Page ${state.index + 1}`;
    state.pages[state.index] = { title, content: editorOf()?.innerHTML || '<p></p>' };
  };

  const showPage = (index) => {
    saveCurrent();
    state.index = Math.max(0, Math.min(index, state.pages.length - 1));
    const page = state.pages[state.index];
    lesson.querySelector('[data-page-title]').value = page.title;
    editorOf().innerHTML = cleanHtml(page.content || '<p></p>');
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
  };
}

export function lessonPayloadFromPages(pages, numbering) {
  const cleaned = pages.map((page, index) => ({
    title: String(page.title || '').trim() || `Page ${index + 1}`,
    content: cleanHtml(page.content || ''),
  }));
  if (!cleaned.length || cleaned.every((page) => !readingHasBody(page.content))) {
    throw new Error('Add text or an image to the content.');
  }
  const content = cleaned.map((page) => page.content).join('');
  if (cleaned.length === 1) {
    return {
      content,
      pages: undefined,
      headingNumbering: headingNumberingOf(numbering) === 'none' ? undefined : headingNumberingOf(numbering),
    };
  }
  return {
    content,
    pages: cleaned,
    headingNumbering: headingNumberingOf(numbering) === 'none' ? undefined : headingNumberingOf(numbering),
  };
}
