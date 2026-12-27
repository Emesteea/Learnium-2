import { getAccessToken, getConnection } from '../sync/auth.js';
import { getAuthServiceUrl, normalizeAuthServiceUrl } from '../sync/config.js';
import { MAX_PACKAGE_BYTES, sha256, validatePackage } from './package.js';

export const CATEGORIES = ['Programming', 'Mathematics', 'Languages', 'Science', 'Games and puzzles', 'Arts and music', 'Business', 'Other'];
export const DIFFICULTIES = [
  ['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced'], ['all', 'All levels'],
];

export async function communityUrl() {
  const override = import.meta.env?.VITE_COMMUNITY_URL;
  return override ? normalizeAuthServiceUrl(override) : getAuthServiceUrl();
}

function error(message, code, status) {
  return Object.assign(new Error(message), { code, status });
}

export async function assertAccount(accountId) {
  const current = await getConnection();
  if ((current?.account?.id || null) !== (accountId || null)) {
    throw error('Your Google account changed. Open Community again to continue.', 'connection_changed');
  }
}

export async function api(path, { method = 'GET', body, raw = false, anonymous = false } = {}) {
  const base = await communityUrl();
  const connection = anonymous ? null : await getConnection();
  const accountId = connection?.account?.id || null;

  const send = async (force = false) => {
    const headers = {};
    if (connection) headers.Authorization = `Bearer ${await getAccessToken({ force })}`;
    if (method === 'POST') headers['Content-Type'] = 'application/json';
    if (connection) await assertAccount(accountId);
    try {
      return await fetch(`${base}/community${path}`, {
        method,
        headers,
        ...(method === 'POST' ? { body: JSON.stringify(body || {}) } : {}),
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(raw || method === 'POST' ? 120000 : 30000),
      });
    } catch {
      throw error('Could not reach Community. Check your internet connection and try again.', 'network_error');
    }
  };

  let response = await send();
  if (response.status === 401 && connection) {
    await response.body?.cancel();
    response = await send(true);
  }
  if (connection) await assertAccount(accountId);
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    if (!data && response.status === 404) {
      throw error('Community is not available yet. Your personal challenges still work.', 'not_configured', 503);
    }
    throw error(data?.message || 'Community could not complete this request. Please try again.', data?.error || 'service_error', response.status);
  }
  if (raw) return response;
  const data = await response.json();
  if (connection) await assertAccount(accountId);
  return data;
}

export const post = (path, body = {}) => api(path, { method: 'POST', body });

export async function downloadPackage(listingId, { pending = false } = {}) {
  const { listing } = await api(`/listings/${encodeURIComponent(listingId)}`);
  const response = await api(`/listings/${encodeURIComponent(listingId)}/content${pending ? '?pending=1' : ''}`, { raw: true });
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_PACKAGE_BYTES) throw new Error('This challenge is too large to add.');
  const checksum = await sha256(bytes);
  let current = listing;
  if (!pending && checksum !== listing.checksum) {
    // The creator may have published an update between the two requests.
    current = (await api(`/listings/${encodeURIComponent(listingId)}`)).listing;
    if (checksum !== current.checksum) throw new Error('The downloaded challenge failed its integrity check. Nothing was added.');
  }
  if (pending && checksum !== response.headers.get('X-Learnium-Checksum')) {
    throw new Error('The downloaded challenge failed its integrity check.');
  }
  let parsed;
  try { parsed = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error('The downloaded challenge could not be read.'); }
  if (parsed.moduleId !== current.moduleId) throw new Error('The downloaded challenge does not match its discipline.');
  const pack = await validatePackage(parsed);
  return { pack, listing: current };
}
