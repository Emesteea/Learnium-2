import { authInternals as cryptoAuth } from '../google-drive-auth/worker.js';

const { seal, unseal, loadConnection, requestGoogleToken, googleJson, randomToken, allowedOrigins, ABOUT_URL } = cryptoAuth;
const encoder = new TextEncoder();
const SESSION_TTL = 90 * 24 * 60 * 60 * 1000;
const initialized = new WeakMap();
const driveTokens = new Map();

export const ACCOUNT_SCHEMA = `
CREATE TABLE IF NOT EXISTS learnium_accounts (
  id TEXT PRIMARY KEY,
  google_sub TEXT UNIQUE,
  legacy_drive_id TEXT UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  picture TEXT NOT NULL DEFAULT '',
  community_user_id TEXT,
  active_profile TEXT NOT NULL DEFAULT 'default',
  active_profile_updated_at TEXT NOT NULL DEFAULT '',
  profile_confirmed INTEGER NOT NULL DEFAULT 0,
  legacy_profiles_imported INTEGER NOT NULL DEFAULT 0,
  drive_id TEXT UNIQUE,
  drive_email TEXT NOT NULL DEFAULT '',
  drive_name TEXT NOT NULL DEFAULT '',
  drive_credential TEXT,
  drive_scope TEXT NOT NULL DEFAULT '',
  drive_connected_at TEXT,
  drive_revision INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS learnium_accounts_email ON learnium_accounts(email);
CREATE TABLE IF NOT EXISTS learnium_profiles (
  account_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, id)
);
CREATE TABLE IF NOT EXISTS learnium_sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  origin TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS learnium_sessions_account ON learnium_sessions(account_id);
CREATE TABLE IF NOT EXISTS learnium_legacy_identities (
  email TEXT PRIMARY KEY,
  drive_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS learnium_publication_drives (
  file_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  drive_id TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS learnium_retired_profiles (
  account_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  retired_at TEXT NOT NULL,
  PRIMARY KEY (account_id, profile_id)
);
CREATE TABLE IF NOT EXISTS learnium_account_resets (
  account_id TEXT PRIMARY KEY,
  reset_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS learnium_deleted_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
`;

export class AccountError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const fail = (status, code, message) => { throw new AccountError(status, code, message); };
const now = () => new Date().toISOString();
const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
const validId = (value) => typeof value === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(value);
const time = (value) => Date.parse(value || '') || 0;

export function accountDb(db) {
  const stmt = (sql, args = []) => db.prepare(sql).bind(...args);
  return {
    async first(sql, ...args) { return (await stmt(sql, args).first()) || null; },
    async all(sql, ...args) { return (await stmt(sql, args).all()).results || []; },
    async run(sql, ...args) { return stmt(sql, args).run(); },
    async batch(items) { return items.length ? db.batch(items.map(([sql, ...args]) => stmt(sql, args))) : []; },
  };
}

export async function initializeAccounts(env) {
  if (!env.COMMUNITY_DB) fail(503, 'not_configured', 'Learnium accounts are not available yet. The Learnium service needs an update.');
  const db = env.COMMUNITY_DB;
  if (!initialized.has(db)) {
    const statements = ACCOUNT_SCHEMA.split(';').map((s) => s.trim()).filter(Boolean);
    const promise = db.batch(statements.map((s) => db.prepare(s))).catch((error) => {
      initialized.delete(db);
      throw error;
    });
    initialized.set(db, promise);
  }
  await initialized.get(db);
  return accountDb(db);
}

async function hash(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function bearer(request) {
  const match = /^Bearer (ls_[A-Za-z0-9_-]{43,128})$/.exec(request.headers.get('Authorization') || '');
  return match ? match[1] : null;
}

export function isAccountSession(request) {
  return /^Bearer ls_/.test(request.headers.get('Authorization') || '');
}

export async function readSession(request, env) {
  const token = bearer(request);
  if (!token) fail(401, 'session_expired', 'Please sign in to Learnium again.');
  const db = await initializeAccounts(env);
  const tokenHash = await hash(token);
  const session = await db.first('SELECT * FROM learnium_sessions WHERE token_hash = ?', tokenHash);
  if (!session) {
    const deleted = await db.first('SELECT expires_at FROM learnium_deleted_sessions WHERE token_hash = ?', tokenHash);
    if (deleted && deleted.expires_at > Date.now()) fail(401, 'account_deleted', 'This Learnium account was deleted.');
  }
  if (!session || session.expires_at <= Date.now()) {
    fail(401, 'session_expired', 'Your Learnium session has expired. Please sign in again.');
  }
  const origin = request.headers.get('Origin');
  if (origin && origin !== session.origin) fail(403, 'invalid_origin', 'This session belongs to a different website.');
  const account = await db.first('SELECT * FROM learnium_accounts WHERE id = ?', session.account_id);
  if (!account) fail(401, 'session_expired', 'Please sign in to Learnium again.');
  if (session.expires_at - Date.now() < SESSION_TTL / 2) {
    await db.run('UPDATE learnium_sessions SET expires_at = ? WHERE token_hash = ?', Date.now() + SESSION_TTL, tokenHash);
  }
  return { account, db, tokenHash, session };
}

async function createSession(db, accountId, origin) {
  const token = `ls_${randomToken()}`;
  await db.batch([
    ['DELETE FROM learnium_sessions WHERE account_id = ? AND expires_at <= ?', accountId, Date.now()],
    ['INSERT INTO learnium_sessions (token_hash, account_id, origin, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
      await hash(token), accountId, origin, Date.now(), Date.now() + SESSION_TTL],
  ]);
  return token;
}

function profileValue(row) {
  return {
    id: row.id, name: row.name, color: row.color,
    createdAt: row.created_at || '', updatedAt: row.updated_at || '',
    deleted: Boolean(row.deleted),
  };
}

async function stateOf(db, accountId) {
  const account = await db.first('SELECT * FROM learnium_accounts WHERE id = ?', accountId);
  const profiles = (await db.all('SELECT * FROM learnium_profiles WHERE account_id = ? ORDER BY created_at, id', accountId)).map(profileValue);
  const retired = await db.all('SELECT profile_id FROM learnium_retired_profiles WHERE account_id = ?', accountId);
  const reset = await db.first('SELECT reset_at FROM learnium_account_resets WHERE account_id = ?', accountId);
  const active = profiles.filter((p) => !p.deleted);
  const activeProfile = active.some((p) => p.id === account.active_profile) ? account.active_profile : active[0]?.id || 'default';
  return {
    user: {
      id: account.id,
      email: account.email,
      name: account.name,
      picture: account.picture,
      legacyId: account.legacy_drive_id || null,
      createdAt: account.created_at,
    },
    profiles,
    retiredProfiles: retired.map((r) => r.profile_id),
    ...(reset ? { resetAt: reset.reset_at } : {}),
    activeProfile,
    activeProfileUpdatedAt: account.active_profile_updated_at,
    profileConfirmed: Boolean(account.profile_confirmed),
    legacyProfilesImported: Boolean(account.legacy_profiles_imported),
    drive: account.drive_id ? {
      id: account.drive_id,
      email: account.drive_email,
      name: account.drive_name,
      connected: Boolean(account.drive_credential),
      scope: account.drive_scope,
      connectedAt: account.drive_connected_at,
      revision: account.drive_revision,
    } : null,
  };
}

async function insertAccount(db, values) {
  const timestamp = now();
  const id = values.id || crypto.randomUUID();
  const profileName = values.profileName || 'My profile';
  await db.batch([
    [`INSERT INTO learnium_accounts
      (id, google_sub, legacy_drive_id, email, name, picture, active_profile, profile_confirmed, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'default', ?, ?, ?)`,
      id, values.sub || null, values.legacyId || null, normalizeEmail(values.email), values.name || '',
      values.picture || '', values.legacy ? 1 : 0, timestamp, timestamp],
    [`INSERT INTO learnium_profiles (account_id, id, name, color, created_at, updated_at, deleted)
      VALUES (?, 'default', ?, '#1d3558', '', '', 0)`, id, profileName],
  ]);
  return db.first('SELECT * FROM learnium_accounts WHERE id = ?', id);
}

// Preserve the earlier Community identity when the same Google account is identified.
async function attachLegacyIdentity(db, account, driveId) {
  if (!driveId) return account;
  const other = await db.first('SELECT id FROM learnium_accounts WHERE legacy_drive_id = ?', driveId);
  if (other && other.id !== account.id) return account;
  if (!account.legacy_drive_id) {
    await db.run('UPDATE learnium_accounts SET legacy_drive_id = ? WHERE id = ? AND legacy_drive_id IS NULL', driveId, account.id);
  }
  const legacy = await db.first('SELECT * FROM community_users WHERE google_id = ?', driveId);
  const current = await db.first('SELECT * FROM learnium_accounts WHERE id = ?', account.id);
  if (!legacy) return current;
  if (!current.community_user_id || current.community_user_id === legacy.id) {
    await db.run('UPDATE learnium_accounts SET community_user_id = ? WHERE id = ?', legacy.id, account.id);
  } else {
    const temporary = await db.first('SELECT * FROM community_users WHERE id = ?', current.community_user_id);
    if (temporary) {
      const from = temporary.id;
      const to = legacy.id;
      const columns = [
        ['community_listings', 'owner_id'], ['community_files', 'owner_id'],
        ['community_reactions', 'user_id'], ['community_comments', 'user_id'],
        ['community_reports', 'reporter_id'], ['community_audit', 'actor_id'],
        ['community_profiles', 'user_id'], ['community_authors', 'user_id'],
        ['community_feedback', 'user_id'], ['community_feedback_replies', 'user_id'],
        ['community_activity', 'user_id'], ['app_daily_users', 'user_id'],
        ['announcement_details', 'author_id'], ['announcement_media', 'uploader_id'],
        ['announcement_reads', 'user_id'], ['announcement_dismissals', 'user_id'], ['announcement_reactions', 'user_id'],
        ['announcement_votes', 'user_id'], ['announcement_comments', 'user_id'],
        ['announcement_reports', 'reporter_id'],
        ['community_notifications', 'user_id'], ['community_notifications', 'actor_id'], ['admin_inbox_seen', 'user_id'],
      ];
      const statements = [];
      for (const [table, column] of columns) {
        statements.push([`UPDATE OR IGNORE ${table} SET ${column} = ? WHERE ${column} = ?`, to, from]);
        statements.push([`DELETE FROM ${table} WHERE ${column} = ?`, from]);
      }
      statements.push([
        `UPDATE community_users SET suspended = CASE WHEN suspended = 1 OR ? = 1 THEN 1 ELSE 0 END,
         role = CASE WHEN role = 'user' THEN ? ELSE role END WHERE id = ?`,
        temporary.suspended, temporary.role, to,
      ]);
      statements.push(['UPDATE learnium_accounts SET community_user_id = ? WHERE id = ?', to, account.id]);
      statements.push(['DELETE FROM community_users WHERE id = ?', from]);
      await db.batch(statements);
    } else {
      await db.run('UPDATE learnium_accounts SET community_user_id = ? WHERE id = ?', legacy.id, account.id);
    }
  }
  return db.first('SELECT * FROM learnium_accounts WHERE id = ?', account.id);
}

async function signInIdentity(db, identity) {
  const email = normalizeEmail(identity.email);
  let account = await db.first('SELECT * FROM learnium_accounts WHERE google_sub = ?', identity.sub);
  let created = false;
  if (!account) {
    account = await db.first('SELECT * FROM learnium_accounts WHERE email = ? AND google_sub IS NULL', email);
    if (account) {
      await db.run('UPDATE learnium_accounts SET google_sub = ? WHERE id = ? AND google_sub IS NULL', identity.sub, account.id);
      account = await db.first('SELECT * FROM learnium_accounts WHERE google_sub = ?', identity.sub);
    }
  }
  if (!account) {
    const legacy = await db.first('SELECT * FROM learnium_legacy_identities WHERE email = ?', email);
    let legacyId = legacy?.drive_id || null;
    if (legacyId && await db.first('SELECT id FROM learnium_accounts WHERE legacy_drive_id = ?', legacyId)) legacyId = null;
    let id = crypto.randomUUID();
    if (legacyId && !await db.first('SELECT id FROM learnium_accounts WHERE id = ?', legacyId)) id = legacyId;
    try {
      account = await insertAccount(db, { id, sub: identity.sub, legacyId, email, name: identity.name, picture: identity.picture });
      created = true;
    } catch (error) {
      account = await db.first('SELECT * FROM learnium_accounts WHERE google_sub = ?', identity.sub);
      if (!account) throw error;
    }
  }
  if (account.email !== email || account.name !== (identity.name || '') || account.picture !== (identity.picture || '')) {
    await db.run('UPDATE learnium_accounts SET email = ?, name = ?, picture = ?, updated_at = ? WHERE id = ?',
      email, identity.name || '', identity.picture || '', now(), account.id);
  }
  if (!account.legacy_drive_id) {
    const legacy = await db.first('SELECT drive_id FROM learnium_legacy_identities WHERE email = ?', email);
    if (legacy) account = await attachLegacyIdentity(db, account, legacy.drive_id);
  } else {
    account = await attachLegacyIdentity(db, account, account.legacy_drive_id);
  }
  return { account, created };
}

async function refreshDrive(account, env, force = false) {
  if (!account.drive_id || !account.drive_credential) {
    fail(401, 'reconnect_required', 'Google Drive is not connected. Connect Google Drive to synchronise your learning data.');
  }
  const key = `${account.id}:${account.drive_revision}`;
  const cached = driveTokens.get(key);
  if (!force && cached && cached.expiresAt > Date.now() + 60000) return cached;
  const connection = await unseal('connection', account.drive_credential, env);
  let tokens;
  try {
    tokens = await requestGoogleToken({ grant_type: 'refresh_token', refresh_token: connection.refreshToken }, env, true);
  } catch (error) {
    if (error.code === 'reconnect_required') {
      const db = accountDb(env.COMMUNITY_DB);
      await db.run(`UPDATE learnium_accounts SET drive_credential = NULL, drive_revision = drive_revision + 1, updated_at = ?
        WHERE id = ? AND drive_revision = ?`, now(), account.id, account.drive_revision);
    }
    throw error;
  }
  if (tokens.refresh_token && tokens.refresh_token !== connection.refreshToken) {
    const credential = await seal('connection', { ...connection, refreshToken: tokens.refresh_token }, env);
    await accountDb(env.COMMUNITY_DB).run(
      'UPDATE learnium_accounts SET drive_credential = ? WHERE id = ? AND drive_revision = ?',
      credential, account.id, account.drive_revision,
    );
  }
  const result = {
    accessToken: tokens.access_token,
    expiresIn: Number(tokens.expires_in),
    expiresAt: Date.now() + Number(tokens.expires_in) * 1000,
    scope: typeof tokens.scope === 'string' ? tokens.scope : account.drive_scope,
  };
  if (driveTokens.size > 1000) driveTokens.clear();
  driveTokens.set(key, result);
  return result;
}

async function linkDrive(db, account, request, env, credential, scope = '', legacy = false) {
  const connection = await loadConnection(request, { credential }, env);
  if (connection.managedAccount && connection.managedAccount !== account.id) {
    fail(403, 'drive_in_use', 'This Google Drive connection belongs to another Learnium account.');
  }
  const tokens = await requestGoogleToken({ grant_type: 'refresh_token', refresh_token: connection.refreshToken }, env, true);
  const about = await googleJson(ABOUT_URL, { headers: { Authorization: `Bearer ${tokens.access_token}` } });
  if (!about.ok || !about.data.user?.permissionId) fail(502, 'upstream_unavailable', 'Could not verify the Google Drive account. Please try again.');
  const drive = about.data.user;
  if (drive.permissionId !== connection.account?.id) fail(403, 'drive_mismatch', 'The Google Drive account could not be verified.');

  account = await db.first('SELECT * FROM learnium_accounts WHERE id = ?', account.id);
  if (account.drive_id && account.drive_id !== drive.permissionId) {
    fail(409, 'drive_mismatch', `This Learnium account is linked to ${account.drive_email || 'another Google Drive'}. Reconnect that same Google Drive.`);
  }
  const other = await db.first('SELECT id FROM learnium_accounts WHERE drive_id = ? AND id != ?', drive.permissionId, account.id);
  if (other) fail(409, 'drive_in_use', 'This Google Drive is already linked to another Learnium account. Choose a different Google Drive.');

  const sameIdentity = normalizeEmail(drive.emailAddress) && normalizeEmail(drive.emailAddress) === normalizeEmail(account.email);
  const granted = typeof tokens.scope === 'string' ? tokens.scope : typeof scope === 'string' ? scope : '';
  const stored = await seal('connection', {
    ...connection,
    refreshToken: tokens.refresh_token || connection.refreshToken,
    managedAccount: account.id,
  }, env);
  try {
    const result = await db.run(
      `UPDATE learnium_accounts SET drive_id = ?, drive_email = ?, drive_name = ?, drive_credential = ?,
       drive_scope = ?, drive_connected_at = ?, drive_revision = drive_revision + 1, updated_at = ?
       WHERE id = ? AND (drive_id IS NULL OR drive_id = ?)`,
      drive.permissionId, drive.emailAddress || '', drive.displayName || '', stored, granted, now(), now(),
      account.id, drive.permissionId,
    );
    if (result?.meta && result.meta.changes === 0) fail(409, 'drive_mismatch', 'This Learnium account is already linked to another Google Drive.');
  } catch (error) {
    if (error instanceof AccountError) throw error;
    if (await db.first('SELECT id FROM learnium_accounts WHERE drive_id = ? AND id != ?', drive.permissionId, account.id)) {
      fail(409, 'drive_in_use', 'This Google Drive is already linked to another Learnium account. Choose a different Google Drive.');
    }
    throw error;
  }
  account = await db.first('SELECT * FROM learnium_accounts WHERE id = ?', account.id);
  if (sameIdentity || legacy) account = await attachLegacyIdentity(db, account, drive.permissionId);
  return account;
}

async function migrateLegacy(db, request, env, body) {
  const connection = await loadConnection(request, body, env);
  if (connection.managedAccount) fail(400, 'invalid_request', 'This connection has already been migrated.');
  const tokens = await requestGoogleToken({ grant_type: 'refresh_token', refresh_token: connection.refreshToken }, env, true);
  const about = await googleJson(ABOUT_URL, { headers: { Authorization: `Bearer ${tokens.access_token}` } });
  if (!about.ok || !about.data.user?.permissionId) fail(502, 'upstream_unavailable', 'Could not verify your previous Google connection.');
  const drive = about.data.user;
  if (drive.permissionId !== connection.account?.id) fail(403, 'drive_mismatch', 'Could not verify your previous Google connection.');
  const email = normalizeEmail(drive.emailAddress);
  let account = await db.first('SELECT * FROM learnium_accounts WHERE legacy_drive_id = ?', drive.permissionId);
  if (!account && email) {
    const matches = await db.all('SELECT * FROM learnium_accounts WHERE email = ?', email);
    if (matches.length === 1 && !matches[0].legacy_drive_id) account = matches[0];
  }
  if (!account) {
    try {
      account = await insertAccount(db, {
        id: drive.permissionId, legacyId: drive.permissionId, email,
        name: drive.displayName || '', legacy: true,
      });
    } catch (error) {
      account = await db.first('SELECT * FROM learnium_accounts WHERE legacy_drive_id = ?', drive.permissionId);
      if (!account) throw error;
    }
  }
  account = await attachLegacyIdentity(db, account, drive.permissionId);
  // An existing account may already have disconnected its Drive. Migration must not reconnect it.
  if (!account.drive_id) {
    account = await linkDrive(db, account, request, env, body.credential, typeof body.scope === 'string' ? body.scope : '', true);
  } else if (account.drive_id === drive.permissionId && account.drive_credential &&
      typeof body.scope === 'string' && body.scope.includes('https://www.googleapis.com/auth/drive.file') &&
      !account.drive_scope.includes('https://www.googleapis.com/auth/drive.file')) {
    account = await linkDrive(db, account, request, env, body.credential, body.scope, true);
  }
  return account;
}

function cleanProfiles(input) {
  if (!Array.isArray(input) || input.length > 100) fail(400, 'invalid_request', 'Send up to 100 profiles.');
  return input.map((p) => {
    if (!p || typeof p !== 'object' || !validId(p.id) || typeof p.name !== 'string') {
      fail(400, 'invalid_request', 'A profile is invalid.');
    }
    const name = p.name.trim().replace(/\s+/g, ' ');
    if (!name || name.length > 40) fail(400, 'invalid_request', 'Profile names must contain between 1 and 40 characters.');
    return {
      id: p.id,
      name,
      color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#1d3558',
      createdAt: typeof p.createdAt === 'string' ? p.createdAt.slice(0, 40) : '',
      updatedAt: typeof p.updatedAt === 'string' && Number.isFinite(Date.parse(p.updatedAt)) ? p.updatedAt : '',
      deleted: Boolean(p.deleted),
    };
  });
}

async function syncProfiles(db, account, body) {
  const incoming = body.profiles === undefined ? [] : cleanProfiles(body.profiles);
  const existing = new Map((await db.all('SELECT * FROM learnium_profiles WHERE account_id = ?', account.id)).map((p) => [p.id, p]));
  const reset = await db.first('SELECT reset_at FROM learnium_account_resets WHERE account_id = ?', account.id);
  const statements = [];
  for (const p of incoming) {
    const old = existing.get(p.id);
    if (!old && reset && body.resetAt !== reset.reset_at) {
      // A profile created on a device that has not seen the latest account reset is retired too.
      p.deleted = true;
      statements.push(['INSERT OR IGNORE INTO learnium_retired_profiles (account_id, profile_id, retired_at) VALUES (?, ?, ?)', account.id, p.id, reset.reset_at]);
    }
    if (old) {
      if (old.deleted) continue;
      if (!p.deleted && time(p.updatedAt) <= time(old.updated_at)) continue;
    }
    statements.push([
      `INSERT INTO learnium_profiles (account_id, id, name, color, created_at, updated_at, deleted)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(account_id, id) DO UPDATE SET
         name = excluded.name, color = excluded.color, updated_at = excluded.updated_at, deleted = excluded.deleted
       WHERE learnium_profiles.deleted = 0 AND
         (excluded.deleted = 1 OR excluded.updated_at > learnium_profiles.updated_at)`,
      account.id, p.id, p.name, p.color, p.createdAt, p.updatedAt, p.deleted ? 1 : 0,
    ]);
  }
  if (body.activeProfile !== undefined) {
    const active = body.activeProfile;
    if (!active || !validId(active.id) || typeof active.updatedAt !== 'string' || !Number.isFinite(Date.parse(active.updatedAt))) {
      fail(400, 'invalid_request', 'The active profile is invalid.');
    }
    const updatedAt = new Date(Math.min(Date.parse(active.updatedAt), Date.now() + 60000)).toISOString();
    if (time(updatedAt) > time(account.active_profile_updated_at)) {
      statements.push([
        `UPDATE learnium_accounts SET active_profile = ?, active_profile_updated_at = ?
         WHERE id = ? AND active_profile_updated_at < ?`,
        active.id, updatedAt, account.id, updatedAt,
      ]);
    }
  }
  if (body.profileConfirmed === true && !account.profile_confirmed) {
    statements.push(['UPDATE learnium_accounts SET profile_confirmed = 1 WHERE id = ?', account.id]);
  }
  if (body.legacyProfilesImported === true && !account.legacy_profiles_imported) {
    statements.push(['UPDATE learnium_accounts SET legacy_profiles_imported = 1 WHERE id = ?', account.id]);
  }
  await db.batch(statements);
  const remaining = await db.first('SELECT COUNT(*) AS n FROM learnium_profiles WHERE account_id = ? AND deleted = 0', account.id);
  if (!remaining.n) {
    const timestamp = now();
    await db.run(`INSERT INTO learnium_profiles (account_id, id, name, color, created_at, updated_at, deleted)
      VALUES (?, ?, 'My profile', '#1d3558', ?, ?, 0)`, account.id, crypto.randomUUID(), timestamp, timestamp);
  }
  return stateOf(db, account.id);
}

async function retireProfiles(db, account, body) {
  const all = body.all === true;
  const ids = all ? [] : body.ids;
  if (!Array.isArray(ids) || ids.length > 100 || (!all && !ids.length) || ids.some((id) => !validId(id))) {
    fail(400, 'invalid_request', 'Choose the profiles to remove.');
  }
  const replacement = body.replacement ? cleanProfiles([body.replacement])[0] : null;
  if (replacement && (replacement.deleted || replacement.id === 'default')) fail(400, 'invalid_request', 'The new profile is invalid.');
  const rows = await db.all('SELECT * FROM learnium_profiles WHERE account_id = ?', account.id);
  if (replacement && rows.some((p) => p.id === replacement.id)) fail(409, 'conflict', 'This change was already applied.');
  const timestamp = now();
  const targets = all ? rows.filter((p) => !p.deleted).map((p) => p.id) : ids;
  if (!all && targets.some((id) => !rows.some((p) => p.id === id && !p.deleted))) {
    fail(409, 'conflict', 'This profile was already removed. Reload Learnium and try again.');
  }
  const remaining = rows.filter((p) => !p.deleted && !targets.includes(p.id));
  const next = replacement || (!remaining.length ? { id: crypto.randomUUID(), name: 'My profile', color: '#1d3558' } : null);
  const statements = [];
  for (const id of targets) {
    const row = rows.find((p) => p.id === id);
    const updatedAt = new Date(Math.max(Date.now(), time(row.updated_at) + 1)).toISOString();
    statements.push(['UPDATE learnium_profiles SET deleted = 1, updated_at = ? WHERE account_id = ? AND id = ?', updatedAt, account.id, id]);
    statements.push(['INSERT OR IGNORE INTO learnium_retired_profiles (account_id, profile_id, retired_at) VALUES (?, ?, ?)', account.id, id, timestamp]);
  }
  if (next) {
    statements.push([`INSERT INTO learnium_profiles (account_id, id, name, color, created_at, updated_at, deleted)
      VALUES (?, ?, ?, ?, ?, ?, 0)`, account.id, next.id, next.name, next.color, timestamp, timestamp]);
  }
  if (all) {
    statements.push([`INSERT INTO learnium_account_resets (account_id, reset_at) VALUES (?, ?)
      ON CONFLICT(account_id) DO UPDATE SET reset_at = excluded.reset_at`, account.id, timestamp]);
    statements.push(['UPDATE learnium_accounts SET legacy_profiles_imported = 1 WHERE id = ?', account.id]);
  }
  const active = next?.id || (validId(body.activeId) && remaining.some((p) => p.id === body.activeId) ? body.activeId : remaining[0].id);
  const activeAt = new Date(Math.max(Date.now(), time(account.active_profile_updated_at) + 1)).toISOString();
  statements.push(['UPDATE learnium_accounts SET active_profile = ?, active_profile_updated_at = ?, updated_at = ? WHERE id = ?', active, activeAt, timestamp, account.id]);
  await db.batch(statements);
  return stateOf(db, account.id);
}

async function deletionPlan(env, account, plan) {
  if (!plan) fail(503, 'not_configured', 'Account deletion is not available.');
  try { return await plan(env, account); }
  catch (error) {
    if (error?.status && error.code) fail(error.status, error.code, error.message);
    throw error;
  }
}

async function deleteAccount(db, account, env, plan) {
  const { statements } = await deletionPlan(env, account, plan);
  const expires = Date.now() + SESSION_TTL;
  await db.batch([
    ...statements,
    ['DELETE FROM learnium_deleted_sessions WHERE expires_at <= ?', Date.now()],
    [`INSERT OR REPLACE INTO learnium_deleted_sessions (token_hash, expires_at)
      SELECT token_hash, ? FROM learnium_sessions WHERE account_id = ? AND expires_at > ?`, expires, account.id, Date.now()],
    ['DELETE FROM learnium_sessions WHERE account_id = ?', account.id],
    ['DELETE FROM learnium_profiles WHERE account_id = ?', account.id],
    ['DELETE FROM learnium_retired_profiles WHERE account_id = ?', account.id],
    ['DELETE FROM learnium_account_resets WHERE account_id = ?', account.id],
    ['DELETE FROM learnium_publication_drives WHERE account_id = ?', account.id],
    ['DELETE FROM learnium_legacy_identities WHERE email = ? OR drive_id = ?', account.email, account.legacy_drive_id || ''],
    ['DELETE FROM learnium_accounts WHERE id = ?', account.id],
  ]);
  for (const key of driveTokens.keys()) if (key.startsWith(`${account.id}:`)) driveTokens.delete(key);
}

export async function rememberLegacyIdentity(env, identity) {
  if (!identity.email) return;
  const db = await initializeAccounts(env);
  const email = normalizeEmail(identity.email);
  const old = await db.first('SELECT drive_id FROM learnium_legacy_identities WHERE email = ?', email);
  if (old?.drive_id === identity.googleId) return;
  await db.run(`INSERT INTO learnium_legacy_identities (email, drive_id) VALUES (?, ?)
    ON CONFLICT(email) DO UPDATE SET drive_id = excluded.drive_id`, email, identity.googleId);
}

export async function communityIdentity(request, env) {
  const { account, db } = await readSession(request, env);
  let user = account.community_user_id
    ? await db.first('SELECT * FROM community_users WHERE id = ?', account.community_user_id)
    : null;
  if (!user) {
    const googleId = account.legacy_drive_id || `learnium:${account.id}`;
    user = await db.first('SELECT * FROM community_users WHERE google_id = ?', googleId);
    if (!user) {
      const userId = crypto.randomUUID();
      await db.run('INSERT OR IGNORE INTO community_users (id, google_id, display_name, created_at) VALUES (?, ?, ?, ?)',
        userId, googleId, `Learner ${userId.slice(0, 6)}`, now());
      user = await db.first('SELECT * FROM community_users WHERE google_id = ?', googleId);
    }
    await db.run('UPDATE learnium_accounts SET community_user_id = ? WHERE id = ?', user.id, account.id);
  }
  return { account, user };
}

export async function communityDriveToken(env, accountId) {
  const db = await initializeAccounts(env);
  const account = await db.first('SELECT * FROM learnium_accounts WHERE id = ?', accountId);
  if (!account) fail(401, 'session_expired', 'Please sign in to Learnium again.');
  return (await refreshDrive(account, env)).accessToken;
}

export async function recordPublicationDrive(env, accountId, fileId) {
  const db = await initializeAccounts(env);
  await db.run(`INSERT OR IGNORE INTO learnium_publication_drives (file_id, account_id, drive_id)
    SELECT ?, id, drive_id FROM learnium_accounts WHERE id = ? AND drive_id IS NOT NULL`, fileId, accountId);
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}

async function bodyOf(request) {
  const type = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') fail(415, 'invalid_request', 'Expected a JSON request.');
  const text = await request.text();
  if (text.length > 65536) fail(413, 'too_large', 'The request is too large.');
  try {
    const data = JSON.parse(text || '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    fail(400, 'invalid_request', 'The request body is not valid JSON.');
  }
}

function finish(response, request, env) {
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Vary', 'Origin');
  const origin = request.headers.get('Origin');
  if (origin && allowedOrigins(env).has(origin)) response.headers.set('Access-Control-Allow-Origin', origin);
  return response;
}

function errorResponse(error) {
  if (error instanceof AccountError) return json({ error: error.code, message: error.message }, error.status);
  if (error instanceof cryptoAuth.AuthError) return json({ error: error.code, message: error.message }, error.status);
  console.error('Learnium account service error:', error?.message || error);
  return json({ error: 'service_error', message: 'The Learnium account service encountered an error. Please try again.' }, 500);
}

export async function completeIdentity(request, env, identityValue, initializeCommunity) {
  try {
    const identity = await unseal('identity', identityValue, env);
    const origin = request.headers.get('Origin');
    if (!origin || origin !== identity.origin) fail(403, 'invalid_origin', 'This sign-in belongs to a different website.');
    await initializeCommunity(env.COMMUNITY_DB);
    const db = await initializeAccounts(env);
    const { account, created } = await signInIdentity(db, identity);
    const token = await createSession(db, account.id, origin);
    return finish(json({ session: token, created, ...(await stateOf(db, account.id)) }), request, env);
  } catch (error) {
    return finish(errorResponse(error), request, env);
  }
}

export async function accountFetch(request, env, initializeCommunity, plan) {
  let response;
  try {
    const origin = request.headers.get('Origin');
    const allowed = origin !== null && allowedOrigins(env).has(origin);
    if ((origin !== null && !allowed) || (request.method === 'POST' && !allowed)) {
      fail(403, 'invalid_origin', 'This website is not allowed to use Learnium accounts.');
    }
    const path = new URL(request.url).pathname;
    if (request.method === 'OPTIONS') {
      const headers = (request.headers.get('Access-Control-Request-Headers') || '').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);
      if (headers.some((v) => !['authorization', 'content-type'].includes(v))) fail(403, 'invalid_request', 'Request headers are not allowed.');
      response = new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          'Access-Control-Max-Age': '600',
        },
      });
      return finish(response, request, env);
    }
    if (path === '/account/health' && request.method === 'GET') {
      return finish(json({ ok: true, configured: Boolean(env.COMMUNITY_DB && env.GOOGLE_CLIENT_SECRET), version: 3 }), request, env);
    }
    if (!env.COMMUNITY_DB) fail(503, 'not_configured', 'Learnium accounts are not available yet. The Learnium service needs an update.');
    await initializeCommunity(env.COMMUNITY_DB);
    const db = await initializeAccounts(env);

    if (path === '/account/migrate' && request.method === 'POST') {
      const body = await bodyOf(request);
      const account = await migrateLegacy(db, request, env, body);
      const token = await createSession(db, account.id, origin);
      response = json({ session: token, created: false, ...(await stateOf(db, account.id)) });
    } else {
      const { account, tokenHash } = await readSession(request, env);
      if (path === '/account' && request.method === 'GET') {
        response = json(await stateOf(db, account.id));
      } else if (path === '/account/sync' && request.method === 'POST') {
        response = json(await syncProfiles(db, account, await bodyOf(request)));
      } else if (path === '/account/profiles/retire' && request.method === 'POST') {
        response = json(await retireProfiles(db, account, await bodyOf(request)));
      } else if (path === '/account/deletion' && request.method === 'GET') {
        const { files } = await deletionPlan(env, account, plan);
        const published = await db.all('SELECT file_id FROM learnium_publication_drives WHERE account_id = ?', account.id);
        response = json({ ok: true, driveFileIds: [...new Set([...files, ...published.map((r) => r.file_id)])] });
      } else if (path === '/account/delete' && request.method === 'POST') {
        const body = await bodyOf(request);
        if (body.confirm !== 'DELETE') fail(400, 'invalid_request', 'Type DELETE to confirm.');
        await deleteAccount(db, account, env, plan);
        response = json({ ok: true });
      } else if (path === '/account/signout' && request.method === 'POST') {
        await db.run('DELETE FROM learnium_sessions WHERE token_hash = ?', tokenHash);
        response = json({ ok: true });
      } else if (path === '/account/drive/link' && request.method === 'POST') {
        const body = await bodyOf(request);
        await linkDrive(db, account, request, env, body.credential, body.scope);
        response = json(await stateOf(db, account.id));
      } else if (path === '/account/drive/disconnect' && request.method === 'POST') {
        await db.run(`UPDATE learnium_accounts SET drive_credential = NULL, drive_revision = drive_revision + 1,
          updated_at = ? WHERE id = ?`, now(), account.id);
        response = json(await stateOf(db, account.id));
      } else if (path === '/account/drive/token' && request.method === 'POST') {
        const body = await bodyOf(request);
        const token = await refreshDrive(account, env, body.force === true);
        response = json({
          accessToken: token.accessToken,
          expiresIn: Math.max(1, Math.floor((token.expiresAt - Date.now()) / 1000)),
          scope: token.scope,
        });
      } else {
        fail(404, 'not_found', 'Unknown account address.');
      }
    }
  } catch (error) {
    response = errorResponse(error);
  }
  return finish(response, request, env);
}
