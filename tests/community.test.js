import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import community from '../workers/community/worker.js';
import combined from '../workers/community/combined.js';
import { createDatabase, createGoogle, samplePackage } from './helpers/community-service.mjs';

const realFetch = globalThis.fetch;
let google;
let env;
const origin = 'https://emesteea.github.io';

before(() => {
  google = createGoogle();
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

async function call(path, { user, method = 'GET', body, requestOrigin = origin, service = community, environment = env } = {}) {
  const headers = {};
  if (requestOrigin) headers.Origin = requestOrigin;
  if (user) headers.Authorization = `Bearer token-${user}`;
  if (method === 'POST') headers['Content-Type'] = 'application/json';
  const response = await service.fetch(new Request(`https://service.example/community${path}`, {
    method, headers, ...(method === 'POST' ? { body: JSON.stringify(body || {}) } : {}),
  }), environment);
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: response.status, data, headers: response.headers };
}
const send = (path, user, body = {}) => call(path, { user, method: 'POST', body });

async function publish(user, title, extra = {}) {
  const fileId = google.addPublication(user, samplePackage(title, extra.moduleId || 'chess'));
  return send('/listings', user, { title, description: 'A shared course', category: 'Games and puzzles', difficulty: 'beginner', language: 'English', tags: ['basics'], fileId, ...extra });
}

test('Community is optional and existing authentication remains available', async () => {
  const missing = await call('/listings', { environment: {} });
  assert.equal(missing.status, 503);
  assert.equal(missing.data.error, 'not_configured');
  const health = await call('/health', { environment: {} });
  assert.equal(health.data.configured, false);
  const auth = await combined.fetch(new Request('https://service.example/unknown'), {});
  assert.notEqual(auth.status, 500);
  const forbidden = await call('/listings', { requestOrigin: 'https://untrusted.example' });
  assert.equal(forbidden.status, 403);
});

test('publishing, discovery, reactions, comments, and moderation work together', async () => {
  assert.equal((await send('/listings', null, {})).status, 401);
  assert.equal((await call('/me', { user: 'unknown' })).status, 401);

  const created = await publish('alice', 'Chess fundamentals');
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.listing.id;
  assert.equal(created.data.listing.source, 'community');

  const alice = (await call('/me', { user: 'alice' })).data.user;
  const bob = (await call('/me', { user: 'bob' })).data.user;
  const moderator = (await call('/me', { user: 'moderator' })).data.user;
  assert.equal((await call('/me', { user: 'owner' })).data.user.role, 'owner');
  assert.equal(alice.role, 'user');
  assert.equal((await send('/me', 'alice', { displayName: 'Alice Teacher' })).status, 200);
  assert.equal((await send('/me', 'alice', { displayName: 'alice@example.com' })).status, 400);

  const list = await call('/listings?q=fundamentals&module=chess&tag=basics');
  assert.equal(list.status, 200);
  assert.equal(list.data.total, 1);
  assert.equal(list.data.items[0].creator.name, 'Alice Teacher');
  assert.equal(list.data.items[0].driveFileId, undefined);
  assert(!JSON.stringify(list.data).includes('@example.com'));
  assert.equal((await call('/listings?module=web-development')).data.total, 0);

  const content = await call(`/listings/${id}/content`);
  assert.equal(content.status, 200);
  assert.equal(content.data.challenge.title, 'Chess fundamentals');

  assert.equal((await publish('bob', 'Fake official', { official: true })).status, 403);
  const official = await publish('owner', 'Official chess', { official: true });
  assert.equal(official.status, 201);
  assert.equal(official.data.listing.creator.name, 'Learnium');

  const stolen = google.addPublication('alice', samplePackage('Private ownership'));
  assert([400, 403].includes((await send('/listings', 'bob', { title: 'Stolen', fileId: stolen })).status));

  assert.equal((await send(`/listings/${id}/like`, 'bob', { active: true })).data.listing.likes, 1);
  assert.equal((await send(`/listings/${id}/like`, 'bob', { active: true })).data.listing.likes, 1);
  assert.equal((await send(`/listings/${id}/favourite`, 'bob', { active: true })).status, 200);
  assert.equal((await call('/favourites', { user: 'bob' })).data.items.length, 1);
  assert.equal((await call('/favourites', { user: 'alice' })).data.items.length, 0);
  await send(`/listings/${id}/added`, 'bob');
  await send(`/listings/${id}/added`, 'bob');
  assert.equal((await call(`/listings/${id}`)).data.listing.additions, 1);

  const comment = await send(`/listings/${id}/comments`, 'bob', { body: '<b>How do I start?</b>' });
  assert.equal(comment.status, 201);
  const commentId = comment.data.comment.id;
  assert.equal((await send(`/listings/${id}/comments`, 'bob', { body: 'Reply', parentId: commentId })).status, 403);
  assert.equal((await send(`/listings/${id}/comments`, 'alice', { body: 'Start with the first lesson.', parentId: commentId })).status, 201);
  assert.equal((await send(`/comments/${commentId}/edit`, 'alice', { body: 'Changed' })).status, 403);
  assert.equal((await send(`/comments/${commentId}/edit`, 'bob', { body: 'Where do I start?' })).status, 200);
  assert.equal((await call(`/listings/${id}/comments`)).data.items.length, 2);

  assert.equal((await send(`/listings/${id}/details`, 'bob', { title: 'Hijacked' })).status, 403);
  assert.equal((await send(`/listings/${id}/delete`, 'bob')).status, 403);
  assert.equal((await call('/admin/overview', { user: 'bob' })).status, 403);

  assert.equal((await send(`/admin/users/${moderator.id}`, 'owner', { action: 'role', role: 'moderator' })).status, 200);
  assert.equal((await send(`/admin/users/${bob.id}`, 'moderator', { action: 'role', role: 'developer' })).status, 403);
  assert.equal((await send('/reports', 'bob', { targetType: 'listing', targetId: id, reason: 'spam', details: 'Test report' })).status, 201);
  const reports = await call('/admin/reports', { user: 'moderator' });
  assert.equal(reports.data.items.length, 1);
  assert.equal((await send(`/admin/reports/${reports.data.items[0].id}`, 'moderator', { action: 'remove', reason: 'Needs correction' })).status, 200);
  assert.equal((await call(`/listings/${id}`)).status, 404);
  assert.equal((await call(`/listings/${id}/content`)).status, 404);
  assert.equal((await call('/favourites', { user: 'bob' })).data.items[0].available, false);
  assert.equal((await send(`/admin/listings/${id}`, 'moderator', { action: 'restore' })).status, 200);

  const updatedFile = google.addPublication('alice', samplePackage('Chess fundamentals updated'));
  const updated = await send(`/listings/${id}/content`, 'alice', { fileId: updatedFile, expectedVersion: 1 });
  assert.equal(updated.status, 200, JSON.stringify(updated.data));
  assert.equal(updated.data.listing.version, 2);
  assert.equal(updated.data.previousFileIds.length, 1);
  assert.equal((await call(`/me/files/${updatedFile}`, { user: 'alice' })).data.registered, true);
  assert.equal((await call(`/me/files/${updatedFile}`, { user: 'bob' })).data.registered, false);

  const stale = google.addPublication('alice', samplePackage('Stale'));
  assert.equal((await send(`/listings/${id}/content`, 'alice', { fileId: stale, expectedVersion: 1 })).status, 409);

  const file = google.files.get(updatedFile);
  const original = file.content;
  file.content = original.replace('Learn the basics.', 'Changed outside Learnium.');
  // Node has no Cloudflare cache, so the changed bytes are detected.
  assert.equal((await call(`/listings/${id}/content`)).status, 409);
  file.content = original;

  assert.equal((await send('/admin/settings', 'moderator', { requireReview: true })).status, 403);
  assert.equal((await send('/admin/settings', 'owner', { requireReview: true })).status, 200);
  const pendingFile = google.addPublication('alice', samplePackage('Pending version'));
  const pending = await send(`/listings/${id}/content`, 'alice', { fileId: pendingFile, expectedVersion: 2 });
  assert.equal(pending.status, 200);
  assert.equal(pending.data.listing.pendingUpdate, true);
  assert.equal((await call(`/listings/${id}/content`)).data.challenge.title, 'Chess fundamentals updated');
  assert.equal((await call(`/listings/${id}/content?pending=1`, { user: 'bob' })).status, 404);
  assert.equal((await call(`/listings/${id}/content?pending=1`, { user: 'moderator' })).data.challenge.title, 'Pending version');
  assert.equal((await call('/admin/listings?status=pending', { user: 'moderator' })).data.total, 1);
  assert.equal((await send(`/admin/listings/${id}`, 'moderator', { action: 'approve' })).status, 200);
  assert.equal((await call(`/listings/${id}/content`)).data.challenge.title, 'Pending version');
  await send('/admin/settings', 'owner', { requireReview: false });

  const unpublished = await send(`/listings/${id}/unpublish`, 'alice');
  assert.equal(unpublished.status, 200);
  assert.equal((await call(`/listings/${id}`)).status, 404);
  const republished = await send(`/listings/${id}/republish`, 'alice', { fileId: google.addPublication('alice', samplePackage()) });
  assert.equal(republished.status, 200, JSON.stringify(republished.data));

  assert.equal((await send(`/admin/users/${alice.id}`, 'moderator', { action: 'suspend', reason: 'Testing suspension' })).status, 200);
  assert.equal((await call(`/listings/${id}`)).status, 404);
  assert.equal((await send(`/listings/${id}/comments`, 'alice', { body: 'Hello' })).status, 403);
  assert.equal((await send(`/admin/users/${alice.id}`, 'owner', { action: 'unsuspend' })).status, 200);

  const deleted = await send(`/listings/${id}/delete`, 'alice');
  assert.equal(deleted.status, 200);
  assert(deleted.data.driveFileIds.length > 0);
  assert.equal((await call(`/listings/${id}`)).status, 404);
  assert.equal((await call('/favourites', { user: 'bob' })).data.items[0].available, false);
  assert.equal((await send(`/listings/${id}/favourite`, 'bob', { active: false })).status, 200);
  assert.equal((await call('/favourites', { user: 'bob' })).data.items.length, 0);

  const second = await publish('alice', 'Another challenge');
  assert.equal(second.status, 201);
  assert.equal((await send('/me/delete', 'alice')).status, 200);
  assert.equal((await call(`/listings/${second.data.listing.id}`)).status, 404);
  assert((await call('/admin/audit', { user: 'owner' })).data.items.length > 0);
});

test('the owner can change the public website branding', async () => {
  const initial = await call('/branding');
  assert.equal(initial.status, 200);
  assert.equal(initial.data.branding.name, 'Learnium 2');
  assert.equal((await send('/admin/branding', 'moderator', { name: 'Nope', tagline: 'No', logo: '' })).status, 403);
  assert.equal((await send('/admin/branding', 'owner', { name: '', tagline: 'Study', logo: '' })).status, 400);
  assert.equal((await send('/admin/branding', 'owner', { name: 'Study Hub', tagline: 'Learn together', logo: 'data:image/svg+xml;base64,PHN2Zz4=' })).status, 400);
  const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const saved = await send('/admin/branding', 'owner', { name: 'Study Hub', tagline: 'Learn together', logo });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.deepEqual(saved.data.branding, { name: 'Study Hub', tagline: 'Learn together', logo });
  assert.deepEqual((await call('/branding')).data.branding, saved.data.branding);
  assert.deepEqual((await call('/admin/settings', { user: 'owner' })).data.settings.branding, saved.data.branding);
  const cleared = await send('/admin/branding', 'owner', { name: 'Learnium 2', tagline: 'Multi-Learning Platform', logo: '' });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.data.branding.logo, '');
});
