// Shared Note and Lesson helpers. Existing entries keep `content`.
// A Lesson may also store `pages`, `headingNumbering`, and `pageNumbering`. Item is unchanged.

export const HIGHLIGHT_COLOURS = ['yellow', 'green', 'pink', 'blue'];
export const HEADING_NUMBERING = ['none', '1', '1.1', 'A'];
export const PAGE_NUMBERING = HEADING_NUMBERING;
export const NUMBERING_LABELS = { none: 'None', 1: '1, 2, 3', '1.1': '1.1, 1.2', A: 'A, B, C' };

const HEADING_RE = /<h([2-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi;

export function stripTags(html = '') {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function headingNumberingOf(value) {
  const numbering = String(value || 'none');
  if (numbering.toUpperCase() === 'A') return 'A';
  return HEADING_NUMBERING.includes(numbering) ? numbering : 'none';
}

export function pageNumberingOf(value) {
  if (value == null || value === '') return '1';
  return headingNumberingOf(value);
}

export function lessonPages(entry = {}) {
  if (Array.isArray(entry.pages) && entry.pages.length) {
    return entry.pages.map((page, index) => ({
      title: String(page?.title || '').trim() || `Page ${index + 1}`,
      content: String(page?.content || ''),
    }));
  }
  return [{ title: String(entry.title || '').trim() || 'Page 1', content: String(entry.content || '') }];
}

export function combinedLessonHtml(pages = []) {
  return pages.map((page) => String(page?.content || '')).join('');
}

export function readingPlainText(entry = {}) {
  if (entry.type === 'lesson' || Array.isArray(entry.pages)) {
    return stripTags(combinedLessonHtml(lessonPages(entry)));
  }
  return stripTags(entry.content || '');
}

export function headingsIn(html = '') {
  const headings = [];
  const source = String(html || '');
  HEADING_RE.lastIndex = 0;
  let match;
  while ((match = HEADING_RE.exec(source))) {
    headings.push({
      level: Number(match[1]),
      text: stripTags(match[2]),
    });
  }
  return headings.filter((heading) => heading.text);
}

function toAlpha(n) {
  let value = n;
  let label = '';
  while (value > 0) {
    value -= 1;
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26);
  }
  return label || 'A';
}

export function headingPrefixes(pages = [], numbering = 'none') {
  const style = headingNumberingOf(numbering);
  const counts = [0, 0, 0];
  return pages.map((page) =>
    headingsIn(page.content).map((heading) => {
      const index = heading.level - 2;
      counts[index] += 1;
      for (let i = index + 1; i < counts.length; i += 1) counts[i] = 0;
      if (style === 'none') return '';
      if (style === '1') return index === 0 ? `${counts[0]}` : '';
      if (style === 'A') return index === 0 ? toAlpha(counts[0]) : '';
      const parts = [];
      for (let i = 0; i <= index; i += 1) parts.push(String(counts[i] || 1));
      return parts.join('.');
    }),
  );
}

export function pageTitlePrefix(pageIndex, numbering = '1') {
  const style = pageNumberingOf(numbering);
  const n = pageIndex + 1;
  if (style === 'none') return '';
  if (style === 'A') return toAlpha(n);
  return String(n);
}

export function lessonToc(entry = {}) {
  const pages = lessonPages(entry);
  const prefixes = headingPrefixes(pages, entry.headingNumbering);
  const pageNumbering = pageNumberingOf(entry.pageNumbering);
  return pages.map((page, pageIndex) => ({
    pageIndex,
    title: page.title,
    prefix: pageTitlePrefix(pageIndex, pageNumbering),
    headings: headingsIn(page.content).map((heading, headingIndex) => ({
      ...heading,
      headingIndex,
      prefix: prefixes[pageIndex][headingIndex] || '',
      id: `lesson-h-${pageIndex}-${headingIndex}`,
    })),
  }));
}

export function cleanReadingEntry(entry, cleanHtml) {
  if (!entry || !['lesson', 'note'].includes(entry.type)) return entry;
  const next = { ...entry, content: cleanHtml(entry.content || '') };
  if (entry.type === 'lesson' && Array.isArray(entry.pages) && entry.pages.length) {
    next.pages = entry.pages.map((page, index) => ({
      title: String(page?.title || '').trim() || `Page ${index + 1}`,
      content: cleanHtml(page?.content || ''),
    }));
    next.content = combinedLessonHtml(next.pages);
    const numbering = headingNumberingOf(entry.headingNumbering);
    if (numbering === 'none') delete next.headingNumbering;
    else next.headingNumbering = numbering;
    const pageNumbering = pageNumberingOf(entry.pageNumbering);
    if (pageNumbering === '1') delete next.pageNumbering;
    else next.pageNumbering = pageNumbering;
  } else if (entry.type === 'lesson') {
    delete next.pages;
    const numbering = headingNumberingOf(entry.headingNumbering);
    if (numbering === 'none') delete next.headingNumbering;
    else next.headingNumbering = numbering;
    const pageNumbering = pageNumberingOf(entry.pageNumbering);
    if (pageNumbering === '1') delete next.pageNumbering;
    else next.pageNumbering = pageNumbering;
  }
  return next;
}

export function readingHasBody(html = '') {
  return Boolean(stripTags(html) || /<img\b/i.test(html));
}
