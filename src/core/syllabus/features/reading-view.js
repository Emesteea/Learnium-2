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
  HIGHLIGHT_COLOURS,
  headingNumberingOf,
  headingPrefixes,
  headingsIn,
  lessonPages,
  lessonToc,
} from '../reading.js';

const COLOUR_LABELS = { yellow: 'Yellow', green: 'Green', pink: 'Pink', blue: 'Blue' };

export function studyToolbarMarkup() {
  return `<div class="editor-toolbar study-toolbar" role="toolbar" aria-label="Highlight and comment">
    <span class="toolbar-group" role="group" aria-label="Highlight">${HIGHLIGHT_COLOURS.map((colour) => `<button type="button" class="highlight-swatch highlight-${colour}" data-highlight="${colour}" title="Highlight ${COLOUR_LABELS[colour]}" aria-label="Highlight ${COLOUR_LABELS[colour]}"></button>`).join('')}<button type="button" data-clear-highlight>Clear</button></span>
    <button type="button" data-add-comment>Comment</button>
    <button type="button" data-find-toggle>Find</button>
  </div>
  <div class="reading-find-bar" data-find-bar hidden>
    <input data-find-query placeholder="Find" aria-label="Find">
    <button type="button" data-find-next>Next</button>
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
  const multi = lesson && pages.length > 1;
  return `<article class="note-reading ${lesson ? 'is-lesson' : 'is-quick-note'}" data-reading="${esc(entry.type)}">
    ${studyToolbarMarkup()}
    ${multi ? `<p class="lesson-page-label">${esc(page.title)} · Page ${index + 1} of ${pages.length}</p>` : ''}
    ${lesson ? `<button type="button" class="button button-secondary button-small lesson-contents-button" data-lesson-contents>Contents</button>` : ''}
    <div class="rich-content" data-reading-body data-numbering="${esc(numbering)}">${cleanHtml(pageContent(entry, state, index))}</div>
  </article>`;
}

export function lessonTocMarkup(entry, { heading = true } = {}) {
  const toc = lessonToc(entry);
  if (!toc.length) return '';
  return `<nav class="lesson-toc" aria-label="Lesson contents">${heading ? '<h3>Contents</h3>' : ''}<ul>${toc.map((page) => `<li><button type="button" data-toc-page="${page.pageIndex}">${esc(page.title)}</button>${page.headings.length ? `<ul>${page.headings.map((item) => `<li class="toc-level-${item.level}"><button type="button" data-toc-page="${page.pageIndex}" data-toc-heading="${esc(item.id)}">${item.prefix ? `<span class="heading-number">${esc(item.prefix)}</span> ` : ''}${esc(item.text)}</button></li>`).join('')}</ul>` : ''}</li>`).join('')}</ul></nav>`;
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
  const dirty = state.readingDraft?.entryId === entry.id && state.readingDraft.dirty;
  return `<div class="reading-side">
    <div class="reading-side-scroll">
      <h2>${lesson ? 'Lesson' : 'Note'}</h2>
      <p>${lesson ? 'Study this lesson and mark it complete when ready.' : 'Use this note as a quick reference.'}</p>
      ${entry.completed ? '<span class="challenge-completed-badge">✓ Completed</span>' : '<button class="button button-primary" data-mark-read>Mark as studied</button>'}
      ${lesson ? lessonTocMarkup(entry) : noteTocMarkup(entry)}
    </div>
    <div class="reading-control-bar" data-reading-bar>
      ${multi ? `<div class="lesson-page-nav"><button type="button" class="button button-secondary" data-lesson-prev ${index <= 0 ? 'disabled' : ''}>← Previous</button><span>${index + 1} / ${pages.length}</span><button type="button" class="button button-secondary" data-lesson-next ${index >= pages.length - 1 ? 'disabled' : ''}>Next →</button></div>` : ''}
      <div class="reading-save-actions">
        <button type="button" class="button button-primary button-small" data-reading-save ${dirty ? '' : 'disabled'}>Save changes</button>
        <button type="button" class="button button-quiet button-small" data-reading-discard ${dirty ? '' : 'disabled'}>Discard</button>
      </div>
    </div>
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
  clone.querySelectorAll('.heading-number').forEach((node) => node.remove());
  clone.querySelectorAll('h2, h3, h4').forEach((heading) => heading.removeAttribute('id'));
  clone.querySelectorAll('mark.reading-find').forEach((mark) => mark.replaceWith(...mark.childNodes));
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

  root.querySelectorAll('[data-highlight]').forEach((btn) =>
    btn.addEventListener('click', () => {
      if (applyHighlight(body, btn.dataset.highlight)) markDirty();
    }),
  );
  root.querySelector('[data-clear-highlight]')?.addEventListener('click', () => {
    if (clearHighlight(body)) markDirty();
  });
  root.querySelector('[data-add-comment]')?.addEventListener('click', () => {
    const comment = window.prompt('Short comment for this word or passage', '');
    if (comment == null) return;
    if (applyComment(body, comment)) markDirty();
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

  root.querySelector('[data-lesson-prev]')?.addEventListener('click', () => goTo(pageIndex - 1));
  root.querySelector('[data-lesson-next]')?.addEventListener('click', () => goTo(pageIndex + 1));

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
    if (!state.readingDraft?.dirty) return true;
    const choice = await askToSave();
    if (choice === 'keep') return false;
    if (choice === 'save') await persist();
    else state.readingDraft = null;
    return true;
  };
}
