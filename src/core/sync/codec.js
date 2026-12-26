import { DATA_STORES, isPortable, primaryKey, recordKey } from './tracking.js';

export const FORMAT = 'learnium-2-sync';
export const VERSION = 1;
const encoder = new TextEncoder();

export function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function canonical(value) {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map((item) => canonical(item === undefined ? null : item)).join(',') + ']';
  return '{' + Object.keys(value).sort().filter((key) => value[key] !== undefined)
    .map((key) => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
}

export async function sha256(text) {
  const bytes = typeof text === 'string' ? encoder.encode(text) : text;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function define(object, key, value) {
  Object.defineProperty(object, key, { value, enumerable: true, writable: true, configurable: true });
}

// Large strings, including attachments and embedded images, are stored separately
// by content hash so unchanged files are uploaded only once.
export async function encodeRecord(record, blobs = new Map()) {
  async function blob(text) {
    const hash = await sha256(text);
    blobs.set(hash, text);
    return hash;
  }
  async function walk(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string') {
      if (value.length >= 4096) return { $learnium: 'blob', hash: await blob(value) };
      return value;
    }
    if (typeof value !== 'object') return value;
    if (typeof Blob !== 'undefined' && value instanceof Blob) {
      const text = toBase64(new Uint8Array(await value.arrayBuffer()));
      return { $learnium: 'binary', type: 'blob', mimeType: value.type, hash: await blob(text) };
    }
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
      const bytes = value instanceof ArrayBuffer
        ? new Uint8Array(value)
        : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      return { $learnium: 'binary', type: value instanceof ArrayBuffer ? 'ArrayBuffer' : value.constructor.name, hash: await blob(toBase64(bytes)) };
    }
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) {
      const result = [];
      for (const item of value) result.push(await walk(item));
      return result;
    }
    const result = {};
    for (const key of Object.keys(value)) {
      if (value[key] !== undefined) define(result, key, await walk(value[key]));
    }
    if (Object.hasOwn(result, '$learnium')) return { $learnium: 'object', value: result };
    return result;
  }
  return walk(record);
}

export function blobReferences(value, result = new Set()) {
  if (!value || typeof value !== 'object') return result;
  if (Array.isArray(value)) {
    for (const item of value) blobReferences(item, result);
  } else if (value.$learnium === 'blob' || value.$learnium === 'binary') {
    result.add(value.hash);
  } else if (value.$learnium === 'object') {
    for (const item of Object.values(value.value || {})) blobReferences(item, result);
  } else {
    for (const item of Object.values(value)) blobReferences(item, result);
  }
  return result;
}

export async function decodeRecord(value, getBlob) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const result = [];
    for (const item of value) result.push(await decodeRecord(item, getBlob));
    return result;
  }
  if (value.$learnium === 'blob') return getBlob(value.hash);
  if (value.$learnium === 'binary') {
    const bytes = fromBase64(await getBlob(value.hash));
    if (value.type === 'blob') return new Blob([bytes], { type: value.mimeType || '' });
    if (value.type === 'ArrayBuffer') return bytes.buffer;
    const constructors = {
      Uint8Array, Uint8ClampedArray, Uint16Array, Uint32Array,
      Int8Array, Int16Array, Int32Array, Float32Array, Float64Array,
    };
    const Constructor = constructors[value.type];
    if (!Constructor) throw new Error('Google Drive contains an unsupported binary value.');
    return new Constructor(bytes.buffer);
  }
  const source = value.$learnium === 'object' ? value.value : value;
  const result = {};
  for (const key of Object.keys(source)) define(result, key, await decodeRecord(source[key], getBlob));
  return result;
}

export async function recordHash(record) {
  if (record === undefined || record === null) return null;
  return sha256(canonical(await encodeRecord(record)));
}

export function mergeClocks(...clocks) {
  const result = {};
  for (const clock of clocks) {
    for (const [device, count] of Object.entries(clock || {})) {
      define(result, device, Math.max(result[device] || 0, count));
    }
  }
  return result;
}

// Returns 1 if a dominates b, -1 if b dominates a, 0 if equal or concurrent.
export function compareClocks(a = {}, b = {}) {
  let greater = false;
  let less = false;
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = Object.hasOwn(a, key) ? a[key] : 0;
    const y = Object.hasOwn(b, key) ? b[key] : 0;
    if (x > y) greater = true;
    if (x < y) less = true;
  }
  if (greater && !less) return 1;
  if (less && !greater) return -1;
  return 0;
}

export function mergeHeads(existing = [], incoming = []) {
  const unique = new Map();
  for (const version of [...existing, ...incoming]) unique.set(version.rev, version);
  const versions = [...unique.values()];
  return versions.filter((version) => !versions.some((other) =>
    other.rev !== version.rev && compareClocks(other.clock, version.clock) === 1,
  )).sort((a, b) => a.rev.localeCompare(b.rev));
}

export function isDeleted(version) {
  return !version || version.deleted || Boolean(version.data && !Array.isArray(version.data) && version.data.deletedAt);
}

export function winner(heads = []) {
  if (!heads.length) return null;
  return [...heads].sort((a, b) => {
    const aDeleted = isDeleted(a) ? 1 : 0;
    const bDeleted = isDeleted(b) ? 1 : 0;
    if (aDeleted !== bDeleted) return aDeleted - bDeleted;
    if (a.time !== b.time) return b.time - a.time;
    return b.rev.localeCompare(a.rev);
  })[0];
}

export function versionContent(version) {
  if (!version || version.deleted) return null;
  return version.hash;
}

export function makeVersion({ heads = [], data, hash, device, time = Date.now() }) {
  const clock = mergeClocks(...heads.map((head) => head.clock));
  define(clock, device, (clock[device] || 0) + 1);
  const previousTime = Math.max(0, ...heads.map((head) => head.time || 0));
  return {
    rev: crypto.randomUUID(),
    clock,
    deleted: data === null,
    data,
    hash: data === null ? null : hash,
    time: Math.max(time, previousTime + 1),
    device,
  };
}

export function validateVersion(store, id, version) {
  if (!isPortable(store, id) || !isObject(version)) throw new Error('Google Drive contains an invalid synchronisation record.');
  if (typeof version.rev !== 'string' || !version.rev || !isObject(version.clock) ||
      typeof version.deleted !== 'boolean' || !Number.isFinite(version.time) || typeof version.device !== 'string') {
    throw new Error('Google Drive contains an invalid synchronisation version.');
  }
  for (const count of Object.values(version.clock)) {
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('Google Drive contains an invalid change counter.');
  }
  if (version.deleted) {
    if (version.data !== null) throw new Error('Google Drive contains an invalid deletion.');
  } else {
    if (!isObject(version.data) || primaryKey(store, version.data) !== id || typeof version.hash !== 'string') {
      throw new Error('Google Drive contains a record with an invalid identifier.');
    }
  }
  for (const hash of blobReferences(version.data)) {
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) throw new Error('Google Drive contains an invalid attachment reference.');
  }
}

export async function verifyVersion(store, id, version) {
  validateVersion(store, id, version);
  if (!version.deleted && await sha256(canonical(version.data)) !== version.hash) {
    throw new Error('A Google Drive record failed its integrity check.');
  }
}

export function emptyData() {
  return Object.fromEntries(DATA_STORES.map((name) => [name, []]));
}

export { recordKey };
