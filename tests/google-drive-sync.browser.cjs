// Run with a local Vite server: node tests/google-drive-sync.browser.cjs
// Requires Playwright. Set PLAYWRIGHT_MODULE, CHROMIUM_PATH, and LEARNIUM_TEST_URL as needed.
// Set LEARNIUM_TEST_AUTH_URL if the server uses a custom VITE_GOOGLE_AUTH_URL.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const accountTest = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const AUTH = process.env.LEARNIUM_TEST_AUTH_URL || 'https://learnium-2-auth.emesteea29nov.workers.dev';
const files = new Map();
let changes = [];
let seq = 0;
let refreshCount = 0;
let failUpload = null;
let requests = [];
let duringUpload = null;
const codes = new Map();

function recordChange(file, removed = false) {
  changes.push({ fileId: file.id, removed, ...(removed ? {} : { file: meta(file) }) });
}
function meta(file) {
  const { content, ...rest } = file;
  return rest;
}
function addFile(metadata, content) {
  const file = { ...metadata, content, createdTime: new Date().toISOString(), modifiedTime: new Date().toISOString() };
  files.set(file.id, file);
  recordChange(file);
  return file;
}

(async () => {
  const worker = (await import(pathToFileURL(require('path').resolve(__dirname, '../workers/community/combined.js')))).default;
  const { createDatabase } = await import(pathToFileURL(require('path').resolve(__dirname, 'helpers/community-service.mjs')));
  const env = { GOOGLE_CLIENT_SECRET: 'test-secret', ALLOWED_ORIGINS: new URL(BASE).origin, COMMUNITY_DB: createDatabase() };
  const realFetch = global.fetch;
  global.fetch = async (input, options = {}) => {
    const url = String(input);
    if (url === 'https://oauth2.googleapis.com/token') {
      const p = new URLSearchParams(options.body);
      if (p.get('grant_type') === 'refresh_token') {
        refreshCount++;
        return Response.json({ access_token: 'access-' + refreshCount, expires_in: 3600, token_type: 'Bearer' });
      }
      const code = codes.get(p.get('code'));
      if (!code) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      codes.delete(p.get('code'));
      if (code.identity) return Response.json({ access_token: 'initial-access', expires_in: 3600, token_type: 'Bearer', scope: 'openid email profile' });
      return Response.json({ access_token: 'initial-access', refresh_token: 'refresh-secret', expires_in: 3600, token_type: 'Bearer', scope: 'https://www.googleapis.com/auth/drive.appdata' });
    }
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
      return Response.json({ sub: 'sub-learner', email: 'learner@example.com', email_verified: true, name: 'Learner' });
    }
    if (url.startsWith('https://www.googleapis.com/drive/v3/about')) {
      return Response.json({ user: { permissionId: 'account-1', emailAddress: 'learner@example.com', displayName: 'Learner' } });
    }
    return realFetch(input, options);
  };

  // An existing file from the previous Learnium app must remain untouched.
  addFile({ id: 'old-file', name: 'old.json', appProperties: { learniumApp: 'learnium', kind: 'dataset' } }, '{"old":true}');

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : {});
  const errors = [];

  async function device(name, mobile = false) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
      acceptDownloads: true,
    });
    await require('./helpers/browser-account.cjs').startOnChallenges(context);
    let offline = false;
    const cookies = new Map();

    await context.addInitScript(() => {
      // Use the same module instances as the app when Vite has refreshed modules.
      window.loadTestModule = (path) => {
        const matches = performance.getEntriesByType('resource')
          .map(entry => entry.name)
          .filter(name => new URL(name).pathname === path);
        const timestamped = matches.filter(name => new URL(name).searchParams.has('t'));
        return import(timestamped.at(-1) || matches[0] || path);
      };
    });

    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      try {
        if (url.origin === AUTH || url.hostname === 'www.googleapis.com' || url.hostname === 'accounts.google.com') {
          if (offline) return route.abort('internetdisconnected');
        }
        if (url.hostname === 'accounts.google.com') {
          const code = crypto.randomUUID();
          codes.set(code, { identity: url.searchParams.get('scope').includes('openid') });
          const callback = new URL(url.searchParams.get('redirect_uri'));
          callback.searchParams.set('code', code);
          callback.searchParams.set('state', url.searchParams.get('state'));
          return route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(callback.href)})</script>` });
        }
        if (url.origin === AUTH) {
          const headers = { ...req.headers() };
          if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
          const request = new Request(req.url(), {
            method: req.method(),
            headers,
            body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postData(),
          });
          const response = await worker.fetch(request, env);
          const out = Object.fromEntries(response.headers);
          const setCookie = response.headers.get('set-cookie');
          if (setCookie) {
            const [pair] = setCookie.split(';');
            const i = pair.indexOf('=');
            cookies.set(pair.slice(0, i), pair.slice(i + 1));
          }
          if (response.status === 302) {
            return route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(out.location)})</script>` });
          }
          return route.fulfill({ status: response.status, headers: out, body: await response.text() });
        }
        if (url.hostname !== 'www.googleapis.com') return route.continue();

        const cors = {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
          'access-control-expose-headers': 'Location',
        };
        const send = (status, body) => route.fulfill({
          status,
          headers: { ...cors, 'content-type': 'application/json' },
          body: body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body),
        });
        if (req.method() === 'OPTIONS') return send(204);
        requests.push({ device: name, method: req.method(), path: url.pathname });

        if (url.pathname === '/drive/v3/changes/startPageToken') return send(200, { startPageToken: String(changes.length) });
        if (url.pathname === '/drive/v3/changes') {
          const start = Number(url.searchParams.get('pageToken'));
          return send(200, { changes: changes.slice(start), newStartPageToken: String(changes.length) });
        }
        if (url.pathname === '/drive/v3/files/generateIds') return send(200, { ids: [`file-${++seq}`] });
        if (url.pathname === '/drive/v3/files' && req.method() === 'GET') {
          const requestedApp = (url.searchParams.get('q') || '').match(/value='([^']+)'/)?.[1] || 'learnium-2';
          return send(200, { files: [...files.values()].filter(f => f.appProperties.learniumApp === requestedApp).map(meta) });
        }
        if (url.pathname === '/upload/drive/v3/files' && req.method() === 'POST') {
          if (url.searchParams.get('uploadType') === 'resumable') {
            const metadata = JSON.parse(req.postData());
            resumable.set(metadata.id, metadata);
            return route.fulfill({ status: 200, headers: { ...cors, location: `https://www.googleapis.com/upload/session/${metadata.id}` }, body: '' });
          }
          const body = req.postData();
          const contentType = req.headers()['content-type'];
          const boundary = contentType.split('boundary=')[1];
          const parts = body.split(`--${boundary}`);
          const extract = part => part.slice(part.indexOf('\r\n\r\n') + 4, -2);
          const metadata = JSON.parse(extract(parts[1]));
          const content = extract(parts[2]);
          if (failUpload === 'before') {
            return send(403, { error: { errors: [{ reason: 'storageQuotaExceeded' }] } });
          }
          if (files.has(metadata.id)) return send(409, {});
          if (name === 'Phone' && duringUpload && metadata.appProperties.kind === 'changes') {
            const hook = duringUpload;
            duringUpload = null;
            await hook();
          }
          const file = addFile(metadata, content);
          if (failUpload === 'after') {
            failUpload = null;
            return route.abort('failed');
          }
          return send(200, meta(file));
        }
        if (url.pathname.startsWith('/upload/session/')) {
          const id = url.pathname.split('/').pop();
          const file = addFile(resumable.get(id), req.postData());
          return send(200, meta(file));
        }
        const match = url.pathname.match(/^\/drive\/v3\/files\/(.+)$/);
        if (match) {
          const file = files.get(decodeURIComponent(match[1]));
          if (!file) return send(404, {});
          if (req.method() === 'DELETE') {
            files.delete(file.id);
            recordChange(file, true);
            return send(204);
          }
          if (url.searchParams.get('alt') === 'media') return send(200, file.content);
          return send(200, meta(file));
        }
        return send(404, {});
      } catch (error) {
        console.error('ROUTE ERROR', req.method(), req.url(), error);
        errors.push(String(error));
        await route.abort().catch(() => {});
      }
    });

    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', e => { errors.push(`${name}: ${e.message}`); console.error('PAGEERROR', name, e); });
    page.on('console', m => {
      if (m.type() === 'warning' || m.type() === 'error') console.log('CONSOLE', name, m.type(), m.text());
    });
    await page.goto(BASE);
    await accountTest.enterGuest(page);
    return {
      name, context, page,
      async setOffline(value) {
        offline = value;
        await context.setOffline(value);
      },
    };
  }
  const resumable = new Map();

  const db = (d) => d.page.evaluate(async () => {
    const db = await window.loadTestModule('/Learnium-2/src/core/db.js');
    const out = {};
    for (const name of db.STORE_NAMES) out[name] = await db.getAll(name);
    return out;
  });
  const write = (d, writes, deletes = {}) => d.page.evaluate(async ({ writes, deletes }) => {
    const storage = await window.loadTestModule('/Learnium-2/src/core/syllabus/data/storage.js');
    await storage.commit(writes, deletes);
  }, { writes, deletes });
  const sync = async (d) => {
    const result = await d.page.evaluate(async () => {
      const ui = await window.loadTestModule('/Learnium-2/src/core/sync/ui.js');
      const engine = await window.loadTestModule('/Learnium-2/src/core/sync/engine.js');
      // Wait for any automatic synchronisation to finish.
      await ui.runSync({ queue: false });
      return ui.runSync({ queue: false });
    });
    if (!result) {
      const state = await d.page.locator('#sync-button').getAttribute('title');
      throw new Error(`${d.name} sync failed: ${state}`);
    }
    return result;
  };
  async function connect(d) {
    await d.page.click('#settings-button');
    await d.page.click('[data-sync-settings]');
    await d.page.waitForSelector('[data-sync-signin]');
    assert.equal(await d.page.locator('[data-sync-connect-form] input, [data-sync-connect-form] details').count(), 0);
    const dialogText = await d.page.locator('#modal-root').innerText();
    assert(!dialogText.includes('Connection service'));
    assert(!dialogText.includes('Authentication service address'));
    await d.page.click('[data-sync-signin]');
    await accountTest.finishSignIn(d.page);
    await d.page.waitForURL(BASE);
    await d.page.waitForSelector('#sync-button:not([hidden])');
    await d.page.waitForFunction(() => document.querySelector('#sync-button')?.dataset.status === 'synced');
  }
  const step = s => console.log('STEP', s);

  try {
    const a = await device('PC');
    const b = await device('Phone', true);

    step('create challenge through UI');
    await a.page.click('#new-challenge');
    await a.page.selectOption('select[name=moduleId]', 'general-learning');
    await a.page.fill('#modal-root input[name=title]', 'Shared challenge');
    await a.page.click('#modal-root form button[type=submit]');
    await a.page.waitForSelector('.challenge-card');
    const challenge = (await db(a)).challenges[0];

    const attachment = Buffer.alloc(12000, 'attachment').toString('base64');
    await write(a, {
      entries: [
        { id: 'item-1', challengeId: challenge.id, parentId: null, type: 'item', title: 'Topic', moduleId: 'general-learning' },
        { id: 'note-1', challengeId: challenge.id, parentId: 'item-1', type: 'note', title: 'First note', content: '<p>Hello</p>', moduleId: 'general-learning' },
        { id: 'note-2', challengeId: challenge.id, parentId: 'item-1', type: 'note', title: 'Second note', content: '<p>Second</p>', moduleId: 'general-learning' },
        { id: 'material-1', challengeId: challenge.id, parentId: 'item-1', type: 'material', title: 'Attachment', moduleId: 'general-learning', assetId: 'asset-1' },
      ],
      sessions: [{ id: 'session-1', challengeId: challenge.id, entryId: 'note-1', completedAt: new Date().toISOString() }],
      settings: [
        { key: `general-learning-asset:${challenge.id}:asset-1`, value: { id: 'asset-1', challengeId: challenge.id, entryId: 'material-1', fileName: 'test.txt', mimeType: 'text/plain', base64: attachment } },
        { key: 'appearance-theme', value: 'light' },
      ],
    });

    step('connect PC');
    await connect(a);
    step('connect phone');
    await connect(b);
    let bd = await db(b);
    assert.equal(bd.challenges[0].title, 'Shared challenge');
    assert.equal(bd.entries.length, 4);
    assert.equal(bd.settings.find(s => s.key.includes('-asset:')).value.base64, attachment);
    await b.page.waitForSelector('.challenge-card');

    step('incremental edit and deletion');
    let ad = await db(a);
    const note = ad.entries.find(e => e.id === 'note-1');
    await write(a, { entries: [{ ...note, content: '<p>Edited on PC</p>' }] }, { sessions: ['session-1'] });
    await sync(a);
    const packs = [...files.values()].filter(f => f.appProperties.kind === 'changes');
    const last = JSON.parse(packs[packs.length - 1].content);
    assert.equal(last.changes.length, 2);
    assert.equal([...files.values()].filter(f => f.appProperties.kind === 'blob').length, 1);
    await sync(b);
    bd = await db(b);
    assert.equal(bd.entries.find(e => e.id === 'note-1').content, '<p>Edited on PC</p>');
    assert.equal(bd.sessions.length, 0);

    step('offline persistence');
    await b.page.evaluate(async () => {
      window.testStorage = await window.loadTestModule('/Learnium-2/src/core/syllabus/data/storage.js');
      window.testLocal = await window.loadTestModule('/Learnium-2/src/core/sync/local.js');
    });
    await b.setOffline(true);
    bd = await db(b);
    await b.page.evaluate(async (entry) => {
      await window.testStorage.commit({ entries: [{ ...entry, title: 'Offline phone edit' }] });
    }, bd.entries.find(e => e.id === 'note-2'));
    const pending = await b.page.evaluate(async () => window.testLocal.pendingCount());
    assert(pending > 0);
    await b.setOffline(false);
    await b.page.reload();
    await b.page.waitForSelector('#new-challenge');
    await sync(b);
    await sync(a);
    assert.equal((await db(a)).entries.find(e => e.id === 'note-2').title, 'Offline phone edit');

    step('token renewal after reload');
    await a.page.evaluate(async () => {
      const s = await window.loadTestModule('/Learnium-2/src/core/sync/storage.js');
      await s.deleteMeta('accessToken');
    });
    await a.page.reload();
    await a.page.waitForSelector('#new-challenge');
    await sync(a);
    assert(refreshCount > 0);

    step('concurrent conflict');
    ad = await db(a); bd = await db(b);
    await write(a, { entries: [{ ...ad.entries.find(e => e.id === 'note-1'), content: '<p>PC conflict</p>' }] });
    await write(b, { entries: [{ ...bd.entries.find(e => e.id === 'note-1'), content: '<p>Phone conflict</p>' }] });
    await sync(a); await sync(b); await sync(a);
    const conflictA = await a.page.evaluate(async () => (await window.loadTestModule('/Learnium-2/src/core/sync/engine.js')).syncEngine.describeConflicts());
    const conflictB = await b.page.evaluate(async () => (await window.loadTestModule('/Learnium-2/src/core/sync/engine.js')).syncEngine.describeConflicts());
    assert.equal(conflictA.length, 1);
    assert.equal(conflictB.length, 1);
    assert.equal((await db(a)).entries.find(e => e.id === 'note-1').content, (await db(b)).entries.find(e => e.id === 'note-1').content);

    await a.page.click('#sync-button');
    await a.page.click('[data-sync-conflicts]');
    await a.page.screenshot({ path: require('path').join(require('os').tmpdir(), 'drive-sync-conflict.png') });
    await a.page.click('[data-choice=both]');
    await a.page.waitForSelector('.sync-conflict', { state: 'detached' });
    await sync(a); await sync(b);
    assert.equal((await db(b)).entries.filter(e => e.title === 'First note (conflict copy)').length, 1);
    assert.equal(await b.page.evaluate(async () => (await (await window.loadTestModule('/Learnium-2/src/core/sync/engine.js')).syncEngine.describeConflicts()).length), 0);

    step('interrupted upload');
    ad = await db(a);
    await write(a, { entries: [{ ...ad.entries.find(e => e.id === 'note-2'), title: 'Recovered upload' }] });
    failUpload = 'after';
    await sync(a);
    await sync(b);
    assert.equal((await db(b)).entries.find(e => e.id === 'note-2').title, 'Recovered upload');

    step('failed upload remains pending');
    ad = await db(a);
    await write(a, { entries: [{ ...ad.entries.find(e => e.id === 'note-2'), title: 'Retried after quota error' }] });
    failUpload = 'before';
    await a.page.evaluate(async () => (await window.loadTestModule('/Learnium-2/src/core/sync/ui.js')).runSync({ queue: false }));
    assert(await a.page.evaluate(async () => Boolean(await (await window.loadTestModule('/Learnium-2/src/core/sync/storage.js')).getMeta('pendingSync'))));
    failUpload = null;
    await sync(a); await sync(b);
    assert.equal((await db(b)).entries.find(e => e.id === 'note-2').title, 'Retried after quota error');

    step('automatic synchronisation and module views');
    const modules = ['chess', 'general-learning', 'web-development', 'rubiks-cube'];
    await write(a, { challenges: modules.map((moduleId, i) => ({
      id: `challenge-${moduleId}`, moduleId, title: `Test ${moduleId}`, description: '',
      sortOrder: i + 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    })) });
    // Automatic upload after the debounce interval.
    await a.page.waitForTimeout(4500);
    await sync(a);
    await sync(b);
    await b.page.reload();
    await b.page.waitForSelector('.challenge-card');

    for (const moduleId of modules) {
      const card = b.page.locator('.challenge-card').filter({ has: b.page.locator('h2', { hasText: new RegExp(`^Test ${moduleId}$`) }) });
      await card.locator('[data-open-challenge]').first().dblclick();
      await b.page.waitForTimeout(500);
      assert.equal(await b.page.locator('.challenge-grid').count(), 0);
      const text = await b.page.locator('#app').innerText();
      assert(!text.includes('Unable to open challenge'), text);

      await write(a, { entries: [{
        id: `entry-${moduleId}`, challengeId: `challenge-${moduleId}`, parentId: null,
        type: moduleId === 'chess' ? 'note' : 'item',
        title: `Remote content ${moduleId}`, content: '<p>Remote</p>', moduleId,
      }] });
      await sync(a);
      await sync(b);
      await b.page.waitForSelector('.sync-update-banner:not([hidden])');
      await b.page.click('.sync-update-banner button');
      await b.page.waitForTimeout(500);
      const updated = await b.page.locator('#app').innerText();
      assert(updated.includes(`Remote content ${moduleId}`), `${moduleId}: ${updated}`);
      await b.page.click('#home-button');
      await b.page.waitForSelector('#new-challenge');
    }

    step('concurrent edit while uploading');
    ad = await db(a);
    await write(a, { entries: [{ ...ad.entries.find(e => e.id === 'note-2'), title: 'Incoming change' }] });
    await sync(a);

    // Receive another remote change and edit the same record on the phone during upload.
    ad = await db(a);
    await write(a, { entries: [{ ...ad.entries.find(e => e.id === 'note-2'), title: 'Second incoming change' }] });
    await sync(a);
    bd = await db(b);
    await write(b, { settings: [{ key: 'challenge-sort', value: 'title' }] });
    duringUpload = async () => {
      const current = (await db(b)).entries.find(e => e.id === 'note-2');
      await write(b, { entries: [{ ...current, title: 'Edited during upload' }] });
    };
    await sync(b);
    await sync(a);
    const raceConflicts = await b.page.evaluate(async () =>
      (await window.loadTestModule('/Learnium-2/src/core/sync/engine.js')).syncEngine.describeConflicts());
    assert(raceConflicts.some(c => c.recordId === 'note-2'), 'Concurrent edit should preserve a conflict');
    const versions = [
      (await db(a)).entries.find(e => e.id === 'note-2').title,
      ...raceConflicts.filter(c => c.recordId === 'note-2').map(c => c.saved?.title),
    ];
    assert(versions.includes('Edited during upload'), JSON.stringify(versions));
    assert(versions.includes('Second incoming change'), JSON.stringify(versions));

    step('restore backup');
    const restored = {
      format: 'chess-notebook-backup', formatVersion: 1,
      data: {
        challenges: [{ ...challenge, title: 'Restored challenge' }],
        entries: [], sessions: [], annotations: [], settings: [], imports: [],
      },
    };
    await a.page.evaluate(async (restored) => {
      const backup = await window.loadTestModule('/Learnium-2/src/core/backup.js');
      await backup.restoreBackupFile(new File([JSON.stringify(restored)], 'backup.json', { type: 'application/json' }));
    }, restored);
    await sync(a); await sync(b);
    bd = await db(b);
    assert.equal(bd.challenges[0].title, 'Restored challenge');
    assert.equal(bd.entries.length, 0);

    step('recovery snapshots');
    const snapshots = await a.page.evaluate(async () => {
      const engine = (await window.loadTestModule('/Learnium-2/src/core/sync/engine.js')).syncEngine;
      const list = await engine.listRecoverySnapshots();
      const out = [];
      for (const f of list) out.push(await engine.readRecoverySnapshot(f.id));
      return out;
    });
    assert(snapshots.length >= 2);
    assert(snapshots.some(s => s.data.entries.length === 4));

    step('module navigation');
    await b.page.reload();
    await b.page.waitForSelector('.challenge-card');
    await b.page.click('#sync-button');
    await b.page.screenshot({ path: require('path').join(require('os').tmpdir(), 'drive-sync-mobile.png') });
    const overflow = await b.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false);
    await b.page.click('[data-sync-disconnect]');
    await b.page.click('[data-confirm-disconnect]');
    await b.page.waitForSelector('[data-sync-connect]');
    assert.equal((await db(b)).challenges.length, 1);
    await b.page.reload();
    await b.page.waitForSelector('#new-challenge');
    assert.equal(await b.page.locator('#sync-button').isHidden(), true);

    assert.equal(files.get('old-file').content, '{"old":true}');
    assert.deepEqual(errors, []);
    console.log('ALL TESTS PASSED');
  } catch (error) {
    console.error(error);
    for (const context of browser.contexts()) {
      for (const page of context.pages()) {
        await page.screenshot({ path: require('path').join(require('os').tmpdir(), `drive-sync-failure-${Date.now()}.png`) }).catch(() => {});
        console.error('PAGE', page.url(), (await page.locator('body').innerText().catch(() => '')).slice(0, 1500));
      }
    }
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
