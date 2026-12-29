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

const inbox = (user) => ok('/notifications', user);
const kinds = async (user) => (await inbox(user)).items.map((n) => n.kind).sort();
const clear = (user) => ok('/notifications/read', user, { all: true });
const adminInbox = async (user) => Object.fromEntries((await ok('/admin/notifications', user)).sections.map((s) => [s.kind, s]));
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const publish = async (user, title, extra = {}) => (await ok('/listings', user, {
  title, category: 'Other', fileId: google.addPublication(user, samplePackage(title)), ...extra,
})).listing;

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
});
after(() => {
  globalThis.fetch = realFetch;
  env.COMMUNITY_DB.sqlite.close();
});

test('role changes notify the person without internal notes', async () => {
  assert.equal((await call('/notifications')).status, 401);
  await ok(`/admin/users/${ids.moderator}`, 'owner', { action: 'role', role: 'moderator', reason: 'internal' });
  await ok(`/admin/users/${ids.developer}`, 'owner', { action: 'role', role: 'developer' });
  const { items, unread } = await inbox('moderator');
  assert.equal(unread, 1);
  assert.equal(items[0].kind, 'role');
  assert.equal(items[0].detail, 'moderator');
  assert.equal((await inbox('owner')).unread, 0);
  await clear('moderator');
  assert.equal((await ok('/me', 'moderator')).user.notifications.unread, 0);
});

test('comments, replies, and grouped likes reach the right people', async () => {
  ids.listing = (await publish('alice', 'Chess basics', { identity: named('Alice') })).id;
  const path = `/listings/${ids.listing}`;
  await ok(`${path}/like`, 'alice', { active: true });
  await ok(`${path}/comments`, 'alice', { body: 'My own note' });
  assert.equal((await inbox('alice')).items.length, 0);

  await ok(`${path}/like`, 'bob', { active: true });
  await ok(`${path}/like`, 'moderator', { active: true });
  ids.comment = (await ok(`${path}/comments`, 'bob', { body: 'Great course', identity: named('Bob') })).comment.id;
  ids.secret = (await ok(`${path}/comments`, 'bob', { body: 'Secret note', identity: { anonymous: true } })).comment.id;
  const { items, unread } = await inbox('alice');
  assert.equal(unread, 3);
  const like = items.find((n) => n.kind === 'like');
  assert.equal(like.count, 2);
  assert.equal(items.find((n) => n.body === 'Great course').actor, 'Bob');
  assert.match(items.find((n) => n.body === 'Secret note').actor, /^Learner /);
  assert(!JSON.stringify(items).includes(ids.bob));

  // Others cannot mark these as read.
  await ok('/notifications/read', 'bob', { id: like.id });
  assert.equal((await inbox('alice')).unread, 3);
  assert.equal((await ok('/notifications/read', 'alice', { id: like.id })).unread, 2);
  await ok(`${path}/like`, 'bob', { active: false });
  await ok(`${path}/like`, 'bob', { active: true });
  assert.equal((await inbox('alice')).unread, 2);

  await ok(`${path}/comments`, 'alice', { body: 'Thank you', parentId: ids.comment });
  assert.deepEqual(await kinds('bob'), ['reply']);
  await ok(`/comments/${ids.secret}/delete`, 'bob', {});
  assert.equal((await inbox('alice')).unread, 1);
  await clear('alice');
  await clear('bob');
});

test('moderation decisions include their reasons', async () => {
  const decide = (action, reason = '') => ok(`/admin/listings/${ids.listing}`, 'moderator', { action, reason });
  await decide('hide', 'Needs sources');
  await decide('restore');
  await ok('/admin/bulk', 'owner', { ids: [ids.listing], action: 'feature' });
  await ok('/reports', 'bob', { targetType: 'listing', targetId: ids.listing, reason: 'spam' });
  const report = (await ok('/admin/reports', 'owner')).items[0];
  await ok(`/admin/reports/${report.id}`, 'owner', { action: 'remove', reason: 'Reported content' });
  await decide('restore');
  const { items } = await inbox('alice');
  assert.deepEqual(items.filter((n) => !n.read).map((n) => n.kind).sort(), ['featured', 'hidden', 'hidden', 'restored', 'restored']);
  assert(items.some((n) => n.detail === 'Needs sources'));

  await ok('/admin/settings', 'owner', { requireReview: true });
  await ok(`/listings/${ids.listing}/content`, 'alice', { expectedVersion: 1, fileId: google.addPublication('alice', samplePackage('Chess basics 2')) });
  assert.equal((await adminInbox('moderator')).review.items[0].body, 'update');
  await decide('reject', 'Too short');
  await ok(`/listings/${ids.listing}/content`, 'alice', { expectedVersion: 1, fileId: google.addPublication('alice', samplePackage('Chess basics 3')) });
  await decide('approve');
  const second = await publish('alice', 'Second');
  await ok(`/admin/listings/${second.id}`, 'owner', { action: 'reject', reason: 'Incomplete' });
  ids.pending = (await publish('bob', 'Waiting')).id;
  const all = await kinds('alice');
  for (const kind of ['update-rejected', 'update-approved', 'rejected']) assert(all.includes(kind), kind);
  await clear('alice');
});

test('suspended users can read notifications', async () => {
  await ok(`/admin/users/${ids.alice}`, 'owner', { action: 'suspend', reason: 'internal' });
  const { items } = await inbox('alice');
  const notice = items.find((n) => n.kind === 'suspended');
  assert.equal(notice.detail, '');
  assert.equal((await ok('/notifications/count', 'alice')).suspended, true);
  assert.equal((await ok('/notifications/read', 'alice', { id: notice.id })).unread, 0);
  assert.equal((await call('/listings', 'alice')).status, 403);
  await ok(`/admin/users/${ids.alice}`, 'owner', { action: 'unsuspend' });
  assert((await kinds('alice')).includes('unsuspended'));
  await clear('alice');
});

test('feedback replies share their read state', async () => {
  const { id } = await ok('/feedback', 'alice', { topic: 'Question', body: 'How does this work?' });
  ids.feedback = id;
  await ok(`/admin/feedback/${id}`, 'owner', { action: 'reply', body: 'Like this.' });
  const notice = (await inbox('alice')).items.find((n) => n.kind === 'feedback');
  assert.equal(notice.body, 'Like this.');
  await ok('/notifications/read', 'alice', { id: notice.id });
  assert.equal((await ok('/me', 'alice')).user.unreadFeedback, 0);
  await ok(`/admin/feedback/${id}`, 'owner', { action: 'reply', body: 'One more thing.' });
  await ok('/feedback/read', 'alice', {});
  assert.equal((await inbox('alice')).unread, 0);
  await ok('/feedback', 'bob', { topic: 'Problem', body: 'Something broke' });
});

test('the admin inbox follows roles and keeps unhandled work', async () => {
  assert.equal((await call('/admin/notifications', 'alice')).status, 403);
  const news = (await ok('/announcement-feed', 'owner', {
    title: 'News', body: 'Hello', action: 'publish', blocks: [{ id: 'qa', type: 'qa', prompt: 'Ask us', entries: [] }],
  })).announcement;
  const question = (await ok(`/announcement-feed/${news.id}/comments`, 'alice', { kind: 'question', blockId: news.blocks[0].id, body: 'When?' })).id;
  const comment = (await ok(`/announcement-feed/${news.id}/comments`, 'bob', { body: 'Nice' })).id;
  await ok(`/announcement-feed/comments/${comment}/report`, 'alice', { reason: 'spam' });
  await ok('/reports', 'bob', { targetType: 'listing', targetId: ids.listing, reason: 'other' });
  await ok(`/listings/${ids.listing}/added`, 'bob', {});
  const draft = (await ok('/announcement-feed', 'developer', { title: 'Draft', body: 'Text', action: 'submit' })).announcement;
  env.COMMUNITY_DB.sqlite.prepare("INSERT INTO community_file_checks VALUES (?, (SELECT file_id FROM community_listings WHERE id=?), 'unavailable', ?)")
    .run(ids.listing, ids.listing, new Date().toISOString());

  const owner = await adminInbox('owner');
  for (const kind of ['review', 'draft', 'report', 'announcement-report', 'feedback', 'question', 'publication', 'comment', 'announcement-comment', 'addition', 'file']) assert(owner[kind], kind);
  const moderator = await adminInbox('moderator');
  assert(moderator.review && moderator.report && !moderator.draft && !moderator.feedback && !moderator.file);
  assert.deepEqual(Object.keys(await adminInbox('developer')), ['question']);

  assert.equal((await ok('/me', 'owner')).user.notifications.adminNew, 7);
  const { checkedAt } = await ok('/admin/notifications', 'owner');
  const seen = await ok('/admin/notifications/seen', 'owner', { at: checkedAt });
  assert.equal(seen.adminNew, 0);
  assert.equal(seen.adminOpen, 7);
  const later = await adminInbox('owner');
  assert(later.review && !later.comment);

  await ok(`/announcement-feed/comments/${question}/answer`, 'developer', { answer: 'Tomorrow' });
  await ok(`/announcement-feed/comments/${question}/answer`, 'developer', { answer: 'Tomorrow morning' });
  assert(!(await adminInbox('developer')).question);
  const answers = (await inbox('alice')).items.filter((n) => n.kind === 'answer');
  assert.equal(answers.length, 1);
  assert.equal(answers[0].body, 'Tomorrow morning');

  await ok(`/announcement-feed/${draft.id}/action`, 'owner', { action: 'reject', reason: 'Add details', revision: draft.revision });
  assert.equal((await adminInbox('developer')).returned.items[0].body, 'Add details');

  await tick();
  await ok('/admin/settings', 'owner', { requireReview: false });
  await ok(`/listings/${ids.listing}/comments`, 'bob', { body: 'Another' });
  assert.equal((await ok('/me', 'owner')).user.notifications.adminNew, 0);
  assert((await adminInbox('owner')).comment);
  await ok(`/admin/listings/${ids.pending}`, 'owner', { action: 'approve' });
  assert((await kinds('bob')).includes('approved'));
});

test('deleting Community data removes notifications', async () => {
  await ok('/me/delete', 'bob', {});
  const left = env.COMMUNITY_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM community_notifications WHERE user_id=? OR actor_id=?').get(ids.bob, ids.bob);
  assert.equal(left.n, 0);
});
