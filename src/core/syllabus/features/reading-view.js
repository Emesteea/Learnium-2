import { cleanHtml, esc } from '../utils/index.js';
import { openDialog, closeDialog } from '../components/ui.js';
import {
  applyCodeBlock,
  applyComment,
  applyHighlight,
  clearHighlight,
} from '../components/reading-editor.js';
import {
  HIGHLIGHT_COLOURS,
  headingNumberingOf,
  headingPrefixes,
  lessonPages,
  lessonToc,
} from '../reading.js';

const COLOUR_LABELS = { yellow: 'Yellow', green: 'Green', pink: 'Pink', blue: 'Blue' };

export function studyToolbarMarkup() {
  return `<div class="editor-toolbar study-toolbar" role="toolbar" aria-label="Highlight, comment, and code">
    <span class="toolbar-group" role="group" aria-label="Highlight">${HIGHLIGHT_COLOURS.map((colour) => `<button type="button" class="highlight-swatch highlight-${colour}" data-highlight="${colour}" title="Highlight ${COLOUR_LABELS[colour]}" aria-label="Highlight ${COLOUR_LABELS[colour]}"></button>`).join('')}<button type="button" data-clear-highlight>Clear</button></span>
    <button type="button" data-add-comment>Comment</button>
    <button type="button" data-code-block>Code</button>
  </div>`;
}

function pageIndexOf(state, entry) {
  if (state.reading?.entryId !== entry.id) return 0;
  const pages = lessonPages(entry);
  return Math.max(0, Math.min(state.reading.pageIndex || 0, pages.length - 1));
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
    <div class="rich-content" data-reading-body data-numbering="${esc(numbering)}">${cleanHtml(page.content || '')}</div>
    ${multi ? `<div class="lesson-page-nav"><button type="button" class="button button-secondary" data-lesson-prev ${index <= 0 ? 'disabled' : ''}>← Previous</button><span>${index + 1} / ${pages.length}</span><button type="button" class="button button-secondary" data-lesson-next ${index >= pages.length - 1 ? 'disabled' : ''}>Next →</button></div>` : ''}
  </article>`;
}

export function lessonTocMarkup(entry, { heading = true } = {}) {
  const toc = lessonToc(entry);
  if (!toc.length) return '';
  return `<nav class="lesson-toc" aria-label="Lesson contents">${heading ? '<h3>Contents</h3>' : ''}<ul>${toc.map((page) => `<li><button type="button" data-toc-page="${page.pageIndex}">${esc(page.title)}</button>${page.headings.length ? `<ul>${page.headings.map((heading) => `<li class="toc-level-${heading.level}"><button type="button" data-toc-page="${page.pageIndex}" data-toc-heading="${esc(heading.id)}">${heading.prefix ? `<span class="heading-number">${esc(heading.prefix)}</span> ` : ''}${esc(heading.text)}</button></li>`).join('')}</ul>` : ''}</li>`).join('')}</ul></nav>`;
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

function readingHtml(root) {
  const body = root.querySelector('[data-reading-body]');
  if (!body) return '';
  const clone = body.cloneNode(true);
  clone.querySelectorAll('.heading-number').forEach((node) => node.remove());
  clone.querySelectorAll('h2, h3, h4').forEach((heading) => heading.removeAttribute('id'));
  return cleanHtml(clone.innerHTML);
}

export function bindReadingView(root, entry, state, { save, rerender }) {
  const body = root.querySelector('[data-reading-body]');
  if (!body) return;
  const pages = entry.type === 'lesson' ? lessonPages(entry) : null;
  const pageIndex = entry.type === 'lesson' ? pageIndexOf(state, entry) : 0;
  decorateLessonHeadings(root, entry, pageIndex);

  const persist = async () => {
    const html = readingHtml(root);
    if (entry.type === 'note') {
      await save({ ...entry, content: html });
      return;
    }
    const nextPages = lessonPages(entry).map((page, index) => (index === pageIndex ? { ...page, content: html } : page));
    const content = nextPages.map((page) => page.content).join('');
    const next = { ...entry, content };
    if (nextPages.length > 1) next.pages = nextPages;
    else delete next.pages;
    await save(next);
  };

  root.querySelectorAll('[data-highlight]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (applyHighlight(body, btn.dataset.highlight)) await persist();
    }),
  );
  root.querySelector('[data-clear-highlight]')?.addEventListener('click', async () => {
    if (clearHighlight(body)) await persist();
  });
  root.querySelector('[data-add-comment]')?.addEventListener('click', async () => {
    const comment = window.prompt('Short comment for this word or passage', '');
    if (comment == null) return;
    if (applyComment(body, comment)) await persist();
  });
  root.querySelector('[data-code-block]')?.addEventListener('click', async () => {
    applyCodeBlock(body);
    await persist();
  });

  const goTo = (index, headingId) => {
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
  };
  bindToc(root);
  root.querySelector('[data-lesson-contents]')?.addEventListener('click', () => {
    const dialog = openDialog({
      title: 'Contents',
      body: lessonTocMarkup(entry, { heading: false }),
    });
    bindToc(dialog);
  });

  const headingId = state.reading?.entryId === entry.id ? state.reading.headingId : '';
  if (headingId) {
    root.querySelector(`#${CSS.escape(headingId)}`)?.scrollIntoView({ block: 'start' });
    if (state.reading) state.reading.headingId = '';
  }
}
