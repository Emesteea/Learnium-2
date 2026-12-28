import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import combined from '../workers/community/combined.js';
import { initializeCommunityDatabase } from '../workers/community/worker.js';
import { initializeAccounts } from '../workers/community/accounts.js';
import { createDatabase } from './helpers/community-service.mjs';

const origin = 'https://emesteea.github.io';
let env, db;

function account(name) {
  const time = new Date().toISOString();
  db.prepare('INSERT INTO learnium_accounts (id,google_sub,email,name,created_at,updated_at) VALUES (?,?,?,?,?,?)')
    .run(name, `sub-${name}`, `${name}@example.com`, name, time, time);
  db.prepare("INSERT INTO learnium_profiles (account_id,id,name,color,created_at,updated_at) VALUES (?,'default','My profile','#1d3558','','')").run(name);
  return session(name);
}
function session(name) {
  const token = `ls_${createHash('sha256').update(Math.random().toString()).digest('hex')}`;
  db.prepare('INSERT INTO learnium_sessions (token_hash,account_id,origin,created_at,expires_at) VALUES (?,?,?,?,?)')
    .run(createHash('sha256').update(token).digest('hex'), name, origin, Date.now(), Date.now() + 86400000);
  return token;
}
async function call(path, token, body) {
  const response = await combined.fetch(new Request(`https://service.example${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Origin: origin, Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }), env);
  return { status: response.status, data: await response.json() };
}
const count = (sql, ...args) => db.prepare(sql).get(...args).n;

before(async () => {
  env = { COMMUNITY_DB: createDatabase(), COMMUNITY_OWNER_EMAIL: 'owner@example.com', GOOGLE_CLIENT_SECRET: 'test-secret' };
  db = env.COMMUNITY_DB.sqlite;
  await initializeCommunityDatabase(env.COMMUNITY_DB);
  await initializeAccounts(env);
});
after(() => db.close());

test('retiring profiles keeps tombstones and a replacement', async () => {
  const token = account('alice');
  const reset = await call('/account/profiles/retire', token, { ids: ['default'], replacement: { id: 'fresh', name: 'My profile', color: '#1d3558' } });
  assert.equal(reset.status, 200);
  assert.equal(reset.data.activeProfile, 'fresh');
  assert.deepEqual(reset.data.retiredProfiles, ['default']);
  assert(reset.data.profiles.find((p) => p.id === 'default').deleted);

  const stale = await call('/account/sync', token, { profiles: [{ id: 'default', name: 'Old', updatedAt: new Date(Date.now() + 1000).toISOString() }] });
  assert(stale.data.profiles.find((p) => p.id === 'default').deleted);
  assert.equal((await call('/account/profiles/retire', token, { ids: ['default'] })).status, 409);

  const last = await call('/account/profiles/retire', token, { ids: ['fresh'] });
  assert.equal(last.data.profiles.filter((p) => !p.deleted).length, 1);

  const all = await call('/account/profiles/retire', token, { all: true, replacement: { id: 'blank', name: 'My profile' } });
  assert.deepEqual(all.data.profiles.filter((p) => !p.deleted).map((p) => p.id), ['blank']);
  const offline = await call('/account/sync', token, { profiles: [{ id: 'offline', name: 'Offline', updatedAt: new Date().toISOString() }] });
  assert(offline.data.profiles.find((p) => p.id === 'offline').deleted);
  assert(offline.data.retiredProfiles.includes('offline'));
  const later = await call('/account/sync', token, { resetAt: all.data.resetAt, profiles: [{ id: 'later', name: 'Later', updatedAt: new Date().toISOString() }] });
  assert.equal(later.data.profiles.find((p) => p.id === 'later').deleted, false);
});

test('deleting an account removes its data and protects the owner', async () => {
  const owner = account('owner');
  assert.equal((await call('/account/deletion', owner)).status, 403);
  assert.equal((await call('/account/delete', owner, { confirm: 'DELETE' })).status, 403);

  const token = account('bob');
  const other = session('bob');
  const user = (await call('/community/me', token)).data.user;
  assert.equal((await call('/community/feedback', token, { topic: 'Suggestion', body: 'Hello' })).status < 300, true);
  const time = new Date().toISOString();
  db.prepare(`INSERT INTO community_listings (id,owner_id,title,module_id,category,difficulty,language,status,file_id,checksum,size,entry_count,created_at,updated_at)
    VALUES ('l1',?,'T','general','c','d','en','published','f1','x',1,1,?,?)`).run(user.id, time, time);
  db.prepare("INSERT INTO community_files (file_id,listing_id,owner_id,created_at) VALUES ('f1','l1',?,?)").run(user.id, time);
  db.prepare("INSERT INTO community_comments (id,listing_id,user_id,body,created_at,updated_at) VALUES ('c1','l1','someone','Hi',?,?)").run(time, time);
  await call('/account/profiles/retire', token, { all: true });

  assert.deepEqual((await call('/account/deletion', token)).data.driveFileIds, ['f1']);
  assert.equal((await call('/account/delete', token, { confirm: 'no' })).status, 400);
  assert.equal((await call('/account/delete', token, { confirm: 'DELETE' })).status, 200);

  for (const table of ['learnium_profiles', 'learnium_sessions', 'learnium_retired_profiles', 'learnium_account_resets']) {
    assert.equal(count(`SELECT COUNT(*) AS n FROM ${table} WHERE account_id='bob'`), 0, table);
  }
  assert.equal(count("SELECT COUNT(*) AS n FROM learnium_accounts WHERE id='bob'"), 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM community_users WHERE id=?', user.id), 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM community_feedback WHERE user_id=?', user.id), 0);
  assert.equal(count("SELECT COUNT(*) AS n FROM community_listings WHERE id='l1'"), 0);
  assert.equal(count("SELECT COUNT(*) AS n FROM community_comments WHERE id='c1'"), 0);
  assert.equal((await call('/account', other)).data.error, 'account_deleted');
});
