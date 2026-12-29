// Announcement formats and the limited bold, italic, and underline formatting.
import { escapeHtml as esc } from '../utils.js';

export const FORMATS = [
  { id: 'note', label: 'Short note', description: 'A brief message without a title, for reminders, todos, or greetings.' },
  { id: 'message', label: 'Title and message', description: 'A simple announcement with a title and a message.' },
  { id: 'media', label: 'Media and content', description: 'Images, videos, files, polls, links, and other content. The title is optional.' },
];
export const NOTE_LIMIT = 500;

export function formatOf(a) {
  if (FORMATS.some((f) => f.id === a?.format)) return a.format;
  return a?.blocks?.length ? 'media' : 'message';
}

export const formatLabel = (a) => FORMATS.find((f) => f.id === formatOf(a)).label;
export const isDismissible = (a) => a?.dismissible !== false;
export const homeOnly = (a) => a?.bannerPlacement === 'home';

export function noteText(runs) {
  return (runs || []).map((r) => r.text).join('');
}

export function formattedHtml(formatting, text = '') {
  const runs = Array.isArray(formatting) && formatting.length ? formatting : [{ text: text || '' }];
  return runs.map((run) => {
    let html = esc(run.text || '');
    if (run.underline) html = `<u>${html}</u>`;
    if (run.italic) html = `<em>${html}</em>`;
    if (run.bold) html = `<strong>${html}</strong>`;
    return html;
  }).join('');
}

export function noteHtml(a) {
  return formattedHtml(a?.formatting, a?.body || '');
}

export function styledText(text, formatting) {
  return `<span class="announcement-formatted">${formattedHtml(formatting, text || '')}</span>`;
}

// A label for places that need a name, such as administration lists.
export function announcementLabel(a) {
  if (a?.title) return a.title;
  const block = (a?.blocks || []).find((b) => b.caption || b.text || b.question || b.label || b.prompt || b.media?.name);
  const text = String(a?.body || block?.caption || block?.text || block?.question || block?.label || block?.prompt || block?.media?.name || '')
    .replace(/\s+/g, ' ').trim();
  if (!text) return formatOf(a) === 'note' ? 'Short note' : 'Untitled announcement';
  return text.length > 80 ? `${text.slice(0, 77).trimEnd()}…` : text;
}

// Read styled text runs from a contenteditable element.
export function readNote(root) {
  const runs = [];
  const push = (text, style) => {
    if (!text) return;
    if (text.includes('\n') && (style.bold || style.italic || style.underline)) {
      text.split(/(\n+)/).forEach((part) => push(part, part.startsWith('\n') ? { bold: false, italic: false, underline: false } : style));
      return;
    }
    const last = runs.at(-1);
    if (last && last.bold === style.bold && last.italic === style.italic && last.underline === style.underline) last.text += text;
    else runs.push({ text, ...style });
  };
  const newline = () => {
    const last = runs.at(-1);
    if (last && !last.text.endsWith('\n')) push('\n', { bold: false, italic: false, underline: false });
  };
  const walk = (node, style) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) { push(child.nodeValue.replace(/\u00a0/g, ' '), style); continue; }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName;
      if (tag === 'BR') {
        // A trailing line break inside a block is only a placeholder.
        if (!(child === node.lastChild && node !== root && node.childNodes.length > 1) && !(node !== root && node.childNodes.length === 1)) push('\n', style);
        continue;
      }
      const css = child.style || {};
      const next = {
        bold: style.bold || tag === 'B' || tag === 'STRONG' || css.fontWeight === 'bold' || Number(css.fontWeight) >= 600,
        italic: style.italic || tag === 'I' || tag === 'EM' || css.fontStyle === 'italic',
        underline: style.underline || tag === 'U' || String(css.textDecorationLine || css.textDecoration || '').includes('underline'),
      };
      const block = ['DIV', 'P', 'LI'].includes(tag);
      if (block && runs.length) push('\n', { bold: false, italic: false, underline: false });
      walk(child, next);
      if (block && child.nextSibling && !['DIV', 'P', 'LI'].includes(child.nextSibling.tagName)) newline();
    }
  };
  walk(root, { bold: false, italic: false, underline: false });
  while (runs.length && !(runs[0].text = runs[0].text.trimStart())) runs.shift();
  while (runs.length && !(runs.at(-1).text = runs.at(-1).text.trimEnd())) runs.pop();
  return runs.map((r) => ({ text: r.text, ...(r.bold ? { bold: true } : {}), ...(r.italic ? { italic: true } : {}), ...(r.underline ? { underline: true } : {}) }));
}
