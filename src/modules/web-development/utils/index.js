import { dateNow, escapeHtml, uid } from '../../../core/utils.js';

export { escapeHtml as esc, uid, dateNow };
export const clone = (value) => JSON.parse(JSON.stringify(value));
export const LIMITS = { fileBytes: 200 * 1024, files: 30, console: 200 };

export function languageOf(path = '') {
  const ext = String(path).split('.').pop().toLowerCase();
  return ({ html: 'html', htm: 'html', css: 'css', js: 'javascript', mjs: 'javascript', json: 'json', md: 'markdown', txt: 'text', svg: 'svg' })[ext] || 'text';
}

export function makeFile(path, content = '') {
  return { id: uid(), path, content };
}

export function files(...entries) {
  const result = [];
  for (let i = 0; i < entries.length; i += 2) result.push(makeFile(entries[i], entries[i + 1]));
  return result;
}

export function stamp(value = {}) {
  const now = dateNow();
  return { id: uid(), createdAt: now, updatedAt: now, ...value };
}

export function safeUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

export function validatePath(path) {
  if (typeof path !== 'string' || !path || path.length > 160) throw new Error('Enter a file name of up to 160 characters.');
  if (!/^[A-Za-z0-9_. /-]+$/.test(path)) throw new Error('Use letters, numbers, spaces, dots, hyphens, underscores, and slashes in file names.');
  const parts = path.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || part.trim() !== part)) {
    throw new Error('Use a relative file path such as css/style.css.');
  }
  if (!/\.(html?|css|m?js|json|md|txt|svg)$/i.test(path)) {
    throw new Error('Use an HTML, CSS, JavaScript, JSON, Markdown, SVG, or text file.');
  }
  return path;
}

export function validateFiles(list, { allowEmpty = false } = {}) {
  if (!Array.isArray(list)) throw new Error('The file list is invalid.');
  if (!allowEmpty && !list.length) throw new Error('Add at least one file.');
  if (list.length > LIMITS.files) throw new Error(`A workspace can contain up to ${LIMITS.files} files.`);
  const paths = new Set();
  const ids = new Set();
  for (const file of list) {
    if (!file || typeof file.id !== 'string' || typeof file.content !== 'string') throw new Error('A file is invalid.');
    validatePath(file.path);
    const key = file.path.toLowerCase();
    if (paths.has(key) || ids.has(file.id)) throw new Error(`The file “${file.path}” already exists.`);
    paths.add(key);
    ids.add(file.id);
    if (new TextEncoder().encode(file.content).length > LIMITS.fileBytes) {
      throw new Error(`“${file.path}” is larger than the 200 KB limit.`);
    }
  }
  for (const path of paths) {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) {
      if (paths.has(parts.slice(0, i).join('/'))) throw new Error(`“${parts.slice(0, i).join('/')}” cannot be both a file and a folder.`);
    }
  }
}

export function resolvePath(from, reference) {
  let ref = String(reference || '').trim();
  if (!ref || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)) return null;
  ref = ref.split(/[?#]/)[0];
  try { ref = decodeURIComponent(ref); } catch { /* Keep the original path. */ }
  const parts = ref.startsWith('/') ? [] : String(from || '').split('/').slice(0, -1);
  for (const part of ref.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join('/');
}

export function downloadFile(name, content, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = String(name).split('/').pop();
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch { /* Try the fallback below. */ }
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('Could not copy to the clipboard.');
}

export function prose(text = '') {
  return escapeHtml(text ?? '');
}

export function dateLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function splitList(value) {
  return [...new Set(String(value || '').split(',').map((item) => item.trim()).filter(Boolean))];
}

export function explainError(message = '') {
  if (/is not defined/.test(message)) return 'Check the spelling of this name and make sure it has been declared before you use it.';
  if (/Unexpected token|Unexpected end|SyntaxError|Unexpected identifier/.test(message)) return 'Check brackets, quotation marks, and punctuation near this line.';
  if (/Cannot read propert|Cannot set propert|null is not an object|undefined is not an object/.test(message)) return 'The value is missing or empty. Check that the element or object exists before using it.';
  if (/is not a function/.test(message)) return 'Check that this name refers to a function and that you spelled it correctly.';
  if (/Content Security Policy|Failed to fetch/.test(message)) return 'This request may be blocked. Enable external network access in Studio if this experiment needs an API.';
  if (/Identifier .* has already been declared/.test(message)) return 'This name is declared more than once. Rename it or remove the duplicate declaration.';
  return '';
}
