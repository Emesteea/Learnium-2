import { getAccessToken } from '../sync/auth.js';
import { getCommunityConnection as getConnection } from '../session.js';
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

const NOT_ENABLED = 'Community hasn’t been enabled yet. Your personal challenges still work.';

// An older authentication-only service rejects signed-in requests before the browser
// can read the response. Check its public response to distinguish this from being offline.
async function diagnoseUnavailable(base) {
  try {
    const response = await fetch(`${base}/community/health`, {
      method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error',
      referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000),
    });
    const data = await response.json().catch(() => null);
    if (response.status === 404 || (data?.ok && data.configured === false)) {
      return error(NOT_ENABLED, 'not_configured', 503);
    }
  } catch { /* The service itself could not be reached. */ }
  return error('Could not reach Community. Check your internet connection and try again.', 'network_error');
}

export async function api(path, { method = 'GET', body, raw = false, anonymous = false, binary = false } = {}) {
  const base = await communityUrl();
  const connection = anonymous ? null : await getConnection();
  const accountId = connection?.account?.id || null;

  const send = async (force = false) => {
    const headers = {};
    if (connection) headers.Authorization = `Bearer ${connection.managed ? connection.credential : await getAccessToken({ force })}`;
    if (method === 'POST') headers['Content-Type'] = binary ? 'application/octet-stream' : 'application/json';
    if (connection) await assertAccount(accountId);
    try {
      return await fetch(`${base}/community${path}`, {
        method,
        headers,
        ...(method === 'POST' ? { body: binary ? body : JSON.stringify(body || {}) } : {}),
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(raw || method === 'POST' ? 120000 : 30000),
      });
    } catch {
      if (navigator.onLine !== false) throw await diagnoseUnavailable(base);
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
    if (response.status === 404 && (!data || (data.error === 'not_found' && data.message === 'Not found.'))) {
      throw error(NOT_ENABLED, 'not_configured', 503);
    }
    if (response.status === 404 && ['Unknown Community address.', 'Unknown administration action.'].includes(data?.message)) {
      throw error('This feature hasn’t been enabled yet. The Learnium service needs an update. Your personal challenges still work.', 'service_outdated', 503);
    }
    if (data?.error === 'not_configured') throw error(NOT_ENABLED, 'not_configured', 503);
    throw error(data?.message || 'Community could not complete this request. Please try again.', data?.error || 'service_error', response.status);
  }
  if (raw) return response;
  const data = await response.json();
  if (connection) await assertAccount(accountId);
  if (method === 'POST' && (path === '/admin/announcements' || path.startsWith('/admin/announcements/'))) {
    window.dispatchEvent(new Event('learnium-announcements-changed'));
  }
  if (method === 'POST' && connection && !/^\/(analytics|notifications|admin\/notifications|me|announcement-feed\/(read|dismiss))/.test(path)) {
    window.dispatchEvent(new Event('learnium-notifications-changed'));
  }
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
