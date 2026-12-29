// Learnium 2 Community service. Requires a Cloudflare D1 binding named COMMUNITY_DB.
// Owners are registered in admins.js.
import { ADMINS } from './admins.js';
import { createAnnouncementService, deleteAnnouncementData, formatOf, formattingOf, dismissibleOf, placementOf } from './announcements.js';
import { createActivityService } from './activity.js';
import { createNotificationService, notificationCleanup } from './notifications.js';
import {
  AccountError, isAccountSession, communityIdentity, communityDriveToken,
  recordPublicationDrive, rememberLegacyIdentity, initializeAccounts,
} from './accounts.js';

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
CREATE TABLE IF NOT EXISTS community_profiles (
  user_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  name TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, profile_id)
);
CREATE TABLE IF NOT EXISTS community_authors (
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  profile_id TEXT,
  name TEXT NOT NULL,
  anonymous INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (target_type, target_id)
);
CREATE INDEX IF NOT EXISTS community_authors_user ON community_authors(user_id);
CREATE TABLE IF NOT EXISTS community_feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS community_feedback_user ON community_feedback(user_id, created_at);
CREATE INDEX IF NOT EXISTS community_feedback_created ON community_feedback(created_at);
CREATE TABLE IF NOT EXISTS community_feedback_replies (
  id TEXT PRIMARY KEY,
  feedback_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS community_feedback_replies_feedback ON community_feedback_replies(feedback_id, created_at);
CREATE TABLE IF NOT EXISTS community_announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'info',
  audience TEXT NOT NULL DEFAULT 'all',
  starts_at TEXT NOT NULL,
  ends_at TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS community_activity (
  user_id TEXT PRIMARY KEY,
  last_seen TEXT NOT NULL,
  sign_ins INTEGER NOT NULL DEFAULT 0,
  last_sign_in TEXT
);
CREATE TABLE IF NOT EXISTS app_visitors (
  id TEXT PRIMARY KEY,
  first_day TEXT NOT NULL,
  last_day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS app_visitors_last ON app_visitors(last_day);
CREATE TABLE IF NOT EXISTS app_daily_visitors (
  day TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  PRIMARY KEY (day, visitor_id)
);
CREATE TABLE IF NOT EXISTS app_daily_users (
  day TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (day, user_id)
);
CREATE INDEX IF NOT EXISTS app_daily_users_user ON app_daily_users(user_id);
CREATE TABLE IF NOT EXISTS app_metrics (
  day TEXT NOT NULL,
  metric TEXT NOT NULL,
  dimension TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, metric, dimension)
);
CREATE TABLE IF NOT EXISTS community_file_checks (
  listing_id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL,
  status TEXT NOT NULL,
  checked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS announcement_details (
  announcement_id TEXT PRIMARY KEY,
  author_id TEXT,
  state TEXT NOT NULL,
  blocks TEXT NOT NULL DEFAULT '[]',
  banner INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  comments_enabled INTEGER NOT NULL DEFAULT 1,
  review_note TEXT NOT NULL DEFAULT '',
  scheduled INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 1,
  write_token TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS announcement_media (
  id TEXT PRIMARY KEY,
  drive_file_id TEXT NOT NULL UNIQUE,
  uploader_id TEXT NOT NULL,
  storage_account_id TEXT,
  storage TEXT NOT NULL,
  announcement_id TEXT,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  checksum TEXT NOT NULL,
  duration REAL,
  orientation TEXT NOT NULL DEFAULT '',
  shared INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS announcement_media_announcement ON announcement_media(announcement_id);
CREATE TABLE IF NOT EXISTS announcement_reads (
  announcement_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  read_at TEXT NOT NULL,
  PRIMARY KEY (announcement_id, user_id)
);
CREATE INDEX IF NOT EXISTS announcement_reads_user ON announcement_reads(user_id);
CREATE TABLE IF NOT EXISTS announcement_reactions (
  announcement_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reaction TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (announcement_id, user_id)
);
CREATE INDEX IF NOT EXISTS announcement_reactions_user ON announcement_reactions(user_id);
CREATE TABLE IF NOT EXISTS announcement_votes (
  announcement_id TEXT NOT NULL,
  block_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  option_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (announcement_id, block_id, user_id)
);
CREATE INDEX IF NOT EXISTS announcement_votes_user ON announcement_votes(user_id);
CREATE TABLE IF NOT EXISTS announcement_comments (
  id TEXT PRIMARY KEY,
  announcement_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'comment',
  block_id TEXT,
  body TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  answered_at TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS announcement_comments_announcement ON announcement_comments(announcement_id, created_at);
CREATE INDEX IF NOT EXISTS announcement_comments_user ON announcement_comments(user_id);
CREATE TABLE IF NOT EXISTS announcement_reports (
  id TEXT PRIMARY KEY,
  announcement_id TEXT NOT NULL,
  comment_id TEXT NOT NULL,
  reporter_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS announcement_reports_open ON announcement_reports(reporter_id, comment_id) WHERE status='open';
CREATE INDEX IF NOT EXISTS community_comments_user ON community_comments(user_id, created_at);
CREATE INDEX IF NOT EXISTS community_comments_created ON community_comments(created_at);
CREATE INDEX IF NOT EXISTS announcement_comments_created ON announcement_comments(created_at);
CREATE INDEX IF NOT EXISTS community_reports_target ON community_reports(target_type, target_id, status);
CREATE INDEX IF NOT EXISTS announcement_reports_comment ON announcement_reports(comment_id, status);
CREATE INDEX IF NOT EXISTS community_audit_target ON community_audit(target_type, target_id);
CREATE TABLE IF NOT EXISTS announcement_formats (
  announcement_id TEXT PRIMARY KEY,
  format TEXT NOT NULL,
  dismissible INTEGER NOT NULL DEFAULT 1,
  formatting TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS announcement_placements (
  announcement_id TEXT PRIMARY KEY,
  placement TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS announcement_notifications (
  announcement_id TEXT PRIMARY KEY,
  notified_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS announcement_dismissals (
  announcement_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  version TEXT NOT NULL,
  dismissed_at TEXT NOT NULL,
  PRIMARY KEY (announcement_id, user_id)
);
CREATE INDEX IF NOT EXISTS announcement_dismissals_user ON announcement_dismissals(user_id);
CREATE TABLE IF NOT EXISTS community_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  actor_id TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,
  target_id TEXT NOT NULL DEFAULT '',
  ref_id TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS community_notifications_user ON community_notifications(user_id, read_at, created_at);
CREATE INDEX IF NOT EXISTS community_notifications_actor ON community_notifications(actor_id);
CREATE INDEX IF NOT EXISTS community_notifications_created ON community_notifications(created_at);
CREATE TABLE IF NOT EXISTS admin_inbox_seen (
  user_id TEXT PRIMARY KEY,
  seen_at TEXT NOT NULL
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

async function bodyOf(request, maximum = 65536) {
  const type = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') fail(415, 'invalid_request', 'Expected a JSON request.');
  const bytes = await readBytes(request.body, maximum);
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
    (user.email && ADMINS.some((admin) => admin.role === 'owner' && admin.email.toLowerCase() === user.email.toLowerCase())) ||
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
  if (isAccountSession(request)) {
    let result;
    try {
      result = await communityIdentity(request, env);
    } catch (error) {
      if (error instanceof AccountError) fail(error.status, error.code, error.message);
      throw error;
    }
    const user = result.user;
    user.email = result.account.email;
    user.learniumAccount = result.account.id;
    user.token = null;
    return applyOwner(user, env, db);
  }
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

  const accounts = await initializeAccounts(env);
  await rememberLegacyIdentity(env, identity);
  const migrated = await accounts.first('SELECT * FROM learnium_accounts WHERE legacy_drive_id = ?', identity.googleId);
  let user = migrated?.community_user_id
    ? await db.first('SELECT * FROM community_users WHERE id = ?', migrated.community_user_id)
    : null;
  if (!user) user = await db.first('SELECT * FROM community_users WHERE google_id = ?', identity.googleId);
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
  return applyOwner(user, env, db);
}

async function applyOwner(user, env, db) {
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
const isAdmin = (u) => ['owner', 'administrator'].includes(u?.role);
const canOfficial = (u) => ['owner', 'administrator', 'developer'].includes(u?.role);
const canModerate = (u) => ['owner', 'administrator', 'moderator'].includes(u?.role);
const isStaff = (u) => ['owner', 'administrator', 'developer', 'moderator'].includes(u?.role);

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

const anonymousName = (userId) => `Learner ${String(userId).slice(0, 6)}`;
const isGeneratedName = (user) => user.display_name === anonymousName(user.id);

function publicName(value) {
  const name = str(value, 'Profile name', 40, { required: true }).replace(/\s+/g, ' ');
  if (name.includes('@')) bad('Choose a profile name without an email address.');
  return name;
}

function checkReserved(name, user) {
  if (!isStaff(user) && /^(learnium|official|admin|administrator|moderator)$/i.test(name)) bad('Choose a different profile name.');
}

// SQL expression for the name shown on a publication, comment, or feedback message.
function authorSql(type, alias, userAlias = 'u') {
  return `COALESCE((SELECT CASE WHEN a.anonymous=1 THEN a.name ELSE COALESCE(p.name, a.name) END
    FROM community_authors a LEFT JOIN community_profiles p ON p.user_id=a.user_id AND p.profile_id=a.profile_id
    WHERE a.target_type='${type}' AND a.target_id=${alias}.id), ${userAlias}.display_name)`;
}
function actualNameSql(alias = 'u') {
  return `COALESCE((SELECT p.name FROM community_profiles p WHERE p.user_id=${alias}.id ORDER BY p.updated_at DESC LIMIT 1), ${alias}.display_name)`;
}
function anonymousSql(type, alias) {
  return `COALESCE((SELECT a.anonymous FROM community_authors a WHERE a.target_type='${type}' AND a.target_id=${alias}.id), 0)`;
}

function parseIdentity(body, user) {
  if (body.identity === undefined) return null;
  const value = body.identity;
  if (!isObject(value)) bad('Choose how your name is shown.');
  const anonymous = bool(value.anonymous, 'Anonymous', false);
  if (anonymous) return { anonymous: true, profileId: null, name: `Learner ${id().slice(0, 6)}` };
  const profileId = str(value.profileId, 'Profile', 80, { required: true });
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(profileId)) bad('The profile is invalid.');
  const name = publicName(value.name);
  if (name.toLowerCase() === 'my profile') bad('Choose a name for your profile before sharing.');
  checkReserved(name, user);
  return { anonymous: false, profileId, name };
}

function identityStatements(db, user, type, target, identity) {
  if (!identity) return [];
  const statements = [];
  if (!identity.anonymous) {
    statements.push([
      `INSERT INTO community_profiles (user_id, profile_id, name, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, profile_id) DO UPDATE SET name=excluded.name, updated_at=excluded.updated_at`,
      user.id, identity.profileId, identity.name, now(),
    ]);
    // Existing content that still uses a generated name adopts the profile name.
    if (isGeneratedName(user)) {
      statements.push(
        [`INSERT OR IGNORE INTO community_authors (target_type,target_id,user_id,profile_id,name,anonymous)
          SELECT 'listing', id, owner_id, ?, ?, 0 FROM community_listings
          WHERE owner_id=? AND status!='deleted' AND source='community'`, identity.profileId, identity.name, user.id],
        [`INSERT OR IGNORE INTO community_authors (target_type,target_id,user_id,profile_id,name,anonymous)
          SELECT 'comment', id, user_id, ?, ?, 0 FROM community_comments
          WHERE user_id=? AND deleted=0`, identity.profileId, identity.name, user.id],
        [
          'UPDATE community_users SET display_name=? WHERE id=? AND display_name=?',
          identity.name, user.id, anonymousName(user.id),
        ],
      );
    }
  }
  statements.push([
    `INSERT INTO community_authors (target_type, target_id, user_id, profile_id, name, anonymous) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(target_type, target_id) DO UPDATE SET profile_id=excluded.profile_id,
       name=CASE WHEN excluded.anonymous=1 AND community_authors.anonymous=1 THEN community_authors.name ELSE excluded.name END,
       anonymous=excluded.anonymous`,
    type, target, user.id, identity.profileId, identity.name, Number(identity.anonymous),
  ]);
  return statements;
}

async function authorOf(db, type, target) {
  return db.first(
    `SELECT a.*, CASE WHEN a.anonymous=1 THEN a.name ELSE COALESCE(p.name, a.name) END AS shown_name
     FROM community_authors a LEFT JOIN community_profiles p ON p.user_id=a.user_id AND p.profile_id=a.profile_id
     WHERE a.target_type=? AND a.target_id=?`, type, target);
}

const PUBLIC = `l.status = 'published' AND u.suspended = 0`;

function listingSelect(user) {
  const viewer = user?.id || '';
  return {
    sql: `SELECT l.*, ${authorSql('listing', 'l')} AS owner_name, ${anonymousSql('listing', 'l')} AS anonymous, ${actualNameSql('u')} AS account_name, u.suspended AS owner_suspended,
      (SELECT a.profile_id FROM community_authors a WHERE a.target_type='listing' AND a.target_id=l.id) AS author_profile_id,
      (SELECT a.name FROM community_authors a WHERE a.target_type='listing' AND l.attribution IS NOT NULL
        AND a.target_id=json_extract(l.attribution, '$.listingId') AND a.anonymous=1) AS attribution_anonymous,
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
  return row.owner_id === user.id || isAdmin(user) ||
    (row.source === 'official' && user.role === 'developer') ||
    (row.source === 'community' && user.role === 'moderator');
}

function visible(row) {
  return row && row.status === 'published' && !row.owner_suspended;
}

function presentAttribution(row) {
  const attribution = JSON.parse(row.attribution);
  if (row.attribution_anonymous) {
    return { ...attribution, creatorName: row.attribution_anonymous, creatorId: `anonymous-${attribution.listingId}` };
  }
  return attribution;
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
    creator: {
      id: row.anonymous && !mine && !isOwner(user) ? `anonymous-${row.id}` : row.owner_id,
      name: row.source === 'official' ? 'Learnium' : row.owner_name,
    },
    anonymous: Boolean(row.anonymous),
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
    attribution: row.attribution ? presentAttribution(row) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
  };
  if (mine || canManage(user, row)) {
    result.moderationReason = row.moderation_reason;
    result.pendingUpdate = Boolean(row.pending_content);
  }
  if (mine) {
    result.driveFileId = row.file_id;
    result.authorProfileId = row.author_profile_id || '';
  }
  if (row.anonymous && isOwner(user)) result.actualAuthor = { id: row.owner_id, name: row.account_name };
  if (row.source === 'official' && !row.anonymous && canModerate(user) && !user.suspended && row.account_name) {
    result.publisher = { id: row.owner_id, name: row.account_name };
  }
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
  if (user.learniumAccount && !user.token) {
    try {
      user.token = await communityDriveToken(env, user.learniumAccount);
    } catch (error) {
      if (error instanceof AccountError || error.code === 'reconnect_required') {
        fail(409, 'drive_required', 'Connect your Google Drive before publishing to Community.');
      }
      throw error;
    }
  }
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
      const originalAuthor = await authorOf(db, 'listing', original.id);
      const hidden = Boolean(originalAuthor?.anonymous) && original.source !== 'official';
      attribution = {
        listingId: original.id,
        title: original.title,
        creatorName: original.source === 'official' ? 'Learnium' : originalAuthor?.shown_name || originalUser?.display_name || 'Learnium learner',
        creatorId: hidden ? `anonymous-${original.id}` : original.owner_id,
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
  if (user.learniumAccount) await recordPublicationDrive(env, user.learniumAccount, fileId);
  return { fileId, checksum, size: bytes.byteLength, entryCount: pack.entries.length, moduleId: pack.moduleId, attribution };
}

async function reviewRequired(db) {
  const row = await db.first("SELECT value FROM community_settings WHERE key = 'requireReview'");
  return row?.value === 'true';
}

const DEFAULT_BRANDING = { name: 'Learnium 2', tagline: 'Multi-Learning Platform', logo: '' };
const BRAND_LOGO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const MAX_BRAND_LOGO = 160000;

async function readBranding(db) {
  const rows = await db.all("SELECT key, value FROM community_settings WHERE key IN ('siteName', 'siteTagline', 'siteLogo')");
  const values = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  const logo = typeof values.siteLogo === 'string' && values.siteLogo.length <= MAX_BRAND_LOGO && BRAND_LOGO.test(values.siteLogo) ? values.siteLogo : '';
  return {
    name: values.siteName || DEFAULT_BRANDING.name,
    tagline: values.siteTagline ?? DEFAULT_BRANDING.tagline,
    logo,
  };
}

function brandingInput(body) {
  const name = str(body.name, 'Website name', 40, { required: true });
  const tagline = str(body.tagline, 'Tagline', 80);
  if (body.logo != null && typeof body.logo !== 'string') bad('Logo must be text.');
  const logo = typeof body.logo === 'string' ? body.logo.trim() : '';
  if (logo && (logo.length > MAX_BRAND_LOGO || !BRAND_LOGO.test(logo))) bad('Choose a PNG, JPEG, or WebP logo smaller than about 100 KB.');
  return { name, tagline, logo };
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
      add(`instr(lower(l.title || ' ' || l.description || ' ' || l.tags || ' ' || CASE WHEN l.source = 'official' THEN 'Learnium' ELSE ${authorSql('listing', 'l')} END), ?) > 0`, term);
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
    let bytes;
    try {
      bytes = await verifiedPublicContent(fileId, checksum, env, ctx.execution);
    } catch (error) {
      await recordServerMetric(db, 'file_unavailable', error?.code || 'download_failed');
      throw error;
    }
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
        `SELECT c.*, ${authorSql('comment', 'c')} AS display_name, ${anonymousSql('comment', 'c')} AS anonymous, ${actualNameSql('u')} AS account_name FROM community_comments c JOIN community_users u ON u.id = c.user_id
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
        author: { id: c.anonymous && user?.id !== c.user_id && !isOwner(user) ? `anonymous-${c.id}` : c.user_id, name: c.display_name },
        anonymous: Boolean(c.anonymous),
        ...(c.anonymous && isOwner(user) ? { actualAuthor: { id: c.user_id, name: c.account_name } } : {}),
        createdAt: c.created_at, updatedAt: c.updated_at,
        isMine: user?.id === c.user_id,
        isCreator: c.user_id === row.owner_id && !c.anonymous && !row.anonymous,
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
      const insert = ['INSERT OR IGNORE INTO community_reactions (listing_id, user_id, kind, created_at) VALUES (?, ?, ?, ?)', listingId, user.id, kind, now()];
      if (kind === 'like') await db.batch([insert, ...notifications.notifyLike(row, user)]);
      else await db.run(...insert);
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
    let parentAuthor = null;
    if (body.parentId != null) {
      const parent = await db.first('SELECT * FROM community_comments WHERE id = ? AND listing_id = ? AND deleted = 0', String(body.parentId), listingId);
      if (!parent || parent.parent_id) bad('This comment cannot receive a reply.');
      if (!mine && !canModerate(user) && !(row.source === 'official' && canOfficial(user))) {
        fail(403, 'forbidden', 'Only the creator can reply to comments.');
      }
      parentId = parent.id;
      parentAuthor = parent.user_id;
    }
    const identity = parseIdentity(body, user);
    await limit(db, user, 'comments', 30);
    const commentId = id();
    const time = now();
    await db.batch([
      ['INSERT INTO community_comments (id, listing_id, user_id, parent_id, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        commentId, listingId, user.id, parentId, text, time, time],
      ...identityStatements(db, user, 'comment', commentId, identity),
      ...notifications.notify(parentAuthor, user.id, 'reply', { target: listingId, ref: commentId }),
      ...(parentAuthor === row.owner_id ? [] : notifications.notify(row.owner_id, user.id, 'comment', { target: listingId, ref: commentId })),
    ]);
    return json({ comment: { id: commentId, listingId, parentId, body: text, author: { id: user.id, name: identity?.name || user.display_name }, anonymous: Boolean(identity?.anonymous), createdAt: time, updatedAt: time, isMine: true, isCreator: mine && !identity?.anonymous && !row.anonymous, canDelete: true } }, 201);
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
    if (body.identity !== undefined) {
      if (!mine) fail(403, 'forbidden', 'Only the creator can change the name shown on this challenge.');
      if (row.source !== 'official') statements.push(...identityStatements(db, user, 'listing', listingId, parseIdentity(body, user)));
    }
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
    const identity = row.source === 'official' ? null : parseIdentity(body, user);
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
    if (identity) await db.batch(identityStatements(db, user, 'listing', listingId, identity));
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
    const identity = row.source === 'official' ? null : parseIdentity(body, user);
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
    if (identity) await db.batch(identityStatements(db, user, 'listing', listingId, identity));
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
  const identity = official ? null : parseIdentity(body, user);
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
  else statements.push(...identityStatements(db, user, 'listing', listingId, identity));
  await db.batch(statements);
  return json({ listing: present(await getListing(db, listingId, user), user) }, 201);
}

async function adminRoute(ctx, parts) {
  const { db, user, method, request, url } = ctx;
  requireRole(user, isStaff);
  const inbox = await notifications.adminRoute(ctx, parts);
  if (inbox) return inbox;
  const activity = await activityRoute(ctx, parts);
  if (activity) return activity;
  const extra = await extraAdminRoute(ctx, parts);
  if (extra) return extra;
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
      const source = user.role === 'developer' ? 'official' : url.searchParams.get('source');
      const filter = `l.status != 'deleted' AND (l.status='pending' OR l.pending_content IS NOT NULL) ${['official', 'community'].includes(source) ? `AND l.source='${source}'` : ''}`;
      const rows = await db.all(`${select.sql} WHERE ${filter} ORDER BY l.updated_at ASC LIMIT 21 OFFSET ?`, ...select.args, (page - 1) * 20);
      return json({ items: rows.slice(0, 20).map((r) => present(r, user)), page, hasMore: rows.length > 20, total: await count(`SELECT COUNT(*) AS n FROM community_listings l WHERE ${filter}`) });
    }
    return browse(db, url, user, true);
  }

  if (method === 'POST' && section === 'listings' && target) {
    const body = await bodyOf(request);
    const row = await getListing(db, target, user);
    requireRole(user, (u) => isAdmin(u) ||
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
    statements.push(audit(user, action, 'listing', target, reason), ...notifications.listingDecision(row, user, action, reason));
    await db.batch(statements);
    return json({ listing: present(await getListing(db, target, user), user) });
  }

  requireRole(user, canModerate);

  if (method === 'GET' && section === 'reports' && !target) {
    const status = url.searchParams.get('status') === 'resolved' ? 'resolved' : 'open';
    const page = pageOf(url);
    const rows = await db.all(
      `SELECT r.*, ${actualNameSql('u')} AS display_name, l.title, l.status AS listing_status, l.source,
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
        if (listing?.source === 'official' && !isAdmin(user)) fail(403, 'forbidden', 'Only the owner or an administrator can hide an official challenge.');
        statements.push(["UPDATE community_listings SET status='hidden', moderation_reason=?, updated_at=? WHERE id=? AND status != 'deleted'",
          reason || 'Hidden after a community report.', now(), report.target_id]);
        if (listing && listing.status !== 'deleted') {
          statements.push(...notifications.listingDecision(listing, user, 'hide', reason || 'Hidden after a community report.'));
        }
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
    const filter = url.searchParams.get('filter') || '';
    const owner = isOwner(user);
    if (owner) await initializeAccounts(ctx.env);
    const conditions = [`(? = '' OR instr(lower(u.display_name), ?) > 0 OR u.id=? OR EXISTS (SELECT 1 FROM community_profiles p WHERE p.user_id=u.id AND instr(lower(p.name), ?) > 0)${owner ? ' OR EXISTS (SELECT 1 FROM learnium_accounts la WHERE la.community_user_id=u.id AND (instr(lower(la.email), ?) > 0 OR instr(lower(la.drive_email), ?) > 0))' : ''})`];
    const args = owner ? [q, q, q, q, q, q] : [q, q, q, q];
    if (filter === 'suspended') conditions.push('u.suspended=1');
    else if (filter === 'team') conditions.push("u.role IN ('owner','administrator','developer','moderator')");
    else if (filter === 'active') { conditions.push('a.last_seen >= ?'); args.push(`${dayOffset(today(), -29)}T00:00:00.000Z`); }
    const order = url.searchParams.get('sort') === 'active' ? 'a.last_seen DESC, u.created_at DESC' : 'u.created_at DESC';
    const rows = await db.all(
      `SELECT u.*, a.last_seen, a.sign_ins,
        (SELECT group_concat(p.name, ', ') FROM community_profiles p WHERE p.user_id=u.id) AS profile_names,
        (SELECT COUNT(*) FROM community_listings l WHERE l.owner_id=u.id AND l.status != 'deleted') AS listings${owner ? ', (SELECT la.email FROM learnium_accounts la WHERE la.community_user_id=u.id LIMIT 1) AS email' : ''}
       FROM community_users u LEFT JOIN community_activity a ON a.user_id=u.id
       WHERE ${conditions.join(' AND ')}
       ORDER BY ${order} LIMIT 21 OFFSET ?`, ...args, (page - 1) * 20);
    return json({
      items: rows.slice(0, 20).map((u) => ({
        id: u.id, displayName: u.profile_names || u.display_name,
        role: splitList(ctx.env.COMMUNITY_OWNER_IDS).includes(u.google_id.toLowerCase()) ? 'owner' : u.role,
        suspended: Boolean(u.suspended), createdAt: u.created_at, listings: Number(u.listings),
        lastSeen: u.last_seen || null, signIns: Number(u.sign_ins || 0),
        ...(owner ? { email: u.email || '' } : {}),
      })),
      page, hasMore: rows.length > 20,
      ...(owner ? { guests: await guestSummary(db) } : {}),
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
      if (!['user', 'administrator', 'developer', 'moderator'].includes(body.role)) bad('Choose a valid role.');
      await db.batch([
        ['UPDATE community_users SET role=? WHERE id=?', body.role, target],
        audit(user, `role-${body.role}`, 'user', target, reason),
        // Reasons for account changes are internal notes and stay in the audit log.
        ...(other.role === body.role ? [] : notifications.notify(target, user.id, 'role', { detail: body.role })),
      ]);
    } else if (body.action === 'suspend' || body.action === 'unsuspend') {
      if (!isOwner(user) && other.role !== 'user') fail(403, 'forbidden', 'Only the owner can suspend a team member.');
      if (body.action === 'suspend' && !reason) bad('Enter a reason for suspending this user.');
      await db.batch([
        ['UPDATE community_users SET suspended=? WHERE id=?', body.action === 'suspend' ? 1 : 0, target],
        audit(user, body.action, 'user', target, reason),
        ...(Boolean(other.suspended) === (body.action === 'suspend') ? []
          : notifications.notify(target, user.id, body.action === 'suspend' ? 'suspended' : 'unsuspended')),
      ]);
    } else bad('Unknown user action.');
    return json({ ok: true });
  }

  if (method === 'GET' && section === 'audit' && !target) {
    const page = pageOf(url);
    const where = [];
    const args = [];
    const q = str(url.searchParams.get('q'), 'Search', 200).toLowerCase();
    const type = str(url.searchParams.get('type'), 'Type', 40);
    if (q) {
      where.push("instr(lower(a.action || ' ' || a.reason || ' ' || a.target_id || ' ' || COALESCE(u.display_name,'')), ?) > 0");
      args.push(q);
    }
    if (type) { where.push('a.target_type=?'); args.push(type); }
    for (const [param, operator] of [['from', '>='], ['to', '<']]) {
      const value = url.searchParams.get(param);
      if (value) {
        if (!validDay(value)) bad('Choose a valid date range.');
        where.push(`a.created_at ${operator} ?`);
        args.push(`${param === 'to' ? dayOffset(value, 1) : value}T00:00:00.000Z`);
      }
    }
    const rows = await db.all(
      `SELECT a.*, COALESCE((SELECT p.name FROM community_profiles p WHERE p.user_id=u.id ORDER BY p.updated_at DESC LIMIT 1), u.display_name) AS display_name
       FROM community_audit a LEFT JOIN community_users u ON u.id=a.actor_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY a.created_at DESC, a.id DESC LIMIT 31 OFFSET ?`, ...args, (page - 1) * 30);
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
    return json({ settings: { requireReview: await reviewRequired(db), branding: await readBranding(db) } });
  }

  if (section === 'branding' && !target) {
    requireRole(user, isOwner);
    if (method === 'POST') {
      const next = brandingInput(await bodyOf(request, 200000));
      await db.batch([
        ["INSERT INTO community_settings (key,value) VALUES ('siteName',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", next.name],
        ["INSERT INTO community_settings (key,value) VALUES ('siteTagline',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", next.tagline],
        ["INSERT INTO community_settings (key,value) VALUES ('siteLogo',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", next.logo],
        audit(user, 'update-branding', 'settings', 'branding', next.name),
      ]);
    } else if (method !== 'GET') fail(405, 'method_not_allowed', 'Method not allowed.');
    return json({ branding: await readBranding(db) });
  }
  fail(404, 'not_found', 'Unknown administration action.');
}

const today = () => new Date().toISOString().slice(0, 10);
const dayOffset = (day, offset) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const metricStatement = (day, metric, dimension = '', count = 1) => [
  `INSERT INTO app_metrics (day, metric, dimension, count) VALUES (?, ?, ?, ?)
   ON CONFLICT(day, metric, dimension) DO UPDATE SET count=app_metrics.count+excluded.count`,
  day, metric, dimension, count,
];

const ANALYTICS_EVENTS = new Set([
  'visit', 'page', 'discipline_open', 'challenge_created', 'community_preview',
  'search', 'search_empty', 'sign_in', 'sign_in_failed', 'sign_out',
  'publish_failed', 'sync_failed', 'error',
]);
const analyticsRate = new Map();
let lastCleanup = '';

function cleanDimension(value, max = 60) {
  if (typeof value !== 'string') return '';
  return value.toLowerCase().replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}

async function recordServerMetric(db, metric, dimension = '') {
  try {
    const [sql, ...args] = metricStatement(today(), metric, dimension);
    await db.run(sql, ...args);
  } catch (error) {
    console.error('Could not record statistics:', error?.message || error);
  }
}

async function recordActivity(db, user, signIn = false) {
  const day = today();
  const time = now();
  const statements = [
    ['INSERT OR IGNORE INTO app_daily_users (day, user_id) VALUES (?, ?)', day, user.id],
    [`INSERT INTO community_activity (user_id, last_seen, sign_ins, last_sign_in) VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET last_seen=excluded.last_seen,
      sign_ins=community_activity.sign_ins+excluded.sign_ins,
      last_sign_in=COALESCE(excluded.last_sign_in, community_activity.last_sign_in)`,
      user.id, time, signIn ? 1 : 0, signIn ? time : null],
  ];
  await db.batch(statements);
}

async function analyticsRoute(ctx) {
  const { db, user, request } = ctx;
  const body = await bodyOf(request);
  const visitor = str(body.visitor, 'Visitor', 80, { required: true });
  if (!/^[a-zA-Z0-9-]{16,80}$/.test(visitor)) bad('The visitor identifier is invalid.');
  if (!Array.isArray(body.events) || body.events.length > 30) bad('Send up to 30 events at a time.');
  const minute = Math.floor(Date.now() / 60000);
  const rateKey = `${visitor}`;
  const previous = analyticsRate.get(rateKey);
  const rate = previous && previous.minute === minute ? previous : { minute, count: 0 };
  rate.count += 1;
  if (analyticsRate.size > 5000) analyticsRate.clear();
  analyticsRate.set(rateKey, rate);
  if (rate.count > 30) fail(429, 'rate_limited', 'Too many statistics events.');

  const day = today();
  const counts = new Map();
  const add = (metric, dimension = '') => {
    const key = JSON.stringify([metric, dimension]);
    counts.set(key, (counts.get(key) || 0) + 1);
  };
  let signIns = 0;
  for (const event of body.events) {
    if (!isObject(event) || !ANALYTICS_EVENTS.has(event.type)) continue;
    let value = cleanDimension(event.value);
    if (value.includes('@')) value = '';
    if (event.type === 'visit') {
      value = '';
      const context = isObject(body.context) ? body.context : {};
      const country = cleanDimension(request.cf?.country || request.headers.get('CF-IPCountry') || '', 2).toUpperCase();
      add('country', /^[A-Z]{2}$/.test(country) ? country : 'Unknown');
      add('language', cleanDimension(context.language, 12) || 'unknown');
      add('device', ['mobile', 'tablet', 'desktop'].includes(context.device) ? context.device : 'unknown');
      add('browser', ['Chrome', 'Edge', 'Firefox', 'Safari', 'Opera', 'Samsung Internet', 'Other'].includes(context.browser) ? context.browser : 'Other');
      add('referrer', cleanDimension(context.referrer, 80) || 'direct');
      add('visitor_type', user ? 'signed in' : 'guest');
    }
    if (event.type === 'sign_in') {
      if (!user) continue;
      signIns += 1;
    }
    add(event.type, value);
  }

  const statements = [];
  if (body.events.length) {
    const known = await db.first('SELECT first_day, last_day FROM app_visitors WHERE id=?', visitor);
    if (!known) {
      statements.push(['INSERT OR IGNORE INTO app_visitors (id, first_day, last_day) VALUES (?, ?, ?)', visitor, day, day]);
      statements.push(['INSERT OR IGNORE INTO app_daily_visitors (day, visitor_id) VALUES (?, ?)', day, visitor]);
      add('new_visitor');
    } else if (known.last_day !== day) {
      statements.push(['UPDATE app_visitors SET last_day=? WHERE id=?', day, visitor]);
      statements.push(['INSERT OR IGNORE INTO app_daily_visitors (day, visitor_id) VALUES (?, ?)', day, visitor]);
    }
    if (counts.has(JSON.stringify(['visit', '']))) {
      add(known ? 'returning_visit' : 'new_visit');
    }
  }
  for (const [key, count] of counts) {
    const [metric, dimension] = JSON.parse(key);
    statements.push(metricStatement(day, metric, dimension, count));
  }
  if (statements.length) await db.batch(statements);
  if (user && body.events.length) {
    if (signIns) await recordActivity(db, user, true);
    else {
      const seen = await db.first('SELECT last_seen FROM community_activity WHERE user_id=?', user.id);
      if (!seen || seen.last_seen.slice(0, 13) !== now().slice(0, 13)) await recordActivity(db, user, false);
    }
  }
  if (lastCleanup !== day) {
    lastCleanup = day;
    const cutoff = dayOffset(day, -90);
    const cleanup = db.batch([
      ['DELETE FROM app_daily_visitors WHERE day < ?', cutoff],
      ['DELETE FROM app_daily_users WHERE day < ?', cutoff],
      ['DELETE FROM app_visitors WHERE last_day < ?', cutoff],
      ['DELETE FROM community_notifications WHERE created_at < ?', cutoff],
      ['DELETE FROM app_metrics WHERE day < ?', dayOffset(day, -730)],
      ['DELETE FROM community_limits WHERE window < ?', Math.floor(Date.now() / 3600000) - 48],
    ]).catch((error) => console.error('Statistics cleanup failed:', error?.message || error));
    if (ctx.execution?.waitUntil) ctx.execution.waitUntil(cleanup);
    else await cleanup;
  }
  return json({ ok: true });
}

function validDay(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

function dateRange(url) {
  const end = url.searchParams.get('to') || today();
  const start = url.searchParams.get('from') || dayOffset(end, -29);
  if (!validDay(start) || !validDay(end) || start > end) bad('Choose a valid date range.');
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1;
  if (days > 366) bad('Choose a date range of up to 366 days.');
  return { start, end, days };
}

async function statistics(ctx) {
  const { db, url } = ctx;
  const { start, end, days } = dateRange(url);
  const from = `${start}T00:00:00.000Z`;
  const until = `${dayOffset(end, 1)}T00:00:00.000Z`;
  const n = async (sql, ...args) => Number((await db.first(sql, ...args))?.n || 0);
  const daily = new Map();
  for (let i = 0; i < days; i++) {
    const day = dayOffset(start, i);
    daily.set(day, { day, visits: 0, visitors: 0, pageViews: 0, signIns: 0, activeUsers: 0, newUsers: 0, publications: 0, additions: 0, comments: 0, feedback: 0 });
  }
  const putDaily = (rows, key) => {
    for (const row of rows) {
      const item = daily.get(row.day);
      if (item) item[key] = Number(row.n || 0);
    }
  };

  const grouped = await db.all(
    `SELECT metric, dimension, SUM(count) AS count FROM app_metrics
     WHERE day >= ? AND day <= ? GROUP BY metric, dimension ORDER BY count DESC`, start, end);
  const totals = {};
  const breakdown = {};
  for (const row of grouped) {
    totals[row.metric] = (totals[row.metric] || 0) + Number(row.count);
    (breakdown[row.metric] ||= []).push({ name: row.dimension, count: Number(row.count) });
  }
  for (const key of Object.keys(breakdown)) breakdown[key] = breakdown[key].slice(0, 15);

  const series = [
    ['visits', "SELECT day, SUM(count) AS n FROM app_metrics WHERE metric='visit' AND day>=? AND day<=? GROUP BY day", [start, end]],
    ['visitors', 'SELECT day, COUNT(*) AS n FROM app_daily_visitors WHERE day>=? AND day<=? GROUP BY day', [start, end]],
    ['pageViews', "SELECT day, SUM(count) AS n FROM app_metrics WHERE metric='page' AND day>=? AND day<=? GROUP BY day", [start, end]],
    ['signIns', "SELECT day, SUM(count) AS n FROM app_metrics WHERE metric='sign_in' AND day>=? AND day<=? GROUP BY day", [start, end]],
    ['activeUsers', 'SELECT day, COUNT(*) AS n FROM app_daily_users WHERE day>=? AND day<=? GROUP BY day', [start, end]],
    ['newUsers', 'SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM community_users WHERE created_at>=? AND created_at<? GROUP BY day', [from, until]],
    ['publications', "SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM community_listings WHERE created_at>=? AND created_at<? GROUP BY day", [from, until]],
    ['additions', "SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM community_reactions WHERE kind='added' AND created_at>=? AND created_at<? GROUP BY day", [from, until]],
    ['comments', 'SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM community_comments WHERE created_at>=? AND created_at<? GROUP BY day', [from, until]],
    ['feedback', 'SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM community_feedback WHERE created_at>=? AND created_at<? GROUP BY day', [from, until]],
  ];
  const results = await db.batch(series.map(([, sql, args]) => [sql, ...args]));
  series.forEach(([key], index) => putDaily(results[index]?.results || [], key));

  const nowDay = today();
  const popular = await db.all(
    `SELECT l.id, l.title, l.module_id, l.source, l.status,
      (SELECT COUNT(*) FROM community_reactions r WHERE r.listing_id=l.id AND r.kind='added' AND r.created_at>=? AND r.created_at<?) AS additions,
      (SELECT COUNT(*) FROM community_reactions r WHERE r.listing_id=l.id AND r.kind='like' AND r.created_at>=? AND r.created_at<?) AS likes,
      (SELECT COUNT(*) FROM community_comments c WHERE c.listing_id=l.id AND c.deleted=0 AND c.created_at>=? AND c.created_at<?) AS comments
     FROM community_listings l WHERE l.status != 'deleted'
     ORDER BY additions DESC, likes DESC, comments DESC, l.created_at DESC LIMIT 10`,
    from, until, from, until, from, until);

  const publications = await db.all(
    `SELECT module_id AS moduleId, source, COUNT(*) AS count FROM community_listings
     WHERE status != 'deleted' AND created_at>=? AND created_at<? GROUP BY module_id, source`, from, until);

  return json({
    range: { from: start, to: end, days },
    summary: {
      visits: totals.visit || 0,
      uniqueVisitors: await n('SELECT COUNT(DISTINCT visitor_id) AS n FROM app_daily_visitors WHERE day>=? AND day<=?', start, end),
      newVisitors: totals.new_visitor || 0,
      returningVisits: totals.returning_visit || 0,
      pageViews: totals.page || 0,
      totalUsers: await n('SELECT COUNT(*) AS n FROM community_users'),
      newUsers: await n('SELECT COUNT(*) AS n FROM community_users WHERE created_at>=? AND created_at<?', from, until),
      signIns: totals.sign_in || 0,
      activeUsers: await n('SELECT COUNT(DISTINCT user_id) AS n FROM app_daily_users WHERE day>=? AND day<=?', start, end),
      dailyActive: await n('SELECT COUNT(*) AS n FROM app_daily_users WHERE day=?', nowDay),
      weeklyActive: await n('SELECT COUNT(DISTINCT user_id) AS n FROM app_daily_users WHERE day>=? AND day<=?', dayOffset(nowDay, -6), nowDay),
      monthlyActive: await n('SELECT COUNT(DISTINCT user_id) AS n FROM app_daily_users WHERE day>=? AND day<=?', dayOffset(nowDay, -29), nowDay),
      publications: await n("SELECT COUNT(*) AS n FROM community_listings WHERE status!='deleted' AND created_at>=? AND created_at<?", from, until),
      additions: await n("SELECT COUNT(*) AS n FROM community_reactions WHERE kind='added' AND created_at>=? AND created_at<?", from, until),
      likes: await n("SELECT COUNT(*) AS n FROM community_reactions WHERE kind='like' AND created_at>=? AND created_at<?", from, until),
      favourites: await n("SELECT COUNT(*) AS n FROM community_reactions WHERE kind='favourite' AND created_at>=? AND created_at<?", from, until),
      comments: await n('SELECT COUNT(*) AS n FROM community_comments WHERE created_at>=? AND created_at<?', from, until),
      feedback: await n('SELECT COUNT(*) AS n FROM community_feedback WHERE created_at>=? AND created_at<?', from, until),
      previews: totals.community_preview || 0,
      challengesCreated: totals.challenge_created || 0,
      disciplineOpens: totals.discipline_open || 0,
      errors: (totals.error || 0) + (totals.sign_in_failed || 0) + (totals.publish_failed || 0) + (totals.sync_failed || 0) + (totals.file_unavailable || 0) + (totals.service_error || 0),
      unavailableFiles: totals.file_unavailable || 0,
    },
    daily: [...daily.values()],
    breakdown,
    totals,
    publications,
    popular: popular.map((p) => ({
      id: p.id, title: p.title, moduleId: p.module_id, source: p.source, status: p.status,
      additions: Number(p.additions), likes: Number(p.likes), comments: Number(p.comments),
    })),
  });
}

const FEEDBACK_TOPICS = ['Suggestion', 'Problem', 'Question', 'Other'];

async function feedbackItems(db, rows, admin = false) {
  if (!rows.length) return [];
  const marks = rows.map(() => '?').join(',');
  const replies = await db.all(
    `SELECT id, feedback_id, body, created_at, read_at FROM community_feedback_replies
     WHERE feedback_id IN (${marks}) ORDER BY created_at ASC`, ...rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id, topic: r.topic, body: r.body, status: r.status,
    createdAt: r.created_at, updatedAt: r.updated_at,
    author: {
      name: r.shown_name || 'Learnium learner',
      anonymous: Boolean(r.anonymous),
      ...(admin ? { id: r.user_id, accountName: r.account_name || 'Deleted user' } : {}),
    },
    replies: replies.filter((reply) => reply.feedback_id === r.id).map((reply) => ({
      id: reply.id, body: reply.body, createdAt: reply.created_at, read: Boolean(reply.read_at),
    })),
  }));
}

const feedbackSelect = () => `SELECT f.*, ${authorSql('feedback', 'f')} AS shown_name,
  ${anonymousSql('feedback', 'f')} AS anonymous, ${actualNameSql('u')} AS account_name
  FROM community_feedback f LEFT JOIN community_users u ON u.id=f.user_id`;

async function feedbackRoute(ctx, parts) {
  const { db, user, method, request, url } = ctx;
  if (parts.length === 1 && method === 'GET') {
    const page = pageOf(url);
    const rows = await db.all(`${feedbackSelect()} WHERE f.user_id=? ORDER BY f.created_at DESC, f.id DESC LIMIT 21 OFFSET ?`, user.id, (page - 1) * 20);
    return json({ items: await feedbackItems(db, rows.slice(0, 20)), page, hasMore: rows.length > 20 });
  }
  if (parts.length === 1 && method === 'POST') {
    const body = await bodyOf(request);
    const topic = str(body.topic, 'Topic', 30, { required: true });
    if (!FEEDBACK_TOPICS.includes(topic)) bad('Choose a feedback topic.');
    const text = str(body.body, 'Message', 3000, { required: true });
    const identity = parseIdentity(body, user);
    await limit(db, user, 'feedback', 10);
    const feedbackId = id();
    const time = now();
    await db.batch([
      ['INSERT INTO community_feedback (id, user_id, topic, body, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        feedbackId, user.id, topic, text, 'new', time, time],
      ...identityStatements(db, user, 'feedback', feedbackId, identity),
    ]);
    return json({ ok: true, id: feedbackId }, 201);
  }
  if (parts.length === 2 && parts[1] === 'read' && method === 'POST') {
    await db.run(
      `UPDATE community_feedback_replies SET read_at=? WHERE read_at IS NULL
       AND feedback_id IN (SELECT id FROM community_feedback WHERE user_id=?)`, now(), user.id);
    return json({ ok: true });
  }
  if (parts.length === 3 && parts[2] === 'delete' && method === 'POST') {
    const row = await db.first('SELECT id FROM community_feedback WHERE id=? AND user_id=?', parts[1], user.id);
    if (!row) fail(404, 'not_found', 'This feedback is no longer available.');
    await db.batch(deleteFeedback(row.id));
    return json({ ok: true });
  }
  fail(404, 'not_found', 'Unknown feedback action.');
}

function deleteFeedback(feedbackId) {
  return [
    ['DELETE FROM community_feedback_replies WHERE feedback_id=?', feedbackId],
    ["DELETE FROM community_authors WHERE target_type='feedback' AND target_id=?", feedbackId],
    ['DELETE FROM community_feedback WHERE id=?', feedbackId],
  ];
}

function presentAnnouncement(a) {
  return {
    id: a.id, title: a.title, body: a.body, kind: a.kind, audience: a.audience,
    startsAt: a.starts_at, endsAt: a.ends_at, enabled: Boolean(a.enabled),
    createdAt: a.created_at, updatedAt: a.updated_at,
  };
}

async function checkPublicFile(fileId) {
  const candidates = [
    `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`,
    `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}&confirm=t`,
  ];
  let unavailable = false;
  for (const candidate of candidates) {
    try {
      let url = new URL(candidate);
      for (let redirects = 0; redirects <= 5; redirects++) {
        if (!allowedGoogleHost(url)) break;
        const response = await googleFetch(url.href);
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.get('Location');
          await response.body?.cancel();
          if (!location) break;
          url = new URL(location, url);
          continue;
        }
        await response.body?.cancel();
        const type = (response.headers.get('Content-Type') || '').toLowerCase();
        if (response.ok && !type.includes('text/html')) return 'available';
        if ([403, 404, 410].includes(response.status) || (response.ok && type.includes('text/html'))) unavailable = true;
        break;
      }
    } catch { /* Try the next download address. */ }
  }
  return unavailable ? 'unavailable' : 'unknown';
}

// Account details for the owner. Credentials and session tokens are never selected.
async function accountDetails(env, db, other) {
  const accounts = await initializeAccounts(env);
  const account = await accounts.first(
    `SELECT id, email, name, drive_id, drive_email, drive_credential IS NOT NULL AS drive_connected, drive_connected_at, created_at
     FROM learnium_accounts WHERE community_user_id=? OR legacy_drive_id=? OR 'learnium:' || id=?
     ORDER BY community_user_id=? DESC LIMIT 1`, other.id, other.google_id, other.google_id, other.id);
  const n = async (sql, ...args) => Number((await db.first(sql, ...args))?.n || 0);
  const counts = {
    comments: await n('SELECT COUNT(*) AS n FROM community_comments WHERE user_id=? AND deleted=0', other.id) +
      await n('SELECT COUNT(*) AS n FROM announcement_comments WHERE user_id=? AND deleted=0', other.id),
    feedback: await n('SELECT COUNT(*) AS n FROM community_feedback WHERE user_id=?', other.id),
  };
  if (!account) {
    const legacy = await accounts.first('SELECT email FROM learnium_legacy_identities WHERE drive_id=?', other.google_id);
    return { linked: false, email: legacy?.email || '', createdAt: other.created_at, drive: null, profiles: 0, sessions: 0, ...counts };
  }
  return {
    linked: true,
    email: account.email || '',
    name: account.name || '',
    createdAt: account.created_at,
    drive: account.drive_id ? {
      email: account.drive_email || '',
      connected: Boolean(account.drive_connected),
      connectedAt: account.drive_connected_at || null,
    } : null,
    profiles: await n('SELECT COUNT(*) AS n FROM learnium_profiles WHERE account_id=? AND deleted=0', account.id),
    sessions: await n('SELECT COUNT(*) AS n FROM learnium_sessions WHERE account_id=? AND expires_at>?', account.id, Date.now()),
    ...counts,
  };
}

async function guestSummary(db) {
  const day = today();
  const rows = await db.all(
    `SELECT day, dimension, SUM(count) AS n FROM app_metrics WHERE metric='visitor_type' AND day>=? AND day<=? GROUP BY day, dimension`,
    dayOffset(day, -29), day);
  const sum = (dimension, since) => rows.filter((r) => r.dimension === dimension && r.day >= since).reduce((t, r) => t + Number(r.n || 0), 0);
  return {
    today: sum('guest', day),
    week: sum('guest', dayOffset(day, -6)),
    month: sum('guest', dayOffset(day, -29)),
    signedInMonth: sum('signed in', dayOffset(day, -29)),
  };
}

async function extraAdminRoute(ctx, parts) {
  const { db, user, method, request, url, env } = ctx;
  const section = parts[1];
  const target = parts[2];

  if (section === 'bulk' && method === 'POST' && !target) {
    requireRole(user, isStaff);
    const body = await bodyOf(request);
    if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 20) bad('Select between 1 and 20 challenges.');
    const ids = [...new Set(body.ids.map((value) => str(value, 'Challenge', 100, { required: true })))];
    const action = body.action;
    if (!['hide', 'restore', 'feature', 'unfeature', 'approve'].includes(action)) bad('Choose a valid bulk action.');
    const reason = str(body.reason, 'Reason', 1000);
    if (action === 'hide' && !reason) bad('Enter a reason so the creator understands this decision.');
    const rows = [];
    for (const listingId of ids) {
      const row = await getListing(db, listingId, user);
      requireRole(user, (u) => isAdmin(u) || (row.source === 'official' ? u.role === 'developer' : u.role === 'moderator'));
      const valid = action === 'hide' ? ['published', 'pending'].includes(row.status)
        : action === 'restore' ? ['hidden', 'rejected'].includes(row.status)
        : action === 'approve' ? row.status === 'pending' || (row.status === 'published' && Boolean(row.pending_content))
        : row.status === 'published';
      if (!valid) fail(409, 'invalid_status', `This action does not apply to “${row.title}”. No challenges were changed.`);
      rows.push(row);
    }
    const time = now();
    const statements = [];
    for (const row of rows) {
      if (action === 'hide') {
        statements.push(["UPDATE community_listings SET status='hidden', pending_content=NULL, moderation_reason=?, updated_at=? WHERE id=?", reason, time, row.id]);
      } else if (action === 'approve' && row.pending_content && row.status === 'published') {
        const p = JSON.parse(row.pending_content);
        const attribution = row.attribution || (p.attribution ? JSON.stringify(p.attribution) : null);
        statements.push([`UPDATE community_listings SET file_id=?, checksum=?, size=?, entry_count=?, version=version+1,
          attribution=?, pending_content=NULL, moderation_reason='', updated_at=? WHERE id=? AND pending_content=?`,
          p.fileId, p.checksum, p.size, p.entryCount, attribution, time, row.id, row.pending_content]);
      } else if (action === 'approve' || action === 'restore') {
        statements.push(["UPDATE community_listings SET status='published', moderation_reason='', updated_at=?, published_at=COALESCE(published_at, ?) WHERE id=?", time, time, row.id]);
      } else {
        statements.push(['UPDATE community_listings SET featured=? WHERE id=?', action === 'feature' ? 1 : 0, row.id]);
      }
      statements.push(audit(user, action, 'listing', row.id, reason), ...notifications.listingDecision(row, user, action, reason));
    }
    await db.batch(statements);
    return json({ ok: true, count: rows.length });
  }

  if (section === 'users' && target && method === 'GET') {
    requireRole(user, canModerate);
    const other = await db.first('SELECT * FROM community_users WHERE id=?', target);
    if (!other) fail(404, 'not_found', 'This user no longer exists.');
    const activity = await db.first('SELECT * FROM community_activity WHERE user_id=?', target);
    const select = listingSelect(user);
    const listings = await db.all(`${select.sql} WHERE l.owner_id=? AND l.status!='deleted' ORDER BY l.created_at DESC LIMIT 20`, ...select.args, target);
    const comments = await db.all(
      `SELECT c.id, c.listing_id, c.body, c.created_at, l.title, ${anonymousSql('comment', 'c')} AS anonymous
       FROM community_comments c LEFT JOIN community_listings l ON l.id=c.listing_id
       WHERE c.user_id=? AND c.deleted=0 ORDER BY c.created_at DESC LIMIT 20`, target);
    const visibleComments = isOwner(user) ? comments : comments.filter((c) => !c.anonymous);
    const visibleListings = isOwner(user) ? listings : listings.filter((l) => !l.anonymous || l.owner_id === user.id);
    return json({
      user: {
        id: other.id, displayName: other.display_name,
        role: splitList(env.COMMUNITY_OWNER_IDS).includes(other.google_id.toLowerCase()) ? 'owner' : other.role,
        suspended: Boolean(other.suspended),
        createdAt: other.created_at, lastSeen: activity?.last_seen || null,
        signIns: Number(activity?.sign_ins || 0), lastSignIn: activity?.last_sign_in || null,
      },
      profiles: isOwner(user) ? await db.all('SELECT name FROM community_profiles WHERE user_id=? ORDER BY updated_at DESC', target) : [],
      ...(isOwner(user) ? { account: await accountDetails(env, db, other) } : {}),
      listings: visibleListings.map((r) => present(r, user)),
      comments: visibleComments.map((c) => ({
        id: c.id, listingId: c.listing_id, title: c.title || 'Deleted challenge',
        body: c.body, createdAt: c.created_at, anonymous: Boolean(c.anonymous),
      })),
    });
  }

  if (!['statistics', 'feedback', 'announcements', 'files', 'health'].includes(section)) return null;
  requireRole(user, section === 'announcements' ? isAdmin : isOwner);

  if (section === 'statistics' && method === 'GET') return statistics(ctx);
  if (section === 'statistics' && method === 'POST') return clearStatistics(ctx);

  if (section === 'feedback') {
    if (method === 'GET' && !target) {
      const page = pageOf(url);
      const where = [];
      const args = [];
      const status = url.searchParams.get('status');
      const topic = url.searchParams.get('topic');
      const q = str(url.searchParams.get('q'), 'Search', 200).toLowerCase();
      if (status) {
        if (!['new', 'read', 'resolved'].includes(status)) bad('Choose a valid feedback status.');
        where.push('f.status=?'); args.push(status);
      }
      if (topic) { where.push('f.topic=?'); args.push(topic); }
      const sender = str(url.searchParams.get('userId'), 'User', 100);
      if (sender) { where.push('f.user_id=?'); args.push(sender); }
      if (q) {
        where.push(`instr(lower(f.body || ' ' || ${authorSql('feedback', 'f')} || ' ' || COALESCE(u.display_name,'')), ?) > 0`);
        args.push(q);
      }
      const condition = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const rows = await db.all(`${feedbackSelect()} ${condition} ORDER BY f.created_at DESC, f.id DESC LIMIT 21 OFFSET ?`, ...args, (page - 1) * 20);
      const counts = await db.all('SELECT status, COUNT(*) AS n FROM community_feedback GROUP BY status');
      return json({
        items: await feedbackItems(db, rows.slice(0, 20), true), page, hasMore: rows.length > 20,
        counts: Object.fromEntries(['new', 'read', 'resolved'].map((s) => [s, Number(counts.find((c) => c.status === s)?.n || 0)])),
      });
    }
    if (method === 'POST' && target) {
      const body = await bodyOf(request);
      const row = await db.first('SELECT * FROM community_feedback WHERE id=?', target);
      if (!row) fail(404, 'not_found', 'This feedback is no longer available.');
      const time = now();
      if (body.action === 'status') {
        if (!['new', 'read', 'resolved'].includes(body.status)) bad('Choose a valid feedback status.');
        await db.batch([
          ['UPDATE community_feedback SET status=?, updated_at=? WHERE id=?', body.status, time, target],
          audit(user, `feedback-${body.status}`, 'feedback', target),
        ]);
      } else if (body.action === 'reply') {
        const text = str(body.body, 'Reply', 3000, { required: true });
        const replyId = id();
        await db.batch([
          ['INSERT INTO community_feedback_replies (id, feedback_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)', replyId, target, user.id, text, time],
          ...notifications.notify(row.user_id, user.id, 'feedback', { target, ref: replyId }),
          ["UPDATE community_feedback SET status=CASE WHEN status='new' THEN 'read' ELSE status END, updated_at=? WHERE id=?", time, target],
          audit(user, 'feedback-reply', 'feedback', target),
        ]);
      } else if (body.action === 'delete') {
        await db.batch([...deleteFeedback(target), audit(user, 'feedback-delete', 'feedback', target)]);
      } else bad('Unknown feedback action.');
      return json({ ok: true });
    }
  }

  if (section === 'announcements') {
    if (method === 'GET' && !target) {
      const rows = await db.all(`SELECT a.*, d.announcement_id AS extended FROM community_announcements a
        LEFT JOIN announcement_details d ON d.announcement_id=a.id
        WHERE d.announcement_id IS NULL
        ORDER BY a.created_at DESC LIMIT 100`);
      return json({ items: rows.map(presentAnnouncement) });
    }
    if (method === 'POST') {
      const body = await bodyOf(request);
      if (target && body.action === 'delete') {
        await announcements.hideMedia(env, db, target);
        await db.batch([
          ...deleteAnnouncementData(target),
          ['DELETE FROM community_announcements WHERE id=?', target],
          audit(user, 'announcement-delete', 'announcement', target),
        ]);
        return json({ ok: true });
      }
      const title = str(body.title, 'Title', 120, { required: true });
      const text = str(body.body, 'Message', 1000, { required: true });
      const kind = body.kind || 'info';
      const audience = body.audience || 'all';
      if (!['info', 'warning', 'maintenance'].includes(kind)) bad('Choose a valid announcement type.');
      if (!['all', 'signed-in', 'signed-out'].includes(audience)) bad('Choose a valid audience.');
      const parseDate = (value, name, fallback = null) => {
        if (value == null || value === '') return fallback;
        if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) bad(`${name} is invalid.`);
        return new Date(value).toISOString();
      };
      const time = now();
      const startsAt = parseDate(body.startsAt, 'Start date', time);
      const endsAt = parseDate(body.endsAt, 'End date');
      if (endsAt && endsAt <= startsAt) bad('The end date must be after the start date.');
      const enabled = bool(body.enabled, 'Enabled', true);
      if (target) {
        const existing = await db.first('SELECT id FROM community_announcements WHERE id=?', target);
        if (!existing) fail(404, 'not_found', 'This announcement no longer exists.');
        const extended = await db.first('SELECT state FROM announcement_details WHERE announcement_id=?', target);
        if (extended) fail(409, 'extended_announcement', 'Edit this announcement in the Announcements section.');
        await db.batch([
          ['UPDATE community_announcements SET title=?, body=?, kind=?, audience=?, starts_at=?, ends_at=?, enabled=?, updated_at=? WHERE id=?',
            title, text, kind, audience, startsAt, endsAt, Number(enabled), time, target],
          audit(user, 'announcement-edit', 'announcement', target, title),
        ]);
        return json({ ok: true, id: target });
      }
      const count = await db.first('SELECT COUNT(*) AS n FROM community_announcements a WHERE NOT EXISTS (SELECT 1 FROM announcement_details d WHERE d.announcement_id=a.id)');
      if (count.n >= 100) fail(429, 'limit_reached', 'Delete an older announcement before adding another.');
      const announcementId = id();
      await db.batch([
        ['INSERT INTO community_announcements (id,title,body,kind,audience,starts_at,ends_at,enabled,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
          announcementId, title, text, kind, audience, startsAt, endsAt, Number(enabled), time, time],
        audit(user, 'announcement-create', 'announcement', announcementId, title),
      ]);
      return json({ ok: true, id: announcementId }, 201);
    }
  }

  if (section === 'files') {
    if (method === 'GET' && !target) {
      const page = pageOf(url);
      const onlyProblems = url.searchParams.get('problems') === '1';
      const rows = await db.all(
        `SELECT l.id, l.title, l.status, l.file_id, f.status AS check_status, f.checked_at, f.file_id AS checked_file
         FROM community_listings l LEFT JOIN community_file_checks f ON f.listing_id=l.id
         WHERE l.status IN ('published','pending') ${onlyProblems ? "AND f.status IN ('unavailable','unknown') AND f.file_id=l.file_id" : ''}
         ORDER BY l.created_at DESC, l.id LIMIT 21 OFFSET ?`, (page - 1) * 20);
      return json({
        items: rows.slice(0, 20).map((r) => ({
          id: r.id, title: r.title, status: r.status,
          check: r.checked_file === r.file_id ? r.check_status : 'unchecked',
          checkedAt: r.checked_file === r.file_id ? r.checked_at : null,
        })),
        page, hasMore: rows.length > 20,
      });
    }
    if (method === 'POST' && !target) {
      const body = await bodyOf(request);
      if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 5) bad('Check between 1 and 5 challenges at a time.');
      const results = [];
      for (const listingId of body.ids) {
        const row = await db.first("SELECT id, file_id FROM community_listings WHERE id=? AND status IN ('published','pending')", str(listingId, 'Challenge', 100, { required: true }));
        if (!row) continue;
        const status = await checkPublicFile(row.file_id);
        const checkedAt = now();
        await db.run(
          `INSERT INTO community_file_checks (listing_id,file_id,status,checked_at) VALUES (?,?,?,?)
           ON CONFLICT(listing_id) DO UPDATE SET file_id=excluded.file_id,status=excluded.status,checked_at=excluded.checked_at`,
          row.id, row.file_id, status, checkedAt);
        results.push({ id: row.id, check: status, checkedAt });
      }
      return json({ items: results });
    }
  }

  if (section === 'health' && method === 'GET') {
    const started = Date.now();
    const probe = await db.run('SELECT 1 AS ok');
    const latency = Date.now() - started;
    const fileProblems = await db.first(`SELECT COUNT(*) AS n FROM community_file_checks f JOIN community_listings l ON l.id=f.listing_id
      WHERE f.file_id=l.file_id AND l.status IN ('published','pending') AND f.status IN ('unavailable','unknown')`);
    const tables = ['community_users', 'community_listings', 'community_comments', 'community_feedback', 'community_reports', 'community_audit', 'app_visitors', 'app_daily_visitors', 'app_daily_users', 'app_metrics'];
    const counts = await db.batch(tables.map((table) => [`SELECT COUNT(*) AS n FROM ${table}`]));
    const storage = await db.first("SELECT COALESCE(SUM(size),0) AS n FROM community_listings WHERE status!='deleted'");
    const oldest = await db.first('SELECT MIN(day) AS day FROM app_metrics');
    return json({
      ok: true,
      checkedAt: now(),
      database: { ok: true, latencyMs: latency, sizeBytes: Number.isFinite(probe?.meta?.size_after) ? probe.meta.size_after : null },
      fileProblems: Number(fileProblems.n || 0),
      authentication: { configured: Boolean(env.GOOGLE_CLIENT_SECRET) },
      tables: tables.map((table, i) => ({ name: table, rows: Number(counts[i]?.results?.[0]?.n || 0) })),
      publishedBytes: Number(storage.n || 0),
      statisticsSince: oldest?.day || null,
      retentionDays: 90,
    });
  }
  fail(404, 'not_found', 'Unknown administration action.');
}

async function clearStatistics(ctx) {
  const { db, user, request } = ctx;
  const body = await bodyOf(request);
  if (body.action !== 'clear') bad('Choose a statistics action.');
  if (str(body.confirmation, 'Confirmation', 20) !== 'CLEAR') bad('Type CLEAR to confirm.');
  await db.batch([
    ['DELETE FROM app_metrics'],
    ['DELETE FROM app_daily_visitors'],
    ['DELETE FROM app_daily_users'],
    ['DELETE FROM app_visitors'],
    audit(user, 'clear-statistics', 'settings', 'statistics'),
  ]);
  return json({ ok: true });
}


function announcementDeletionForUser(userId) {
  const drafts = `SELECT d.announcement_id FROM announcement_details d JOIN community_announcements a ON a.id=d.announcement_id
    WHERE d.author_id=? AND a.enabled=0 AND d.state IN ('draft','pending')`;
  return [
    ['UPDATE announcement_media SET announcement_id=NULL WHERE announcement_id IN (' + drafts + ')', userId],
    ...['announcement_formats', 'announcement_placements', 'announcement_notifications', 'announcement_dismissals', 'announcement_reads', 'announcement_reactions', 'announcement_votes', 'announcement_comments', 'announcement_reports'].map((table) =>
      [`DELETE FROM ${table} WHERE announcement_id IN (${drafts})`, userId]),
    [`DELETE FROM community_announcements WHERE id IN (${drafts})`, userId],
    ['DELETE FROM announcement_details WHERE announcement_id NOT IN (SELECT id FROM community_announcements)'],
    ['UPDATE announcement_details SET author_id=NULL WHERE author_id=?', userId],
  ];
}

const notifications = createNotificationService({
  fail, bad, now, id, json, str, bodyOf, pageOf, authorSql, isOwner, isAdmin, canModerate, isStaff,
});

const announcements = createAnnouncementService({
  notify: notifications.notify,
  fail, bad, now, id, isObject, json, str, bool, bodyOf, readBytes, hash, googleFetch,
  limit, audit, pageOf, parseIdentity, identityStatements, authorSql, anonymousSql, publicDownload,
});

const activityRoute = createActivityService({
  fail, bad, now, json, str, bodyOf, audit, pageOf, requireRole, canModerate, isOwner,
  authorSql, anonymousSql, actualNameSql, listingSelect, present, validDay, dayOffset, splitList,
});

async function route(request, env, execution) {
  const url = new URL(request.url);
  const method = request.method;
  const parts = url.pathname.replace(/^\/community\/?/, '').split('/').filter(Boolean).map((part) => {
    try { return decodeURIComponent(part); } catch { return bad('Invalid address.'); }
  });
  if (method === 'GET' && parts[0] === 'health') return json({ ok: true, configured: Boolean(env.COMMUNITY_DB), version: 3, announcements: 1 });
  if (!env.COMMUNITY_DB) fail(503, 'not_configured', 'Community is not available yet. Your personal challenges still work.');
  await initialize(env.COMMUNITY_DB);
  const db = database(env.COMMUNITY_DB);
  const publicRead = (method === 'GET' && (parts[0] === 'listings' || parts[0] === 'announcements' || parts[0] === 'announcement-feed' || parts[0] === 'branding')) ||
    (method === 'POST' && parts[0] === 'analytics');
  if (method === 'POST' && parts[0] === 'analytics' && parts[1] === 'delete' && parts.length === 2) {
    const body = await bodyOf(request);
    const visitor = str(body.visitor, 'Visitor', 80, { required: true });
    await db.batch([
      ['DELETE FROM app_daily_visitors WHERE visitor_id=?', visitor],
      ['DELETE FROM app_visitors WHERE id=?', visitor],
    ]);
    return json({ ok: true });
  }
  const user = await authenticate(request, env, db, !publicRead);
  if (parts[0] === 'branding' && parts.length === 1 && method === 'GET') return json({ branding: await readBranding(db) });
  if (parts[0] === 'announcements' && parts.length === 1 && method === 'GET') {
    const time = now();
    const rows = await db.all(
      `SELECT a.*, d.announcement_id AS extended, d.blocks, f.format, f.dismissible, f.formatting, pl.placement FROM community_announcements a
       LEFT JOIN announcement_placements pl ON pl.announcement_id=a.id
       LEFT JOIN announcement_details d ON d.announcement_id=a.id
       LEFT JOIN announcement_formats f ON f.announcement_id=a.id
       WHERE a.enabled=1 AND a.starts_at<=? AND (a.ends_at IS NULL OR a.ends_at>?)
       AND (d.announcement_id IS NULL OR d.banner=1)
       ORDER BY MAX(a.starts_at, a.updated_at) DESC LIMIT 100`, time, time);
    return json({ items: rows.map((a) => {
      const result = presentAnnouncement(a);
      result.format = formatOf(a);
      result.dismissible = dismissibleOf(a);
      result.bannerPlacement = placementOf(a);
      result.formatting = formattingOf(a);
      if (result.format !== 'note' && result.body.length > 300) result.formatting = [];
      if (a.extended) {
        result.extended = true;
        if (result.format !== 'note' && result.body.length > 300) result.body = `${result.body.slice(0, 297)}…`;
        if (result.format === 'media' && !result.body) {
          try {
            const blocks = JSON.parse(a.blocks || '[]');
            const summary = blocks.map((b) => b.caption || b.text || b.question || b.label || b.prompt || '').find(Boolean) || '';
            result.body = summary.length > 300 ? `${summary.slice(0, 297)}…` : summary;
          } catch { /* The banner still links to the announcement. */ }
        }
      }
      return result;
    }) });
  }
  if (parts[0] === 'announcement-feed') {
    const viewer = user?.suspended && method === 'GET' ? null : user;
    if (user?.suspended && method !== 'GET') fail(403, 'suspended', 'Your Community account is suspended. Your personal challenges still work.');
    return announcements.route({ db, user: viewer, method, request, env, url, execution }, parts);
  }
  if (user?.suspended) {
    if (!(method === 'GET' && parts[0] === 'me') && parts[0] !== 'notifications') fail(403, 'suspended', 'Your Community account is suspended. Your personal challenges still work.');
  }
  const ctx = { db, user, method, request, env, url, execution };

  if (parts[0] === 'analytics' && parts.length === 1 && method === 'POST') return analyticsRoute(ctx);
  if (parts[0] === 'notifications') return notifications.personalRoute(ctx, parts);
  if (parts[0] === 'feedback') return feedbackRoute(ctx, parts);

  if (parts[0] === 'me') {
    // Record configured ownership so other administrators cannot suspend this account.
    if (user.role === 'owner') {
      await db.run("UPDATE community_users SET role='owner', suspended=0 WHERE id=? AND (role != 'owner' OR suspended != 0)", user.id);
    }
    if (parts.length === 1 && method === 'GET') {
      const unread = await db.first(
        `SELECT COUNT(*) AS n FROM community_feedback_replies r JOIN community_feedback f ON f.id=r.feedback_id
         WHERE f.user_id=? AND r.read_at IS NULL`, user.id);
      const legacy = await db.first(
        `SELECT
          (SELECT COUNT(*) FROM community_listings l WHERE l.owner_id=? AND l.status!='deleted' AND l.source='community'
            AND NOT EXISTS (SELECT 1 FROM community_authors a WHERE a.target_type='listing' AND a.target_id=l.id)) +
          (SELECT COUNT(*) FROM community_comments c WHERE c.user_id=? AND c.deleted=0
            AND NOT EXISTS (SELECT 1 FROM community_authors a WHERE a.target_type='comment' AND a.target_id=c.id)) AS n`,
        user.id, user.id);
      const result = self(user);
      result.user.unreadFeedback = Number(unread.n);
      result.user.profiles = await db.all('SELECT profile_id AS id, name FROM community_profiles WHERE user_id=?', user.id);
      result.user.legacyName = Number(legacy.n) > 0 ? user.display_name : '';
      if (isOwner(user)) {
        result.user.newFeedback = Number((await db.first("SELECT COUNT(*) AS n FROM community_feedback WHERE status='new'")).n);
      }
      result.user.notifications = await notifications.counts(db, user);
      return json(result);
    }
    if (parts.length === 2 && parts[1] === 'profiles' && method === 'POST') {
      const body = await bodyOf(request);
      if (!Array.isArray(body.profiles) || body.profiles.length > 20) bad('Send up to 20 profiles.');
      const registered = await db.all('SELECT profile_id, name FROM community_profiles WHERE user_id=?', user.id);
      const statements = [];
      for (const profile of body.profiles) {
        if (!isObject(profile)) bad('The profile is invalid.');
        const existing = registered.find((p) => p.profile_id === profile.id);
        if (!existing) continue;
        const name = str(profile.name, 'Profile name', 40, { required: true });
        if (name === existing.name) continue;
        // Keep the previous public name if the new profile name cannot be shown publicly.
        if (name.includes('@') || (!isStaff(user) && /^(learnium|official|admin|administrator|moderator)$/i.test(name))) continue;
        statements.push(['UPDATE community_profiles SET name=?, updated_at=? WHERE user_id=? AND profile_id=?', name, now(), user.id, existing.profile_id]);
      }
      if (statements.length) await db.batch(statements);
      return json({ ok: true });
    }
    if (parts.length === 2 && parts[1] === 'legacy-content' && method === 'POST') {
      const body = await bodyOf(request);
      const identity = parseIdentity({ identity: { ...body, anonymous: false } }, user);
      const statements = identityStatements(db, user, 'listing', '', null);
      statements.push(
        [`INSERT INTO community_profiles (user_id, profile_id, name, updated_at) VALUES (?, ?, ?, ?)
          ON CONFLICT(user_id, profile_id) DO UPDATE SET name=excluded.name, updated_at=excluded.updated_at`,
          user.id, identity.profileId, identity.name, now()],
        [`INSERT OR IGNORE INTO community_authors (target_type,target_id,user_id,profile_id,name,anonymous)
          SELECT 'listing', id, owner_id, ?, ?, 0 FROM community_listings
          WHERE owner_id=? AND status!='deleted' AND source='community'`, identity.profileId, identity.name, user.id],
        [`INSERT OR IGNORE INTO community_authors (target_type,target_id,user_id,profile_id,name,anonymous)
          SELECT 'comment', id, user_id, ?, ?, 0 FROM community_comments
          WHERE user_id=? AND deleted=0`, identity.profileId, identity.name, user.id],
      );
      await db.batch(statements);
      return json({ ok: true });
    }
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
        ['DELETE FROM announcement_reads WHERE user_id=?', user.id],
        ['DELETE FROM announcement_dismissals WHERE user_id=?', user.id],
        ['DELETE FROM announcement_reactions WHERE user_id=?', user.id],
        ['DELETE FROM announcement_votes WHERE user_id=?', user.id],
        ['DELETE FROM announcement_reports WHERE reporter_id=?', user.id],
        ['DELETE FROM announcement_comments WHERE user_id=?', user.id],
        ...announcementDeletionForUser(user.id),
        ['DELETE FROM community_reports WHERE reporter_id=?', user.id],
        ['DELETE FROM community_files WHERE owner_id=?', user.id],
        ['DELETE FROM community_feedback_replies WHERE feedback_id IN (SELECT id FROM community_feedback WHERE user_id=?)', user.id],
        ['DELETE FROM community_feedback WHERE user_id=?', user.id],
        ['DELETE FROM community_authors WHERE user_id=?', user.id],
        ['DELETE FROM community_profiles WHERE user_id=?', user.id],
        ...notificationCleanup(user.id),
        ['DELETE FROM community_activity WHERE user_id=?', user.id],
        ['DELETE FROM app_daily_users WHERE user_id=?', user.id],
        ['DELETE FROM community_limits WHERE substr(key, 1, ?) = ?', user.id.length + 1, `${user.id}:`],
        ['UPDATE learnium_accounts SET community_user_id=NULL WHERE community_user_id=?', user.id],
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

// Account deletion removes every Community record linked to the account.
export async function accountDeletionPlan(env, account) {
  const db = database(env.COMMUNITY_DB);
  const identities = [account.legacy_drive_id, `learnium:${account.id}`].filter(Boolean);
  const users = await db.all(
    'SELECT * FROM community_users WHERE id=? OR google_id IN (SELECT value FROM json_each(?))',
    account.community_user_id || '', JSON.stringify(identities));
  const candidates = users.length ? users : identities.map((google_id) => ({ google_id }));
  if (candidates.some((user) => isConfiguredOwner({ ...user, email: account.email }, env))) {
    fail(403, 'forbidden', 'The Learnium owner account cannot be deleted.');
  }
  const statements = [];
  const files = [];
  for (const user of users) {
    const u = user.id;
    files.push(...(await db.all('SELECT file_id FROM community_files WHERE owner_id=?', u)).map((r) => r.file_id));
    const listings = 'SELECT id FROM community_listings WHERE owner_id=?';
    const comments = `SELECT id FROM community_comments WHERE user_id=? OR listing_id IN (${listings})`;
    statements.push(
      ...notificationCleanup(u),
      [`DELETE FROM community_authors WHERE target_type='comment' AND target_id IN (${comments})`, u, u],
      [`DELETE FROM community_reports WHERE reporter_id=? OR listing_id IN (${listings}) OR (target_type='comment' AND target_id IN (${comments}))`, u, u, u, u],
      [`DELETE FROM community_comments WHERE user_id=? OR listing_id IN (${listings})`, u, u],
      [`DELETE FROM community_reactions WHERE user_id=? OR listing_id IN (${listings})`, u, u],
      [`DELETE FROM community_file_checks WHERE listing_id IN (${listings})`, u],
      ['DELETE FROM community_files WHERE owner_id=?', u],
      ['DELETE FROM community_listings WHERE owner_id=?', u],
      ['DELETE FROM announcement_reads WHERE user_id=?', u],
      ['DELETE FROM announcement_dismissals WHERE user_id=?', u],
      ['DELETE FROM announcement_reactions WHERE user_id=?', u],
      ['DELETE FROM announcement_votes WHERE user_id=?', u],
      ['DELETE FROM announcement_reports WHERE reporter_id=? OR comment_id IN (SELECT id FROM announcement_comments WHERE user_id=?)', u, u],
      ['DELETE FROM announcement_comments WHERE user_id=?', u],
      ...announcementDeletionForUser(u),
      ['DELETE FROM announcement_media WHERE storage_account_id=?', account.id],
      ["UPDATE announcement_media SET uploader_id='' WHERE uploader_id=?", u],
      ['DELETE FROM community_feedback_replies WHERE user_id=? OR feedback_id IN (SELECT id FROM community_feedback WHERE user_id=?)', u, u],
      ['DELETE FROM community_feedback WHERE user_id=?', u],
      ['DELETE FROM community_authors WHERE user_id=?', u],
      ['DELETE FROM community_profiles WHERE user_id=?', u],
      ['DELETE FROM community_activity WHERE user_id=?', u],
      ['DELETE FROM app_daily_users WHERE user_id=?', u],
      ['DELETE FROM community_audit WHERE actor_id=? OR target_id=?', u, u],
      ['DELETE FROM community_limits WHERE substr(key, 1, ?) = ?', u.length + 1, `${u}:`],
      ['DELETE FROM community_users WHERE id=?', u],
    );
  }
  return { statements, files };
}

export async function initializeCommunityDatabase(db) {
  if (!db) fail(503, 'not_configured', 'Learnium accounts are not available yet.');
  await initialize(db);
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
