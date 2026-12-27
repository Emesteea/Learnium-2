import { uid } from '../utils/index.js';

const MAX_EDGE = 1600;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

export function isImageFile(file) {
  return Boolean(file && IMAGE_TYPES.has(file.type) && file.size <= 12 * 1024 * 1024);
}

export async function compressImage(file) {
  if (!isImageFile(file)) throw new Error('Choose a PNG, JPEG, GIF, or WebP image up to 12 MB.');
  if (file.type === 'image/gif') {
    return { blob: file, mimeType: file.type, fileName: file.name || 'image.gif' };
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const mimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('Could not compress this image.'))), mimeType, 0.82);
  });
  const extension = mimeType === 'image/png' ? 'png' : 'jpg';
  const base = String(file.name || 'image').replace(/\.[^.]+$/, '');
  return { blob, mimeType, fileName: `${base}.${extension}` };
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read this image.'));
    reader.readAsDataURL(blob);
  });
}

export function collectAssetIds(html = '') {
  return [...String(html).matchAll(/data-learnium-asset="([^"]+)"/g)].map((match) => match[1]);
}

export function dataUrlToBlob(dataUrl) {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/i.exec(dataUrl || '');
  if (!match) return null;
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: match[1] });
}

export async function extractEmbeddedImages(html, { challengeId, entryId, existingAssets = [] }) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html || ''}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  const assets = [];
  const kept = new Set();
  for (const image of [...root.querySelectorAll('img')]) {
    const existingId = image.getAttribute('data-learnium-asset');
    if (existingId && existingAssets.some((asset) => asset.id === existingId)) {
      kept.add(existingId);
      image.removeAttribute('src');
      continue;
    }
    const src = image.getAttribute('src') || '';
    if (!src.startsWith('data:image/')) continue;
    const blob = dataUrlToBlob(src);
    if (!blob) continue;
    const id = uid();
    assets.push({
      id,
      entryId,
      challengeId,
      fileName: image.getAttribute('alt') || `image-${id.slice(0, 8)}.${blob.type.split('/')[1] || 'jpg'}`,
      mimeType: blob.type,
      size: blob.size,
      blob,
      createdAt: new Date().toISOString(),
      kind: 'image',
    });
    kept.add(id);
    image.setAttribute('data-learnium-asset', id);
    image.removeAttribute('src');
  }
  return { html: root.innerHTML, assets, kept };
}

export function resolveRichImages(html, assets, objectUrls) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html || ''}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  const byId = new Map((assets || []).map((asset) => [asset.id, asset]));
  for (const image of [...root.querySelectorAll('img')]) {
    const id = image.getAttribute('data-learnium-asset');
    if (!id) continue;
    const asset = byId.get(id);
    if (!asset?.blob) {
      image.replaceWith(doc.createTextNode(image.getAttribute('alt') || 'Image unavailable'));
      continue;
    }
    const url = URL.createObjectURL(asset.blob);
    objectUrls?.add(url);
    image.setAttribute('src', url);
    image.setAttribute('tabindex', '0');
    image.setAttribute('data-open-image', id);
  }
  return root.innerHTML;
}

export function bindImageViewer(root, assets) {
  const images = [...(root?.querySelectorAll('[data-open-image]') || [])];
  if (!images.length) return () => {};
  const order = images.map((image) => image.dataset.openImage);
  const open = (id) => openImageViewer(order, assets, id);
  const onClick = (event) => {
    const image = event.target.closest('[data-open-image]');
    if (!image) return;
    event.preventDefault();
    open(image.dataset.openImage);
  };
  const onKey = (event) => {
    const image = event.target.closest?.('[data-open-image]');
    if (!image || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    open(image.dataset.openImage);
  };
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKey);
  return () => {
    root.removeEventListener('click', onClick);
    root.removeEventListener('keydown', onKey);
  };
}

export function openImageViewer(ids, assets, startId) {
  const scroll = window.scrollY;
  const available = ids
    .map((id) => assets.find((asset) => asset.id === id))
    .filter((asset) => asset?.blob);
  if (!available.length) return;
  let index = Math.max(0, available.findIndex((asset) => asset.id === startId));
  let scale = 1;
  const overlay = document.createElement('div');
  overlay.className = 'image-viewer';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Image viewer');
  const urls = available.map((asset) => URL.createObjectURL(asset.blob));
  const render = () => {
    const asset = available[index];
    overlay.innerHTML = `<div class="image-viewer-bar">
      <button type="button" data-viewer-prev ${index <= 0 ? 'disabled' : ''}>Previous</button>
      <span>${index + 1} / ${available.length}</span>
      <button type="button" data-viewer-next ${index >= available.length - 1 ? 'disabled' : ''}>Next</button>
      <button type="button" data-viewer-zoom-out>−</button>
      <button type="button" data-viewer-zoom-in>+</button>
      <button type="button" data-viewer-close>Close</button>
    </div>
    <figure class="image-viewer-stage"><img src="${urls[index]}" alt="${asset.fileName || 'Image'}" style="transform:scale(${scale})"><figcaption>${asset.fileName || ''}</figcaption></figure>`;
  };
  const close = () => {
    window.removeEventListener('keydown', onKey);
    urls.forEach((url) => URL.revokeObjectURL(url));
    overlay.remove();
    window.scrollTo(0, scroll);
  };
  const onKey = (event) => {
    if (event.key === 'Escape') close();
    if (event.key === 'ArrowLeft' && index > 0) {
      index -= 1;
      scale = 1;
      render();
    }
    if (event.key === 'ArrowRight' && index < available.length - 1) {
      index += 1;
      scale = 1;
      render();
    }
  };
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay || event.target.closest('[data-viewer-close]')) close();
    if (event.target.closest('[data-viewer-prev]') && index > 0) {
      index -= 1;
      scale = 1;
      render();
    }
    if (event.target.closest('[data-viewer-next]') && index < available.length - 1) {
      index += 1;
      scale = 1;
      render();
    }
    if (event.target.closest('[data-viewer-zoom-in]')) {
      scale = Math.min(4, scale + 0.25);
      render();
    }
    if (event.target.closest('[data-viewer-zoom-out]')) {
      scale = Math.max(0.5, scale - 0.25);
      render();
    }
  });
  let touchX = null;
  overlay.addEventListener('touchstart', (event) => {
    touchX = event.changedTouches[0]?.clientX ?? null;
  }, { passive: true });
  overlay.addEventListener('touchend', (event) => {
    if (touchX == null) return;
    const delta = (event.changedTouches[0]?.clientX ?? touchX) - touchX;
    if (delta > 40 && index > 0) {
      index -= 1;
      scale = 1;
      render();
    }
    if (delta < -40 && index < available.length - 1) {
      index += 1;
      scale = 1;
      render();
    }
    touchX = null;
  });
  document.body.append(overlay);
  window.addEventListener('keydown', onKey);
  render();
  overlay.querySelector('[data-viewer-close]')?.focus();
}
