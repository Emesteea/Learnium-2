import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import community from '../workers/community/worker.js';
import { authInternals } from '../workers/google-drive-auth/worker.js';
import { initializeAccounts } from '../workers/community/accounts.js';
import { inspectMedia } from '../workers/community/announcement-media.js';
import { createDatabase, createGoogle } from './helpers/community-service.mjs';

const realFetch = globalThis.fetch;
const origin = 'https://emesteea.github.io';
let google, env, db;
const users = {};

export function png() {
  return Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
}
export function mp4(seconds = 10, width = 90, height = 160) {
  const box = (type, content) => {
    const b = Buffer.alloc(8 + content.length);
    b.writeUInt32BE(b.length, 0);
    b.write(type, 4, 'ascii');
    content.copy(b, 8);
    return b;
  };
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(1000, 12);
  mvhd.writeUInt32BE(seconds * 1000, 16);
  const tkhd = Buffer.alloc(84);
  tkhd.writeInt32BE(65536, 40);
  tkhd.writeUInt32BE(width * 65536, 76);
  tkhd.writeUInt32BE(height * 65536, 80);
  return Buffer.concat([box('ftyp', Buffer.from('isom0000')), box('moov', Buffer.concat([box('mvhd', mvhd), box('trak', box('tkhd', tkhd))]))]);
}

async function request(path, user, body, binary = false) {
  const headers = { Origin: origin };
  if (user) headers.Authorization = `Bearer token-${user}`;
  if (body !== undefined) headers['Content-Type'] = binary ? 'application/octet-stream' : 'application/json';
  return community.fetch(new Request(`https://service.example/community${path}`, {
    method: body === undefined ? 'GET' : 'POST', headers,
    ...(body === undefined ? {} : { body: binary ? body : JSON.stringify(body) }),
  }), env);
}
async function call(path, user, body, binary = false) {
  const response = await request(path, user, body, binary);
  return { status: response.status, data: await response.json() };
}
async function ok(path, user, body, binary = false) {
  const result = await call(path, user, body, binary);
  assert(result.status >= 200 && result.status < 300, `${path}: ${result.status} ${JSON.stringify(result.data)}`);
  return result.data;
}
async function connectDrive(name) {
  await initializeAccounts(env);
  const credential = await authInternals.seal('connection', { refreshToken: name }, env);
  const time = new Date().toISOString();
  db.prepare(`INSERT INTO learnium_accounts (id,google_sub,email,name,community_user_id,drive_id,drive_email,drive_credential,drive_scope,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(`account-${name}`, `sub-${name}`, `${name}@example.com`, name, users[name].id,
    `google-${name}`, `${name}@example.com`, credential, 'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/drive.file', time, time);
}
const future = (hours) => new Date(Date.now() + hours * 3600000).toISOString();

before(async () => {
  google = createGoogle();
  for (const name of ['admin', 'developer']) google.addUser(name);
  env = { COMMUNITY_DB: createDatabase(), COMMUNITY_OWNER_EMAIL: 'owner@example.com', GOOGLE_CLIENT_SECRET: 'test-secret' };
  db = env.COMMUNITY_DB.sqlite;
  globalThis.fetch = async (input, options) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === 'https://oauth2.googleapis.com/token') {
      const p = new URLSearchParams(options.body);
      return Response.json({ access_token: `token-${p.get('refresh_token')}`, expires_in: 3600 });
    }
    const response = await google.handle(input, options);
    if (!response) throw new Error(`Unexpected request: ${url}`);
    return response;
  };
  for (const name of ['owner', 'admin', 'developer', 'moderator', 'alice', 'bob']) users[name] = (await ok('/me', name)).user;
});
after(() => {
  globalThis.fetch = realFetch;
  db.close();
});

test('only the owner assigns administrators', async () => {
  assert.equal((await call(`/admin/users/${users.alice.id}`, 'alice', { action: 'role', role: 'administrator' })).status, 403);
  await ok(`/admin/users/${users.admin.id}`, 'owner', { action: 'role', role: 'administrator' });
  await ok(`/admin/users/${users.developer.id}`, 'owner', { action: 'role', role: 'developer' });
  await ok(`/admin/users/${users.moderator.id}`, 'owner', { action: 'role', role: 'moderator' });
  assert.equal((await ok('/me', 'admin')).user.role, 'administrator');
  assert.equal((await call(`/admin/users/${users.alice.id}`, 'admin', { action: 'role', role: 'administrator' })).status, 403);
  assert.equal((await call(`/admin/users/${users.admin.id}`, 'moderator', { action: 'suspend', reason: 'No' })).status, 403);
  assert.equal((await call(`/admin/users/${users.alice.id}`, 'owner', { action: 'role', role: 'owner' })).status, 400);
});

test('existing announcements remain readable and preserve their audience', async () => {
  const legacy = await ok('/admin/announcements', 'owner', { title: 'Earlier announcement', body: 'Earlier message', kind: 'maintenance' });
  const members = await ok('/admin/announcements', 'owner', { title: 'Members only', body: 'Private to members', audience: 'signed-in' });
  const guests = await ok('/admin/announcements', 'owner', { title: 'Visitors only', body: 'Welcome visitors', audience: 'signed-out' });
  const disabled = await ok('/admin/announcements', 'owner', { title: 'Disabled earlier', body: 'Hidden', enabled: false });

  const guest = await ok('/announcement-feed');
  assert.deepEqual(guest.items.map((a) => a.title).sort(), ['Earlier announcement', 'Visitors only']);
  const member = await ok('/announcement-feed', 'alice');
  assert.deepEqual(member.items.map((a) => a.title).sort(), ['Earlier announcement', 'Members only']);
  assert.equal((await call(`/announcement-feed/${members.id}`)).status, 404);
  assert.equal((await call(`/announcement-feed/${disabled.id}`)).status, 404);
  assert.equal((await ok('/announcements')).items.length, 3);

  const detail = (await ok(`/announcement-feed/${legacy.id}`, 'admin')).announcement;
  const edited = await ok(`/announcement-feed/${legacy.id}/edit`, 'admin', {
    title: 'Earlier announcement', body: 'Edited message', action: 'save', revision: detail.revision,
  });
  assert.equal(edited.announcement.status, 'published');
  assert.equal((await ok('/announcements')).items.find((a) => a.id === legacy.id).body, 'Edited message');

  const summary = await ok('/announcement-feed/summary', 'alice');
  assert.equal(summary.unread, 2);
  await ok('/announcement-feed/read', 'alice', { ids: [legacy.id] });
  assert.equal((await ok('/announcement-feed/summary', 'alice')).unread, 1);
  await ok('/announcement-feed/read', 'alice', { all: true });
  assert.equal((await ok('/announcement-feed/summary', 'alice')).unread, 0);
  assert.equal((await ok('/announcement-feed/summary', 'bob')).unread, 2);

  for (const a of [legacy, members, guests, disabled]) await ok(`/announcement-feed/${a.id}/action`, 'owner', { action: 'delete' });
});

test('developers and moderators submit drafts that administrators approve', async () => {
  assert.equal((await call('/announcement-feed', 'alice', { title: 'No', body: 'No', action: 'publish' })).status, 403);
  assert.equal((await call('/announcement-feed', null, { title: 'No', body: 'No', action: 'draft' })).status, 401);
  assert.equal((await call('/announcement-feed', 'developer', { title: 'No', body: 'No', action: 'publish' })).status, 403);
  assert.equal((await call('/announcement-feed', 'moderator', { title: 'No', body: 'No', action: 'schedule', startsAt: future(2) })).status, 403);

  const draft = (await ok('/announcement-feed', 'developer', { title: 'Developer draft', body: 'Draft text', action: 'draft' })).announcement;
  assert.equal((await call(`/announcement-feed/${draft.id}`)).status, 404);
  assert.equal((await call(`/announcement-feed/${draft.id}`, 'moderator')).status, 404);
  assert.equal((await call(`/announcement-feed/${draft.id}/edit`, 'moderator', { title: 'Stolen', body: 'No', action: 'draft' })).status, 403);
  assert.equal((await ok('/announcements')).items.length, 0);

  const submitted = (await ok(`/announcement-feed/${draft.id}/action`, 'developer', { action: 'submit', revision: draft.revision })).announcement;
  assert.equal(submitted.status, 'pending');
  assert.equal((await call(`/announcement-feed/${draft.id}/action`, 'developer', { action: 'approve' })).status, 403);
  assert.equal((await call(`/announcement-feed/${draft.id}/action`, 'admin', { action: 'approve', revision: draft.revision })).status, 409);

  const returned = (await ok(`/announcement-feed/${draft.id}/action`, 'admin', { action: 'reject', reason: 'Add more detail', revision: submitted.revision })).announcement;
  assert.equal(returned.status, 'draft');
  assert.equal(returned.reviewNote, 'Add more detail');
  const again = (await ok(`/announcement-feed/${draft.id}/edit`, 'developer', {
    title: 'Developer draft', body: 'More detail', action: 'submit', revision: returned.revision,
  })).announcement;
  const approved = (await ok(`/announcement-feed/${draft.id}/action`, 'admin', { action: 'approve', revision: again.revision })).announcement;
  assert.equal(approved.status, 'published');
  assert.equal((await ok(`/announcement-feed/${draft.id}`)).announcement.body, 'More detail');
  assert.equal((await call(`/announcement-feed/${draft.id}/edit`, 'developer', { title: 'Change', body: 'Change', action: 'draft' })).status, 403);
  assert.equal((await call(`/admin/announcements/${draft.id}`, 'developer', { action: 'delete' })).status, 403);

  const moderator = (await ok('/announcement-feed', 'moderator', { title: 'Moderator draft', body: 'Hello', action: 'submit' })).announcement;
  assert.equal(moderator.status, 'pending');
  await ok(`/announcement-feed/${moderator.id}/action`, 'owner', { action: 'delete' });
});

test('announcements support scheduling, expiration, unpublishing, and archiving', async () => {
  assert.equal((await call('/announcement-feed', 'owner', { title: 'Bad', body: 'Bad', action: 'schedule', startsAt: future(-1) })).status, 400);
  assert.equal((await call('/announcement-feed', 'owner', { title: 'Bad', body: 'Bad', action: 'publish', endsAt: future(-1) })).status, 400);
  const scheduled = (await ok('/announcement-feed', 'admin', {
    title: 'Scheduled', body: 'Soon', action: 'schedule', startsAt: future(1), endsAt: future(2), banner: true,
  })).announcement;
  assert.equal(scheduled.status, 'scheduled');
  assert.equal((await call(`/announcement-feed/${scheduled.id}`)).status, 404);
  db.prepare('UPDATE community_announcements SET starts_at=? WHERE id=?').run(future(-1), scheduled.id);
  assert.equal((await ok(`/announcement-feed/${scheduled.id}`)).announcement.title, 'Scheduled');
  db.prepare('UPDATE community_announcements SET ends_at=? WHERE id=?').run(future(-0.5), scheduled.id);
  assert.equal((await call(`/announcement-feed/${scheduled.id}`)).status, 404);
  assert.equal((await ok(`/announcement-feed/${scheduled.id}`, 'owner')).announcement.status, 'expired');

  const permanent = (await ok('/announcement-feed', 'owner', { title: 'Permanent', body: 'Always here', action: 'publish' })).announcement;
  assert.equal(permanent.endsAt, null);
  assert.equal((await ok('/announcements')).items.some((a) => a.id === permanent.id), false);
  await ok(`/announcement-feed/${permanent.id}/action`, 'admin', { action: 'unpublish' });
  assert.equal((await call(`/announcement-feed/${permanent.id}`)).status, 404);
  await ok(`/announcement-feed/${permanent.id}/action`, 'admin', { action: 'publish' });
  await ok(`/announcement-feed/${permanent.id}/action`, 'admin', { action: 'archive' });
  assert.equal((await call(`/announcement-feed/${permanent.id}`)).status, 404);
  assert.equal((await ok(`/announcement-feed/${permanent.id}/action`, 'admin', { action: 'restore' })).announcement.status, 'draft');
});

test('media is stored in the owner Drive and delivered only while available', async () => {
  await connectDrive('owner');
  const image = (await ok('/announcement-feed/media?type=image&name=picture.png', 'developer', png(), true)).media;
  const video = (await ok('/announcement-feed/media?type=video&name=vertical.mp4&duration=10', 'developer', mp4(), true)).media;
  const attachment = (await ok('/announcement-feed/media?type=file&name=notes.txt', 'developer', Buffer.from('Download me'), true)).media;
  assert.equal(image.storage, 'owner');
  assert.equal(video.orientation, 'vertical');
  const stored = db.prepare('SELECT * FROM announcement_media').all();
  for (const row of stored) {
    const file = google.files.get(row.drive_file_id);
    assert.equal(file.owner, 'google-owner');
    assert.equal(file.permissions.some((p) => p.type === 'anyone'), false);
  }
  assert([...google.files.values()].some((f) => f.name === 'Learnium Announcements'));
  assert.equal((await call(`/announcement-feed/media/${image.id}`)).status, 404);
  assert.equal((await request(`/announcement-feed/media/${image.id}`, 'developer')).status, 200);
  assert.equal((await call('/announcement-feed/media?type=image&name=x.png', 'alice', png(), true)).status, 403);
  assert.equal((await call('/announcement-feed/media?type=video&name=long.mp4', 'owner', mp4(90), true)).status, 400);
  assert.equal((await call('/announcement-feed/media?type=image&name=x.svg', 'owner', Buffer.from('<svg></svg>'), true)).status, 400);
  assert.equal((await call('/announcement-feed/media?type=file&name=run.exe', 'owner', Buffer.from('MZ'), true)).status, 400);
  assert.equal((await call('/announcement-feed', 'moderator', {
    title: 'Reuse', action: 'draft', blocks: [{ type: 'image', mediaId: image.id }],
  })).status, 403);

  const draft = (await ok('/announcement-feed', 'developer', {
    title: 'Media announcement', action: 'submit',
    blocks: [
      { type: 'image', mediaId: image.id, caption: 'A picture' },
      { type: 'video', mediaId: video.id, caption: 'A video' },
      { type: 'file', mediaId: attachment.id, caption: 'Notes' },
      { type: 'link', url: 'https://example.com/help', label: 'Help' },
    ],
  })).announcement;
  await ok(`/announcement-feed/${draft.id}/action`, 'admin', { action: 'approve', revision: draft.revision });
  const delivered = await request(`/announcement-feed/media/${image.id}`);
  assert.equal(delivered.status, 200);
  assert.equal(delivered.headers.get('Content-Type'), 'image/png');
  assert.deepEqual(Buffer.from(await delivered.arrayBuffer()), png());
  const download = await request(`/announcement-feed/media/${attachment.id}`);
  assert.match(download.headers.get('Content-Disposition'), /^attachment/);
  assert.equal(await download.text(), 'Download me');

  await ok(`/announcement-feed/${draft.id}/action`, 'owner', { action: 'unpublish' });
  assert.equal((await call(`/announcement-feed/media/${image.id}`)).status, 404);
  for (const row of db.prepare('SELECT * FROM announcement_media WHERE announcement_id=?').all(draft.id)) {
    assert.equal(google.files.get(row.drive_file_id).permissions.some((p) => p.type === 'anyone'), false);
  }
  assert.equal((await call('/announcement-feed', 'owner', {
    title: 'Unsafe link', action: 'publish', blocks: [{ type: 'link', url: 'javascript:alert(1)' }],
  })).status, 400);
});

test('publishers can register media in their own Drive when owner storage is unavailable', async () => {
  assert.equal((await call('/announcement-feed/settings', 'admin', { ownerDriveEnabled: false })).status, 403);
  await ok('/announcement-feed/settings', 'owner', { ownerDriveEnabled: false });
  const unavailable = await call('/announcement-feed/media?type=image&name=a.png', 'developer', png(), true);
  assert.equal(unavailable.status, 409);
  assert.equal(unavailable.data.error, 'owner_drive_unavailable');

  const content = png();
  const fileId = 'fallback-file-0001';
  google.files.set(fileId, {
    id: fileId, name: 'a.png', mimeType: 'image/png', content, owner: 'google-developer', trashed: false,
    appProperties: { learniumApp: 'learnium-2-announcements', kind: 'announcement', sha256: createHash('sha256').update(content).digest('hex') },
    permissions: [{ id: 'owner', type: 'user', role: 'owner' }, { id: 'anyoneWithLink', type: 'anyone', role: 'reader' }],
  });
  assert.equal((await call('/announcement-feed/media?type=image&name=a.png', 'moderator', { fileId })).status, 400);
  const registered = (await ok('/announcement-feed/media?type=image&name=a.png', 'developer', { fileId })).media;
  assert.equal(registered.storage, 'publisher');
  await ok('/announcement-feed/settings', 'owner', { ownerDriveEnabled: true });
});

test('signed-in users react, vote, comment, and ask questions; moderators remove content', async () => {
  const a = (await ok('/announcement-feed', 'owner', {
    title: 'Interactive', body: 'Join in', action: 'publish',
    blocks: [
      { id: 'poll', type: 'poll', question: 'Which topic?', options: ['Chess', 'Coding'] },
      { id: 'qa', type: 'qa', prompt: 'Ask us', entries: [{ question: 'Is it free?', answer: 'Yes.' }] },
    ],
  })).announcement;
  const poll = a.blocks[0];
  assert.equal((await call(`/announcement-feed/${a.id}/reaction`, null, { reaction: 'like' })).status, 401);
  await ok(`/announcement-feed/${a.id}/reaction`, 'alice', { reaction: 'like' });
  const changed = (await ok(`/announcement-feed/${a.id}/reaction`, 'alice', { reaction: 'helpful' })).announcement;
  assert.equal(changed.reactions.like, 0);
  assert.equal(changed.reactions.helpful, 1);
  assert.equal(changed.myReaction, 'helpful');

  await ok(`/announcement-feed/${a.id}/vote`, 'alice', { blockId: 'poll', optionId: poll.options[0].id });
  const voted = (await ok(`/announcement-feed/${a.id}/vote`, 'alice', { blockId: 'poll', optionId: poll.options[1].id })).announcement;
  assert.equal(voted.blocks[0].totalVotes, 1);
  assert.equal(voted.blocks[0].myVote, poll.options[1].id);
  assert.equal((await call(`/announcement-feed/${a.id}/vote`, 'alice', { blockId: 'poll', optionId: 'missing' })).status, 400);
  assert.equal((await call(`/announcement-feed/${a.id}/edit`, 'owner', {
    title: a.title, body: a.body, action: 'save',
    blocks: [{ ...poll, question: 'Changed question' }, a.blocks[1]],
  })).status, 409);

  const comment = await ok(`/announcement-feed/${a.id}/comments`, 'alice', { body: '<b>Hello</b>', identity: { anonymous: true } });
  const question = await ok(`/announcement-feed/${a.id}/comments`, 'bob', { kind: 'question', blockId: 'qa', body: 'When is the next update?' });
  assert.equal((await call(`/announcement-feed/comments/${question.id}/answer`, 'alice', { answer: 'Tomorrow' })).status, 403);
  await ok(`/announcement-feed/comments/${question.id}/answer`, 'developer', { answer: 'Next week.' });
  const questions = await ok(`/announcement-feed/${a.id}/comments?kind=question&block=qa`);
  assert.equal(questions.items[0].answer, 'Next week.');

  await ok(`/announcement-feed/comments/${comment.id}/report`, 'bob', { reason: 'spam', details: 'Check this' });
  assert.equal((await call('/announcement-feed/moderation', 'developer')).status, 403);
  assert.equal((await call(`/announcement-feed/comments/${comment.id}/delete`, 'developer', {})).status, 403);
  const reports = await ok('/announcement-feed/moderation', 'moderator');
  assert.equal(reports.items.length, 1);
  assert.match(reports.items[0].comment.author, /^Learner /);
  await ok(`/announcement-feed/moderation/${reports.items[0].id}`, 'moderator', { action: 'remove' });
  assert.equal((await ok(`/announcement-feed/${a.id}/comments`)).items.length, 0);
  assert.equal((await ok('/announcement-feed/moderation', 'moderator')).items.length, 0);

  db.prepare('UPDATE community_users SET suspended=1 WHERE id=?').run(users.bob.id);
  assert.equal((await call(`/announcement-feed/${a.id}/reaction`, 'bob', { reaction: 'like' })).status, 403);
  db.prepare('UPDATE community_users SET suspended=0 WHERE id=?').run(users.bob.id);

  let limited = false;
  for (let i = 0; i < 31; i++) {
    const result = await call(`/announcement-feed/${a.id}/comments`, 'alice', { body: `Comment ${i}` });
    if (result.status === 429) { limited = true; break; }
  }
  assert.equal(limited, true);

  await ok('/me/delete', 'alice', {});
  for (const table of ['announcement_reads', 'announcement_reactions', 'announcement_votes', 'announcement_comments']) {
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id=?`).get(users.alice.id).n, 0);
  }
  await ok(`/announcement-feed/${a.id}/action`, 'owner', { action: 'delete' });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM announcement_comments WHERE announcement_id=?').get(a.id).n, 0);
});

test('media validation enforces size and duration limits', () => {
  assert.equal(inspectMedia(new Uint8Array(mp4(60, 160, 90)), 'video', 'a.mp4').orientation, 'landscape');
  assert.throws(() => inspectMedia(new Uint8Array(mp4(75)), 'video', 'a.mp4'), /60 seconds/);
  assert.throws(() => inspectMedia(new Uint8Array(5 * 1024 * 1024 + 1), 'image', 'a.png'), /5 MB/);
});

test('PDF attachments and every content element can be published together', async () => {
  const pdf = (length) => {
    const bytes = Buffer.alloc(length, 0x20);
    bytes.write('%PDF-1.7\n');
    return bytes;
  };
  const small = pdf(2048);
  const large = pdf(5 * 1024 * 1024);
  const upload = async (type, name, bytes, extra = '') =>
    (await ok(`/announcement-feed/media?type=${type}&name=${encodeURIComponent(name)}${extra}`, 'owner', bytes, true)).media;
  const first = await upload('file', 'Terms & Conditions (v2).PDF', small);
  const second = await upload('file', 'large.pdf', large);
  const unnamed = await upload('file', 'scan', small);
  assert.equal(first.mimeType, 'application/pdf');
  assert.equal(unnamed.name, 'scan.pdf');
  const wrong = await call('/announcement-feed/media?type=image&name=a.pdf', 'owner', small, true);
  assert.equal(wrong.status, 400);
  assert.match(wrong.data.message, /Downloadable file/);
  const image = await upload('image', 'a.png', png());
  const video = await upload('video', 'a.mp4', mp4(), '&duration=10');
  const a = (await ok('/announcement-feed', 'owner', {
    format: 'media', title: '', action: 'publish', banner: true, dismissible: false,
    blocks: [
      { type: 'text', text: 'x'.repeat(5000) },
      ...Array.from({ length: 2 }, () => ({ type: 'text', text: 'é'.repeat(5000) })),
      { type: 'image', mediaId: image.id, caption: 'Picture' },
      { type: 'video', mediaId: video.id },
      { type: 'file', mediaId: first.id, caption: 'Terms' },
      { type: 'file', mediaId: second.id },
      { type: 'poll', question: 'Ready?', options: ['Yes', 'No'] },
      { type: 'qa', prompt: 'Questions', entries: [{ question: 'Why?', answer: 'Because.' }] },
      { type: 'link', url: 'example.com/docs' },
      { type: 'callout', text: 'Important' },
    ],
  })).announcement;
  assert.equal(a.title, '');
  assert.equal(a.format, 'media');
  assert.equal(a.dismissible, false);
  assert.equal((await call('/announcement-feed/dismiss', 'bob', { id: a.id, version: a.updatedAt })).status, 400);
  assert.equal(a.blocks.find((b) => b.type === 'link').url, 'https://example.com/docs');
  for (const [media, bytes] of [[first, small], [second, large]]) {
    const response = await request(`/announcement-feed/media/${media.id}`);
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  }
  const banner = (await ok('/announcements')).items.find((item) => item.id === a.id);
  assert.equal(banner.format, 'media');
  assert(banner.body.startsWith('xxx'));
  await ok(`/announcement-feed/${a.id}/action`, 'owner', { action: 'delete' });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM announcement_formats WHERE announcement_id=?').get(a.id).n, 0);
});

test('announcement formats control titles, formatting, and closable banners', async () => {
  const note = (await ok('/announcement-feed', 'owner', {
    format: 'note', title: 'Ignored', action: 'publish', dismissible: false,
    formatting: [{ text: '  Finish ' }, { text: 'your lesson', bold: true, underline: true }, { text: ' today ', italic: true }],
  })).announcement;
  assert.equal(note.title, '');
  assert.equal(note.body, 'Finish your lesson today');
  assert.equal(note.banner, true);
  assert.equal(note.commentsEnabled, false);
  assert.deepEqual(note.formatting, [{ text: 'Finish ' }, { text: 'your lesson', bold: true, underline: true }, { text: ' today', italic: true }]);
  const banner = (await ok('/announcements')).items.find((item) => item.id === note.id);
  assert.equal(banner.format, 'note');
  assert.equal(banner.dismissible, false);
  assert.equal(banner.formatting.length, 3);
  assert.equal((await ok('/announcement-feed/summary', 'alice')).items.find((item) => item.id === note.id).format, 'note');
  const unpublished = (await ok(`/announcement-feed/${note.id}/action`, 'owner', { action: 'unpublish' })).announcement;
  assert.equal(unpublished.format, 'note');
  assert.equal(unpublished.dismissible, false);
  assert.equal((await call('/announcement-feed', 'owner', { format: 'note', body: 'x'.repeat(501), action: 'publish' })).status, 400);
  assert.equal((await call('/announcement-feed', 'owner', { format: 'note', body: '', action: 'publish' })).status, 400);
  assert.equal((await call('/announcement-feed', 'owner', { format: 'message', title: '', body: 'Hi', action: 'publish' })).status, 400);
  assert.equal((await call('/announcement-feed', 'owner', { format: 'message', title: 'Hi', body: '', action: 'publish' })).status, 400);
  assert.equal((await call('/announcement-feed', 'owner', { format: 'message', title: 'Hi', body: 'Hi', action: 'publish', blocks: [{ type: 'text', text: 'No' }] })).status, 400);
  const message = (await ok('/announcement-feed', 'owner', {
    format: 'message', title: 'Hi', action: 'publish', banner: true, dismissible: false,
    formatting: [{ text: 'Hello ' }, { text: 'there', bold: true }],
  })).announcement;
  assert.equal(message.body, 'Hello there');
  assert.deepEqual(message.formatting, [{ text: 'Hello ' }, { text: 'there', bold: true }]);
  assert.equal(message.dismissible, false);
  const bannerMessage = (await ok('/announcements')).items.find((item) => item.id === message.id);
  assert.deepEqual(bannerMessage.formatting, message.formatting);
  const edited = (await ok(`/announcement-feed/${message.id}/edit`, 'owner', { action: 'save', dismissible: true })).announcement;
  assert.equal(edited.dismissible, true);
  assert.equal(edited.format, 'message');
  const mediaBanner = (await ok('/announcement-feed', 'owner', {
    format: 'media', title: 'Media', body: 'Picture', action: 'publish', banner: true, dismissible: false,
    blocks: [{ type: 'text', text: 'Stay visible', formatting: [{ text: 'Stay ', italic: true }, { text: 'visible', underline: true }] }],
  })).announcement;
  assert.equal(mediaBanner.dismissible, false);
  assert.deepEqual(mediaBanner.blocks[0].formatting, [{ text: 'Stay ', italic: true }, { text: 'visible', underline: true }]);
  const closableMedia = (await ok(`/announcement-feed/${mediaBanner.id}/edit`, 'owner', { action: 'save', dismissible: true })).announcement;
  assert.equal(closableMedia.dismissible, true);
  await ok(`/announcement-feed/${mediaBanner.id}/action`, 'owner', { action: 'delete' });
  await ok(`/announcement-feed/${message.id}/comments`, 'alice', { body: 'Named' });
  await ok(`/announcement-feed/${message.id}/comments`, 'alice', { body: 'Hidden name', identity: { anonymous: true } });
  const ids = async (who) => Object.fromEntries((await ok(`/announcement-feed/${message.id}/comments`, who)).items.map((c) => [c.body, c.authorId]));
  const alice = (await ok('/me', 'alice')).user.id;
  assert.deepEqual(await ids('owner'), { Named: alice, 'Hidden name': alice });
  assert.deepEqual(await ids('moderator'), { Named: alice, 'Hidden name': undefined });
  assert.deepEqual(await ids('bob'), { Named: undefined, 'Hidden name': undefined });
  for (const a of [note, message]) await ok(`/announcement-feed/${a.id}/action`, 'owner', { action: 'delete' });
});

test('only the owner sees account details and guest visits', async () => {
  await connectDrive('bob');
  const time = Date.now();
  db.prepare("INSERT INTO learnium_profiles (account_id,id,name,color,created_at,updated_at,deleted) VALUES ('account-bob','default','Bob','#000','','',0)").run();
  db.prepare("INSERT INTO learnium_sessions (token_hash,account_id,origin,created_at,expires_at) VALUES ('secret-hash','account-bob',?,?,?)").run(origin, time, time + 60000);
  await ok('/analytics', null, { visitor: 'guest-visitor-0000001', events: [{ type: 'visit' }] });
  const detail = await ok(`/admin/users/${users.bob.id}`, 'owner');
  assert.equal(detail.account.email, 'bob@example.com');
  assert.equal(detail.account.drive.email, 'bob@example.com');
  assert.equal(detail.account.drive.connected, true);
  assert.equal(detail.account.profiles, 1);
  assert.equal(detail.account.sessions, 1);
  const serialized = JSON.stringify(detail);
  assert(!serialized.includes('secret-hash'));
  assert(!serialized.includes(db.prepare("SELECT drive_credential FROM learnium_accounts WHERE id='account-bob'").get().drive_credential));
  const list = await ok('/admin/users?q=bob@example.com', 'owner');
  assert.equal(list.items[0].email, 'bob@example.com');
  assert.equal(list.guests.today, 1);
  for (const role of ['admin', 'moderator']) {
    assert.equal((await ok(`/admin/users/${users.bob.id}`, role)).account, undefined);
    const other = await ok('/admin/users', role);
    assert.equal(other.guests, undefined);
    assert(other.items.every((u) => u.email === undefined));
  }
});

test('closed banners are remembered and notify again resets them', async () => {
  const a = (await ok('/announcement-feed', 'owner', { format: 'message', title: 'Reminder', body: 'Do this', action: 'publish', banner: true })).announcement;
  const summary = async (user) => (await ok('/announcement-feed/summary', user)).items.find((item) => item.id === a.id);
  await ok('/announcement-feed/dismiss', 'alice', { id: a.id, version: a.updatedAt });
  let item = await summary('alice');
  assert.equal(item.dismissed, a.updatedAt);
  assert.equal(item.read, false);
  assert.equal((await summary('bob')).dismissed, undefined);

  await ok('/announcement-feed/read', 'alice', { ids: [a.id] });
  const edited = (await ok(`/announcement-feed/${a.id}/edit`, 'owner', {
    format: 'message', title: 'Reminder', body: 'Do this now', action: 'save', revision: a.revision, banner: true,
  })).announcement;
  assert.notEqual(edited.updatedAt, a.updatedAt);
  assert.equal((await summary('alice')).read, true);
  await ok('/announcement-feed/dismiss', 'alice', { id: a.id, version: edited.updatedAt });

  assert.equal((await call(`/announcement-feed/${a.id}/action`, 'developer', { action: 'notify' })).status, 403);
  const notified = (await ok(`/announcement-feed/${a.id}/action`, 'owner', { action: 'notify', revision: edited.revision })).announcement;
  assert.equal(notified.id, a.id);
  assert(notified.notifiedAt);
  assert.notEqual(notified.updatedAt, edited.updatedAt);
  item = await summary('alice');
  assert.equal(item.read, false);
  assert.equal(item.dismissed, undefined);
  assert.equal((await summary()).notifiedAt, notified.notifiedAt);
  assert.equal((await ok('/announcements')).items.filter((x) => x.id === a.id).length, 1);

  const fixed = (await ok('/announcement-feed', 'owner', { format: 'message', title: 'Fixed', body: 'Stay', action: 'publish', banner: true, dismissible: false })).announcement;
  const hidden = (await ok('/announcement-feed', 'owner', { format: 'message', title: 'Hidden', body: 'No banner', action: 'publish', banner: false })).announcement;
  assert.equal((await call(`/announcement-feed/${fixed.id}/action`, 'owner', { action: 'notify' })).status, 409);
  assert.equal((await call(`/announcement-feed/${hidden.id}/action`, 'owner', { action: 'notify' })).status, 409);
  assert.equal((await call('/announcement-feed/dismiss', 'alice', { id: fixed.id, version: fixed.updatedAt })).status, 400);
  for (const x of [a, fixed, hidden]) await ok(`/announcement-feed/${x.id}/action`, 'owner', { action: 'delete' });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM announcement_notifications').get().n, 0);
});

test('banners can be limited to the home page', async () => {
  assert.deepEqual((await ok('/announcement-feed/manage', 'owner')).bannerPlacements, ['all', 'home']);
  const input = { format: 'message', title: 'Welcome', body: 'Hello', action: 'publish', banner: true };
  const plain = (await ok('/announcement-feed', 'owner', input)).announcement;
  assert.equal(plain.bannerPlacement, 'all');
  db.prepare('DELETE FROM announcement_placements').run();
  assert.equal((await ok('/announcements')).items.find((x) => x.id === plain.id).bannerPlacement, 'all');
  assert.equal((await call('/announcement-feed', 'owner', { ...input, bannerPlacement: 'elsewhere' })).status, 400);

  const a = (await ok('/announcement-feed', 'owner', { ...input, bannerPlacement: 'home' })).announcement;
  assert.equal(a.bannerPlacement, 'home');
  assert.equal((await ok('/announcements')).items.find((x) => x.id === a.id).bannerPlacement, 'home');
  assert.equal((await ok(`/announcement-feed/${a.id}/action`, 'owner', { action: 'notify' })).announcement.bannerPlacement, 'home');
  assert.equal((await ok(`/announcement-feed/${a.id}/edit`, 'owner', { action: 'save' })).announcement.bannerPlacement, 'home');
  assert.equal((await ok(`/announcement-feed/${a.id}/edit`, 'owner', { action: 'save', bannerPlacement: 'all' })).announcement.bannerPlacement, 'all');
  for (const x of [a, plain]) await ok(`/announcement-feed/${x.id}/action`, 'owner', { action: 'delete' });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM announcement_placements').get().n, 0);
});
