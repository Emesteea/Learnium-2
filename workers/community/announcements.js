import { ADMINS } from './admins.js';
import { communityDriveToken, initializeAccounts } from './accounts.js';
import { inspectMedia, attachmentName, MEDIA_LIMITS } from './announcement-media.js';

const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const APP = 'learnium-2-announcements';
const PUBLISH_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const TEAM = ['owner', 'administrator', 'developer', 'moderator'];
const REACTIONS = ['like', 'celebrate', 'helpful'];
const FORMATS = ['note', 'message', 'media'];
const NOTE_LIMIT = 500;
const ANNOUNCEMENT_BODY_LIMIT = 512 * 1024;

export function formatOf(a) {
  if (FORMATS.includes(a.format)) return a.format;
  return a.blocks && a.blocks !== '[]' ? 'media' : 'message';
}
export function formattingOf(a) {
  try {
    const runs = JSON.parse(a.formatting || '[]');
    return Array.isArray(runs) ? runs : [];
  } catch { return []; }
}
const PLACEMENTS = ['all', 'home'];
export function placementOf(a) {
  return a.placement === 'home' ? 'home' : 'all';
}
export function dismissibleOf(a) {
  return a.dismissible == null ? true : Boolean(a.dismissible);
}
export function announcementLabel(title, body) {
  if (title) return title;
  const text = String(body || '').replace(/\s+/g, ' ').trim();
  if (!text) return 'Untitled announcement';
  return text.length > 80 ? `${text.slice(0, 77).trimEnd()}…` : text;
}

export const canPublishAnnouncements = (u) => Boolean(u && !u.suspended && ['owner', 'administrator'].includes(u.role));
const isTeam = (u) => Boolean(u && !u.suspended && TEAM.includes(u.role));
const canModerate = (u) => Boolean(u && !u.suspended && ['owner', 'administrator', 'moderator'].includes(u.role));

const SELECT = `SELECT a.*, d.author_id, d.state AS detail_state, d.blocks, d.banner, d.pinned,
  d.comments_enabled, d.review_note, d.revision, d.scheduled, f.format, f.dismissible, f.formatting, pl.placement, n.notified_at,
  COALESCE((SELECT p.name FROM community_profiles p WHERE p.user_id=d.author_id ORDER BY p.updated_at DESC LIMIT 1), u.display_name) AS author_name
  FROM community_announcements a
  LEFT JOIN announcement_details d ON d.announcement_id=a.id
  LEFT JOIN announcement_formats f ON f.announcement_id=a.id
  LEFT JOIN announcement_placements pl ON pl.announcement_id=a.id
  LEFT JOIN announcement_notifications n ON n.announcement_id=a.id
  LEFT JOIN community_users u ON u.id=d.author_id`;

const ACTIVE = 'a.enabled=1 AND a.starts_at<=? AND (a.ends_at IS NULL OR a.ends_at>?)';

function stateOf(a) {
  if (a.enabled) return 'published';
  if (a.detail_state && a.detail_state !== 'published') return a.detail_state;
  return 'unpublished';
}
function active(a, time = new Date().toISOString()) {
  return Boolean(a.enabled && a.starts_at <= time && (!a.ends_at || a.ends_at > time));
}
function audienceMatches(a, user) {
  return a.audience === 'all' || (a.audience === 'signed-in' ? Boolean(user) : !user);
}
function ownDraft(u, a) {
  return isTeam(u) && a.author_id === u.id && ['draft', 'pending'].includes(stateOf(a));
}
function canViewPrivate(u, a) {
  return canPublishAnnouncements(u) || ownDraft(u, a);
}
function readable(u, a) {
  return (active(a) && audienceMatches(a, u)) || canViewPrivate(u, a) ||
    (active(a) && isTeam(u));
}

export function deleteAnnouncementData(target) {
  return [
    ['DELETE FROM community_authors WHERE target_type=\'announcement-comment\' AND target_id IN (SELECT id FROM announcement_comments WHERE announcement_id=?)', target],
    ...['announcement_details', 'announcement_formats', 'announcement_placements', 'announcement_notifications', 'announcement_dismissals', 'announcement_reads', 'announcement_reactions', 'announcement_votes', 'announcement_comments', 'announcement_reports']
      .map((table) => [`DELETE FROM ${table} WHERE announcement_id=?`, target]),
    ['UPDATE announcement_media SET announcement_id=NULL WHERE announcement_id=?', target],
  ];
}

export function createAnnouncementService(h) {
  const { fail, bad, now, id, isObject, json, str, bool, bodyOf, readBytes, hash, googleFetch, limit, audit, pageOf, parseIdentity, identityStatements, authorSql, anonymousSql, publicDownload, notify } = h;

  const requireUser = (user) => {
    if (!user) fail(401, 'sign_in_required', 'Sign in with Google to interact with announcements.');
    if (user.suspended) fail(403, 'suspended', 'Your Community account is suspended.');
  };
  const requireCheck = (user, check) => {
    requireUser(user);
    if (!check(user)) fail(403, 'forbidden', 'You do not have permission to perform this action.');
  };
  const list = (value) => String(value || '').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);

  async function get(db, target) {
    const row = await db.first(`${SELECT} WHERE a.id=?`, target);
    if (!row) fail(404, 'not_found', 'This announcement is no longer available.');
    return row;
  }
  async function readableAnnouncement(db, target, user) {
    const row = await get(db, target);
    if (!readable(user, row)) fail(404, 'not_found', 'This announcement is no longer available.');
    return row;
  }
  async function interactive(db, target, user) {
    requireUser(user);
    const row = await get(db, target);
    if (!active(row) || !audienceMatches(row, user)) fail(404, 'not_found', 'This announcement is not available for interaction.');
    return row;
  }

  function mediaView(m, team = false) {
    return {
      id: m.id, type: m.type, name: m.name, mimeType: m.mime_type, size: m.size,
      duration: m.duration, orientation: m.orientation,
      ...(team ? { storage: m.storage } : {}),
    };
  }

  async function presentMany(db, rows, user) {
    if (!rows.length) return [];
    const ids = JSON.stringify(rows.map((r) => r.id));
    const viewer = user?.id || '';
    const [media, reactions, votes, comments, reads] = await Promise.all([
      db.all('SELECT * FROM announcement_media WHERE announcement_id IN (SELECT value FROM json_each(?))', ids),
      db.all('SELECT announcement_id, reaction, COUNT(*) AS n, MAX(user_id=?) AS mine FROM announcement_reactions WHERE announcement_id IN (SELECT value FROM json_each(?)) GROUP BY announcement_id, reaction', viewer, ids),
      db.all('SELECT announcement_id, block_id, option_id, COUNT(*) AS n, MAX(user_id=?) AS mine FROM announcement_votes WHERE announcement_id IN (SELECT value FROM json_each(?)) GROUP BY announcement_id, block_id, option_id', viewer, ids),
      db.all(`SELECT c.announcement_id, COUNT(*) AS n FROM announcement_comments c JOIN community_users u ON u.id=c.user_id
        WHERE c.announcement_id IN (SELECT value FROM json_each(?)) AND c.deleted=0 AND u.suspended=0 AND c.kind='comment' GROUP BY c.announcement_id`, ids),
      user ? db.all('SELECT announcement_id FROM announcement_reads WHERE user_id=? AND announcement_id IN (SELECT value FROM json_each(?))', user.id, ids) : [],
    ]);
    const mediaMap = new Map(media.map((m) => [m.id, m]));
    const readSet = new Set(reads.map((r) => r.announcement_id));
    const time = now();
    return rows.map((a) => {
      const teamView = canViewPrivate(user, a);
      let blocks = [];
      try { blocks = JSON.parse(a.blocks || '[]'); } catch { /* Legacy announcements have no blocks. */ }
      const reactionCounts = Object.fromEntries(REACTIONS.map((r) => [r, 0]));
      let myReaction = '';
      for (const r of reactions.filter((r) => r.announcement_id === a.id)) {
        reactionCounts[r.reaction] = Number(r.n);
        if (r.mine) myReaction = r.reaction;
      }
      const state = stateOf(a);
      let status = state;
      if (state === 'published') {
        if (a.ends_at && a.ends_at <= time) status = 'expired';
        else if (a.starts_at > time) status = 'scheduled';
      }
      const result = {
        id: a.id, title: a.title, body: a.body, kind: a.kind, audience: a.audience,
        format: formatOf(a), dismissible: dismissibleOf(a), bannerPlacement: placementOf(a),
        formatting: formattingOf(a),
        startsAt: a.starts_at, endsAt: a.ends_at, createdAt: a.created_at, updatedAt: a.updated_at,
        pinned: Boolean(a.pinned), commentsEnabled: a.comments_enabled == null ? true : Boolean(a.comments_enabled),
        banner: a.banner == null ? true : Boolean(a.banner),
        status, available: active(a, time),
        ...(a.notified_at ? { notifiedAt: a.notified_at } : {}),
        read: user ? readSet.has(a.id) : false,
        reactions: reactionCounts, myReaction,
        comments: Number(comments.find((c) => c.announcement_id === a.id)?.n || 0),
        blocks: blocks.map((b) => {
          if (['image', 'video', 'file'].includes(b.type)) {
            const m = mediaMap.get(b.mediaId);
            return { ...b, media: m ? mediaView(m, teamView) : null };
          }
          if (b.type === 'poll') {
            const counts = votes.filter((v) => v.announcement_id === a.id && v.block_id === b.id);
            return {
              ...b,
              options: b.options.map((o) => ({ ...o, votes: Number(counts.find((v) => v.option_id === o.id)?.n || 0) })),
              totalVotes: counts.reduce((sum, v) => sum + Number(v.n), 0),
              myVote: counts.find((v) => v.mine)?.option_id || '',
            };
          }
          return b;
        }),
      };
      if (teamView) {
        result.revision = Number(a.revision || 0);
        result.reviewNote = a.review_note || '';
        result.scheduled = a.detail_state ? Boolean(a.scheduled) : a.starts_at > time;
        result.author = { id: a.author_id || '', name: a.author_name || 'Learnium team' };
        result.canEdit = canPublishAnnouncements(user) || ownDraft(user, a);
        result.canManage = canPublishAnnouncements(user);
      }
      return result;
    });
  }
  const present = async (db, row, user) => (await presentMany(db, [row], user))[0];

  // Find the owner's connected Drive without exposing its credentials to the browser.
  async function ownerStorage(env, user) {
    const db = await initializeAccounts(env);
    const setting = await db.first("SELECT value FROM community_settings WHERE key='announcementOwnerDrive'");
    if (setting?.value === 'false') return null;
    const emails = [...new Set([...ADMINS.filter((a) => a.role === 'owner').map((a) => a.email.toLowerCase()), ...list(env.COMMUNITY_OWNER_EMAIL)])];
    const owners = list(env.COMMUNITY_OWNER_IDS);
    const rows = await db.all(
      `SELECT la.id, la.drive_scope FROM learnium_accounts la
       LEFT JOIN community_users cu ON cu.id=la.community_user_id
       WHERE la.drive_credential IS NOT NULL AND
       (lower(la.email) IN (SELECT value FROM json_each(?)) OR lower(cu.google_id) IN (SELECT value FROM json_each(?)))
       ORDER BY la.created_at`, JSON.stringify(emails), JSON.stringify(owners));
    const eligible = rows.filter((r) => String(r.drive_scope || '').split(/\s+/).includes(PUBLISH_SCOPE));
    eligible.sort((a, b) => Number(b.id === user?.learniumAccount) - Number(a.id === user?.learniumAccount));
    return eligible;
  }

  async function driveError(response, message) {
    const error = new Error(`${message} (${response.status}).`);
    error.driveStatus = response.status;
    try {
      const data = await response.json();
      error.driveReason = data?.error?.errors?.[0]?.reason || data?.error?.status || '';
    } catch { /* The status is enough to report the failure. */ }
    return error;
  }

  async function driveJson(token, url, options = {}) {
    const response = await googleFetch(url, {
      ...options,
      headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw await driveError(response, 'Google Drive could not complete the request');
    if (response.status === 204) return {};
    const text = await response.text();
    return text ? JSON.parse(text) : {};
  }

  async function tokenFor(env, accountId) {
    if (!accountId) return null;
    try { return await communityDriveToken(env, accountId); }
    catch { return null; }
  }

  async function uploadToDrive(token, bytes, metadata) {
    const params = new URLSearchParams({
      spaces: 'drive', pageSize: '10', fields: 'files(id,name)',
      q: `trashed = false and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='learniumApp' and value='${APP}' }`,
    });
    const found = await driveJson(token, `${DRIVE}/files?${params}`);
    let parent = found.files?.[0]?.id;
    if (!parent) {
      const folder = await driveJson(token, `${DRIVE}/files?fields=id`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Learnium Announcements', mimeType: 'application/vnd.google-apps.folder', appProperties: { learniumApp: APP, kind: 'folder' } }),
      });
      parent = folder.id;
    }
    const meta = { ...metadata, parents: [parent] };
    if (bytes.length <= 4 * 1024 * 1024) {
      const boundary = `learnium-${id()}`;
      const enc = new TextEncoder();
      const before = enc.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${metadata.mimeType}\r\n\r\n`);
      const after = enc.encode(`\r\n--${boundary}--\r\n`);
      const body = new Uint8Array(before.length + bytes.length + after.length);
      body.set(before, 0);
      body.set(bytes, before.length);
      body.set(after, before.length + bytes.length);
      return driveJson(token, `${UPLOAD}?uploadType=multipart&fields=id`, {
        method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body,
      });
    }
    const start = await googleFetch(`${UPLOAD}?uploadType=resumable&fields=id`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
        'X-Upload-Content-Type': metadata.mimeType, 'X-Upload-Content-Length': String(bytes.length),
      },
      body: JSON.stringify(meta),
    });
    if (!start.ok) throw await driveError(start, 'Google Drive could not start the upload');
    const location = new URL(start.headers.get('Location') || 'about:blank');
    if (location.protocol !== 'https:' || location.hostname !== 'www.googleapis.com') throw new Error('Google Drive returned an unexpected upload address.');
    return driveJson(token, location.href, { method: 'PUT', headers: { 'Content-Type': metadata.mimeType }, body: bytes });
  }

  async function setShared(env, db, m, shared) {
    if (Boolean(m.shared) === Boolean(shared)) return true;
    const token = await tokenFor(env, m.storage_account_id);
    if (!token) return false;
    try {
      if (shared) {
        try {
          await driveJson(token, `${DRIVE}/files/${encodeURIComponent(m.drive_file_id)}/permissions?fields=id`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'anyone', role: 'reader' }),
          });
        } catch (error) {
          // The file may already be shared, for example after an interrupted publication.
          const file = await driveJson(token, `${DRIVE}/files/${encodeURIComponent(m.drive_file_id)}?fields=permissions(type,role)`).catch(() => null);
          if (!file?.permissions?.some((p) => p.type === 'anyone')) throw error;
        }
      } else {
        const file = await driveJson(token, `${DRIVE}/files/${encodeURIComponent(m.drive_file_id)}?fields=permissions(id,type)`);
        for (const p of file.permissions || []) {
          if (p.type === 'anyone') {
            await driveJson(token, `${DRIVE}/files/${encodeURIComponent(m.drive_file_id)}/permissions/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
          }
        }
      }
      await db.run('UPDATE announcement_media SET shared=? WHERE id=?', Number(shared), m.id);
      m.shared = Number(shared);
      return true;
    } catch (error) {
      console.error('Announcement sharing failed:', error?.message || error);
      m.shareStatus = error?.driveStatus || 0;
      return false;
    }
  }

  function shareFailure(m) {
    if (m.shareStatus === 404) fail(409, 'file_unavailable', `“${m.name}” is no longer in Google Drive. Replace or remove it and try again.`);
    fail(409, 'drive_required', `Learnium could not share “${m.name}” from Google Drive. Reconnect the Google Drive that stores it and try again.`);
  }

  async function shareFor(env, db, announcementId, extraIds = []) {
    const rows = await db.all('SELECT * FROM announcement_media WHERE announcement_id=? OR id IN (SELECT value FROM json_each(?))', announcementId, JSON.stringify(extraIds));
    for (const m of rows) {
      if (!await setShared(env, db, m, true)) shareFailure(m);
    }
  }

  async function hideMedia(env, db, announcementId) {
    const rows = await db.all('SELECT * FROM announcement_media WHERE announcement_id=?', announcementId);
    let failed = 0;
    for (const m of rows) if (!await setShared(env, db, m, false)) failed += 1;
    return failed;
  }

  function cleanName(value) {
    const name = str(typeof value === 'string' ? value.trim().slice(-255) : value, 'File name', 255, { required: true }).replace(/[\u0000-\u001f\u007f/\\]/g, '_');
    return name.slice(-180);
  }
  async function readUpload(request, type) {
    const limit = MEDIA_LIMITS[type];
    const tooLarge = () => fail(413, 'too_large', `${type === 'image' ? 'Images' : type === 'video' ? 'Videos' : 'Attachments'} must be ${limit / (1024 * 1024)} MB or smaller.`);
    const length = Number(request.headers.get('Content-Length'));
    if (length > limit) tooLarge();
    if (length > 0) {
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.length > limit) tooLarge();
      return bytes;
    }
    try { return await readBytes(request.body, limit); }
    catch (error) { if (error.code === 'too_large') tooLarge(); throw error; }
  }
  function inspect(bytes, type, name, hints) {
    try { return inspectMedia(bytes, type, name, hints); }
    catch (error) { return bad(error.message); }
  }

  async function saveMedia(db, user, values) {
    const mediaId = id();
    await db.run(
      `INSERT INTO announcement_media (id,drive_file_id,uploader_id,storage_account_id,storage,type,name,mime_type,size,checksum,duration,orientation,shared,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      mediaId, values.driveFileId, user.id, values.storageAccountId || null, values.storage,
      values.type, values.name, values.info.mimeType, values.size, values.checksum,
      values.info.duration, values.info.orientation, Number(Boolean(values.shared)), now());
    return db.first('SELECT * FROM announcement_media WHERE id=?', mediaId);
  }

  async function upload(ctx) {
    const { db, user, env, request, url } = ctx;
    requireCheck(user, isTeam);
    const type = url.searchParams.get('type') || '';
    if (!Object.hasOwn(MEDIA_LIMITS, type)) bad('Choose an image, video, or attachment.');
    let name = cleanName(url.searchParams.get('name'));
    await limit(db, user, 'announcement-upload', 40);
    const contentType = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();

    if (contentType === 'application/json') {
      // Register a file uploaded to the publisher's own Drive when the owner's Drive is unavailable.
      const body = await bodyOf(request);
      const fileId = body.fileId;
      if (typeof fileId !== 'string' || !/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) bad('The Google Drive file is invalid.');
      if (await db.first('SELECT id FROM announcement_media WHERE drive_file_id=?', fileId) ||
          await db.first('SELECT file_id FROM community_files WHERE file_id=?', fileId)) {
        fail(409, 'file_in_use', 'This Google Drive file is already in use.');
      }
      let token = user.token;
      if (!token && user.learniumAccount) token = await tokenFor(env, user.learniumAccount);
      if (!token) fail(409, 'drive_required', 'Connect your Google Drive before uploading announcement media.');
      let file;
      try {
        file = await driveJson(token, `${DRIVE}/files/${encodeURIComponent(fileId)}?fields=${encodeURIComponent('id,mimeType,trashed,size,ownedByMe,appProperties,permissions(type,role)')}`);
      } catch { fail(400, 'file_unavailable', 'Learnium could not read the file in your Google Drive.'); }
      if (file.ownedByMe !== true || file.trashed || file.appProperties?.learniumApp !== APP || file.appProperties?.kind !== 'announcement') {
        fail(403, 'invalid_file', 'Upload an announcement file created by Learnium in your own Google Drive.');
      }
      if (Number(file.size || 0) > MEDIA_LIMITS[type]) fail(413, 'too_large', 'The content is too large.');
      const response = await googleFetch(`${DRIVE}/files/${encodeURIComponent(fileId)}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) fail(400, 'file_unavailable', 'Learnium could not read the file in your Google Drive.');
      const bytes = await readBytes(response.body, MEDIA_LIMITS[type]);
      name = attachmentName(bytes, type, name);
      const info = inspect(bytes, type, name, { duration: body.duration, orientation: body.orientation });
      const checksum = await hash(bytes);
      if (checksum !== file.appProperties.sha256) bad('The Google Drive file failed its integrity check.');
      const shared = Boolean(file.permissions?.some((p) => p.type === 'anyone' && p.role === 'reader'));
      if (!user.learniumAccount && !shared) bad('The announcement file must be readable by anyone with its link.');
      const m = await saveMedia(db, user, {
        driveFileId: fileId, storageAccountId: user.learniumAccount || null, storage: 'publisher',
        type, name, info, size: bytes.length, checksum, shared,
      });
      return json({ media: mediaView(m, true) }, 201);
    }

    if (contentType !== 'application/octet-stream') fail(415, 'invalid_request', 'Expected a file upload.');
    const bytes = await readUpload(request, type);
    name = attachmentName(bytes, type, name);
    const info = inspect(bytes, type, name, {
      duration: url.searchParams.get('duration'), orientation: url.searchParams.get('orientation'),
    });
    const checksum = await hash(bytes);
    const candidates = await ownerStorage(env, user) || [];
    let failure = null;
    for (const candidate of candidates) {
      const token = await tokenFor(env, candidate.id);
      if (!token) continue;
      let uploaded;
      for (let attempt = 0; attempt < 2 && !uploaded; attempt++) {
        try {
          uploaded = await uploadToDrive(token, bytes, {
            name, mimeType: info.mimeType,
            appProperties: { learniumApp: APP, kind: 'announcement', sha256: checksum },
          });
          if (!uploaded?.id) { uploaded = null; throw new Error('Google Drive did not confirm the upload.'); }
        } catch (error) {
          failure = error;
          const status = error.driveStatus;
          if (status && status < 500 && status !== 429) break;
        }
      }
      if (!uploaded) continue;
      try {
        const m = await saveMedia(db, user, {
          driveFileId: uploaded.id, storageAccountId: candidate.id, storage: 'owner',
          type, name, info, size: bytes.length, checksum, shared: false,
        });
        return json({ media: mediaView(m, true) }, 201);
      } catch (error) {
        await driveJson(token, `${DRIVE}/files/${encodeURIComponent(uploaded.id)}`, { method: 'DELETE' }).catch(() => {});
        throw error;
      }
    }
    if (failure) {
      console.error('Announcement upload failed:', failure.message);
      if (failure.driveReason === 'storageQuotaExceeded') {
        fail(409, 'owner_drive_unavailable', 'The owner’s Google Drive is full. Free some space, or use your own Google Drive to upload this file.');
      }
      fail(409, 'owner_drive_unavailable', 'Google Drive could not save this file in the owner’s Google Drive. Try again, or use your own Google Drive to upload this file.');
    }
    fail(409, 'owner_drive_unavailable', 'The owner’s Google Drive is not available for announcement media. Use your own Google Drive to upload this file.');
  }

  async function serveMedia(ctx, mediaId) {
    const { db, user, env } = ctx;
    const m = await db.first('SELECT * FROM announcement_media WHERE id=?', mediaId);
    if (!m) fail(404, 'not_found', 'This file is no longer available.');
    let allowed = false;
    let isPublic = false;
    if (m.announcement_id) {
      const a = await db.first(`${SELECT} WHERE a.id=?`, m.announcement_id);
      if (a) {
        allowed = readable(user, a);
        isPublic = active(a);
      }
    } else {
      allowed = isTeam(user) && (m.uploader_id === user.id || canPublishAnnouncements(user));
    }
    if (!allowed) fail(404, 'not_found', 'This file is no longer available.');

    let bytes = null;
    const authenticated = async () => {
      const token = await tokenFor(env, m.storage_account_id);
      if (!token) return null;
      try {
        const response = await googleFetch(`${DRIVE}/files/${encodeURIComponent(m.drive_file_id)}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) { await response.body?.cancel(); return null; }
        return await readBytes(response.body, MEDIA_LIMITS[m.type]);
      } catch { return null; }
    };
    const publicly = async () => {
      try { return await publicDownload(m.drive_file_id, env); } catch { return null; }
    };
    // Read through the storing account first. Public download links can return a Google page instead of the file.
    const sources = m.shared || isPublic ? [authenticated, publicly] : [authenticated];
    let verified = false;
    for (const source of sources) {
      const candidate = await source();
      if (!candidate) continue;
      bytes = candidate;
      if (await hash(candidate) === m.checksum) { verified = true; break; }
    }
    if (!bytes) fail(410, 'content_unavailable', 'This file is unavailable in Google Drive.');
    if (!verified) fail(409, 'content_changed', 'This file in Google Drive has changed or is unavailable.');
    if (isPublic && !m.shared) {
      // Scheduled announcements share their files when the publication time is reached.
      const sharing = setShared(env, db, m, true);
      if (ctx.execution?.waitUntil) ctx.execution.waitUntil(sharing);
      else await sharing;
    }
    const encoded = encodeURIComponent(m.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    return new Response(bytes, {
      headers: {
        'Content-Type': m.type === 'file' ? 'application/octet-stream' : m.mime_type,
        'Content-Disposition': `${m.type === 'file' ? 'attachment' : 'inline'}; filename*=UTF-8''${encoded}`,
        'X-Learnium-Checksum': m.checksum,
      },
    });
  }

  function parseDate(value, name) {
    if (value == null || value === '') return null;
    if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) bad(`${name} is invalid.`);
    return new Date(value).toISOString();
  }

  async function validateBlocks(db, input, user, previous) {
    if (input === undefined) input = previous ? JSON.parse(previous.blocks || '[]') : [];
    if (!Array.isArray(input) || input.length > 12) bad('Add up to 12 content elements.');
    const old = previous ? JSON.parse(previous.blocks || '[]') : [];
    const seen = new Set();
    const mediaIds = new Set();
    const blocks = [];
    for (const b of input) {
      if (!isObject(b)) bad('The announcement content is invalid.');
      let blockId = typeof b.id === 'string' && /^[A-Za-z0-9-]{1,80}$/.test(b.id) ? b.id : id();
      if (seen.has(blockId)) bad('Each content element must be unique.');
      seen.add(blockId);
      if (b.type === 'text') {
        blocks.push({ id: blockId, type: 'text', ...styledField(b, old.find((o) => o.id === blockId && o.type === 'text'), 'text', 'formatting', 'Text', 5000, true) });
      } else if (b.type === 'callout') {
        blocks.push({ id: blockId, type: 'callout', ...styledField(b, old.find((o) => o.id === blockId && o.type === 'callout'), 'text', 'formatting', 'Important note', 1000, true) });
      } else if (['image', 'video', 'file'].includes(b.type)) {
        const mediaId = str(b.mediaId, 'File', 100, { required: true });
        if (mediaIds.has(mediaId)) bad('Each uploaded file can be added only once.');
        mediaIds.add(mediaId);
        const m = await db.first('SELECT * FROM announcement_media WHERE id=?', mediaId);
        if (!m || m.type !== b.type) bad('Upload the file again before saving.');
        const attached = previous && m.announcement_id === previous.id;
        if (!attached && (m.announcement_id || (m.uploader_id !== user.id))) {
          fail(403, 'forbidden', 'You cannot use this uploaded file.');
        }
        blocks.push({ id: blockId, type: b.type, mediaId, ...styledField(b, old.find((o) => o.id === blockId && o.type === b.type), 'caption', 'captionFormatting', 'Caption', 500, false) });
      } else if (b.type === 'link') {
        let raw = str(b.url, 'Link', 2000, { required: true });
        if (!/^[a-z][a-z0-9+.-]*:/i.test(raw) && /^[^\s/]+\.[^\s/]+/.test(raw)) raw = `https://${raw}`;
        let url;
        try { url = new URL(raw); } catch { bad('Enter a valid web link.'); }
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) bad('Links must start with https:// or http://.');
        blocks.push({ id: blockId, type: 'link', url: url.href, label: str(b.label, 'Link title', 160) || url.hostname, ...styledField(b, old.find((o) => o.id === blockId && o.type === 'link'), 'description', 'descriptionFormatting', 'Link description', 500, false) });
      } else if (b.type === 'poll') {
        if (!Array.isArray(b.options) || b.options.length < 2 || b.options.length > 8) bad('A poll needs between 2 and 8 options.');
        const labels = b.options.map((o) => str(isObject(o) ? o.label : o, 'Poll option', 120, { required: true }));
        if (new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) bad('Poll options must be different.');
        const question = str(b.question, 'Poll question', 300, { required: true });
        const before = old.find((o) => o.id === blockId && o.type === 'poll');
        const same = before && before.question === question && JSON.stringify(before.options.map((o) => o.label)) === JSON.stringify(labels);
        if (before && !same && previous) {
          const voted = await db.first('SELECT 1 AS yes FROM announcement_votes WHERE announcement_id=? AND block_id=? LIMIT 1', previous.id, blockId);
          if (voted) fail(409, 'poll_has_votes', 'This poll already has votes. Keep its question and options, or remove the poll and add a new one.');
        }
        blocks.push({
          id: blockId, type: 'poll', question,
          options: labels.map((label, i) => ({ id: same ? before.options[i].id : id(), label })),
          closed: bool(b.closed, 'Poll closed', false),
        });
      } else if (b.type === 'qa') {
        const entries = b.entries === undefined ? [] : b.entries;
        if (!Array.isArray(entries) || entries.length > 10) bad('Add up to 10 prepared questions and answers.');
        blocks.push({
          id: blockId, type: 'qa',
          prompt: str(b.prompt, 'Questions and answers heading', 300) || 'Questions and answers',
          entries: entries.map((e, index) => {
            if (!isObject(e)) bad('The question and answer are invalid.');
            const previousEntry = old.find((o) => o.id === blockId && o.type === 'qa')?.entries?.[index];
            return { question: str(e.question, 'Question', 500, { required: true }), ...styledField(e, previousEntry, 'answer', 'formatting', 'Answer', 2000, true) };
          }),
          allowQuestions: bool(b.allowQuestions, 'Allow questions', true),
        });
      } else bad('Choose a supported content element.');
    }
    return blocks;
  }

  function checkRevision(previous, body) {
    if (!previous) return;
    if (body.revision !== undefined && Number(body.revision) !== Number(previous.revision || 0)) {
      fail(409, 'conflict', 'This announcement was changed by another team member. Reopen it and try again.');
    }
  }

  // Apply a change only if the announcement still has the revision that was read.
  async function commit(db, previous, target, values, extra = [], user, action, reason = '') {
    let time = now();
    // Browsers identify a closed banner by this timestamp, so every change needs a new one.
    if (previous?.updated_at && time <= previous.updated_at) time = new Date(Date.parse(previous.updated_at) + 1).toISOString();
    const token = id();
    const statements = [];
    if (!previous) {
      statements.push(
        ['INSERT INTO community_announcements (id,title,body,kind,audience,starts_at,ends_at,enabled,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
          target, values.title, values.body, values.kind, values.audience, values.startsAt, values.endsAt, Number(values.state === 'published'), time, time],
        [`INSERT INTO announcement_details (announcement_id,author_id,state,blocks,banner,pinned,comments_enabled,review_note,scheduled,revision,write_token)
          VALUES (?,?,?,?,?,?,?,?,?,1,?)`,
          target, user.id, values.state, JSON.stringify(values.blocks), Number(values.banner), Number(values.pinned),
          Number(values.commentsEnabled), values.reviewNote || '', Number(values.scheduled), token],
      );
    } else {
      if (!previous.detail_state) {
        statements.push([`INSERT OR IGNORE INTO announcement_details (announcement_id,author_id,state,blocks,banner,revision)
          VALUES (?,NULL,?,'[]',1,0)`, target, stateOf(previous)]);
      }
      statements.push([
        `UPDATE announcement_details SET state=?,blocks=?,banner=?,pinned=?,comments_enabled=?,review_note=?,scheduled=?,revision=revision+1,write_token=?
         WHERE announcement_id=? AND revision=?`,
        values.state, JSON.stringify(values.blocks), Number(values.banner), Number(values.pinned), Number(values.commentsEnabled),
        values.reviewNote || '', Number(values.scheduled), token, target, Number(previous.revision || 0),
      ]);
      statements.push([
        `UPDATE community_announcements SET title=?,body=?,kind=?,audience=?,starts_at=?,ends_at=?,enabled=?,updated_at=?
         WHERE id=? AND EXISTS (SELECT 1 FROM announcement_details d WHERE d.announcement_id=? AND d.write_token=?)`,
        values.title, values.body, values.kind, values.audience, values.startsAt, values.endsAt,
        Number(values.state === 'published'), time, target, target, token,
      ]);
    }
    const format = values.format || (values.blocks.length ? 'media' : 'message');
    const formatStatement = [`INSERT INTO announcement_formats (announcement_id,format,dismissible,formatting)
      SELECT ?,?,?,? WHERE /*guard*/
      ON CONFLICT(announcement_id) DO UPDATE SET format=excluded.format, dismissible=excluded.dismissible, formatting=excluded.formatting`,
      target, format, Number(values.dismissible !== false), JSON.stringify(values.formatting || [])];
    const placementStatement = [`INSERT INTO announcement_placements (announcement_id,placement)
      SELECT ?,? WHERE /*guard*/
      ON CONFLICT(announcement_id) DO UPDATE SET placement=excluded.placement`,
      target, placementOf({ placement: values.bannerPlacement })];
    // Extra statements are guarded by the same write token.
    for (const statement of [formatStatement, placementStatement, ...extra]) {
      const [sql, ...args] = statement;
      statements.push([sql.replaceAll('/*guard*/', 'EXISTS (SELECT 1 FROM announcement_details guard WHERE guard.announcement_id=? AND guard.write_token=?)'), ...insertGuard(sql, args, target, token)]);
    }
    statements.push([
      `INSERT INTO community_audit (id,actor_id,action,target_type,target_id,reason,created_at)
       SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM announcement_details WHERE announcement_id=? AND write_token=?)`,
      id(), user.id, `announcement-${action}`, 'announcement', target, reason, time, target, token,
    ]);
    await db.batch(statements);
    const saved = await db.first('SELECT write_token FROM announcement_details WHERE announcement_id=?', target);
    if (saved?.write_token !== token) fail(409, 'conflict', 'This announcement was changed by another team member. Reopen it and try again.');
  }

  // Guard placeholders are appended as the final condition; callers use a trailing guard.
  function insertGuard(sql, args, target, token) {
    const index = sql.indexOf('/*guard*/');
    if (index < 0) throw new Error('Missing announcement write guard.');
    const before = (sql.slice(0, index).match(/\?/g) || []).length;
    return [...args.slice(0, before), target, token, ...args.slice(before)];
  }

  function currentValues(a) {
    return {
      title: a.title, body: a.body, kind: a.kind, audience: a.audience,
      startsAt: a.starts_at, endsAt: a.ends_at, state: stateOf(a),
      blocks: JSON.parse(a.blocks || '[]'),
      banner: a.banner == null ? true : Boolean(a.banner),
      pinned: Boolean(a.pinned),
      commentsEnabled: a.comments_enabled == null ? true : Boolean(a.comments_enabled),
      reviewNote: a.review_note || '',
      scheduled: a.detail_state ? Boolean(a.scheduled) : a.starts_at > now(),
      format: formatOf(a), dismissible: dismissibleOf(a), bannerPlacement: placementOf(a), formatting: formattingOf(a),
    };
  }

  // Formatting is stored as styled text runs, never as HTML.
  function cleanFormatting(input) {
    if (!Array.isArray(input) || input.length > 2000) bad('The text formatting is invalid.');
    const runs = [];
    for (const run of input) {
      if (!isObject(run) || typeof run.text !== 'string') bad('The text formatting is invalid.');
      const text = run.text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
      if (!text) continue;
      const style = { bold: run.bold === true, italic: run.italic === true, underline: run.underline === true };
      const last = runs.at(-1);
      if (last && last.bold === style.bold && last.italic === style.italic && last.underline === style.underline) last.text += text;
      else runs.push({ text, ...style });
    }
    while (runs.length) {
      runs[0].text = runs[0].text.trimStart();
      if (runs[0].text) break;
      runs.shift();
    }
    while (runs.length) {
      const last = runs.at(-1);
      last.text = last.text.trimEnd();
      if (last.text) break;
      runs.pop();
    }
    return runs.map((r) => ({ text: r.text, ...(r.bold ? { bold: true } : {}), ...(r.italic ? { italic: true } : {}), ...(r.underline ? { underline: true } : {}) }));
  }

  function styledField(source, previous, key, formatKey, name, max, required) {
    if (source[formatKey] !== undefined) {
      const runs = cleanFormatting(source[formatKey]);
      const text = str(runs.map((r) => r.text).join(''), name, max, { required });
      return { [key]: text, ...(runs.some((r) => r.bold || r.italic || r.underline) ? { [formatKey]: runs } : {}) };
    }
    const text = str(source[key], name, max, { required });
    if (previous && previous[key] === text && Array.isArray(previous[formatKey]) && previous[formatKey].length) {
      return { [key]: text, [formatKey]: previous[formatKey] };
    }
    return { [key]: text };
  }

  async function save(ctx, target = null) {
    const { db, user, env, request } = ctx;
    requireCheck(user, isTeam);
    const body = await bodyOf(request, ANNOUNCEMENT_BODY_LIMIT);
    const publisher = canPublishAnnouncements(user);
    const previous = target ? await get(db, target) : null;
    if (previous && !publisher && !ownDraft(user, previous)) fail(403, 'forbidden', 'You can edit only your own drafts.');
    checkRevision(previous, body);
    const old = previous ? currentValues(previous) : null;
    const action = body.action || 'draft';
    if (!['draft', 'submit', 'publish', 'schedule', 'save'].includes(action)) bad('Choose how to save the announcement.');
    if (!publisher && !['draft', 'submit'].includes(action)) {
      fail(403, 'forbidden', 'Developers and moderators can save drafts and submit them for approval.');
    }
    await limit(db, user, 'announcement-save', 60);

    const blocks = await validateBlocks(db, body.blocks, user, previous);
    let format = body.format;
    if (format === undefined) {
      // Older clients do not send a format.
      if (blocks.length) format = 'media';
      else if (old?.format === 'note') format = 'note';
      else if (old?.format === 'media' && (body.blocks === undefined || !(body.title ?? old.title))) format = 'media';
      else format = 'message';
    } else if (!FORMATS.includes(format)) bad('Choose an announcement format.');
    if (format !== 'media' && blocks.length) bad('Choose Media and content to add content elements.');
    const title = format === 'note' ? '' : str(body.title ?? old?.title, 'Title', 120, { required: format === 'message' });
    let text = str(body.body !== undefined ? body.body : old?.body, format === 'note' ? 'Short note' : 'Message', format === 'note' ? NOTE_LIMIT : 5000);
    let formatting = [];
    if (body.formatting !== undefined) {
      formatting = cleanFormatting(body.formatting);
      text = str(formatting.map((r) => r.text).join(''), format === 'note' ? 'Short note' : 'Message', format === 'note' ? NOTE_LIMIT : 5000);
    } else if (old && old.format === format && old.body === text) formatting = old.formatting || [];
    if (format === 'note' && !text) bad('Write the short note.');
    if (!formatting.some((r) => r.bold || r.italic || r.underline)) formatting = [];
    const kind = body.kind ?? old?.kind ?? 'info';
    const audience = body.audience ?? old?.audience ?? 'all';
    if (!['info', 'warning', 'maintenance'].includes(kind)) bad('Choose a valid announcement type.');
    if (!['all', 'signed-in', 'signed-out'].includes(audience)) bad('Choose a valid audience.');
    if (format === 'message' && !text) bad('Write the message.');
    if (!text && !blocks.length) bad('Add text or at least one content element.');
    const time = now();
    let state;
    let startsAt;
    let scheduled = false;
    const endsAt = parseDate(body.endsAt !== undefined ? body.endsAt : old?.endsAt, 'Expiration date');

    if (action === 'publish') {
      state = 'published';
      startsAt = previous && old.state === 'published' && old.startsAt <= time && body.keepStart !== false ? old.startsAt : time;
    } else if (action === 'schedule') {
      state = 'published';
      startsAt = parseDate(body.startsAt, 'Publication date');
      if (!startsAt || startsAt <= time) bad('Choose a future publication date and time.');
      scheduled = true;
    } else if (action === 'save') {
      if (!previous) bad('Choose how to save the announcement.');
      state = old.state;
      if (state === 'archived') fail(409, 'invalid_status', 'Restore this archived announcement before editing it.');
      startsAt = old.startsAt;
      scheduled = old.scheduled;
      if (body.startsAt !== undefined && body.startsAt !== null && body.startsAt !== '') {
        const requested = parseDate(body.startsAt, 'Publication date');
        if (requested !== old.startsAt) {
          if (state === 'published' && old.startsAt > time && requested <= time) bad('Choose a future publication date and time, or publish now.');
          startsAt = requested;
        }
      }
    } else {
      state = action === 'submit' ? 'pending' : 'draft';
      if (previous && !['draft', 'pending'].includes(old.state)) {
        fail(409, 'invalid_status', 'Unpublish this announcement before saving it as a draft.');
      }
      const proposed = parseDate(body.startsAt, 'Publication date');
      startsAt = proposed || time;
      scheduled = Boolean(proposed);
    }
    if (endsAt && endsAt <= startsAt) bad('The expiration date must be after the publication date.');
    if (state === 'published' && endsAt && endsAt <= time && !(action === 'save' && old?.endsAt === endsAt)) {
      bad('Choose an expiration date in the future.');
    }
    if (!previous) {
      const count = await db.first('SELECT COUNT(*) AS n FROM community_announcements');
      if (count.n >= 1000) fail(429, 'limit_reached', 'Delete an older announcement before adding another.');
    }

    const announcementId = target || id();
    const mediaIds = blocks.filter((b) => b.mediaId).map((b) => b.mediaId);
    const existingMedia = previous ? await db.all('SELECT * FROM announcement_media WHERE announcement_id=?', announcementId) : [];
    const removed = existingMedia.filter((m) => !mediaIds.includes(m.id));

    if (state === 'published' && startsAt <= time && (!endsAt || endsAt > time)) {
      for (const mediaId of mediaIds) {
        const m = await db.first('SELECT * FROM announcement_media WHERE id=?', mediaId);
        if (m && !await setShared(env, db, m, true)) shareFailure(m);
      }
    }

    const dismissible = bool(body.dismissible, 'Closable banner', old?.dismissible ?? true);
    const bannerPlacement = body.bannerPlacement ?? old?.bannerPlacement ?? 'all';
    if (!PLACEMENTS.includes(bannerPlacement)) bad('Choose where to show the banner.');
    const banner = bool(body.banner, 'Banner', old?.banner ?? false);
    const commentsEnabled = bool(body.commentsEnabled, 'Comments', old?.commentsEnabled ?? true);
    const values = {
      title, body: text, kind, audience, startsAt, endsAt, state, blocks, scheduled,
      format, formatting, dismissible, bannerPlacement,
      banner: format === 'note' ? true : banner,
      pinned: bool(body.pinned, 'Pinned', old?.pinned ?? false),
      commentsEnabled: format === 'note' ? false : commentsEnabled,
      reviewNote: action === 'submit' ? '' : old?.reviewNote || '',
    };
    const mediaJson = JSON.stringify(mediaIds);
    const extra = [
      [`UPDATE announcement_media SET announcement_id=NULL WHERE announcement_id=? AND id NOT IN (SELECT value FROM json_each(?)) AND /*guard*/`, announcementId, mediaJson],
      [`UPDATE announcement_media SET announcement_id=? WHERE id IN (SELECT value FROM json_each(?)) AND (announcement_id IS NULL OR announcement_id=?) AND /*guard*/`, announcementId, mediaJson, announcementId],
    ];
    const pollIds = blocks.filter((b) => b.type === 'poll').map((b) => b.id);
    extra.push([`DELETE FROM announcement_votes WHERE announcement_id=? AND block_id NOT IN (SELECT value FROM json_each(?)) AND /*guard*/`, announcementId, JSON.stringify(pollIds)]);
    await commit(db, previous, announcementId, values, extra, user, previous ? 'edit' : action, announcementLabel(title, text));
    for (const m of removed) await setShared(env, db, m, false);
    // If an active announcement was rescheduled into the future, keep its media private.
    if (state === 'published' && startsAt > time) await hideMedia(env, db, announcementId);
    return json({ announcement: await present(db, await get(db, announcementId), user) }, previous ? 200 : 201);
  }

  async function changeState(ctx, target) {
    const { db, user, env, request } = ctx;
    requireCheck(user, isTeam);
    const body = await bodyOf(request);
    const a = await get(db, target);
    const publisher = canPublishAnnouncements(user);
    const action = body.action;
    checkRevision(a, body);
    await limit(db, user, 'announcement-save', 60);
    const values = currentValues(a);
    const time = now();

    if (!publisher) {
      const allowed = ownDraft(user, a) && ['submit', 'withdraw', 'delete'].includes(action);
      if (!allowed) fail(403, 'forbidden', 'Only the owner or an administrator can manage published announcements.');
    }
    if (action === 'delete') {
      await hideMedia(env, db, target);
      await db.batch([
        ...deleteAnnouncementData(target),
        ['DELETE FROM community_announcements WHERE id=?', target],
        audit(user, 'announcement-delete', 'announcement', target, announcementLabel(a.title, a.body)),
      ]);
      return json({ ok: true });
    }
    if (action === 'notify') {
      if (!active(a, time) || !values.banner || !values.dismissible) {
        fail(409, 'invalid_status', 'Only published announcements with a closable banner can be notified again.');
      }
      await commit(db, a, target, values, [
        [`INSERT INTO announcement_notifications (announcement_id,notified_at) SELECT ?,? WHERE /*guard*/
          ON CONFLICT(announcement_id) DO UPDATE SET notified_at=excluded.notified_at`, target, time],
        ['DELETE FROM announcement_reads WHERE announcement_id=? AND /*guard*/', target],
        ['DELETE FROM announcement_dismissals WHERE announcement_id=? AND /*guard*/', target],
      ], user, action, announcementLabel(a.title, a.body));
      return json({ announcement: await present(db, await get(db, target), user), mediaWarning: false });
    }
    if (action === 'submit') {
      if (!['draft', 'pending'].includes(values.state)) fail(409, 'invalid_status', 'Only drafts can be submitted for approval.');
      values.state = 'pending';
      values.reviewNote = '';
    } else if (action === 'withdraw') {
      if (values.state !== 'pending') fail(409, 'invalid_status', 'This announcement is not awaiting approval.');
      values.state = 'draft';
    } else if (action === 'reject') {
      if (values.state !== 'pending') fail(409, 'invalid_status', 'This announcement is not awaiting approval.');
      values.state = 'draft';
      values.reviewNote = str(body.reason, 'Reason', 1000, { required: true });
    } else if (action === 'publish' || action === 'approve') {
      if (values.state === 'archived') fail(409, 'invalid_status', 'Restore this archived announcement before publishing it.');
      if (action === 'approve' && values.state !== 'pending') fail(409, 'invalid_status', 'This announcement is not awaiting approval.');
      if (action === 'approve' && values.scheduled && values.startsAt > time) {
        values.scheduled = true;
      } else {
        values.startsAt = time;
        values.scheduled = false;
      }
      if (values.endsAt && values.endsAt <= time) bad('Edit the announcement and choose a future expiration date before publishing.');
      values.state = 'published';
      values.reviewNote = '';
    } else if (action === 'unpublish') {
      if (values.state !== 'published') fail(409, 'invalid_status', 'This announcement is not published.');
      values.state = 'unpublished';
    } else if (action === 'archive') {
      values.state = 'archived';
    } else if (action === 'restore') {
      if (!['archived', 'unpublished'].includes(values.state)) fail(409, 'invalid_status', 'This announcement cannot be restored as a draft.');
      values.state = 'draft';
    } else bad('Unknown announcement action.');

    if (values.state === 'published' && values.startsAt <= time) await shareFor(env, db, target);
    await commit(db, a, target, values, [], user, action, values.reviewNote || announcementLabel(a.title, a.body));
    let mediaWarning = false;
    if (values.state !== 'published') mediaWarning = (await hideMedia(env, db, target)) > 0;
    return json({ announcement: await present(db, await get(db, target), user), mediaWarning });
  }

  function commentSelect() {
    return `SELECT c.*, ${authorSql('announcement-comment', 'c')} AS author_name,
      ${anonymousSql('announcement-comment', 'c')} AS anonymous, u.suspended
      FROM announcement_comments c JOIN community_users u ON u.id=c.user_id`;
  }
  function commentView(c, user) {
    const mine = Boolean(user && c.user_id === user.id);
    return {
      id: c.id, announcementId: c.announcement_id, kind: c.kind, blockId: c.block_id,
      body: c.body, author: c.author_name, anonymous: Boolean(c.anonymous),
      ...(canModerate(user) && (!c.anonymous || user.role === 'owner') ? { authorId: c.user_id } : {}),
      answer: c.answer, answeredAt: c.answered_at,
      createdAt: c.created_at, updatedAt: c.updated_at, isMine: mine,
      canDelete: Boolean(user && !user.suspended && (mine || canModerate(user))),
    };
  }

  async function comments(ctx, target) {
    const { db, user, method, request, url } = ctx;
    const a = await readableAnnouncement(db, target, user);
    if (method === 'GET') {
      const kind = url.searchParams.get('kind') === 'question' ? 'question' : 'comment';
      const block = url.searchParams.get('block') || '';
      const page = pageOf(url);
      const rows = await db.all(
        `${commentSelect()} WHERE c.announcement_id=? AND c.deleted=0 AND u.suspended=0 AND c.kind=? AND (?='' OR c.block_id=?)
         ORDER BY c.created_at DESC, c.id DESC LIMIT 21 OFFSET ?`, target, kind, block, block, (page - 1) * 20);
      return json({ items: rows.slice(0, 20).map((c) => commentView(c, user)), page, hasMore: rows.length > 20 });
    }
    if (method === 'POST') {
      await interactive(db, target, user);
      const body = await bodyOf(request);
      const kind = body.kind === 'question' ? 'question' : 'comment';
      let blockId = null;
      if (kind === 'comment') {
        if (a.comments_enabled === 0) fail(403, 'comments_disabled', 'Comments are turned off for this announcement.');
      } else {
        const block = JSON.parse(a.blocks || '[]').find((b) => b.type === 'qa' && b.id === body.blockId);
        if (!block || !block.allowQuestions) fail(403, 'questions_disabled', 'Questions are turned off for this announcement.');
        blockId = block.id;
      }
      const text = str(body.body, kind === 'question' ? 'Question' : 'Comment', 2000, { required: true });
      const identity = parseIdentity(body, user);
      await limit(db, user, 'announcement-comments', 30);
      const commentId = id();
      const time = now();
      await db.batch([
        ['INSERT INTO announcement_comments (id,announcement_id,user_id,kind,block_id,body,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',
          commentId, target, user.id, kind, blockId, text, time, time],
        ...identityStatements(db, user, 'announcement-comment', commentId, identity),
      ]);
      return json({ ok: true, id: commentId }, 201);
    }
    fail(404, 'not_found', 'Unknown announcement address.');
  }

  async function commentAction(ctx, commentId, action) {
    const { db, user, request } = ctx;
    requireUser(user);
    const c = await db.first('SELECT * FROM announcement_comments WHERE id=? AND deleted=0', commentId);
    if (!c) fail(404, 'not_found', 'This comment no longer exists.');
    const body = await bodyOf(request);
    const time = now();
    if (action === 'delete') {
      if (c.user_id !== user.id && !canModerate(user)) fail(403, 'forbidden', 'You cannot delete this comment.');
      await limit(db, user, 'announcement-interaction', 120);
      await db.batch([
        ["UPDATE announcement_comments SET deleted=1, body='', answer='', updated_at=? WHERE id=?", time, c.id],
        ["DELETE FROM community_authors WHERE target_type='announcement-comment' AND target_id=?", c.id],
        ["UPDATE announcement_reports SET status='resolved' WHERE comment_id=? AND status='open'", c.id],
        ...(c.user_id !== user.id ? [audit(user, 'announcement-comment-delete', 'announcement', c.announcement_id)] : []),
      ]);
      return json({ ok: true });
    }
    if (action === 'edit') {
      if (c.user_id !== user.id) fail(403, 'forbidden', 'You can edit only your own comments.');
      const a = await interactive(db, c.announcement_id, user);
      if (c.kind === 'comment' && a.comments_enabled === 0) fail(403, 'comments_disabled', 'Comments are turned off for this announcement.');
      const text = str(body.body, 'Comment', 2000, { required: true });
      await limit(db, user, 'announcement-comments', 30);
      await db.run('UPDATE announcement_comments SET body=?, updated_at=? WHERE id=?', text, time, c.id);
      return json({ ok: true });
    }
    if (action === 'answer') {
      requireCheck(user, isTeam);
      if (c.kind !== 'question') bad('Only questions can receive a team answer.');
      await readableAnnouncement(db, c.announcement_id, user);
      const answer = str(body.answer, 'Answer', 2000);
      await limit(db, user, 'announcement-answers', 60);
      await db.batch([
        ['UPDATE announcement_comments SET answer=?, answered_at=? WHERE id=?', answer, answer ? time : null, c.id],
        audit(user, 'announcement-answer', 'announcement', c.announcement_id),
        ...(answer && !c.answer ? [
          ["DELETE FROM community_notifications WHERE user_id=? AND kind='answer' AND ref_id=?", c.user_id, c.id],
          ...notify(c.user_id, user.id, 'answer', { target: c.announcement_id, ref: c.id }),
        ] : []),
      ]);
      return json({ ok: true });
    }
    if (action === 'report') {
      await readableAnnouncement(db, c.announcement_id, user);
      if (!['spam', 'inappropriate', 'privacy', 'other'].includes(body.reason)) bad('Choose a reason for the report.');
      await limit(db, user, 'reports', 20);
      await db.run(`INSERT OR IGNORE INTO announcement_reports (id,announcement_id,comment_id,reporter_id,reason,details,created_at)
        VALUES (?,?,?,?,?,?,?)`, id(), c.announcement_id, c.id, user.id, body.reason, str(body.details, 'Details', 1000), time);
      return json({ ok: true }, 201);
    }
    fail(404, 'not_found', 'Unknown announcement address.');
  }

  async function route(ctx, parts) {
    const { db, env, method, request, url } = ctx;
    let { user } = ctx;
    const target = parts[1];
    const action = parts[2];
    const time = now();

    if (parts.length === 1 && method === 'GET') {
      const page = pageOf(url);
      const audience = user ? 'signed-in' : 'signed-out';
      const q = str(url.searchParams.get('q'), 'Search', 200).toLowerCase();
      const kind = url.searchParams.get('kind') || '';
      if (kind && !['info', 'warning', 'maintenance'].includes(kind)) bad('Choose a valid announcement type.');
      const rows = await db.all(
        `${SELECT} WHERE ${ACTIVE} AND a.audience IN ('all',?)
         AND (?='' OR instr(lower(a.title || ' ' || a.body),?)>0) AND (?='' OR a.kind=?)
         ORDER BY COALESCE(d.pinned,0) DESC, a.starts_at DESC, a.id DESC LIMIT 11 OFFSET ?`,
        time, time, audience, q, q, kind, kind, (page - 1) * 10);
      return json({ version: 1, items: await presentMany(db, rows.slice(0, 10), user), page, hasMore: rows.length > 10, role: user?.role || '' });
    }
    if (parts.length === 1 && method === 'POST') return save(ctx);

    if (parts.length === 2 && target === 'summary' && method === 'GET') {
      const audience = user ? 'signed-in' : 'signed-out';
      const rows = await db.all(
        `SELECT a.id, a.starts_at, a.ends_at, f.format, n.notified_at,
          EXISTS(SELECT 1 FROM announcement_reads r WHERE r.announcement_id=a.id AND r.user_id=?) AS is_read,
          (SELECT x.version FROM announcement_dismissals x WHERE x.announcement_id=a.id AND x.user_id=?) AS dismissed
         FROM community_announcements a LEFT JOIN announcement_formats f ON f.announcement_id=a.id
         LEFT JOIN announcement_notifications n ON n.announcement_id=a.id WHERE ${ACTIVE} AND a.audience IN ('all',?)
         ORDER BY a.starts_at DESC LIMIT 1000`, user?.id || '', user?.id || '', time, time, audience);
      return json({
        version: 1,
        items: rows.map((r) => ({ id: r.id, startsAt: r.starts_at, endsAt: r.ends_at, read: Boolean(r.is_read), ...(r.format === 'note' ? { format: 'note' } : {}),
          ...(r.notified_at ? { notifiedAt: r.notified_at } : {}), ...(r.dismissed ? { dismissed: r.dismissed } : {}) })),
        unread: rows.filter((r) => !r.is_read).length,
      });
    }
    if (parts.length === 2 && target === 'dismiss' && method === 'POST') {
      requireUser(user);
      const body = await bodyOf(request);
      await limit(db, user, 'announcement-dismiss', 300);
      const announcementId = str(body.id, 'Announcement', 100, { required: true });
      const version = str(body.version, 'Announcement version', 40, { required: true });
      const a = await get(db, announcementId);
      if (!a || !active(a, time) || !audienceMatches(a, user)) fail(404, 'not_found', 'This announcement is no longer available.');
      if (!dismissibleOf(a)) bad('This banner cannot be closed.');
      if (a.updated_at === version) {
        await db.run(`INSERT INTO announcement_dismissals (announcement_id,user_id,version,dismissed_at) VALUES (?,?,?,?)
          ON CONFLICT(announcement_id,user_id) DO UPDATE SET version=excluded.version, dismissed_at=excluded.dismissed_at`,
          announcementId, user.id, version, time);
      }
      return json({ ok: true });
    }
    if (parts.length === 2 && target === 'read' && method === 'POST') {
      requireUser(user);
      const body = await bodyOf(request);
      await limit(db, user, 'announcement-read', 300);
      if (body.all === true) {
        await db.run(`INSERT OR IGNORE INTO announcement_reads (announcement_id,user_id,read_at)
          SELECT a.id, ?, ? FROM community_announcements a WHERE ${ACTIVE} AND a.audience IN ('all','signed-in')`, user.id, time, time, time);
      } else {
        if (!Array.isArray(body.ids) || body.ids.length > 100) bad('Choose the announcements you have read.');
        const ids = body.ids.map((v) => str(v, 'Announcement', 100, { required: true }));
        await db.run(`INSERT OR IGNORE INTO announcement_reads (announcement_id,user_id,read_at)
          SELECT a.id, ?, ? FROM community_announcements a WHERE a.id IN (SELECT value FROM json_each(?))
          AND ${ACTIVE} AND a.audience IN ('all','signed-in')`, user.id, time, JSON.stringify(ids), time, time);
      }
      return json({ ok: true });
    }
    if (parts.length === 2 && target === 'manage' && method === 'GET') {
      requireCheck(user, isTeam);
      const page = pageOf(url);
      const filter = url.searchParams.get('status') || '';
      const conditions = [];
      const args = [];
      if (!canPublishAnnouncements(user)) {
        conditions.push("d.author_id=? AND a.enabled=0 AND d.state IN ('draft','pending')");
        args.push(user.id);
      }
      if (filter === 'pending') conditions.push("a.enabled=0 AND d.state='pending'");
      else if (filter === 'draft') conditions.push("a.enabled=0 AND d.state='draft'");
      else if (filter === 'archived') conditions.push("a.enabled=0 AND d.state='archived'");
      else if (filter === 'published') conditions.push('a.enabled=1');
      else if (filter === 'unpublished') conditions.push("a.enabled=0 AND (d.state IS NULL OR d.state IN ('unpublished','published'))");
      else if (filter) bad('Choose a valid status.');
      const rows = await db.all(`${SELECT} ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
        ORDER BY CASE WHEN a.enabled=0 AND d.state='pending' THEN 0 ELSE 1 END, a.updated_at DESC, a.id DESC LIMIT 21 OFFSET ?`,
        ...args, (page - 1) * 20);
      const storage = await ownerStorage(env, user);
      const setting = await db.first("SELECT value FROM community_settings WHERE key='announcementOwnerDrive'");
      return json({
        items: await presentMany(db, rows.slice(0, 20), user), page, hasMore: rows.length > 20,
        storage: { ownerDrive: Boolean(storage?.length), ownerDriveEnabled: setting?.value !== 'false' },
        formats: FORMATS,
        bannerPlacements: PLACEMENTS,
      });
    }
    if (parts.length === 2 && target === 'settings' && method === 'POST') {
      requireCheck(user, (u) => u.role === 'owner');
      const body = await bodyOf(request);
      const enabled = bool(body.ownerDriveEnabled, 'Owner Drive storage', undefined);
      if (typeof enabled !== 'boolean') bad('Choose a media storage setting.');
      await db.batch([
        ["INSERT INTO community_settings (key,value) VALUES ('announcementOwnerDrive',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", String(enabled)],
        audit(user, 'announcement-storage', 'settings', 'announcementOwnerDrive', String(enabled)),
      ]);
      return json({ ok: true });
    }
    if (parts.length === 2 && target === 'moderation' && method === 'GET') {
      requireCheck(user, canModerate);
      const page = pageOf(url);
      const rows = await db.all(
        `SELECT r.*, a.title, a.body FROM announcement_reports r JOIN community_announcements a ON a.id=r.announcement_id
         WHERE r.status='open' ORDER BY r.created_at DESC LIMIT 21 OFFSET ?`, (page - 1) * 20);
      const items = [];
      for (const r of rows.slice(0, 20)) {
        const c = await db.first(`${commentSelect()} WHERE c.id=?`, r.comment_id);
        items.push({
          id: r.id, announcementId: r.announcement_id, title: announcementLabel(r.title, r.body), reason: r.reason,
          details: r.details, createdAt: r.created_at, comment: c ? commentView(c, user) : null,
        });
      }
      return json({ items, page, hasMore: rows.length > 20 });
    }
    if (parts.length === 3 && target === 'moderation' && method === 'POST') {
      requireCheck(user, canModerate);
      const body = await bodyOf(request);
      const report = await db.first('SELECT * FROM announcement_reports WHERE id=?', action);
      if (!report) fail(404, 'not_found', 'This report no longer exists.');
      if (!['remove', 'dismiss'].includes(body.action)) bad('Choose a moderation action.');
      await limit(db, user, 'announcement-interaction', 120);
      const statements = [];
      if (body.action === 'remove') {
        statements.push(
          ["UPDATE announcement_comments SET deleted=1,body='',answer='',updated_at=? WHERE id=?", time, report.comment_id],
          ["DELETE FROM community_authors WHERE target_type='announcement-comment' AND target_id=?", report.comment_id]);
      }
      statements.push(
        ["UPDATE announcement_reports SET status='resolved' WHERE comment_id=? AND status='open'", report.comment_id],
        audit(user, `announcement-report-${body.action}`, 'announcement', report.announcement_id));
      await db.batch(statements);
      return json({ ok: true });
    }
    if (parts.length === 2 && target === 'media' && method === 'POST') return upload(ctx);
    if (parts.length === 3 && target === 'media' && method === 'GET') return serveMedia(ctx, action);
    if (parts.length === 3 && target === 'media' && method === 'POST') {
      // Discard an upload that has not been attached to an announcement.
      requireCheck(user, isTeam);
      const m = await db.first('SELECT * FROM announcement_media WHERE id=?', action);
      if (!m) return json({ ok: true });
      if (m.uploader_id !== user.id || m.announcement_id) fail(403, 'forbidden', 'You cannot remove this file.');
      await setShared(env, db, m, false);
      return json({ ok: true });
    }
    if (parts.length === 4 && target === 'comments' && method === 'POST') return commentAction(ctx, action, parts[3]);

    if (parts.length === 2 && method === 'GET') {
      const a = await readableAnnouncement(db, target, user);
      return json({ announcement: await present(db, a, user), role: user?.role || '' });
    }
    if (parts.length === 3 && method === 'POST' && action === 'edit') return save(ctx, target);
    if (parts.length === 3 && method === 'POST' && action === 'action') return changeState(ctx, target);
    if (parts.length === 3 && action === 'comments') return comments(ctx, target);

    if (parts.length === 3 && method === 'POST' && action === 'reaction') {
      await interactive(db, target, user);
      const body = await bodyOf(request);
      if (body.reaction !== null && !REACTIONS.includes(body.reaction)) bad('Choose a valid reaction.');
      await limit(db, user, 'announcement-interaction', 120);
      if (body.reaction === null) await db.run('DELETE FROM announcement_reactions WHERE announcement_id=? AND user_id=?', target, user.id);
      else await db.run(`INSERT INTO announcement_reactions (announcement_id,user_id,reaction,created_at) VALUES (?,?,?,?)
        ON CONFLICT(announcement_id,user_id) DO UPDATE SET reaction=excluded.reaction`, target, user.id, body.reaction, time);
      return json({ announcement: await present(db, await get(db, target), user) });
    }
    if (parts.length === 3 && method === 'POST' && action === 'vote') {
      const a = await interactive(db, target, user);
      const body = await bodyOf(request);
      const poll = JSON.parse(a.blocks || '[]').find((b) => b.type === 'poll' && b.id === body.blockId);
      if (!poll) fail(404, 'not_found', 'This poll is no longer available.');
      if (poll.closed) fail(409, 'poll_closed', 'This poll is closed.');
      if (!poll.options.some((o) => o.id === body.optionId)) bad('Choose a poll option.');
      await limit(db, user, 'announcement-interaction', 120);
      await db.run(`INSERT INTO announcement_votes (announcement_id,block_id,user_id,option_id,created_at) VALUES (?,?,?,?,?)
        ON CONFLICT(announcement_id,block_id,user_id) DO UPDATE SET option_id=excluded.option_id`,
        target, poll.id, user.id, body.optionId, time);
      return json({ announcement: await present(db, await get(db, target), user) });
    }
    fail(404, 'not_found', 'Unknown announcement address.');
  }

  return { route, hideMedia };
}
