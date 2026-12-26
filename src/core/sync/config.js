import { getMeta, setMeta } from './storage.js';

export const GOOGLE_CLIENT_ID = import.meta.env?.VITE_GOOGLE_CLIENT_ID || '376239237944-9iru463jsmsbsek7h8ln08v1s8ipicg0.apps.googleusercontent.com';
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

export function normalizeAuthServiceUrl(url) {
  const message = 'Enter a valid authentication service URL using HTTPS, or HTTP on localhost or 127.0.0.1 for local testing.';
  if (typeof url !== 'string' || !url.trim()) throw new Error(message);
  const input = url.trim();
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error(message);
  }
  const localHttp = parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if ((parsed.protocol !== 'https:' && !localHttp) || parsed.username || parsed.password || /[\\\u0000-\u001f\u007f]/.test(input)) {
    throw new Error(message);
  }
  return parsed.origin;
}

export async function getAuthServiceUrl() {
  const saved = await getMeta('authServiceUrl');
  const url = saved || import.meta.env?.VITE_GOOGLE_AUTH_URL || '';
  return url ? normalizeAuthServiceUrl(url) : '';
}

export async function setAuthServiceUrl(url) {
  const normalized = normalizeAuthServiceUrl(url);
  await setMeta('authServiceUrl', normalized);
  return normalized;
}
