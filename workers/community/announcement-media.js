// Validation and metadata reading for announcement files.
export const MB = 1024 * 1024;
export const MEDIA_LIMITS = { image: 5 * MB, video: 15 * MB, file: 15 * MB };
export const MAX_VIDEO_SECONDS = 61;

const ascii = (bytes, start, end) => String.fromCharCode(...bytes.subarray(start, end));

export const ATTACHMENT_TYPES = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  pgn: 'application/x-chess-pgn',
  zip: 'application/zip',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export function detectType(bytes) {
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, 4) === 'PNG') return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 6 && ['GIF87a', 'GIF89a'].includes(ascii(bytes, 0, 6))) return 'image/gif';
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === 'ftyp') return 'video/mp4';
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'video/webm';
  return '';
}

function mp4Info(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let duration = 0;
  let width = 0;
  let height = 0;
  const walk = (start, end, depth) => {
    if (depth > 4) return;
    let offset = start;
    while (offset + 8 <= end) {
      let size = view.getUint32(offset);
      const type = ascii(bytes, offset + 4, offset + 8);
      let header = 8;
      if (size === 1) {
        if (offset + 16 > end) break;
        size = Number(view.getBigUint64(offset + 8));
        header = 16;
      } else if (size === 0) size = end - offset;
      if (!Number.isFinite(size) || size < header || offset + size > end) break;
      const p = offset + header;
      const stop = offset + size;
      if (['moov', 'trak', 'mdia'].includes(type)) walk(p, stop, depth + 1);
      else if (type === 'mvhd' || type === 'mdhd') {
        const version = bytes[p];
        if (version === 0 && p + 20 <= stop) {
          const scale = view.getUint32(p + 12);
          const value = view.getUint32(p + 16);
          if (scale && value !== 0xffffffff) duration = Math.max(duration, value / scale);
        } else if (version === 1 && p + 32 <= stop) {
          const scale = view.getUint32(p + 20);
          const value = Number(view.getBigUint64(p + 24));
          if (scale) duration = Math.max(duration, value / scale);
        }
      } else if (type === 'tkhd') {
        const version = bytes[p];
        const matrix = p + (version === 1 ? 52 : 40);
        if (matrix + 44 <= stop) {
          const w = view.getUint32(matrix + 36) / 65536;
          const h = view.getUint32(matrix + 40) / 65536;
          if (w > 0 && h > 0 && !width) {
            const a = view.getInt32(matrix);
            const b = view.getInt32(matrix + 4);
            const rotated = a === 0 && b !== 0;
            width = rotated ? h : w;
            height = rotated ? w : h;
          }
        }
      }
      offset = stop;
    }
  };
  walk(0, bytes.length, 0);
  return { duration, width, height };
}

function webmInfo(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let scale = 1000000;
  let duration = 0;
  let width = 0;
  let height = 0;
  let lastCluster = 0;

  const vint = (p, end, keepMarker = false) => {
    if (p >= end) return null;
    const first = bytes[p];
    if (!first) return null;
    let length = 1;
    let mask = 0x80;
    while (!(first & mask)) { length += 1; mask >>= 1; }
    if (length > 8 || p + length > end) return null;
    let value = keepMarker ? first : first & (mask - 1);
    let unknown = !keepMarker && value === mask - 1;
    for (let i = 1; i < length; i++) {
      value = value * 256 + bytes[p + i];
      if (bytes[p + i] !== 0xff) unknown = false;
    }
    return { value, length, unknown };
  };
  const uint = (p, end) => {
    let value = 0;
    for (let i = p; i < end && i < p + 8; i++) value = value * 256 + bytes[i];
    return value;
  };
  const containers = new Set([0x18538067, 0x1549a966, 0x1654ae6b, 0xae, 0xe0, 0x1f43b675, 0xa0]);

  const walk = (start, end, depth, clusterTime = 0) => {
    if (depth > 6) return;
    let p = start;
    while (p < end) {
      const key = vint(p, end, true);
      if (!key) return;
      const size = vint(p + key.length, end);
      if (!size) return;
      const data = p + key.length + size.length;
      const stop = size.unknown ? end : Math.min(end, data + size.value);
      const k = key.value;
      if (containers.has(k)) walk(data, stop, depth + 1, clusterTime);
      else if (k === 0x2ad7b1) scale = uint(data, stop) || scale;
      else if (k === 0x4489) {
        if (stop - data === 4) duration = view.getFloat32(data);
        else if (stop - data === 8) duration = view.getFloat64(data);
      } else if (k === 0xb0) width = uint(data, stop);
      else if (k === 0xba) height = uint(data, stop);
      else if (k === 0xe7) clusterTime = uint(data, stop);
      else if (k === 0xa3 || k === 0xa1) {
        const track = vint(data, stop);
        if (track && data + track.length + 2 <= stop) {
          const relative = view.getInt16(data + track.length);
          lastCluster = Math.max(lastCluster, clusterTime + relative);
        }
      }
      p = stop;
    }
  };
  walk(0, bytes.length, 0);
  return { duration: Math.max(duration, lastCluster) * scale / 1e9, width, height };
}

function isPdf(bytes) {
  return bytes.length >= 5 && ascii(bytes, 0, 5) === '%PDF-';
}

// Some devices provide PDF files without an extension.
export function attachmentName(bytes, type, name) {
  if (type !== 'file' || !isPdf(bytes)) return name;
  const extension = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  return Object.hasOwn(ATTACHMENT_TYPES, extension) ? name : `${name.slice(-176)}.pdf`;
}

export function inspectMedia(bytes, type, name, hints = {}) {
  if (!Object.hasOwn(MEDIA_LIMITS, type)) throw new Error('Choose an image, video, or attachment.');
  if (!bytes.length) throw new Error('The selected file is empty.');
  if (bytes.length > MEDIA_LIMITS[type]) {
    throw new Error(`${type === 'image' ? 'Images' : type === 'video' ? 'Videos' : 'Attachments'} must be ${MEDIA_LIMITS[type] / MB} MB or smaller.`);
  }
  const detected = detectType(bytes);
  if (type !== 'file' && isPdf(bytes)) throw new Error('This is a PDF. Add it with the Downloadable file element.');
  if (type === 'image') {
    if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(detected)) throw new Error('Choose a PNG, JPEG, GIF, or WebP image.');
    return { mimeType: detected, duration: null, orientation: '' };
  }
  if (type === 'video') {
    if (!['video/mp4', 'video/webm'].includes(detected)) throw new Error('Choose an MP4 or WebM video.');
    let info;
    try { info = detected === 'video/mp4' ? mp4Info(bytes) : webmInfo(bytes); }
    catch { throw new Error('The video could not be read.'); }
    const hinted = Number(hints.duration);
    const duration = info.duration > 0 ? info.duration : hinted;
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('The video duration could not be read. Choose another MP4 or WebM video.');
    if (duration > MAX_VIDEO_SECONDS || (Number.isFinite(hinted) && hinted > MAX_VIDEO_SECONDS)) {
      throw new Error('Videos must be about 60 seconds or shorter.');
    }
    const orientation = info.width && info.height
      ? (info.height > info.width ? 'vertical' : 'landscape')
      : (hints.orientation === 'vertical' ? 'vertical' : 'landscape');
    return { mimeType: detected, duration: Math.round(duration * 100) / 100, orientation };
  }
  const extension = String(name || '').split('.').pop().toLowerCase();
  if (!String(name || '').includes('.') || !Object.hasOwn(ATTACHMENT_TYPES, extension)) {
    throw new Error('Choose a PDF, text, spreadsheet, presentation, document, image, PGN, or ZIP attachment.');
  }
  return { mimeType: ATTACHMENT_TYPES[extension], duration: null, orientation: '' };
}
