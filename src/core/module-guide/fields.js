import { escapeHtml, sanitizeRichText } from '../utils.js';

export const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function fail(message) {
  throw new Error(message);
}

export function str(source, key, { required = false, fallback = '' } = {}) {
  const value = source[key];
  if (value == null || value === '') {
    if (required) fail(`"${key}" is required.`);
    return fallback;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value !== 'string') fail(`"${key}" must be text.`);
  const result = value.trim();
  if (required && !result) fail(`"${key}" is required.`);
  return result;
}

export function bool(source, key, fallback = false) {
  const value = source[key];
  if (value == null) return fallback;
  if (typeof value !== 'boolean') fail(`"${key}" must be true or false.`);
  return value;
}

export function choice(source, key, options, fallback) {
  const value = str(source, key, { fallback }).toLowerCase();
  if (!options.includes(value)) fail(`"${key}" must be one of: ${options.join(', ')}.`);
  return value;
}

export function list(source, key, { required = false } = {}) {
  const value = source[key];
  if (value == null) {
    if (required) fail(`"${key}" must contain at least one item.`);
    return [];
  }
  if (!Array.isArray(value)) fail(`"${key}" must be a list.`);
  if (required && !value.length) fail(`"${key}" must contain at least one item.`);
  return value;
}

export function strings(source, key) {
  const value = source[key];
  if (typeof value === 'string') return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  return list(source, key).map((item) => {
    if (typeof item !== 'string') fail(`"${key}" must be a list of text values.`);
    return item.trim();
  }).filter(Boolean);
}

export function object(source, key, { required = false } = {}) {
  const value = source[key];
  if (value == null && !required) return {};
  if (!isObject(value)) fail(`"${key}" must be an object.`);
  return value;
}

export function each(items, key, convert) {
  return items.map((item, index) => {
    try {
      if (!isObject(item)) fail('must be an object.');
      return convert(item, index);
    } catch (error) {
      fail(`${key}[${index}]: ${error.message}`);
    }
  });
}

// Accept simple HTML or plain text and keep only the formatting Learnium supports.
function keepColumnDivs(value) {
  const blocks = [];
  const protectedHtml = String(value).replace(/<div\b[^>]*(?:rich-columns|data-columns=["']2["'])[^>]*>[\s\S]*?<\/div>/gi, (block) => {
    blocks.push(block);
    return `<!--RICH_COLUMNS_${blocks.length - 1}-->`;
  });
  return protectedHtml
    .replace(/<div\b[^>]*>/gi, '<p>')
    .replace(/<\/div>/gi, '</p>')
    .replace(/<!--RICH_COLUMNS_(\d+)-->/g, (_, index) => blocks[Number(index)]);
}

export function richText(value) {
  const html = /<\/?(p|br|h[1-6]|ul|ol|li|strong|b|em|i|u|a|blockquote|div|pre|code|mark|table|thead|tbody|tr|th|td|span)\b/i.test(value)
    ? keepColumnDivs(value
      .replace(/<(\/?)h1\b/gi, '<$1h2')
      .replace(/<(\/?)h[5-6]\b/gi, '<$1h4'))
    : value.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)
      .map((part) => `<p>${escapeHtml(part).replace(/\r?\n/g, '<br>')}</p>`).join('');
  return typeof DOMParser === 'undefined' ? html : sanitizeRichText(html);
}
