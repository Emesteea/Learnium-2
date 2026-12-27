import { escapeHtml, sanitizeRichText } from '../utils.js';

export const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function invalid(message = 'This challenge contains invalid content.') {
  throw new Error(message);
}

export function text(value, name = 'text') {
  if (value == null) return '';
  if (typeof value !== 'string') invalid(`This challenge contains an invalid ${name}.`);
  return value;
}

export function list(value, name = 'list') {
  if (!Array.isArray(value)) invalid(`This challenge contains an invalid ${name}.`);
  return value;
}

export function strings(value, name = 'list') {
  return list(value, name).map((item) => {
    if (typeof item !== 'string') invalid(`This challenge contains an invalid ${name}.`);
    return item;
  });
}

export function richText(value) {
  const html = text(value, 'formatted text');
  if (typeof DOMParser !== 'undefined') return sanitizeRichText(html);
  return `<p>${escapeHtml(html)}</p>`;
}

// Copy only declared fields, checking their types.
export function pick(source, schema) {
  if (!isObject(source)) invalid();
  const result = {};
  for (const [key, kind] of Object.entries(schema)) {
    if (!Object.hasOwn(source, key) || source[key] === undefined) continue;
    const value = source[key];
    if (value === null) continue;
    if (typeof kind === 'function') result[key] = kind(value);
    else if (kind === 'string') result[key] = text(value, key);
    else if (kind === 'rich') result[key] = richText(value);
    else if (kind === 'strings') result[key] = strings(value, key);
    else if (kind === 'boolean') {
      if (typeof value !== 'boolean') invalid(`This challenge contains an invalid ${key}.`);
      result[key] = value;
    } else if (kind === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) invalid(`This challenge contains an invalid ${key}.`);
      result[key] = value;
    } else invalid();
  }
  return result;
}

export function checkJson(value, depth = 0) {
  if (depth > 60) invalid('This challenge contains content that is nested too deeply.');
  if (Array.isArray(value)) {
    for (const item of value) checkJson(item, depth + 1);
  } else if (isObject(value)) {
    for (const key of Object.keys(value)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') invalid();
      checkJson(value[key], depth + 1);
    }
  }
}

export const MATERIAL_TYPES = {
  txt: 'text/plain',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

export function materialType(fileName) {
  const extension = String(fileName || '').split('.').pop().toLowerCase();
  return Object.hasOwn(MATERIAL_TYPES, extension) ? MATERIAL_TYPES[extension] : null;
}

export function isImageAttachment(fileName) {
  return /^(png|jpe?g|gif|webp)$/i.test(String(fileName || '').split('.').pop() || '');
}
