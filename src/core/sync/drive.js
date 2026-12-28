import { DEFAULT_PROFILE_ID, getCurrentProfileId } from '../profiles.js';
import { getAccessToken } from './auth.js';
import { sha256 } from './codec.js';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FIELDS = 'id,name,mimeType,appProperties,createdTime,modifiedTime,size,trashed';
export const APP = 'learnium-2';

export class SyncError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'SyncError';
    Object.assign(this, options);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const PROFILE_REGISTRY_APP = 'learnium-2-profiles';

export function profileDriveApp(profile = getCurrentProfileId()) {
  // Older versions ignore files with a different application identifier.
  return profile === DEFAULT_PROFILE_ID ? APP : `learnium-2-profile-${profile}`;
}

export function isOwnFile(file, app = profileDriveApp()) {
  return file?.appProperties?.learniumApp === app;
}

export function createDriveClient({ token = getAccessToken, fetchImpl = (...args) => fetch(...args), retries = 3, app = profileDriveApp() } = {}) {
  const isOwnFile = (file) => file?.appProperties?.learniumApp === app;
  async function request(url, options = {}, allowed = []) {
    let refreshed = false;
    for (let attempt = 0; ; attempt++) {
      let response;
      try {
        const accessToken = await token({ force: refreshed });
        refreshed = false;
        response = await fetchImpl(url, {
          ...options,
          headers: { ...(options.headers || {}), Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(60000),
        });
      } catch (error) {
        if (error.code === 'reconnect_required') throw error;
        if (attempt < retries && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          await sleep(400 * 2 ** attempt);
          continue;
        }
        throw error instanceof SyncError ? error : new SyncError('Could not reach Google Drive. Your changes are saved on this device.', { code: 'network', cause: error });
      }
      if (response.ok || allowed.includes(response.status)) return response;
      if (response.status === 401 && !options._retriedAuth) {
        // Retry once with a renewed access token.
        options = { ...options, _retriedAuth: true };
        refreshed = true;
        continue;
      }
      let payload = null;
      try { payload = await response.clone().json(); } catch { /* No JSON error body. */ }
      const reason = payload?.error?.errors?.[0]?.reason || '';
      const rateLimited = response.status === 429 || (response.status === 403 && ['rateLimitExceeded', 'userRateLimitExceeded'].includes(reason));
      if ((rateLimited || response.status >= 500) && attempt < retries) {
        const retryAfter = Number(response.headers.get('Retry-After'));
        await sleep(retryAfter > 0 ? Math.min(retryAfter * 1000, 10000) : 500 * 2 ** attempt);
        continue;
      }
      if (response.status === 401) throw new SyncError('Google Drive needs to be reconnected.', { code: 'reconnect_required', status: 401 });
      if (reason === 'storageQuotaExceeded') {
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('learnium-drive-quota', { detail: { full: true } }));
        throw new SyncError('Google Drive is full. Free some space and sync again.', { code: 'quota', status: response.status });
      }
      throw new SyncError(`Google Drive request failed (${response.status}${reason ? `: ${reason}` : ''}).`, { code: 'drive', status: response.status });
    }
  }

  async function json(url, options) {
    const response = await request(url, options);
    return response.json();
  }

  async function list() {
    const files = [];
    let pageToken = '';
    do {
      const params = new URLSearchParams({
        spaces: 'appDataFolder',
        pageSize: '1000',
        fields: `nextPageToken,files(${FIELDS})`,
        q: `trashed = false and appProperties has { key='learniumApp' and value='${app}' }`,
      });
      if (pageToken) params.set('pageToken', pageToken);
      const page = await json(`${API}/files?${params}`);
      files.push(...(page.files || []).filter(isOwnFile));
      pageToken = page.nextPageToken || '';
    } while (pageToken);
    return files;
  }

  async function startToken() {
    const result = await json(`${API}/changes/startPageToken?spaces=appDataFolder`);
    return result.startPageToken;
  }

  async function changes(cursor) {
    const result = [];
    let pageToken = cursor;
    do {
      const params = new URLSearchParams({
        spaces: 'appDataFolder',
        pageSize: '1000',
        pageToken,
        fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(${FIELDS}))`,
      });
      const page = await json(`${API}/changes?${params}`);
      result.push(...(page.changes || []));
      if (page.nextPageToken) pageToken = page.nextPageToken;
      else return { changes: result, cursor: page.newStartPageToken || pageToken };
    } while (pageToken);
  }

  async function generateId() {
    const result = await json(`${API}/files/generateIds?count=1&space=appDataFolder`);
    if (!result.ids?.[0]) throw new SyncError('Google Drive did not provide a file identifier.');
    return result.ids[0];
  }

  async function download(file) {
    const response = await request(`${API}/files/${encodeURIComponent(file.id)}?alt=media`);
    const text = await response.text();
    const expected = file.appProperties?.sha256;
    if (!expected || await sha256(text) !== expected) {
      throw new SyncError(`Google Drive file “${file.name || file.id}” failed its integrity check.`, { code: 'integrity' });
    }
    return text;
  }

  async function prepare(kind, content, extra = {}) {
    const hash = await sha256(content);
    const id = await generateId();
    return {
      id,
      content,
      metadata: {
        id,
        name: `learnium-2-${kind}-${extra.name || id}.json`,
        parents: ['appDataFolder'],
        mimeType: 'application/json',
        appProperties: { learniumApp: app, kind, sha256: hash, ...(extra.properties || {}) },
      },
    };
  }

  async function upload(file, { checkExisting = false } = {}) {
    if (checkExisting) {
      const existingResponse = await request(`${API}/files/${encodeURIComponent(file.id)}?fields=${encodeURIComponent(FIELDS)}`, {}, [404]);
      if (existingResponse.ok) {
        const existing = await existingResponse.json();
        if (!isOwnFile(existing) || existing.appProperties?.sha256 !== file.metadata.appProperties.sha256) {
          throw new SyncError('An existing Google Drive file does not match the pending upload.', { code: 'integrity' });
        }
        await download(existing);
        return existing;
      }
    }

    const size = new TextEncoder().encode(file.content).length;
    let response;
    if (size <= 4 * 1024 * 1024) {
      const boundary = `learnium-${crypto.randomUUID()}`;
      const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(file.metadata)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${file.content}\r\n--${boundary}--\r\n`;
      response = await request(`${UPLOAD}?uploadType=multipart&fields=${encodeURIComponent(FIELDS)}`, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      }, [409]);
    } else {
      const start = await request(`${UPLOAD}?uploadType=resumable&fields=${encodeURIComponent(FIELDS)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': 'application/json',
          'X-Upload-Content-Length': String(size),
        },
        body: JSON.stringify(file.metadata),
      }, [409]);
      if (start.status === 409) response = start;
      else {
        const location = start.headers.get('Location');
        if (!location) throw new SyncError('Google Drive did not start the upload.');
        const target = new URL(location);
        if (target.protocol !== 'https:' || target.hostname !== 'www.googleapis.com') {
          throw new SyncError('Google Drive returned an unexpected upload address.');
        }
        response = await request(location, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: file.content,
        }, [409]);
      }
    }
    let saved;
    if (response.status === 409) {
      saved = await json(`${API}/files/${encodeURIComponent(file.id)}?fields=${encodeURIComponent(FIELDS)}`);
    } else saved = await response.json();
    if (!isOwnFile(saved) || saved.appProperties?.sha256 !== file.metadata.appProperties.sha256) {
      throw new SyncError('Google Drive did not confirm the uploaded file.', { code: 'integrity' });
    }
    return saved;
  }

  async function remove(file) {
    if (!isOwnFile(file) || file.appProperties.kind !== 'snapshot') {
      throw new SyncError('Only superseded Learnium 2 recovery snapshots can be removed.');
    }
    await request(`${API}/files/${encodeURIComponent(file.id)}`, { method: 'DELETE' }, [404]);
  }

  async function removeProfileMetadata(file) {
    if (app !== PROFILE_REGISTRY_APP || !isOwnFile(file) || file.appProperties.kind !== 'profile') {
      throw new SyncError('Only superseded profile information can be removed.');
    }
    await request(`${API}/files/${encodeURIComponent(file.id)}`, { method: 'DELETE' }, [404]);
  }

  async function removeCompacted(file) {
    if (!isOwnFile(file) || !['changes', 'blob', 'snapshot'].includes(file.appProperties.kind)) {
      throw new SyncError('Only Learnium 2 synchronisation files can be removed during cleanup.');
    }
    await request(`${API}/files/${encodeURIComponent(file.id)}`, { method: 'DELETE' }, [404]);
  }

  async function purge() {
    if (app !== APP && app !== PROFILE_REGISTRY_APP && !app.startsWith('learnium-2-profile-')) {
      throw new SyncError('Only Learnium 2 synchronisation files can be removed.');
    }
    const files = await list();
    for (let i = 0; i < files.length; i += 6) {
      await Promise.all(files.slice(i, i + 6).map((file) =>
        request(`${API}/files/${encodeURIComponent(file.id)}`, { method: 'DELETE' }, [404])));
    }
    return files.length;
  }

  return { list, startToken, changes, download, prepare, upload, remove, removeProfileMetadata, removeCompacted, purge };
}
