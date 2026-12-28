import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import community from '../workers/community/worker.js';
import { createDatabase, createGoogle, samplePackage } from './helpers/community-service.mjs';

const realFetch = globalThis.fetch;
let google;
let env;
const ids = {};

async function call(path, user, body) {
  const headers = { Origin: 'https://emesteea.github.io' };
  if (user) headers.Authorization = `Bearer token-${user}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await community.fetch(new Request(`https://service.example/community${path}`, {
    method: body === undefined ? 'GET' : 'POST', headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }), env);
  return { status: response.status, data: await response.json() };
}
async function ok(path, user, body) {
  const result = await call(path, user, body);
  assert(result.status >= 200 && result.status < 300, `${path}: ${result.status} ${JSON.stringify(result.data)}`);
  return result.data;
}
const named = (name) => ({ profileId: 'default', name });

before(async () => {
  google = createGoogle();
  google.addUser('developer');
  env = { COMMUNITY_DB: createDatabase(), COMMUNITY_OWNER_EMAIL: 'owner@example.com' };
  globalThis.fetch = async (input, options) => {
    const response = await google.handle(input, options);
    if (!response) throw new Error(`Unexpected request: ${input}`);
    return response;
  };
  for (const name of ['owner', 'alice', 'bob', 'moderator', 'developer']) ids[name] = (await ok('/me', name)).user.id;
  await ok(`/admin/users/${ids.moderator}`, 'owner', { action: 'role', role: 'moderator' });
  await ok(`/admin/users/${ids.developer}`, 'owner', { action: 'role', role: 'developer' });
  const fileId = google.addPublication('alice', samplePackage('Chess basics'));
  ids.listing = (await ok('/listings', 'alice', { title: 'Chess basics', category: 'Other', fileId, identity: named('Alice') })).listing.id;
  const announcement = (await ok('/announcement-feed', 'owner', {
    title: 'News', body: 'Hello', action: 'publish',
    blocks: [{ id: 'poll', type: 'poll', question: 'Which?', options: ['A', 'B'] }],
  })).announcement;
  ids.announcement = announcement.id;
  ids.poll = announcement.blocks[0];
  ids.comment = (await ok(`/listings/${ids.listing}/comments`, 'bob', { body: 'Great course', identity: named('Bob') })).comment.id;
  ids.secret = (await ok(`/listings/${ids.listing}/comments`, 'bob', { body: 'Secret note', identity: { anonymous: true } })).comment.id;
  ids.news = (await ok(`/announcement-feed/${ids.announcement}/comments`, 'alice', { body: 'Thanks for the news', identity: named('Alice') })).id;
  await ok(`/listings/${ids.listing}/like`, 'bob', { active: true });
  await ok(`/listings/${ids.listing}/favourite`, 'bob', { active: true });
  await ok(`/listings/${ids.listing}/added`, 'bob', {});
  await ok(`/announcement-feed/${ids.announcement}/reaction`, 'alice', { reaction: 'helpful' });
  await ok(`/announcement-feed/${ids.announcement}/vote`, 'bob', { blockId: ids.poll.id, optionId: ids.poll.options[0].id });
  await ok('/announcement-feed/read', 'bob', { ids: [ids.announcement] });
  await ok('/feedback', 'alice', { topic: 'Suggestion', body: 'More lessons please', identity: named('Alice') });
});
after(() => {
  globalThis.fetch = realFetch;
  env.COMMUNITY_DB.sqlite.close();
});

test('only moderators can open activity and comment administration', async () => {
  for (const path of ['/admin/activity', '/admin/comments']) {
    assert.equal((await call(path, 'alice')).status, 403);
    assert.equal((await call(path, 'developer')).status, 403);
    await ok(path, 'moderator');
  }
  assert.equal((await call('/admin/comments', 'alice', { action: 'hide', items: [{ source: 'community', id: ids.comment }] })).status, 403);
  assert.equal((await call('/admin/activity?category=feedback', 'owner')).status, 400);
  assert.equal((await call('/admin/activity?category=reports', 'owner')).status, 400);
});

test('activity combines users and sources and can be filtered', async () => {
  const all = (await ok('/admin/activity', 'owner')).items;
  const categories = new Set(all.map((i) => i.category));
  for (const category of ['comments', 'reactions', 'publications', 'additions', 'polls']) assert(categories.has(category), category);
  assert(!categories.has('feedback'));
  assert(!categories.has('reports'));
  assert(!categories.has('reads'));
  assert(!all.some((i) => i.kind === 'favourite'));
  assert(new Set(all.map((i) => i.actor.id)).size > 1);
  assert(all.find((i) => i.category === 'publications').listing.id === ids.listing);
  assert.equal(all.find((i) => i.category === 'polls').body, '');

  const reactions = (await ok('/admin/activity?category=reactions', 'owner')).items;
  assert.deepEqual(reactions.map((i) => i.source).sort(), ['announcements', 'community']);
  const announcementOnly = (await ok('/admin/activity?category=reactions&source=announcements', 'owner')).items;
  assert.deepEqual(announcementOnly.map((i) => i.kind), ['helpful']);
  assert.equal((await ok('/admin/activity?category=reads', 'owner')).items.length, 1);
  assert((await ok(`/admin/activity?userId=${ids.bob}`, 'owner')).items.every((i) => i.actor.id === ids.bob));
  assert((await ok('/admin/activity?user=alice', 'owner')).items.every((i) => i.actor.id === ids.alice));
  assert.equal((await ok('/admin/activity?from=2000-01-01&to=2000-01-02', 'owner')).items.length, 0);
  assert.equal((await call('/admin/activity?from=bad', 'owner')).status, 400);
  assert(!(await ok('/admin/activity', 'moderator')).items.some((i) => i.category === 'feedback'));
});

test('comments from every source are listed together and respect anonymity', async () => {
  const items = (await ok('/admin/comments', 'owner')).items;
  assert.deepEqual(items.map((c) => c.id).sort(), [ids.comment, ids.secret, ids.news].sort());
  assert.equal(items.find((c) => c.id === ids.secret).author.id, ids.bob);
  assert.deepEqual((await ok('/admin/comments?source=announcements', 'owner')).items.map((c) => c.id), [ids.news]);
  assert.deepEqual((await ok('/admin/comments?q=great', 'owner')).items.map((c) => c.id), [ids.comment]);

  const moderatorView = (await ok('/admin/comments', 'moderator')).items.find((c) => c.id === ids.secret);
  assert.equal(moderatorView.author.id, '');
  assert.notEqual(moderatorView.author.name, 'Bob');
  assert.deepEqual((await ok(`/admin/comments?userId=${ids.bob}`, 'moderator')).items.map((c) => c.id), [ids.comment]);
  assert(!(await ok('/admin/comments?user=bob', 'moderator')).items.some((c) => c.id === ids.secret));
  assert(!(await ok('/admin/comments?q=bob', 'moderator')).items.some((c) => c.id === ids.secret));
});

test('comments can be hidden, restored, and removed with history', async () => {
  await ok('/reports', 'alice', { targetType: 'comment', targetId: ids.comment, reason: 'spam' });
  assert.deepEqual((await ok('/admin/comments?status=reported', 'owner')).items.map((c) => c.id), [ids.comment]);
  const items = [{ source: 'community', id: ids.comment }, { source: 'announcements', id: ids.news }];
  assert.equal((await ok('/admin/comments', 'moderator', { action: 'hide', items, reason: 'Checking' })).count, 2);
  assert(!(await ok(`/listings/${ids.listing}/comments`)).items.some((c) => c.id === ids.comment));
  assert.equal((await ok(`/announcement-feed/${ids.announcement}/comments`)).items.length, 0);
  const hidden = (await ok('/admin/comments?status=hidden', 'owner')).items;
  assert.equal(hidden.length, 2);
  assert(hidden.every((c) => c.body));
  assert.equal((await call('/admin/comments', 'owner', { action: 'hide', items })).status, 409);

  await ok('/admin/comments', 'owner', { action: 'restore', items });
  const restored = (await ok(`/listings/${ids.listing}/comments`)).items.find((c) => c.id === ids.comment);
  assert.equal(restored.updatedAt, restored.createdAt);

  const history = await ok(`/admin/comments/community/${ids.comment}`, 'owner');
  assert.deepEqual(history.history.map((h) => h.action).sort(), ['hide-comment', 'restore-comment']);
  assert.equal(history.reports[0].status, 'resolved');

  await ok('/admin/comments', 'owner', { action: 'remove', items: [items[1]] });
  const removed = (await ok('/admin/comments?status=removed', 'owner')).items;
  assert.equal(removed[0].id, ids.news);
  assert.equal(removed[0].body, '');
});

test('spam is flagged and a user\'s comments can be moderated together', async () => {
  for (let i = 0; i < 5; i++) await ok(`/listings/${ids.listing}/comments`, 'bob', { body: 'Buy now', identity: named('Bob') });
  const spam = (await ok('/admin/comments?status=spam', 'owner')).items;
  const repeated = spam.find((c) => c.body === 'Buy now');
  assert.deepEqual(repeated.flags, ['repeated', 'frequent']);

  assert.equal((await call('/admin/comments/user', 'moderator', { userId: ids.owner, action: 'hide', reason: 'x' })).status, 403);
  assert.equal((await call('/admin/comments/user', 'moderator', { userId: ids.developer, action: 'hide', reason: 'x' })).status, 403);
  const result = await ok('/admin/comments/user', 'moderator', { userId: ids.bob, action: 'hide', reason: 'Spam' });
  assert.equal(result.count, 6);
  assert.deepEqual((await ok(`/listings/${ids.listing}/comments`)).items.map((c) => c.id), [ids.secret]);
  assert.equal((await ok('/admin/comments/user', 'owner', { userId: ids.bob, action: 'remove', reason: 'Spam' })).count, 7);
});

test('reactions and poll votes can be removed', async () => {
  await ok('/admin/activity/remove', 'moderator', { category: 'reactions', area: 'community', targetId: ids.listing, userId: ids.bob });
  await ok('/admin/activity/remove', 'moderator', { category: 'reactions', area: 'announcements', targetId: ids.announcement, userId: ids.alice });
  await ok('/admin/activity/remove', 'owner', { category: 'polls', area: 'announcements', targetId: ids.announcement, userId: ids.bob, blockId: ids.poll.id });
  assert.equal((await ok('/admin/activity?category=reactions', 'owner')).items.length, 0);
  assert.equal((await ok('/admin/activity?category=polls', 'owner')).items.length, 0);
  assert.equal((await call('/admin/activity/remove', 'owner', { category: 'reactions', area: 'community', targetId: ids.listing, userId: ids.bob })).status, 404);
  assert.equal((await call('/admin/activity/remove', 'owner', { category: 'additions', area: 'community', targetId: ids.listing, userId: ids.bob })).status, 400);
});

test('activity is paginated across sources', async () => {
  const db = env.COMMUNITY_DB.sqlite;
  for (let i = 0; i < 25; i++) {
    const time = new Date(Date.UTC(2020, 0, 1, 0, i)).toISOString();
    db.prepare('INSERT INTO community_comments (id, listing_id, user_id, body, created_at, updated_at) VALUES (?,?,?,?,?,?)').run(`old-${i}`, ids.listing, ids.alice, `Old ${i}`, time, time);
  }
  const first = await ok('/admin/comments?q=old', 'owner');
  const second = await ok('/admin/comments?q=old&page=2', 'owner');
  assert.equal(first.items.length, 20);
  assert.equal(first.hasMore, true);
  assert.equal(second.items.length, 5);
  assert.equal(second.hasMore, false);
  assert.equal(first.items[0].id, 'old-24');
});
