import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import community from '../workers/community/worker.js';
import { ADMINS } from '../workers/community/admins.js';
import { createDatabase, createGoogle, samplePackage } from './helpers/community-service.mjs';

const realFetch = globalThis.fetch;
let google;
let env;
const origin = 'https://emesteea.github.io';

before(() => {
  google = createGoogle();
  google.addUser('registered', ADMINS[0].email);
  env = { COMMUNITY_DB: createDatabase(), COMMUNITY_OWNER_EMAIL: 'owner@example.com' };
  globalThis.fetch = async (input, options) => {
    const response = await google.handle(input, options);
    if (!response) throw new Error(`Unexpected request: ${input}`);
    return response;
  };
});
after(() => {
  globalThis.fetch = realFetch;
  env.COMMUNITY_DB.sqlite.close();
});

async function call(path, user, body) {
  const headers = { Origin: origin };
  if (user) headers.Authorization = `Bearer token-${user}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const request = new Request(`https://service.example/community${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  Object.defineProperty(request, 'cf', { value: { country: 'BD' } });
  const response = await community.fetch(request, env);
  return { status: response.status, data: await response.json() };
}
async function ok(path, user, body) {
  const result = await call(path, user, body);
  assert(result.status >= 200 && result.status < 300, `${path}: ${result.status} ${JSON.stringify(result.data)}`);
  return result.data;
}
function publish(user, title, identity) {
  const fileId = google.addPublication(user, samplePackage(title));
  return call('/listings', user, { title, category: 'Other', fileId, ...(identity ? { identity } : {}) });
}
const named = (name, profileId = 'default') => ({ profileId, name });

test('owners are registered in source and existing owner settings remain valid', async () => {
  assert.equal(ADMINS[0].email, 'emesteea29nov@gmail.com');
  assert.equal((await ok('/me', 'registered')).user.role, 'owner');
  assert.equal((await ok('/me', 'owner')).user.role, 'owner');
  assert.equal((await ok('/me', 'alice')).user.role, 'user');
  const users = (await ok('/admin/users', 'registered')).items;
  assert.equal(users.filter((u) => u.role === 'owner').length, 2);
});

test('profile names follow renamed profiles and anonymous content hides its author', async () => {
  const legacy = (await publish('alice', 'Legacy challenge')).data.listing;
  assert.match(legacy.creator.name, /^Learner /);
  assert.equal((await publish('alice', 'Default name', named('My profile'))).status, 400);

  const first = await publish('alice', 'Named challenge', named('Alice'));
  assert.equal(first.status, 201, JSON.stringify(first.data));
  const id = first.data.listing.id;
  assert.equal(first.data.listing.creator.name, 'Alice');
  assert.equal((await ok(`/listings/${legacy.id}`)).listing.creator.name, 'Alice');

  const secret = (await publish('alice', 'Anonymous challenge', { anonymous: true })).data.listing;
  assert.equal(secret.anonymous, true);
  assert.match(secret.creator.name, /^Learner /);
  const alice = (await ok('/me', 'alice')).user;

  await ok(`/listings/${id}/comments`, 'alice', { body: 'Named comment', identity: named('Second Alice', 'second') });
  await ok(`/listings/${id}/comments`, 'alice', { body: 'Secret comment', identity: { anonymous: true } });
  const publicComments = (await ok(`/listings/${id}/comments`, 'bob')).items;
  const hidden = publicComments.find((c) => c.anonymous);
  assert.notEqual(hidden.author.id, alice.id);
  assert.equal(hidden.actualAuthor, undefined);
  assert.equal(hidden.isCreator, false);
  const ownerComments = (await ok(`/listings/${id}/comments`, 'registered')).items;
  assert.equal(ownerComments.find((c) => c.anonymous).actualAuthor.id, alice.id);

  const publicSecret = (await ok(`/listings/${secret.id}`, 'bob')).listing;
  assert.notEqual(publicSecret.creator.id, alice.id);
  assert.equal(publicSecret.authorProfileId, undefined);
  assert.equal((await ok('/listings?q=Alice')).items.some((l) => l.id === secret.id), false);

  await ok('/me/profiles', 'alice', { profiles: [{ id: 'default', name: 'Alice Renamed' }, { id: 'private', name: 'Private profile' }] });
  assert.equal((await ok(`/listings/${id}`)).listing.creator.name, 'Alice Renamed');
  assert.equal((await ok(`/listings/${legacy.id}`)).listing.creator.name, 'Alice Renamed');
  assert.equal((await ok(`/listings/${secret.id}`)).listing.creator.name, secret.creator.name);
  assert.equal((await ok('/me', 'alice')).user.profiles.some((p) => p.id === 'private'), false);

  const edited = await ok(`/listings/${secret.id}/details`, 'alice', { identity: { anonymous: true } });
  assert.equal(edited.listing.creator.name, secret.creator.name);
  assert.equal((await call(`/listings/${id}/details`, 'registered', { identity: named('Other') })).status, 403);

  await ok('/me', 'bob', { displayName: 'Custom Bob' });
  const bobLegacy = (await publish('bob', 'Bob legacy')).data.listing;
  await publish('bob', 'Bob new', named('Bob Profile'));
  assert.equal((await ok(`/listings/${bobLegacy.id}`)).listing.creator.name, 'Custom Bob');
  assert.equal((await ok('/me', 'bob')).user.legacyName, 'Custom Bob');
  await ok('/me/legacy-content', 'bob', named('Bob Profile'));
  assert.equal((await ok(`/listings/${bobLegacy.id}`)).listing.creator.name, 'Bob Profile');
  assert.equal((await ok('/me', 'bob')).user.legacyName, '');
});

test('feedback is private, supports replies, and is removed with Community data', async () => {
  assert.equal((await call('/feedback', null, { topic: 'Suggestion', body: 'Hello' })).status, 401);
  assert.equal((await call('/feedback', 'alice', { topic: 'Invalid', body: 'Hello' })).status, 400);
  const sent = await ok('/feedback', 'alice', { topic: 'Suggestion', body: 'Add more lessons', identity: { anonymous: true } });
  assert.equal((await ok('/feedback', 'bob')).items.length, 0);
  assert.equal((await call('/admin/feedback', 'bob')).status, 403);
  assert.equal((await ok('/me', 'registered')).user.newFeedback, 1);

  const inbox = await ok('/admin/feedback?status=new&q=lessons', 'registered');
  assert.equal(inbox.items.length, 1);
  assert.equal(inbox.items[0].author.anonymous, true);
  assert(inbox.items[0].author.id);
  assert.equal((await ok(`/admin/feedback?userId=${inbox.items[0].author.id}`, 'registered')).items.length, 1);
  assert.equal((await ok('/admin/feedback?userId=someone-else', 'registered')).items.length, 0);
  await ok(`/admin/feedback/${sent.id}`, 'registered', { action: 'reply', body: 'We are working on it.' });
  assert.equal((await ok('/me', 'alice')).user.unreadFeedback, 1);
  assert.equal((await call(`/feedback/${sent.id}/delete`, 'bob', {})).status, 404);
  await ok('/feedback/read', 'alice', {});
  assert.equal((await ok('/me', 'alice')).user.unreadFeedback, 0);
  await ok(`/admin/feedback/${sent.id}`, 'registered', { action: 'status', status: 'resolved' });
  assert.equal((await ok('/feedback', 'alice')).items[0].status, 'resolved');

  await ok('/feedback', 'bob', { topic: 'Problem', body: 'Delete me', identity: named('Bob Profile') });
  const bob = (await ok('/me', 'bob')).user;
  await ok('/me/delete', 'bob', {});
  const db = env.COMMUNITY_DB.sqlite;
  for (const table of ['community_feedback', 'community_authors', 'community_profiles', 'community_activity', 'app_daily_users']) {
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id=?`).get(bob.id).n, 0, table);
  }
});

test('statistics record visitors, users, and errors', async () => {
  const visitor = 'visitor-0000000000000001';
  const context = { language: 'en', device: 'mobile', browser: 'Chrome', referrer: 'example.org' };
  await ok('/analytics', null, { visitor, context, events: [
    { type: 'visit' }, { type: 'page', value: 'home' }, { type: 'search_empty', value: 'astronomy' },
    { type: 'sign_in' }, { type: 'unknown' },
  ] });
  await ok('/analytics', 'alice', { visitor, context, events: [
    { type: 'visit' }, { type: 'sign_in' }, { type: 'discipline_open', value: 'chess' }, { type: 'error', value: 'application' },
  ] });
  assert.equal((await call('/analytics', null, { visitor: 'bad', events: [] })).status, 400);
  const stats = await ok('/admin/statistics', 'registered');
  assert.equal(stats.summary.visits, 2);
  assert.equal(stats.summary.uniqueVisitors, 1);
  assert.equal(stats.summary.newVisitors, 1);
  assert.equal(stats.summary.returningVisits, 1);
  assert.equal(stats.summary.signIns, 1);
  assert.equal(stats.summary.activeUsers, 1);
  assert.equal(stats.summary.pageViews, 1);
  assert.deepEqual(stats.breakdown.country, [{ name: 'BD', count: 2 }]);
  assert.equal(stats.breakdown.search_empty[0].name, 'astronomy');
  assert.equal(stats.daily.length, 30);
  assert.equal((await call('/admin/statistics?from=2026-02-30&to=2026-03-01', 'registered')).status, 400);
  assert.equal((await call('/admin/statistics', 'alice')).status, 403);

  await ok('/analytics/delete', null, { visitor });
  assert.equal((await ok('/admin/statistics', 'registered')).summary.uniqueVisitors, 0);
});

test('the owner can clear usage statistics without removing other records', async () => {
  const visitor = 'visitor-0000000000000002';
  await ok('/analytics', 'alice', { visitor, context: { language: 'en', device: 'desktop', browser: 'Chrome', referrer: 'direct' }, events: [{ type: 'visit' }, { type: 'page', value: 'home' }] });
  const before = await ok('/admin/statistics', 'registered');
  assert.ok(before.summary.visits >= 1);
  const users = before.summary.totalUsers;
  assert.equal((await call('/admin/statistics', 'alice', { action: 'clear', confirmation: 'CLEAR' })).status, 403);
  assert.equal((await call('/admin/statistics', 'registered', { action: 'clear', confirmation: 'clear' })).status, 400);
  await ok('/admin/statistics', 'registered', { action: 'clear', confirmation: 'CLEAR' });
  const after = await ok('/admin/statistics', 'registered');
  assert.equal(after.summary.visits, 0);
  assert.equal(after.summary.uniqueVisitors, 0);
  assert.equal(after.summary.pageViews, 0);
  assert.equal(after.summary.totalUsers, users);
  assert.equal(env.COMMUNITY_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM app_metrics').get().n, 0);
  assert.equal(env.COMMUNITY_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM app_visitors').get().n, 0);
  assert.ok(env.COMMUNITY_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM community_users').get().n >= users);
});

test('administration tools manage announcements, files, bulk actions, and logs', async () => {
  const moderator = (await ok('/me', 'moderator')).user;
  await ok(`/admin/users/${moderator.id}`, 'registered', { action: 'role', role: 'moderator' });
  for (const path of ['/admin/statistics', '/admin/feedback', '/admin/announcements', '/admin/files', '/admin/health']) {
    assert.equal((await call(path, 'moderator')).status, 403, path);
  }

  const active = await ok('/admin/announcements', 'registered', { title: 'Welcome', body: 'Hello learners', kind: 'info' });
  await ok('/admin/announcements', 'registered', {
    title: 'Future maintenance', body: 'Later', kind: 'maintenance',
    startsAt: new Date(Date.now() + 86400000).toISOString(),
  });
  assert.deepEqual((await ok('/announcements')).items.map((a) => a.title), ['Welcome']);
  assert.equal((await call('/admin/announcements', 'registered', {
    title: 'Invalid', body: 'Invalid', startsAt: '2026-12-28T00:00:00Z', endsAt: '2026-12-27T00:00:00Z',
  })).status, 400);
  await ok(`/admin/announcements/${active.id}`, 'registered', { title: 'Welcome', body: 'Hello learners', enabled: false });
  assert.equal((await ok('/announcements')).items.length, 0);
  await ok(`/admin/announcements/${active.id}`, 'registered', { action: 'delete' });

  const files = (await ok('/admin/files', 'registered')).items;
  assert(files.length >= 2);
  const missing = env.COMMUNITY_DB.sqlite.prepare('SELECT file_id FROM community_listings WHERE id=?').get(files[0].id).file_id;
  google.files.get(missing).trashed = true;
  const checked = await ok('/admin/files', 'registered', { ids: files.slice(0, 2).map((f) => f.id) });
  assert.equal(checked.items[0].check, 'unavailable');
  assert.equal(checked.items[1].check, 'available');
  assert.equal((await ok('/admin/files?problems=1', 'registered')).items.length, 1);

  const ids = files.slice(0, 2).map((f) => f.id);
  assert.equal((await call('/admin/bulk', 'moderator', { ids, action: 'hide' })).status, 400);
  assert.equal((await call('/admin/bulk', 'alice', { ids, action: 'feature' })).status, 403);
  await ok('/admin/bulk', 'moderator', { ids, action: 'hide', reason: 'Bulk review' });
  assert.equal((await ok(`/listings/${ids[0]}`, 'registered')).listing.status, 'hidden');
  await ok('/admin/bulk', 'moderator', { ids, action: 'restore' });

  const alice = (await ok('/me', 'alice')).user;
  const moderatorView = await ok(`/admin/users/${alice.id}`, 'moderator');
  assert(moderatorView.listings.every((l) => !l.anonymous));
  const ownerView = await ok(`/admin/users/${alice.id}`, 'registered');
  assert(ownerView.listings.some((l) => l.anonymous));
  assert.equal((await ok('/admin/users?q=Alice%20Renamed&sort=active', 'registered')).items.length, 1);

  const audit = await ok('/admin/audit?type=listing&q=bulk%20review', 'registered');
  assert.equal(audit.items.length, 2);
  const health = await ok('/admin/health', 'registered');
  assert.equal(health.database.ok, true);
  assert.equal(health.fileProblems, 1);
});
