// Learnium 2 Community service. Requires a Cloudflare D1 binding named COMMUNITY_DB.
// Set COMMUNITY_OWNER_EMAIL as a secret to identify the initial owner.

const DEFAULT_CLIENT_ID = '376239237944-9iru463jsmsbsek7h8ln08v1s8ipicg0.apps.googleusercontent.com';
const DEFAULT_ORIGINS = ['https://emesteea.github.io', 'http://localhost:5174', 'http://127.0.0.1:5174'];
const MAX_PACKAGE = 15 * 1024 * 1024;
const DRIVE = 'https://www.googleapis.com/drive/v3';
const CATEGORIES = ['Programming', 'Mathematics', 'Languages', 'Science', 'Games and puzzles', 'Arts and music', 'Business', 'Other'];
const DIFFICULTIES = ['beginner', 'intermediate', 'advanced', 'all'];
const encoder = new TextEncoder();

const SCHEMA = `CREATE TABLE IF NOT EXISTS community_users (
  id TEXT PRIMARY KEY,
  google_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  suspended INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS community_listings (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  module_id TEXT NOT NULL,
  category TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  language TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  source TEXT NOT NULL DEFAULT 'community',
  status TEXT NOT NULL,
  featured INTEGER NOT NULL DEFAULT 0,
  comments_enabled INTEGER NOT NULL DEFAULT 1,
  allow_republish INTEGER NOT NULL DEFAULT 0,
  file_id TEXT NOT NULL,
  checksum TEXT NOT NULL,
  size INTEGER NOT NULL,
  entry_count INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  pending_content TEXT,
  attribution TEXT,
  moderation_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS community_listings_status ON community_listings(status, published_at);
CREATE INDEX IF NOT EXISTS community_listings_owner ON community_listings(owner_id);
CREATE TABLE IF NOT EXISTS community_files (
  file_id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS community_files_listing ON community_files(listing_id);
CREATE TABLE IF NOT EXISTS community_reactions (
  listing_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (listing_id, user_id, kind)
);
CREATE INDEX IF NOT EXISTS community_reactions_user ON community_reactions(user_id, kind);
CREATE TABLE IF NOT EXISTS community_comments (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  parent_id TEXT,
  body TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS community_comments_listing ON community_comments(listing_id, created_at);
CREATE TABLE IF NOT EXISTS community_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  listing_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS community_reports_open ON community_reports(reporter_id, target_type, target_id) WHERE status = 'open';
CREATE TABLE IF NOT EXISTS community_audit (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS community_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS community_limits (
  key TEXT PRIMARY KEY,
  window INTEGER NOT NULL,
  count INTEGER NOT NULL
);
`;

class CommunityError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const fail = (status, code, message) => { throw new CommunityError(status, code, message); };
const bad = (message) => fail(400, 'invalid_request', message);
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const initialized = new WeakMap();
const tokenCache = new Map();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}

function str(value, name, max, { required = false, fallback = '' } = {}) {
  if (value == null) value = fallback;
  if (typeof value !== 'string') bad(`${name} must be text.`);
  const result = value.trim();
  if (required && !result) bad(`${name} is required.`);
  if (result.length > max) bad(`${name} must be ${max} characters or fewer.`);
  return result;
}

function bool(value, name, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') bad(`${name} must be true or false.`);
  return value;
}

async function readBytes(stream, limit, status = 413) {
  if (!stream) return new Uint8Array();
  const reader = stream.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        fail(status, 'too_large', 'The content is too large.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

async function bodyOf(request) {
  const type = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') fail(415, 'invalid_request', 'Expected a JSON request.');
  const bytes = await readBytes(request.body, 65536);
  try {
    const data = JSON.parse(new TextDecoder().decode(bytes) || '{}');
    if (!isObject(data)) throw new Error();
    return data;
  } catch {
    bad('The request body is not valid JSON.');
  }
}

async function hash(value) {
  const bytes = typeof value === 'string' ? encoder.encode(value) : value;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function database(db) {
  const stmt = (sql, args = []) => db.prepare(sql).bind(...args);
  return {
    stmt,
    async first(sql, ...args) { return (await stmt(sql, args).first()) || null; },
    async all(sql, ...args) { return (await stmt(sql, args).all()).results || []; },
    async run(sql, ...args) { return stmt(sql, args).run(); },
    async batch(items) { return db.batch(items.map(([sql, ...args]) => stmt(sql, args))); },
  };
}

async function initialize(db) {
  if (!initialized.has(db)) {
    const statements = SCHEMA.split(';').map((s) => s.trim()).filter(Boolean);
    const promise = db.batch(statements.map((s) => db.prepare(s))).catch((error) => {
      initialized.delete(db);
      throw error;
    });
    initialized.set(db, promise);
  }
  await initialized.get(db);
}

async function googleFetch(url, options = {}) {
  try {
    return await fetch(url, { ...options, redirect: 'manual', signal: AbortSignal.timeout(30000) });
  } catch {
    fail(502, 'upstream_unavailable', 'Could not reach Google Drive. Please try again.');
  }
}

const splitList = (value) => String(value || '').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);

function isConfiguredOwner(user, env) {
  return Boolean(user && (
    splitList(env.COMMUNITY_OWNER_IDS).includes(String(user.google_id || '').toLowerCase()) ||
    (user.email && splitList(env.COMMUNITY_OWNER_EMAIL).includes(user.email.toLowerCase()))
  ));
}

async function authenticate(request, env, db, required = true) {
  const header = request.headers.get('Authorization');
  if (!header) {
    if (required) fail(401, 'sign_in_required', 'Sign in with Google to use this Community feature.');
    return null;
  }
  const match = /^Bearer ([A-Za-z0-9._~+\/-]{1,4096}=*)$/.exec(header);
  if (!match) fail(401, 'unauthorized', 'Your sign-in has expired. Please try again.');
  const token = match[1];
  const client = env.GOOGLE_CLIENT_ID || DEFAULT_CLIENT_ID;
  const key = `${client}:${await hash(token)}`;
  let identity = tokenCache.get(key);
  if (!identity || identity.expires <= Date.now()) {
    const infoResponse = await googleFetch('https://oauth2.googleapis.com/tokeninfo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ access_token: token }).toString(),
    });
    if (!infoResponse.ok) {
      if (infoResponse.status >= 500) fail(502, 'upstream_unavailable', 'Could not verify your Google sign-in. Please try again.');
      fail(401, 'unauthorized', 'Your sign-in has expired. Please try again.');
    }
    const info = await infoResponse.json();
    const scopes = String(info.scope || '').split(/\s+/);
    if ((info.aud !== client && info.azp !== client) || (info.aud && info.aud !== client) ||
        !scopes.some((s) => s === 'https://www.googleapis.com/auth/drive.appdata' || s === 'https://www.googleapis.com/auth/drive.file')) {
      fail(401, 'unauthorized', 'This sign-in was not issued for Learnium.');
    }
    const about = await googleFetch(`${DRIVE}/about?fields=user(permissionId,emailAddress)`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!about.ok) {
      if (about.status === 401) fail(401, 'unauthorized', 'Your sign-in has expired. Please try again.');
      fail(502, 'upstream_unavailable', 'Could not verify your Google account. Please try again.');
    }
    const account = (await about.json()).user;
    if (!account?.permissionId) fail(401, 'unauthorized', 'Could not verify your Google account.');
    identity = {
      googleId: account.permissionId,
      email: typeof account.emailAddress === 'string' ? account.emailAddress : '',
      expires: Date.now() + Math.min(300, Math.max(0, Number(info.expires_in) || 0)) * 1000,
    };
    if (tokenCache.size > 1000) tokenCache.clear();
    tokenCache.set(key, identity);
  }

  let user = await db.first('SELECT * FROM community_users WHERE google_id = ?', identity.googleId);
  if (!user) {
    const userId = id();
    await db.run(
      'INSERT OR IGNORE INTO community_users (id, google_id, display_name, created_at) VALUES (?, ?, ?, ?)',
      userId, identity.googleId, `Learner ${userId.slice(0, 6)}`, now(),
    );
    user = await db.first('SELECT * FROM community_users WHERE google_id = ?', identity.googleId);
  }
  user.email = identity.email;
  user.token = token;
  if (isConfiguredOwner(user, env)) {
    // Record configured ownership so other administrators cannot suspend this account.
    if (user.role !== 'owner' || user.suspended) {
      await db.run("UPDATE community_users SET role='owner', suspended=0 WHERE id=?", user.id);
    }
    user.role = 'owner';
    user.suspended = 0;
  } else if (user.role === 'owner') {
    // Ownership comes only from the server configuration.
    user.role = 'user';
  }
  return user;
}

const isOwner = (u) => u?.role === 'owner';
const canOfficial = (u) => ['owner', 'developer'].includes(u?.role);
const canModerate = (u) => ['owner', 'developer', 'moderator'].includes(u?.role) && u.role !== 'developer';
const isStaff = (u) => ['owner', 'developer', 'moderator'].includes(u?.role);

function requireRole(user, check) {
  if (!user || user.suspended || !check(user)) fail(403, 'forbidden', 'You do not have permission to perform this action.');
}

async function limit(db, user, kind, maximum, period = 3600000) {
  const window = Math.floor(Date.now() / period);
  const key = `${user.id}:${kind}`;
  const row = await db.first(
    `INSERT INTO community_limits (key, window, count) VALUES (?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN community_limits.window = excluded.window THEN community_limits.count + 1 ELSE 1 END,
       window = excluded.window
     RETURNING count`,
    key, window,
  );
  if (row.count > maximum) fail(429, 'rate_limited', 'You have done this too many times. Please wait and try again later.');
}

function audit(user, action, type, target, reason = '') {
  return ['INSERT INTO community_audit (id, actor_id, action, target_type, target_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id(), user.id, action, type, target, reason, now()];
}

function metadata(body, previous = null) {
  const get = (key, column, fallback) => body[key] !== undefined ? body[key] : previous ? previous[column] : fallback;
  const title = str(get('title', 'title', ''), 'Title', 160, { required: true });
  const description = str(get('description', 'description', ''), 'Description', 3000);
  const category = str(get('category', 'category', 'Other'), 'Category', 60);
  const difficulty = str(get('difficulty', 'difficulty', 'beginner'), 'Difficulty', 30);
  const language = str(get('language', 'language', 'English'), 'Language', 40) || 'English';
  if (!CATEGORIES.includes(category)) bad('Choose a valid category.');
  if (!DIFFICULTIES.includes(difficulty)) bad('Choose a valid difficulty.');
  let tags = body.tags !== undefined ? body.tags : previous ? JSON.parse(previous.tags) : [];
  if (!Array.isArray(tags) || tags.length > 8) bad('Add up to 8 tags.');
  tags = [...new Set(tags.map((tag) => str(tag, 'Tag', 30, { required: true }).toLowerCase()))];
  return {
    title, description, category, difficulty, language, tags,
    commentsEnabled: bool(body.commentsEnabled, 'Comments', previous ? Boolean(previous.comments_enabled) : true),
    allowRepublish: bool(body.allowRepublish, 'Republishing', previous ? Boolean(previous.allow_republish) : false),
  };
}

const PUBLIC = `l.status = 'published' AND u.suspended = 0`;

function listingSelect(user) {
  const viewer = user?.id || '';
  return {
    sql: `SELECT l.*, u.display_name AS owner_name, u.suspended AS owner_suspended,
      (SELECT COUNT(*) FROM community_reactions r WHERE r.listing_id = l.id AND r.kind = 'like') AS like_count,
      (SELECT COUNT(*) FROM community_reactions r WHERE r.listing_id = l.id AND r.kind = 'favourite') AS favourite_count,
      (SELECT COUNT(*) FROM community_reactions r WHERE r.listing_id = l.id AND r.kind = 'added') AS added_count,
      (SELECT COUNT(*) FROM community_comments c JOIN community_users cu ON cu.id = c.user_id
        WHERE c.listing_id = l.id AND c.deleted = 0 AND cu.suspended = 0) AS comment_count,
      EXISTS(SELECT 1 FROM community_reactions r WHERE r.listing_id = l.id AND r.kind = 'like' AND r.user_id = ?) AS liked,
      EXISTS(SELECT 1 FROM community_reactions r WHERE r.listing_id = l.id AND r.kind = 'favourite' AND r.user_id = ?) AS favourited
      FROM community_listings l JOIN community_users u ON u.id = l.owner_id`,
    args: [viewer, viewer],
  };
}

function canManage(user, row) {
  if (!user || !row) return false;
  return row.owner_id === user.id || isOwner(user) ||
    (row.source === 'official' && user.role === 'developer') ||
    (row.source === 'community' && user.role === 'moderator');
}

function visible(row) {
  return row && row.status === 'published' && !row.owner_suspended;
}

function present(row, user) {
  const mine = Boolean(user && row.owner_id === user.id);
  const result = {
    id: row.id,
    title: row.title,
    description: row.description,
    moduleId: row.module_id,
    category: row.category,
    difficulty: row.difficulty,
    language: row.language,
    tags: JSON.parse(row.tags || '[]'),
    source: row.source,
    status: row.status,
    creator: { id: row.owner_id, name: row.source === 'official' ? 'Learnium' : row.owner_name },
    version: row.version,
    size: row.size,
    checksum: row.checksum,
    entryCount: row.entry_count,
    likes: Number(row.like_count || 0),
    favourites: Number(row.favourite_count || 0),
    additions: Number(row.added_count || 0),
    comments: Number(row.comment_count || 0),
    liked: Boolean(row.liked),
    favourited: Boolean(row.favourited),
    isMine: mine,
    featured: Boolean(row.featured),
    commentsEnabled: Boolean(row.comments_enabled),
    allowRepublish: Boolean(row.allow_republish),
    attribution: row.attribution ? JSON.parse(row.attribution) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
  };
  if (mine || canManage(user, row)) {
    result.moderationReason = row.moderation_reason;
    result.pendingUpdate = Boolean(row.pending_content);
  }
  if (mine) result.driveFileId = row.file_id;
  return result;
}

async function getListing(db, listingId, user) {
  const select = listingSelect(user);
  const row = await db.first(`${select.sql} WHERE l.id = ? AND l.status != 'deleted'`, ...select.args, listingId);
  if (!row) fail(404, 'not_found', 'This challenge is no longer available.');
  return row;
}

async function readableListing(db, listingId, user) {
  const row = await getListing(db, listingId, user);
  if (!visible(row) && !canManage(user, row)) fail(404, 'not_found', 'This challenge is no longer available.');
  return row;
}

function pageOf(url) {
  const page = Number(url.searchParams.get('page') || 1);
  return Number.isInteger(page) && page > 0 && page <= 10000 ? page : 1;
}

function allowedGoogleHost(url) {
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return ['drive.google.com', 'drive.usercontent.google.com', 'www.googleapis.com', 'docs.google.com'].includes(host) ||
    host.endsWith('.googleusercontent.com');
}

async function publicDownload(fileId, env) {
  const candidates = [];
  if (env.GOOGLE_API_KEY) candidates.push(`${DRIVE}/files/${encodeURIComponent(fileId)}?alt=media&key=${encodeURIComponent(env.GOOGLE_API_KEY)}`);
  candidates.push(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`);
  candidates.push(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}&confirm=t`);
  let lastError;
  for (const candidate of candidates) {
    try {
      let url = new URL(candidate);
      for (let redirects = 0; redirects <= 5; redirects++) {
        if (!allowedGoogleHost(url)) fail(502, 'download_failed', 'Google Drive returned an unexpected download address.');
        const response = await googleFetch(url.href);
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.get('Location');
          await response.body?.cancel();
          if (!location) break;
          url = new URL(location, url);
          continue;
        }
        if (!response.ok) {
          await response.body?.cancel();
          break;
        }
        const bytes = await readBytes(response.body, MAX_PACKAGE);
        return bytes;
      }
    } catch (error) {
      lastError = error;
      if (error.code === 'too_large') throw error;
    }
  }
  if (lastError && lastError.code === 'upstream_unavailable') throw lastError;
  fail(410, 'content_unavailable', 'The creator’s Google Drive file is unavailable. The creator may have removed it or stopped sharing it.');
}

async function verifiedPublicContent(fileId, checksum, env, ctx, attempts = 1) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = cache ? new Request(`https://learnium-community-cache.invalid/${encodeURIComponent(fileId)}/${checksum}`) : null;
  if (cache) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) return new Uint8Array(await cached.arrayBuffer());
    } catch { /* Continue with Google Drive. */ }
  }
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const bytes = await publicDownload(fileId, env);
      if (await hash(bytes) !== checksum) {
        fail(409, 'content_changed', 'The published file in Google Drive has changed or is unavailable. The creator needs to publish it again.');
      }
      if (cache) {
        const put = cache.put(cacheKey, new Response(bytes, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' } })).catch(() => {});
        if (ctx?.waitUntil) ctx.waitUntil(put);
        else await put;
      }
      return bytes;
    } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts) await new Promise((resolve) => setTimeout(resolve, 700));
    }
  }
  throw lastError;
}

async function verifyFile(fileId, user, env, db) {
  if (typeof fileId !== 'string' || !/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) bad('The Google Drive file is invalid.');
  const existing = await db.first('SELECT listing_id FROM community_files WHERE file_id = ?', fileId);
  if (existing) fail(409, 'file_in_use', 'This Google Drive file has already been published. Upload a new copy.');
  const fields = 'id,mimeType,trashed,size,ownedByMe,appProperties,permissions(type,role)';
  const response = await googleFetch(`${DRIVE}/files/${encodeURIComponent(fileId)}?fields=${encodeURIComponent(fields)}`, {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  if (!response.ok) fail(400, 'file_unavailable', 'Learnium could not read the published file in your Google Drive.');
  const file = await response.json();
  if (file.ownedByMe !== true || file.trashed || file.mimeType !== 'application/json' ||
      file.appProperties?.learniumApp !== 'learnium-2-community' || file.appProperties?.kind !== 'challenge') {
    fail(403, 'invalid_file', 'Publish a challenge file created by Learnium in your own Google Drive.');
  }
  if (!file.permissions?.some((p) => p.type === 'anyone' && p.role === 'reader')) {
    bad('The published file must be readable by anyone with its link.');
  }
  if (Number(file.size || 0) > MAX_PACKAGE) fail(413, 'too_large', 'This challenge is larger than 15 MB.');
  const content = await googleFetch(`${DRIVE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  if (!content.ok) fail(400, 'file_unavailable', 'Learnium could not read the published file in your Google Drive.');
  const bytes = await readBytes(content.body, MAX_PACKAGE);
  const checksum = await hash(bytes);
  if (checksum !== file.appProperties.sha256) bad('The Google Drive file failed its integrity check.');
  let pack;
  try { pack = JSON.parse(new TextDecoder().decode(bytes)); } catch { bad('The published file is not valid JSON.'); }
  if (!isObject(pack) || pack.format !== 'learnium-community-challenge' || pack.formatVersion !== 1 ||
      typeof pack.moduleId !== 'string' || !/^[a-z][a-z0-9-]{0,79}$/.test(pack.moduleId) ||
      !Array.isArray(pack.entries) || !pack.entries.length || pack.entries.length > 2000) {
    bad('The published file is not a supported Learnium challenge.');
  }
  let attribution = null;
  if (pack.attribution != null) {
    if (!isObject(pack.attribution)) bad('The challenge attribution is invalid.');
    const originalId = str(pack.attribution.listingId, 'Original challenge', 100, { required: true });
    const original = await db.first('SELECT * FROM community_listings WHERE id = ?', originalId);
    if (original) {
      if (original.owner_id !== user.id && !original.allow_republish) {
        fail(403, 'republish_forbidden', 'The original creator shared this challenge for personal learning only.');
      }
      const originalUser = await db.first('SELECT display_name FROM community_users WHERE id = ?', original.owner_id);
      attribution = {
        listingId: original.id,
        title: original.title,
        creatorName: original.source === 'official' ? 'Learnium' : originalUser?.display_name || 'Learnium learner',
        creatorId: original.owner_id,
        allowRepublish: Boolean(original.allow_republish),
      };
    } else {
      if (pack.attribution.allowRepublish !== true && pack.attribution.creatorId !== user.id) {
        fail(403, 'republish_forbidden', 'The original creator shared this challenge for personal learning only.');
      }
      attribution = {
        listingId: originalId,
        title: str(pack.attribution.title, 'Original title', 200),
        creatorName: str(pack.attribution.creatorName, 'Original creator', 100),
        creatorId: str(pack.attribution.creatorId, 'Original creator', 200),
        allowRepublish: pack.attribution.allowRepublish === true,
      };
    }
  }
  await verifiedPublicContent(fileId, checksum, env, null, 2);
  return { fileId, checksum, size: bytes.byteLength, entryCount: pack.entries.length, moduleId: pack.moduleId, attribution };
}

async function reviewRequired(db) {
  const row = await db.first("SELECT value FROM community_settings WHERE key = 'requireReview'");
  return row?.value === 'true';
}

async function listingFiles(db, listingId) {
  return (await db.all('SELECT file_id FROM community_files WHERE listing_id = ?', listingId)).map((r) => r.file_id);
}

async function browse(db, url, user, admin = false) {
  const p = url.searchParams;
  const where = [];
  const args = [];
  const add = (sql, ...values) => { where.push(sql); args.push(...values); };
  if (!admin) add(PUBLIC);
  else {
    add("l.status != 'deleted'");
    if (user.role === 'developer') add("l.source = 'official'");
    if (p.get('status')) add('l.status = ?', p.get('status'));
  }
  const q = str(p.get('q'), 'Search', 200).toLowerCase();
  if (q) {
    for (const term of q.split(/\s+/).slice(0, 8)) {
      add("instr(lower(l.title || ' ' || l.description || ' ' || l.tags || ' ' || CASE WHEN l.source = 'official' THEN 'Learnium' ELSE u.display_name END), ?) > 0", term);
    }
  }
  for (const [param, column] of [['module', 'module_id'], ['category', 'category'], ['source', 'source']]) {
    if (p.get(param)) add(`l.${column} = ?`, p.get(param));
  }
  if (p.get('difficulty')) {
    if (admin) add('l.difficulty = ?', p.get('difficulty'));
    else add("l.difficulty IN (?, 'all')", p.get('difficulty'));
  }
  if (p.get('language')) add('lower(l.language) = lower(?)', p.get('language'));
  if (p.get('tag')) add('EXISTS (SELECT 1 FROM json_each(l.tags) WHERE json_each.value = ?)', p.get('tag').toLowerCase());
  if (p.get('featured') === '1') add('l.featured = 1');
  const orders = {
    newest: 'l.published_at DESC, l.created_at DESC',
    updated: 'l.updated_at DESC',
    liked: 'like_count DESC, l.published_at DESC',
    added: 'added_count DESC, l.published_at DESC',
    title: 'lower(l.title) ASC',
  };
  const order = orders[p.get('sort')] || orders.newest;
  const page = pageOf(url);
  const size = admin ? 20 : 12;
  const condition = where.join(' AND ');
  const select = listingSelect(user);
  const [rows, count] = await Promise.all([
    db.all(`${select.sql} WHERE ${condition} ORDER BY ${order}, l.id LIMIT ? OFFSET ?`, ...select.args, ...args, size + 1, (page - 1) * size),
    db.first(`SELECT COUNT(*) AS total FROM community_listings l JOIN community_users u ON u.id = l.owner_id WHERE ${condition}`, ...args),
  ]);
  return json({ items: rows.slice(0, size).map((r) => present(r, user)), page, hasMore: rows.length > size, total: Number(count.total) });
}

function self(user) {
  return { user: { id: user.id, displayName: user.display_name, role: user.role, suspended: Boolean(user.suspended) } };
}

async function listingRoute(ctx, listingId, action) {
  const { db, user, method, request, env, url } = ctx;
  if (method === 'GET' && !action) {
    return json({ listing: present(await readableListing(db, listingId, user), user) });
  }
  if (method === 'GET' && action === 'content') {
    const row = await readableListing(db, listingId, user);
    // Moderators can inspect a pending submission that has never been published.
    let fileId = row.file_id;
    let checksum = row.checksum;
    if (url.searchParams.get('pending') === '1') {
      if (!canManage(user, row) || !row.pending_content) fail(404, 'not_found', 'There is no pending update.');
      const pending = JSON.parse(row.pending_content);
      fileId = pending.fileId;
      checksum = pending.checksum;
    }
    const bytes = await verifiedPublicContent(fileId, checksum, env, ctx.execution);
    return new Response(bytes, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Learnium-Checksum': checksum } });
  }
  if (method === 'GET' && action === 'comments') {
    const row = await readableListing(db, listingId, user);
    const page = pageOf(url);
    const size = 20;
    const top = await db.all(
      `SELECT c.id FROM community_comments c JOIN community_users u ON u.id = c.user_id
       WHERE c.listing_id = ? AND c.parent_id IS NULL AND c.deleted = 0 AND u.suspended = 0
       ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ?`, listingId, size + 1, (page - 1) * size);
    const ids = top.slice(0, size).map((c) => c.id);
    let items = [];
    if (ids.length) {
      const marks = ids.map(() => '?').join(',');
      const rows = await db.all(
        `SELECT c.*, u.display_name FROM community_comments c JOIN community_users u ON u.id = c.user_id
         WHERE c.listing_id = ? AND c.deleted = 0 AND u.suspended = 0
         AND (c.id IN (${marks}) OR c.parent_id IN (${marks}))
         ORDER BY c.created_at ASC, c.id ASC`, listingId, ...ids, ...ids);
      const byId = new Map(rows.map((c) => [c.id, c]));
      const ordered = [];
      for (const topId of ids) {
        ordered.push(byId.get(topId));
        ordered.push(...rows.filter((c) => c.parent_id === topId));
      }
      items = ordered.filter(Boolean).map((c) => ({
        id: c.id, listingId: c.listing_id, parentId: c.parent_id, body: c.body,
        author: { id: c.user_id, name: c.display_name },
        createdAt: c.created_at, updatedAt: c.updated_at,
        isMine: user?.id === c.user_id,
        isCreator: c.user_id === row.owner_id,
        canDelete: Boolean(user && (user.id === c.user_id || row.owner_id === user.id || canModerate(user))),
      }));
    }
    return json({ items, page, hasMore: top.length > size });
  }
  if (method !== 'POST') fail(405, 'method_not_allowed', 'Method not allowed.');
  if (!user) fail(401, 'sign_in_required', 'Sign in with Google to use this Community feature.');
  const body = await bodyOf(request);
  // Learners can remove their favourites even after the creator deletes the publication.
  if (action === 'favourite' && body.active === false) {
    const deleted = await db.first("SELECT id FROM community_listings WHERE id=? AND status='deleted'", listingId);
    if (deleted) {
      await db.run("DELETE FROM community_reactions WHERE listing_id=? AND user_id=? AND kind='favourite'", listingId, user.id);
      return json({ listing: null });
    }
  }
  const row = await getListing(db, listingId, user);
  const mine = row.owner_id === user.id;
  const result = async (extra = {}) => json({ listing: present(await getListing(db, listingId, user), user), ...extra });

  if (['like', 'favourite', 'added'].includes(action)) {
    const kind = action === 'added' ? 'added' : action;
    const active = action === 'added' ? true : bool(body.active, 'Active', undefined);
    if (typeof active !== 'boolean') bad('Choose whether to enable this action.');
    if (!active) {
      await db.run('DELETE FROM community_reactions WHERE listing_id = ? AND user_id = ? AND kind = ?', listingId, user.id, kind);
    } else {
      if (!visible(row)) fail(404, 'not_found', 'This challenge is no longer available.');
      await limit(db, user, 'reactions', 300);
      await db.run('INSERT OR IGNORE INTO community_reactions (listing_id, user_id, kind, created_at) VALUES (?, ?, ?, ?)', listingId, user.id, kind, now());
    }
    if (action === 'added') return json({ ok: true });
    const current = await getListing(db, listingId, user);
    return json({ listing: visible(current) || canManage(user, current) ? present(current, user) : null });
  }

  if (action === 'comments') {
    if (!visible(row)) fail(404, 'not_found', 'This challenge is no longer available.');
    if (!row.comments_enabled) fail(403, 'comments_disabled', 'Comments are turned off for this challenge.');
    const text = str(body.body, 'Comment', 2000, { required: true });
    let parentId = null;
    if (body.parentId != null) {
      const parent = await db.first('SELECT * FROM community_comments WHERE id = ? AND listing_id = ? AND deleted = 0', String(body.parentId), listingId);
      if (!parent || parent.parent_id) bad('This comment cannot receive a reply.');
      if (!mine && !canModerate(user) && !(row.source === 'official' && canOfficial(user))) {
        fail(403, 'forbidden', 'Only the creator can reply to comments.');
      }
      parentId = parent.id;
    }
    await limit(db, user, 'comments', 30);
    const commentId = id();
    const time = now();
    await db.run('INSERT INTO community_comments (id, listing_id, user_id, parent_id, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      commentId, listingId, user.id, parentId, text, time, time);
    return json({ comment: { id: commentId, listingId, parentId, body: text, author: { id: user.id, name: user.display_name }, createdAt: time, updatedAt: time, isMine: true, isCreator: mine, canDelete: true } }, 201);
  }

  if (action === 'details') {
    const allowed = mine || isOwner(user) || (row.source === 'official' && user.role === 'developer');
    if (!allowed) fail(403, 'forbidden', 'Only the creator can edit this challenge.');
    const m = metadata(body, row);
    if (row.attribution && m.allowRepublish) {
      const attribution = JSON.parse(row.attribution);
      if (!attribution.allowRepublish) bad('The original creator did not allow further republishing.');
    }
    const statements = [[
      `UPDATE community_listings SET title=?, description=?, category=?, difficulty=?, language=?, tags=?,
       comments_enabled=?, allow_republish=?, updated_at=? WHERE id=?`,
      m.title, m.description, m.category, m.difficulty, m.language, JSON.stringify(m.tags),
      Number(m.commentsEnabled), Number(m.allowRepublish), now(), listingId,
    ]];
    if (!mine) statements.push(audit(user, 'edit-details', 'listing', listingId));
    await db.batch(statements);
    return result();
  }

  if (action === 'delete') {
    if (!mine && !isOwner(user)) fail(403, 'forbidden', 'Only the creator can delete this publication.');
    const files = await listingFiles(db, listingId);
    const statements = [
      ["UPDATE community_listings SET status='deleted', pending_content=NULL, updated_at=? WHERE id=?", now(), listingId],
      ["UPDATE community_reports SET status='resolved' WHERE listing_id=? AND status='open'", listingId],
    ];
    if (!mine) statements.push(audit(user, 'delete', 'listing', listingId));
    await db.batch(statements);
    return json({ ok: true, driveFileIds: mine ? files : [] });
  }

  if (!mine) fail(403, 'forbidden', 'Only the creator can change this publication.');

  if (action === 'content') {
    if (row.status === 'hidden') fail(403, 'hidden', 'This challenge was hidden by a moderator. Contact the Learnium team before updating it.');
    if (body.expectedVersion !== row.version) fail(409, 'conflict', 'This publication changed on another device. Reload it and try again.');
    await limit(db, user, 'publish', 30);
    const content = await verifyFile(body.fileId, user, env, db);
    if (content.moduleId !== row.module_id) bad('An update must use the same discipline as the original challenge.');
    const review = row.source !== 'official' && await reviewRequired(db);
    const time = now();
    const statements = [[
      'INSERT INTO community_files (file_id, listing_id, owner_id, created_at) VALUES (?, ?, ?, ?)',
      content.fileId, listingId, user.id, time,
    ]];
    // Preserve the original attribution across updates.
    const attribution = row.attribution || (content.attribution ? JSON.stringify(content.attribution) : null);
    if (review && row.status === 'published') {
      statements.push([
        'UPDATE community_listings SET pending_content=?, updated_at=? WHERE id=? AND version=? AND status=?',
        JSON.stringify(content), time, listingId, row.version, row.status,
      ]);
    } else {
      const status = review && ['published', 'pending', 'rejected'].includes(row.status) ? 'pending' : row.status;
      statements.push([
        `UPDATE community_listings SET file_id=?, checksum=?, size=?, entry_count=?, version=version+1,
         pending_content=NULL, attribution=?, status=?, updated_at=? WHERE id=? AND version=? AND status=?`,
        content.fileId, content.checksum, content.size, content.entryCount, attribution, status, time,
        listingId, row.version, row.status,
      ]);
    }
    const written = await db.batch(statements);
    if (!written[1]?.meta?.changes) {
      await db.run('DELETE FROM community_files WHERE file_id=?', content.fileId);
      fail(409, 'conflict', 'This publication changed while you were updating it. Reload it and try again.');
    }
    const current = await getListing(db, listingId, user);
    const keep = new Set([current.file_id]);
    if (current.pending_content) keep.add(JSON.parse(current.pending_content).fileId);
    const obsolete = (await listingFiles(db, listingId)).filter((file) => !keep.has(file));
    return json({ listing: present(current, user), previousFileIds: obsolete });
  }

  if (action === 'unpublish') {
    if (row.status === 'hidden') fail(403, 'hidden', 'This challenge is hidden by a moderator.');
    await db.run("UPDATE community_listings SET status='unpublished', pending_content=NULL, updated_at=? WHERE id=? AND status != 'hidden'", now(), listingId);
    return result({ driveFileIds: await listingFiles(db, listingId) });
  }

  if (action === 'republish') {
    if (!['unpublished', 'rejected'].includes(row.status)) fail(409, 'invalid_status', 'This challenge cannot be republished in its current state.');
    await limit(db, user, 'publish', 30);
    const content = await verifyFile(body.fileId, user, env, db);
    if (content.moduleId !== row.module_id) bad('Republish the challenge with the same discipline.');
    const review = row.source !== 'official' && await reviewRequired(db);
    const time = now();
    const written = await db.batch([
      ['INSERT INTO community_files (file_id, listing_id, owner_id, created_at) VALUES (?, ?, ?, ?)', content.fileId, listingId, user.id, time],
      [`UPDATE community_listings SET file_id=?, checksum=?, size=?, entry_count=?, version=version+1,
        status=?, pending_content=NULL, moderation_reason='', updated_at=?, published_at=COALESCE(published_at, ?)
        WHERE id=? AND status=?`,
        content.fileId, content.checksum, content.size, content.entryCount, review ? 'pending' : 'published',
        time, time, listingId, row.status],
    ]);
    if (!written[1]?.meta?.changes) {
      await db.run('DELETE FROM community_files WHERE file_id=?', content.fileId);
      fail(409, 'conflict', 'This publication changed. Reload it and try again.');
    }
    return result();
  }
  fail(404, 'not_found', 'Unknown Community action.');
}

async function createListing(ctx) {
  const { db, user, env, request } = ctx;
  const body = await bodyOf(request);
  const m = metadata(body);
  const official = bool(body.official, 'Official', false);
  if (official) requireRole(user, canOfficial);
  const count = await db.first("SELECT COUNT(*) AS n FROM community_listings WHERE owner_id=? AND status != 'deleted'", user.id);
  if (count.n >= 100) fail(429, 'limit_reached', 'You can have up to 100 Community publications. Delete an older publication to add another.');
  await limit(db, user, 'publish', 30);
  const content = await verifyFile(body.fileId, user, env, db);
  const review = !official && await reviewRequired(db);
  const listingId = id();
  const time = now();
  const allowRepublish = m.allowRepublish && (!content.attribution || content.attribution.allowRepublish);
  const statements = [
    [`INSERT INTO community_listings
      (id, owner_id, title, description, module_id, category, difficulty, language, tags, source, status,
       comments_enabled, allow_republish, file_id, checksum, size, entry_count, attribution, created_at, updated_at, published_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      listingId, user.id, m.title, m.description, content.moduleId, m.category, m.difficulty, m.language,
      JSON.stringify(m.tags), official ? 'official' : 'community', review ? 'pending' : 'published',
      Number(m.commentsEnabled), Number(allowRepublish), content.fileId, content.checksum, content.size,
      content.entryCount, content.attribution ? JSON.stringify(content.attribution) : null, time, time, time],
    ['INSERT INTO community_files (file_id, listing_id, owner_id, created_at) VALUES (?, ?, ?, ?)', content.fileId, listingId, user.id, time],
  ];
  if (official) statements.push(audit(user, 'publish-official', 'listing', listingId));
  await db.batch(statements);
  return json({ listing: present(await getListing(db, listingId, user), user) }, 201);
}

async function adminRoute(ctx, parts) {
  const { db, user, method, request, url } = ctx;
  requireRole(user, isStaff);
  const section = parts[1];
  const target = parts[2];
  const count = async (sql, ...args) => Number((await db.first(sql, ...args)).n);

  if (method === 'GET' && section === 'overview' && !target) {
    const officialOnly = user.role === 'developer';
    const filter = officialOnly ? " AND source='official'" : '';
    const select = listingSelect(user);
    const recent = await db.all(`${select.sql} WHERE l.status != 'deleted' ${officialOnly ? "AND l.source='official'" : ''} ORDER BY l.created_at DESC LIMIT 6`, ...select.args);
    return json({
      stats: {
        users: officialOnly ? 0 : await count('SELECT COUNT(*) AS n FROM community_users'),
        listings: await count(`SELECT COUNT(*) AS n FROM community_listings WHERE status != 'deleted'${filter}`),
        published: await count(`SELECT COUNT(*) AS n FROM community_listings WHERE status='published'${filter}`),
        pending: await count(`SELECT COUNT(*) AS n FROM community_listings WHERE (status='pending' OR pending_content IS NOT NULL) AND status != 'deleted'${filter}`),
        hidden: await count(`SELECT COUNT(*) AS n FROM community_listings WHERE status='hidden'${filter}`),
        comments: officialOnly ? 0 : await count('SELECT COUNT(*) AS n FROM community_comments WHERE deleted=0'),
        openReports: officialOnly ? 0 : await count("SELECT COUNT(*) AS n FROM community_reports WHERE status='open'"),
        additions: await count(`SELECT COUNT(*) AS n FROM community_reactions r JOIN community_listings l ON l.id=r.listing_id WHERE r.kind='added'${officialOnly ? " AND l.source='official'" : ''}`),
      },
      recent: recent.map((r) => present(r, user)),
    });
  }

  if (method === 'GET' && section === 'listings' && !target) {
    if (url.searchParams.get('status') === 'pending') {
      const copy = new URL(url);
      copy.searchParams.delete('status');
      // Include published listings that have an update awaiting review.
      const page = pageOf(url);
      const select = listingSelect(user);
      const filter = `l.status != 'deleted' AND (l.status='pending' OR l.pending_content IS NOT NULL) ${user.role === 'developer' ? "AND l.source='official'" : ''}`;
      const rows = await db.all(`${select.sql} WHERE ${filter} ORDER BY l.updated_at ASC LIMIT 21 OFFSET ?`, ...select.args, (page - 1) * 20);
      return json({ items: rows.slice(0, 20).map((r) => present(r, user)), page, hasMore: rows.length > 20, total: await count(`SELECT COUNT(*) AS n FROM community_listings l WHERE ${filter}`) });
    }
    return browse(db, url, user, true);
  }

  if (method === 'POST' && section === 'listings' && target) {
    const body = await bodyOf(request);
    const row = await getListing(db, target, user);
    requireRole(user, (u) => isOwner(u) ||
      (row.source === 'official' ? u.role === 'developer' : u.role === 'moderator'));
    const action = body.action;
    const reason = str(body.reason, 'Reason', 1000);
    const time = now();
    const statements = [];
    if (action === 'hide' || action === 'reject') {
      if (!reason) bad('Enter a reason so the creator understands this decision.');
      if (action === 'reject' && row.pending_content && row.status === 'published') {
        statements.push(['UPDATE community_listings SET pending_content=NULL, moderation_reason=?, updated_at=? WHERE id=?', reason, time, target]);
      } else {
        statements.push(['UPDATE community_listings SET status=?, pending_content=NULL, moderation_reason=?, updated_at=? WHERE id=?',
          action === 'hide' ? 'hidden' : 'rejected', reason, time, target]);
      }
    } else if (action === 'approve' || action === 'restore') {
      if (action === 'approve' && row.pending_content && row.status === 'published') {
        const p = JSON.parse(row.pending_content);
        const attribution = row.attribution || (p.attribution ? JSON.stringify(p.attribution) : null);
        statements.push([`UPDATE community_listings SET file_id=?, checksum=?, size=?, entry_count=?, version=version+1,
          attribution=?, pending_content=NULL, moderation_reason='', updated_at=? WHERE id=? AND pending_content=?`,
          p.fileId, p.checksum, p.size, p.entryCount, attribution, time, target, row.pending_content]);
      } else {
        const allowed = action === 'approve' ? ['pending'] : ['hidden', 'rejected'];
        if (!allowed.includes(row.status)) fail(409, 'invalid_status', 'This action does not apply to the current state of the challenge.');
        statements.push(["UPDATE community_listings SET status='published', moderation_reason='', updated_at=?, published_at=COALESCE(published_at, ?) WHERE id=? AND status=?",
          time, time, target, row.status]);
      }
    } else if (action === 'feature' || action === 'unfeature') {
      statements.push(['UPDATE community_listings SET featured=? WHERE id=?', action === 'feature' ? 1 : 0, target]);
    } else bad('Unknown moderation action.');
    statements.push(audit(user, action, 'listing', target, reason));
    await db.batch(statements);
    return json({ listing: present(await getListing(db, target, user), user) });
  }

  requireRole(user, canModerate);

  if (method === 'GET' && section === 'reports' && !target) {
    const status = url.searchParams.get('status') === 'resolved' ? 'resolved' : 'open';
    const page = pageOf(url);
    const rows = await db.all(
      `SELECT r.*, u.display_name, l.title, l.status AS listing_status, l.source,
              c.body AS comment_body, c.deleted AS comment_deleted
       FROM community_reports r
       LEFT JOIN community_users u ON u.id=r.reporter_id
       LEFT JOIN community_listings l ON l.id=r.listing_id
       LEFT JOIN community_comments c ON r.target_type='comment' AND c.id=r.target_id
       WHERE r.status=? ORDER BY r.created_at DESC LIMIT 21 OFFSET ?`, status, (page - 1) * 20);
    return json({
      items: rows.slice(0, 20).map((r) => ({
        id: r.id, targetType: r.target_type, targetId: r.target_id, listingId: r.listing_id,
        reason: r.reason, details: r.details, status: r.status, createdAt: r.created_at,
        reporter: { id: r.reporter_id, name: r.display_name || 'Deleted user' },
        target: {
          title: r.title || 'Deleted challenge',
          body: r.target_type === 'comment' ? r.comment_body || '' : '',
          status: r.target_type === 'comment' ? (r.comment_deleted ? 'deleted' : 'visible') : r.listing_status || 'deleted',
        },
      })),
      page, hasMore: rows.length > 20,
    });
  }

  if (method === 'POST' && section === 'reports' && target) {
    const body = await bodyOf(request);
    const report = await db.first('SELECT * FROM community_reports WHERE id=?', target);
    if (!report) fail(404, 'not_found', 'This report no longer exists.');
    const reason = str(body.reason, 'Reason', 1000);
    const statements = [];
    if (body.action === 'remove') {
      const listing = await db.first('SELECT * FROM community_listings WHERE id=?', report.listing_id);
      if (report.target_type === 'listing') {
        if (listing?.source === 'official' && !isOwner(user)) fail(403, 'forbidden', 'Only the owner can hide an official challenge.');
        statements.push(["UPDATE community_listings SET status='hidden', moderation_reason=?, updated_at=? WHERE id=? AND status != 'deleted'",
          reason || 'Hidden after a community report.', now(), report.target_id]);
      } else {
        statements.push(['UPDATE community_comments SET deleted=1, updated_at=? WHERE id=?', now(), report.target_id]);
      }
    } else if (body.action !== 'dismiss') bad('Unknown report action.');
    statements.push(["UPDATE community_reports SET status='resolved' WHERE target_type=? AND target_id=? AND status='open'", report.target_type, report.target_id]);
    statements.push(audit(user, `report-${body.action}`, report.target_type, report.target_id, reason));
    await db.batch(statements);
    return json({ ok: true });
  }

  if (method === 'GET' && section === 'users' && !target) {
    const page = pageOf(url);
    const q = str(url.searchParams.get('q'), 'Search', 100).toLowerCase();
    const rows = await db.all(
      `SELECT u.*, (SELECT COUNT(*) FROM community_listings l WHERE l.owner_id=u.id AND l.status != 'deleted') AS listings
       FROM community_users u WHERE (? = '' OR instr(lower(u.display_name), ?) > 0 OR u.id=?)
       ORDER BY u.created_at DESC LIMIT 21 OFFSET ?`, q, q, q, (page - 1) * 20);
    return json({
      items: rows.slice(0, 20).map((u) => ({
        id: u.id, displayName: u.display_name,
        role: splitList(ctx.env.COMMUNITY_OWNER_IDS).includes(u.google_id.toLowerCase()) ? 'owner' : u.role === 'owner' ? 'user' : u.role,
        suspended: Boolean(u.suspended), createdAt: u.created_at, listings: Number(u.listings),
      })),
      page, hasMore: rows.length > 20,
    });
  }

  if (method === 'POST' && section === 'users' && target) {
    const body = await bodyOf(request);
    const other = await db.first('SELECT * FROM community_users WHERE id=?', target);
    if (!other) fail(404, 'not_found', 'This user no longer exists.');
    const otherOwner = other.role === 'owner' || splitList(ctx.env.COMMUNITY_OWNER_IDS).includes(other.google_id.toLowerCase());
    if (otherOwner || other.id === user.id) fail(403, 'forbidden', 'This account cannot be changed here.');
    const reason = str(body.reason, 'Reason', 1000);
    if (body.action === 'role') {
      requireRole(user, isOwner);
      if (!['user', 'developer', 'moderator'].includes(body.role)) bad('Choose a valid role.');
      await db.batch([
        ['UPDATE community_users SET role=? WHERE id=?', body.role, target],
        audit(user, `role-${body.role}`, 'user', target, reason),
      ]);
    } else if (body.action === 'suspend' || body.action === 'unsuspend') {
      if (!isOwner(user) && other.role !== 'user') fail(403, 'forbidden', 'Only the owner can suspend a team member.');
      if (body.action === 'suspend' && !reason) bad('Enter a reason for suspending this user.');
      await db.batch([
        ['UPDATE community_users SET suspended=? WHERE id=?', body.action === 'suspend' ? 1 : 0, target],
        audit(user, body.action, 'user', target, reason),
      ]);
    } else bad('Unknown user action.');
    return json({ ok: true });
  }

  if (method === 'GET' && section === 'audit' && !target) {
    const page = pageOf(url);
    const rows = await db.all(
      `SELECT a.*, u.display_name FROM community_audit a LEFT JOIN community_users u ON u.id=a.actor_id
       ORDER BY a.created_at DESC, a.id DESC LIMIT 31 OFFSET ?`, (page - 1) * 30);
    return json({
      items: rows.slice(0, 30).map((a) => ({
        id: a.id, actor: { id: a.actor_id, name: a.display_name || 'Deleted user' },
        action: a.action, targetType: a.target_type, targetId: a.target_id, reason: a.reason, createdAt: a.created_at,
      })),
      page, hasMore: rows.length > 30,
    });
  }

  if (section === 'settings' && !target) {
    if (method === 'POST') {
      requireRole(user, isOwner);
      const body = await bodyOf(request);
      const value = bool(body.requireReview, 'Review setting', undefined);
      if (typeof value !== 'boolean') bad('Choose a review setting.');
      await db.batch([
        ["INSERT INTO community_settings (key,value) VALUES ('requireReview',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", String(value)],
        audit(user, value ? 'enable-review' : 'disable-review', 'settings', 'requireReview'),
      ]);
    } else if (method !== 'GET') fail(405, 'method_not_allowed', 'Method not allowed.');
    return json({ settings: { requireReview: await reviewRequired(db) } });
  }
  fail(404, 'not_found', 'Unknown administration action.');
}

async function route(request, env, execution) {
  const url = new URL(request.url);
  const method = request.method;
  const parts = url.pathname.replace(/^\/community\/?/, '').split('/').filter(Boolean).map((part) => {
    try { return decodeURIComponent(part); } catch { return bad('Invalid address.'); }
  });
  if (method === 'GET' && parts[0] === 'health') return json({ ok: true, configured: Boolean(env.COMMUNITY_DB) });
  if (!env.COMMUNITY_DB) fail(503, 'not_configured', 'Community is not available yet. Your personal challenges still work.');
  await initialize(env.COMMUNITY_DB);
  const db = database(env.COMMUNITY_DB);
  const publicRead = method === 'GET' && parts[0] === 'listings';
  const user = await authenticate(request, env, db, !publicRead);
  if (user?.suspended) {
    if (!(method === 'GET' && parts[0] === 'me')) fail(403, 'suspended', 'Your Community account is suspended. Your personal challenges still work.');
  }
  const ctx = { db, user, method, request, env, url, execution };

  if (parts[0] === 'me') {
    // Record configured ownership so other administrators cannot suspend this account.
    if (user.role === 'owner') {
      await db.run("UPDATE community_users SET role='owner', suspended=0 WHERE id=? AND (role != 'owner' OR suspended != 0)", user.id);
    }
    if (parts.length === 1 && method === 'GET') return json(self(user));
    if (parts.length === 1 && method === 'POST') {
      const body = await bodyOf(request);
      const name = str(body.displayName, 'Public display name', 40, { required: true });
      if (name.includes('@')) bad('Choose a public display name without an email address.');
      if (!isStaff(user) && /^(learnium|official|admin|administrator|moderator)$/i.test(name)) bad('Choose a different public display name.');
      await limit(db, user, 'profile', 20);
      await db.run('UPDATE community_users SET display_name=? WHERE id=?', name, user.id);
      user.display_name = name;
      return json(self(user));
    }
    if (parts.length === 2 && parts[1] === 'delete' && method === 'POST') {
      if (isOwner(user)) fail(403, 'forbidden', 'The Community owner account cannot be deleted here.');
      const files = (await db.all('SELECT file_id FROM community_files WHERE owner_id=?', user.id)).map((r) => r.file_id);
      await db.batch([
        ["UPDATE community_listings SET status='deleted', title='', description='', tags='[]', attribution=NULL, pending_content=NULL, moderation_reason='' WHERE owner_id=?", user.id],
        ['DELETE FROM community_comments WHERE user_id=?', user.id],
        ['DELETE FROM community_reactions WHERE user_id=?', user.id],
        ['DELETE FROM community_reports WHERE reporter_id=?', user.id],
        ['DELETE FROM community_files WHERE owner_id=?', user.id],
        ['DELETE FROM community_limits WHERE substr(key, 1, ?) = ?', user.id.length + 1, `${user.id}:`],
        ['DELETE FROM community_users WHERE id=?', user.id],
      ]);
      return json({ ok: true, driveFileIds: files });
    }
  }

  if (parts[0] === 'me' && parts[1] === 'files' && parts.length === 3 && method === 'GET') {
    const file = await db.first('SELECT listing_id FROM community_files WHERE file_id=? AND owner_id=?', parts[2], user.id);
    return json({ registered: Boolean(file) });
  }

  if (parts[0] === 'listings') {
    if (parts.length === 1 && method === 'GET') return browse(db, url, user);
    if (parts.length === 1 && method === 'POST') return createListing(ctx);
    if (parts.length === 2 || parts.length === 3) return listingRoute(ctx, parts[1], parts[2]);
  }

  if (method === 'GET' && parts[0] === 'mine' && parts.length === 1) {
    const select = listingSelect(user);
    const rows = await db.all(`${select.sql} WHERE l.owner_id=? AND l.status != 'deleted' ORDER BY l.updated_at DESC`, ...select.args, user.id);
    return json({ items: rows.map((r) => present(r, user)) });
  }

  if (method === 'GET' && parts[0] === 'favourites' && parts.length === 1) {
    const select = listingSelect(user);
    const rows = await db.all(
      `${select.sql} JOIN community_reactions f ON f.listing_id=l.id AND f.user_id=? AND f.kind='favourite'
       ORDER BY f.created_at DESC`, ...select.args, user.id);
    return json({ items: rows.map((r) => visible(r) ? present(r, user) : { id: r.id, available: false }) });
  }

  if (method === 'POST' && parts[0] === 'comments' && parts.length === 3) {
    const body = await bodyOf(request);
    const comment = await db.first('SELECT * FROM community_comments WHERE id=? AND deleted=0', parts[1]);
    if (!comment) fail(404, 'not_found', 'This comment no longer exists.');
    if (parts[2] === 'edit') {
      if (comment.user_id !== user.id) fail(403, 'forbidden', 'You can edit only your own comments.');
      const listing = await readableListing(db, comment.listing_id, user);
      if (!listing.comments_enabled) fail(403, 'comments_disabled', 'Comments are turned off for this challenge.');
      const text = str(body.body, 'Comment', 2000, { required: true });
      await limit(db, user, 'comments', 30);
      await db.run('UPDATE community_comments SET body=?, updated_at=? WHERE id=?', text, now(), comment.id);
      return json({ ok: true });
    }
    if (parts[2] === 'delete') {
      const listing = await db.first('SELECT owner_id FROM community_listings WHERE id=?', comment.listing_id);
      if (comment.user_id !== user.id && listing?.owner_id !== user.id && !canModerate(user)) {
        fail(403, 'forbidden', 'You cannot delete this comment.');
      }
      const statements = [['UPDATE community_comments SET deleted=1, body=\'\', updated_at=? WHERE id=?', now(), comment.id]];
      if (comment.user_id !== user.id && canModerate(user)) statements.push(audit(user, 'delete-comment', 'comment', comment.id));
      await db.batch(statements);
      return json({ ok: true });
    }
  }

  if (method === 'POST' && parts[0] === 'reports' && parts.length === 1) {
    const body = await bodyOf(request);
    if (!['listing', 'comment'].includes(body.targetType)) bad('Choose what you want to report.');
    if (!['spam', 'inappropriate', 'copyright', 'privacy', 'other'].includes(body.reason)) bad('Choose a reason for the report.');
    const targetId = str(body.targetId, 'Reported content', 100, { required: true });
    let listingId = targetId;
    if (body.targetType === 'comment') {
      const comment = await db.first('SELECT listing_id FROM community_comments WHERE id=? AND deleted=0', targetId);
      if (!comment) fail(404, 'not_found', 'This comment no longer exists.');
      listingId = comment.listing_id;
    }
    await readableListing(db, listingId, user);
    await limit(db, user, 'reports', 20);
    await db.run(
      `INSERT OR IGNORE INTO community_reports (id, reporter_id, target_type, target_id, listing_id, reason, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id(), user.id, body.targetType, targetId, listingId, body.reason, str(body.details, 'Details', 1000), now());
    return json({ ok: true }, 201);
  }

  if (parts[0] === 'admin') return adminRoute(ctx, parts);
  fail(404, 'not_found', 'Unknown Community address.');
}

function allowedOrigins(env) {
  const origins = new Set(DEFAULT_ORIGINS);
  for (const value of String(env.ALLOWED_ORIGINS || '').split(',')) {
    try {
      if (value.trim()) origins.add(new URL(value.trim()).origin);
    } catch { /* Ignore invalid configuration entries. */ }
  }
  return origins;
}

export default {
  async fetch(request, env = {}, execution) {
    env = env || {};
    const origin = request.headers.get('Origin');
    const allowed = origin !== null && allowedOrigins(env).has(origin);
    let response;
    try {
      if ((origin !== null && !allowed) || (request.method === 'POST' && !allowed)) {
        fail(403, 'invalid_origin', 'This website is not allowed to use Community.');
      }
      if (request.method === 'OPTIONS') {
        if (!allowed) fail(403, 'invalid_origin', 'This website is not allowed to use Community.');
        const requested = (request.headers.get('Access-Control-Request-Headers') || '').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);
        if (requested.some((v) => !['authorization', 'content-type'].includes(v))) fail(403, 'invalid_request', 'Request headers are not allowed.');
        response = new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Authorization, Content-Type',
            'Access-Control-Max-Age': '600',
          },
        });
      } else if (!['GET', 'POST'].includes(request.method)) {
        fail(405, 'method_not_allowed', 'Method not allowed.');
      } else {
        response = await route(request, env, execution);
      }
    } catch (error) {
      if (error instanceof CommunityError) response = json({ error: error.code, message: error.message }, error.status);
      else {
        console.error('Community service error:', error?.message || error);
        response = json({ error: 'service_error', message: 'Community could not complete this request. Please try again.' }, 500);
      }
    }
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    response.headers.set('Vary', 'Origin');
    if (allowed) {
      response.headers.set('Access-Control-Allow-Origin', origin);
      response.headers.set('Access-Control-Expose-Headers', 'X-Learnium-Checksum');
    }
    return response;
  },
};
