import { cleanHtml, esc } from '../utils/index.js';
import { openDialog, closeDialog, showToast } from '../components/ui.js';
import {
  applyComment,
  applyHighlight,
  clearHighlight,
  findMatches,
  selectMatch,
} from '../components/reading-editor.js';
import {
  headingNumberingOf,
  headingPrefixes,
  headingsIn,
  lessonPages,
  lessonToc,
  pageNumberingOf,
  pageTitlePrefix,
} from '../reading.js';
import {
  bindReadingChrome,
  copyText,
  decorateReadingSurface,
  highlightDropdownMarkup,
  pagePlainText,
  refreshReadingSurface,
  stripReadingChrome,
} from '../reading-chrome.js';

export function studyToolbarMarkup(dirty = false) {
  return `<div class="reading-options-stack">
  <div class="editor-toolbar study-toolbar reading-options-bar" role="toolbar" aria-label="Reading mode options bar">
    ${highlightDropdownMarkup()}
    <button type="button" data-add-comment>Comment</button>
    <button type="button" data-find-toggle>Find</button>
    <button type="button" class="icon-button reading-copy-page" data-copy-page title="Copy page" aria-label="Copy page">⧉</button>
    <button type="button" class="icon-button reading-save-icon" data-reading-save title="Save changes" aria-label="Save changes" ${dirty ? '' : 'disabled'}>✓</button>
    <button type="button" class="icon-button reading-discard-icon" data-reading-discard title="Discard" aria-label="Discard" ${dirty ? '' : 'disabled'}>↺</button>
  </div>
  <div class="reading-find-bar" data-find-bar hidden>
    <input data-find-query placeholder="Find" aria-label="Find">
    <button type="button" data-find-next>Next</button>
  </div>
  </div>`;
}

function pageIndexOf(state, entry) {
  if (state.reading?.entryId !== entry.id) return 0;
  const pages = lessonPages(entry);
  return Math.max(0, Math.min(state.reading.pageIndex || 0, pages.length - 1));
}

function draftPages(state, entry) {
  if (state.readingDraft?.entryId !== entry.id) return null;
  return state.readingDraft.pages;
}

function pageContent(entry, state, index) {
  const pages = entry.type === 'lesson' ? lessonPages(entry) : [{ title: entry.title, content: entry.content || '' }];
  const draft = draftPages(state, entry);
  if (draft && draft[index] != null) return draft[index];
  return pages[index]?.content || '';
}

export function readingArticleMarkup(entry, state) {
  const lesson = entry.type === 'lesson';
  const pages = lesson ? lessonPages(entry) : [{ title: entry.title, content: entry.content || '' }];
  const index = lesson ? pageIndexOf(state, entry) : 0;
  const page = pages[index];
  const numbering = lesson ? headingNumberingOf(entry.headingNumbering) : 'none';
  const pageNumbering = lesson ? pageNumberingOf(entry.pageNumbering) : 'none';
  const pagePrefix = lesson ? pageTitlePrefix(index, pageNumbering) : '';
  const multi = lesson && pages.length > 1;
  const dirty = state.readingDraft?.entryId === entry.id && state.readingDraft.dirty;
  return `<article class="note-reading ${lesson ? 'is-lesson' : 'is-quick-note'}" data-reading="${esc(entry.type)}">
    ${studyToolbarMarkup(dirty)}
    <div class="reading-scroll">
      ${multi ? `<p class="lesson-page-label">${pagePrefix ? `${esc(pagePrefix)} ` : ''}${esc(page.title)} · Page ${index + 1} of ${pages.length}</p>` : ''}
      ${lesson ? `<button type="button" class="button button-secondary button-small lesson-contents-button" data-lesson-contents>Contents</button>` : ''}
      <div class="rich-content" data-reading-body data-numbering="${esc(numbering)}">${cleanHtml(pageContent(entry, state, index))}</div>
    </div>
    ${multi ? `<div class="reading-control-bar lesson-article-bar" data-reading-bar aria-label="Control bar">
      <div class="lesson-page-nav"><button type="button" class="button button-secondary" data-lesson-prev ${index <= 0 ? 'disabled' : ''}>← Previous</button><span>${index + 1} / ${pages.length}</span><button type="button" class="button button-secondary" data-lesson-next ${index >= pages.length - 1 ? 'disabled' : ''}>Next →</button></div>
    </div>` : ''}
  </article>`;
}

export function lessonTocMarkup(entry, { heading = true } = {}) {
  const toc = lessonToc(entry);
  if (!toc.length) return '';
  return `<nav class="lesson-toc" aria-label="Lesson contents">${heading ? '<h3>Contents</h3>' : ''}<ul>${toc.map((page) => `<li><button type="button" data-toc-page="${page.pageIndex}">${page.prefix ? `<span class="heading-number">${esc(page.prefix)}</span> ` : ''}${esc(page.title)}</button>${page.headings.length ? `<ul>${page.headings.map((item) => `<li class="toc-level-${item.level}"><button type="button" data-toc-page="${page.pageIndex}" data-toc-heading="${esc(item.id)}">${item.prefix ? `<span class="heading-number">${esc(item.prefix)}</span> ` : ''}${esc(item.text)}</button></li>`).join('')}</ul>` : ''}</li>`).join('')}</ul></nav>`;
}

export function noteTocMarkup(entry) {
  const headings = headingsIn(entry.content || '');
  if (!headings.length) return '';
  return `<nav class="lesson-toc note-toc" aria-label="Note contents"><h3>Contents</h3><ul>${headings.map((heading, index) => `<li class="toc-level-${heading.level}"><button type="button" data-toc-heading="note-h-${index}">${esc(heading.text)}</button></li>`).join('')}</ul></nav>`;
}

export function readingSideMarkup(entry, state) {
  const lesson = entry.type === 'lesson';
  const pages = lesson ? lessonPages(entry) : [];
  const index = lesson ? pageIndexOf(state, entry) : 0;
  const multi = lesson && pages.length > 1;
  return `<div class="reading-side">
    <div class="reading-side-scroll">
      <h2>${lesson ? 'Lesson' : 'Note'}</h2>
      <p>${lesson ? 'Study this lesson and mark it complete when ready.' : 'Use this note as a quick reference.'}</p>
      ${entry.completed ? '<span class="challenge-completed-badge">✓ Completed</span>' : '<button class="button button-primary" data-mark-read>Mark as studied</button>'}
      ${lesson ? lessonTocMarkup(entry) : noteTocMarkup(entry)}
    </div>
    ${multi ? `<div class="reading-control-bar" data-reading-bar aria-label="Control bar">
      <div class="lesson-page-nav"><button type="button" class="button button-secondary" data-lesson-prev ${index <= 0 ? 'disabled' : ''}>← Previous</button><span>${index + 1} / ${pages.length}</span><button type="button" class="button button-secondary" data-lesson-next ${index >= pages.length - 1 ? 'disabled' : ''}>Next →</button></div>
    </div>` : ''}
  </div>`;
}

export function decorateLessonHeadings(root, entry, pageIndex) {
  const body = root.querySelector('[data-reading-body]');
  if (!body || entry.type !== 'lesson') return;
  const pages = lessonPages(entry);
  const prefixes = headingPrefixes(pages, entry.headingNumbering);
  const headings = [...body.querySelectorAll('h2, h3, h4')];
  headings.forEach((heading, index) => {
    heading.id = `lesson-h-${pageIndex}-${index}`;
    heading.querySelector('.heading-number')?.remove();
    const prefix = prefixes[pageIndex]?.[index];
    if (prefix) heading.insertAdjacentHTML('afterbegin', `<span class="heading-number">${esc(prefix)}</span> `);
  });
}

function decorateNoteHeadings(root) {
  const body = root.querySelector('[data-reading-body]');
  if (!body) return;
  [...body.querySelectorAll('h2, h3, h4')].forEach((heading, index) => {
    heading.id = `note-h-${index}`;
  });
}

function readingHtml(root) {
  const body = root.querySelector('[data-reading-body]');
  if (!body) return '';
  const clone = body.cloneNode(true);
  stripReadingChrome(clone);
  return cleanHtml(clone.innerHTML);
}

function askToSave() {
  return new Promise((resolve) => {
    const dialog = openDialog({
      title: 'Save reading changes?',
      body: `<p class="dialog-copy">This note or lesson has highlight or comment changes that are not saved.</p><div class="dialog-actions"><button type="button" class="button button-quiet" data-keep>Keep reading</button><button type="button" class="button button-secondary" data-discard>Discard</button><button type="button" class="button button-primary" data-save>Save changes</button></div>`,
    });
    const finish = (value) => {
      closeDialog();
      resolve(value);
    };
    dialog.querySelector('[data-keep]').addEventListener('click', () => finish('keep'));
    dialog.querySelector('[data-discard]').addEventListener('click', () => finish('discard'));
    dialog.querySelector('[data-save]').addEventListener('click', () => finish('save'));
  });
}

export function bindReadingView(root, entry, state, { save, rerender }) {
  const body = root.querySelector('[data-reading-body]');
  if (!body) return async () => true;
  root.querySelectorAll('.study-toolbar button, .reading-find-bar button').forEach((btn) =>
    btn.addEventListener('mousedown', (event) => event.preventDefault()),
  );
  const pages = entry.type === 'lesson' ? lessonPages(entry) : null;
  const pageIndex = entry.type === 'lesson' ? pageIndexOf(state, entry) : 0;
  if (entry.type === 'lesson') decorateLessonHeadings(root, entry, pageIndex);
  else decorateNoteHeadings(root);
  decorateReadingSurface(body);
  const releaseChrome = bindReadingChrome(body, { scrollRoot: root.querySelector('.reading-scroll') || root.querySelector('.general-workspace') || body });

  const rememberDraft = () => {
    const html = readingHtml(root);
    const current = entry.type === 'lesson' ? lessonPages(entry) : [{ content: entry.content || '' }];
    const pagesDraft = { ...(state.readingDraft?.entryId === entry.id ? state.readingDraft.pages : {}) };
    pagesDraft[pageIndex] = html;
    const dirty = Object.entries(pagesDraft).some(([index, content]) => cleanHtml(current[Number(index)]?.content || '') !== content);
    state.readingDraft = dirty ? { entryId: entry.id, dirty: true, pages: pagesDraft } : null;
    root.querySelector('[data-reading-save]')?.toggleAttribute('disabled', !dirty);
    root.querySelector('[data-reading-discard]')?.toggleAttribute('disabled', !dirty);
  };

  const persist = async () => {
    rememberDraft();
    if (!state.readingDraft?.dirty) return;
    if (entry.type === 'note') {
      await save({ ...entry, content: state.readingDraft.pages[0] || readingHtml(root) });
    } else {
      const nextPages = lessonPages(entry).map((page, index) => ({
        ...page,
        content: state.readingDraft.pages[index] != null ? state.readingDraft.pages[index] : page.content,
      }));
      const next = { ...entry, content: nextPages.map((page) => page.content).join('') };
      if (nextPages.length > 1) next.pages = nextPages;
      else delete next.pages;
      await save(next);
    }
    state.readingDraft = null;
  };

  const markDirty = () => rememberDraft();

  let savedHighlightRange = null;
  root.querySelector('[data-highlight-select]')?.addEventListener('mousedown', () => {
    const selection = window.getSelection();
    savedHighlightRange = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
  });
  root.querySelector('[data-highlight-select]')?.addEventListener('change', (event) => {
    const value = event.target.value;
    event.target.value = '';
    if (!value) return;
    if (savedHighlightRange) {
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(savedHighlightRange);
    }
    if (value === 'clear') {
      if (clearHighlight(body)) markDirty();
    } else if (applyHighlight(body, value)) markDirty();
    refreshReadingSurface(body);
  });
  root.querySelector('[data-add-comment]')?.addEventListener('click', () => {
    const comment = window.prompt('Short comment for this word or passage', '');
    if (comment == null) return;
    if (applyComment(body, comment)) markDirty();
    refreshReadingSurface(body);
  });
  root.querySelector('[data-copy-page]')?.addEventListener('click', () => {
    copyText(pagePlainText(body), 'Page copied.');
  });

  root.querySelector('[data-reading-save]')?.addEventListener('click', async () => {
    await persist();
    showToast('Reading changes saved.');
    rerender();
  });
  root.querySelector('[data-reading-discard]')?.addEventListener('click', () => {
    state.readingDraft = null;
    rerender();
  });

  const goTo = (index, headingId) => {
    rememberDraft();
    state.reading = { entryId: entry.id, pageIndex: index, headingId: headingId || '' };
    rerender();
  };

  root.querySelectorAll('[data-lesson-prev]').forEach((btn) => btn.addEventListener('click', () => goTo(pageIndex - 1)));
  root.querySelectorAll('[data-lesson-next]').forEach((btn) => btn.addEventListener('click', () => goTo(pageIndex + 1)));

  const bindToc = (scope) => {
    scope.querySelectorAll('[data-toc-page]').forEach((btn) =>
      btn.addEventListener('click', () => {
        closeDialog();
        goTo(Number(btn.dataset.tocPage), btn.dataset.tocHeading || '');
      }),
    );
    scope.querySelectorAll('[data-toc-heading]:not([data-toc-page])').forEach((btn) =>
      btn.addEventListener('click', () => {
        root.querySelector(`#${CSS.escape(btn.dataset.tocHeading)}`)?.scrollIntoView({ block: 'start' });
      }),
    );
  };
  bindToc(root);
  root.querySelector('[data-lesson-contents]')?.addEventListener('click', () => {
    const dialog = openDialog({
      title: 'Contents',
      body: lessonTocMarkup(entry, { heading: false }),
    });
    bindToc(dialog);
  });

  const findBar = root.querySelector('[data-find-bar]');
  let findIndex = 0;
  root.querySelector('[data-find-toggle]')?.addEventListener('click', () => {
    if (!findBar) return;
    findBar.hidden = !findBar.hidden;
    if (!findBar.hidden) findBar.querySelector('[data-find-query]')?.focus();
  });
  root.querySelector('[data-find-next]')?.addEventListener('click', () => {
    const matches = findMatches(body, findBar?.querySelector('[data-find-query]')?.value || '');
    if (!matches.length) {
      showToast('No matches.', 'info');
      return;
    }
    findIndex %= matches.length;
    selectMatch(matches[findIndex]);
    findIndex += 1;
  });

  const headingId = state.reading?.entryId === entry.id ? state.reading.headingId : '';
  if (headingId) {
    root.querySelector(`#${CSS.escape(headingId)}`)?.scrollIntoView({ block: 'start' });
    if (state.reading) state.reading.headingId = '';
  }

  return async () => {
    rememberDraft();
    if (!state.readingDraft?.dirty) {
      releaseChrome();
      return true;
    }
    const choice = await askToSave();
    if (choice === 'keep') return false;
    if (choice === 'save') await persist();
    else state.readingDraft = null;
    releaseChrome();
    return true;
  };
}
