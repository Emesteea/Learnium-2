import { getAccessToken, getConnection, PUBLISH_SCOPE } from '../sync/auth.js';
import { safeFilename } from '../utils.js';
import { assertAccount } from './api.js';
import { MAX_PACKAGE_BYTES, sha256 } from './package.js';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const APP = 'learnium-2-community';

export async function hasPublishingPermission() {
  const connection = await getConnection();
  return Boolean(connection?.scope?.split(/\s+/).includes(PUBLISH_SCOPE));
}

async function request(accountId, url, options = {}, allowed = []) {
  let refreshed = false;
  for (;;) {
    await assertAccount(accountId);
    const token = await getAccessToken({ force: refreshed });
    await assertAccount(accountId);
    let response;
    try {
      response = await fetch(url, {
        ...options,
        headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` },
        credentials: 'omit',
        signal: AbortSignal.timeout(120000),
      });
    } catch {
      throw new Error('Could not reach Google Drive. Check your internet connection and try again.');
    }
    if (response.status === 401 && !refreshed) {
      refreshed = true;
      continue;
    }
    if (response.ok || allowed.includes(response.status)) return response;
    const data = await response.json().catch(() => null);
    const reason = data?.error?.errors?.[0]?.reason;
    if (reason === 'storageQuotaExceeded') throw new Error('Your Google Drive is full. Free some space and try again.');
    if (response.status === 403 && ['insufficientPermissions', 'insufficientFilePermissions'].includes(reason)) {
      throw new Error('Learnium needs permission to publish files to Google Drive. Enable publishing and try again.');
    }
    throw new Error(`Google Drive could not save or change the published file (${response.status}). Please try again.`);
  }
}

async function folder(accountId) {
  const params = new URLSearchParams({
    spaces: 'drive',
    pageSize: '10',
    fields: 'files(id,name)',
    q: `trashed = false and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='learniumApp' and value='${APP}' }`,
  });
  const found = await (await request(accountId, `${API}/files?${params}`)).json();
  if (found.files?.length) return found.files[0].id;
  const created = await request(accountId, `${API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Learnium Published Challenges',
      mimeType: 'application/vnd.google-apps.folder',
      appProperties: { learniumApp: APP, kind: 'folder' },
    }),
  });
  return (await created.json()).id;
}

export async function uploadPublication(pack, accountId) {
  const content = JSON.stringify(pack);
  const checksum = await sha256(content);
  const parent = await folder(accountId);
  const metadata = {
    name: `${safeFilename(pack.challenge.title || 'challenge')}-${new Date().toISOString().slice(0, 10)}.json`,
    mimeType: 'application/json',
    parents: [parent],
    appProperties: { learniumApp: APP, kind: 'challenge', sha256: checksum },
  };
  const size = new TextEncoder().encode(content).length;
  let response;
  if (size <= 4 * 1024 * 1024) {
    const boundary = `learnium-${crypto.randomUUID()}`;
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--\r\n`;
    response = await request(accountId, `${UPLOAD}?uploadType=multipart&fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
  } else {
    const start = await request(accountId, `${UPLOAD}?uploadType=resumable&fields=id`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Upload-Content-Type': 'application/json',
        'X-Upload-Content-Length': String(size),
      },
      body: JSON.stringify(metadata),
    });
    const location = new URL(start.headers.get('Location') || 'about:blank');
    if (location.protocol !== 'https:' || location.hostname !== 'www.googleapis.com') {
      throw new Error('Google Drive returned an unexpected upload address.');
    }
    response = await request(accountId, location.href, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: content,
    });
  }
  const { id } = await response.json();
  if (!id) throw new Error('Google Drive did not confirm the uploaded challenge.');
  try {
    await request(accountId, `${API}/files/${encodeURIComponent(id)}/permissions?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'anyone', role: 'reader' }),
    });
  } catch (error) {
    await makePrivate([id], accountId).catch(() => {});
    throw error;
  }
  return id;
}

// Returns the files that could not be made private.
export async function makePrivate(fileIds, accountId) {
  const failed = [];
  for (const id of new Set(fileIds || [])) {
    try {
      const response = await request(accountId, `${API}/files/${encodeURIComponent(id)}?fields=id,appProperties,permissions(id,type)`, {}, [404]);
      if (response.status === 404) continue;
      const file = await response.json();
      if (file.appProperties?.learniumApp !== APP) {
        failed.push(id);
        continue;
      }
      for (const permission of file.permissions || []) {
        if (permission.type === 'anyone') {
          await request(accountId, `${API}/files/${encodeURIComponent(id)}/permissions/${encodeURIComponent(permission.id)}`, { method: 'DELETE' }, [404]);
        }
      }
    } catch {
      failed.push(id);
    }
  }
  return failed;
}

// Read the creator's own saved publication, including a file made private by unpublishing.
export async function readPublication(fileId, accountId) {
  const response = await request(accountId, `${API}/files/${encodeURIComponent(fileId)}?alt=media`);
  const content = await response.text();
  if (new TextEncoder().encode(content).length > MAX_PACKAGE_BYTES) throw new Error('This challenge is larger than 15 MB.');
  return JSON.parse(content);
}

// Store announcement media in the publisher's Drive when the owner's Drive is unavailable.
export async function uploadAnnouncementFile(file, accountId, metadata = {}) {
  const APP_ANNOUNCEMENTS = 'learnium-2-announcements';
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checksum = await sha256(bytes);
  const mimeType = metadata.mimeType || file.type || 'application/octet-stream';
  const params = new URLSearchParams({
    spaces: 'drive', pageSize: '10', fields: 'files(id,name)',
    q: `trashed = false and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='learniumApp' and value='${APP_ANNOUNCEMENTS}' }`,
  });
  const found = await (await request(accountId, `${API}/files?${params}`)).json();
  let parent = found.files?.[0]?.id;
  if (!parent) {
    const created = await request(accountId, `${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Learnium Announcements',
        mimeType: 'application/vnd.google-apps.folder',
        appProperties: { learniumApp: APP_ANNOUNCEMENTS, kind: 'folder' },
      }),
    });
    parent = (await created.json()).id;
  }
  const meta = {
    name: file.name || 'announcement-file',
    mimeType,
    parents: [parent],
    appProperties: { learniumApp: APP_ANNOUNCEMENTS, kind: 'announcement', sha256: checksum },
  };
  const start = await request(accountId, `${UPLOAD}?uploadType=resumable&fields=id`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Upload-Content-Type': mimeType,
      'X-Upload-Content-Length': String(bytes.length),
    },
    body: JSON.stringify(meta),
  });
  const location = new URL(start.headers.get('Location') || 'about:blank');
  if (location.protocol !== 'https:' || location.hostname !== 'www.googleapis.com') {
    throw new Error('Google Drive returned an unexpected upload address.');
  }
  const response = await request(accountId, location.href, {
    method: 'PUT', headers: { 'Content-Type': mimeType }, body: bytes,
  });
  const { id } = await response.json();
  if (!id) throw new Error('Google Drive did not confirm the uploaded file.');
  if (metadata.public) {
    await request(accountId, `${API}/files/${encodeURIComponent(id)}/permissions?fields=id`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'anyone', role: 'reader' }),
    });
  }
  return id;
}

export async function discardAnnouncementFile(fileId, accountId) {
  await request(accountId, `${API}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' }, [404]);
}
