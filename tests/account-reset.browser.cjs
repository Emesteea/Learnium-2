// Run with a local Vite server: node tests/accounts.browser.cjs
// Requires Playwright. Set PLAYWRIGHT_MODULE, CHROMIUM_PATH, and LEARNIUM_TEST_URL as needed.
// Set LEARNIUM_TEST_AUTH_URL if the server uses a custom VITE_GOOGLE_AUTH_URL.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const AUTH = process.env.LEARNIUM_TEST_AUTH_URL || 'https://learnium-2-auth.emesteea29nov.workers.dev';
const OUT = process.env.LEARNIUM_TEST_OUTPUT || require('os').tmpdir();
const files = new Map();
let quotaUsage = 10;
const quotaLimit = 100;
const oauthRequests = [];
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
  const database = createDatabase();
  const env = { GOOGLE_CLIENT_SECRET: 'test-secret', ALLOWED_ORIGINS: new URL(BASE).origin, COMMUNITY_DB: database };
  const people = {
    alice: { sub: 'sub-alice', email: 'alice@example.com', name: 'Alice', drive: 'drive-alice' },
    storage: { sub: 'sub-storage', email: 'storage@example.com', name: 'Storage', drive: 'drive-storage' },
    bob: { sub: 'sub-bob', email: 'bob@example.com', name: 'Bob', drive: 'drive-bob' },
    legacy: { sub: 'sub-legacy', email: 'legacy@example.com', name: 'Legacy', drive: 'drive-legacy' },
  };
  const userFor = (token) => people[String(token || '').replace(/^Bearer /, '').split(':')[1]];
  const realFetch = global.fetch;
  global.fetch = async (input, options = {}) => {
    const url = String(input);
    if (url === 'https://oauth2.googleapis.com/token') {
      const p = new URLSearchParams(options.body);
      if (p.get('grant_type') === 'refresh_token') {
        refreshCount++;
        const parts = p.get('refresh_token').split(':');
        const who = parts[1];
        const scope = parts.slice(2).join(':');
        return Response.json({ access_token: `access:${who}`, expires_in: 3600, token_type: 'Bearer', scope: scope.replaceAll('|', ' ') });
      }
      const code = codes.get(p.get('code'));
      if (!code) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      codes.delete(p.get('code'));
      return Response.json({
        access_token: `access:${code.who}`, expires_in: 3600, token_type: 'Bearer', scope: code.scope,
        ...(code.scope.includes('openid') ? {} : { refresh_token: `refresh:${code.who}:${code.scope.replaceAll(' ', '|')}` }),
      });
    }
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
      const person = userFor(new Headers(options.headers).get('authorization'));
      return Response.json({ sub: person.sub, email: person.email, email_verified: true, name: person.name, picture: '' });
    }
    if (url.startsWith('https://www.googleapis.com/drive/v3/about')) {
      const person = userFor(new Headers(options.headers).get('authorization'));
      return Response.json({ user: { permissionId: person.drive, emailAddress: person.email, displayName: person.name } });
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
    const choice = { identity: 'alice', drive: 'storage', cancel: false };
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
          const scope = url.searchParams.get('scope');
          oauthRequests.push({ name, scope, hint: url.searchParams.get('login_hint') });
          codes.set(code, { who: scope.includes('openid') ? choice.identity : choice.drive, scope });
          const callback = new URL(url.searchParams.get('redirect_uri'));
          if (choice.cancel) {
            choice.cancel = false;
            callback.searchParams.set('error', 'access_denied');
          } else callback.searchParams.set('code', code);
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

        if (url.pathname === '/drive/v3/about') {
          const person = userFor(req.headers().authorization);
          return send(200, {
            user: { permissionId: person.drive, emailAddress: person.email, displayName: person.name },
            storageQuota: { limit: String(quotaLimit * 1024 * 1024), usage: String(quotaUsage * 1024 * 1024) },
          });
        }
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
          metadata.size = String(Buffer.byteLength(content));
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
    await page.waitForSelector('#learnium-welcome [data-welcome-guest]');
    return {
      name, context, page, choice,
      async setOffline(value) {
        offline = value;
        await context.setOffline(value);
      },
    };
  }
  const resumable = new Map();

  const load = (d, module, fn, arg) => d.page.evaluate(async ({ module, fn, arg }) => {
    const m = await window.loadTestModule(`/Learnium-2/src/core/${module}.js`);
    return m[fn](...arg);
  }, { module, fn, arg: arg || [] });
  const db = (d) => d.page.evaluate(async () => {
    const db = await window.loadTestModule('/Learnium-2/src/core/db.js');
    const out = {};
    for (const name of db.STORE_NAMES) out[name] = await db.getAll(name);
    return out;
  });
  const addChallenge = (d, id, title, content = '<p>Content</p>') => d.page.evaluate(async ({ id, title, content }) => {
    const db = await window.loadTestModule('/Learnium-2/src/core/db.js');
    const now = new Date().toISOString();
    await db.putMany({
      challenges: [{ id, moduleId: 'general-learning', title, description: '', sortOrder: 0, createdAt: now, updatedAt: now }],
      entries: [{ id: `${id}-note`, challengeId: id, parentId: null, type: 'note', title: `${title} note`, content, moduleId: 'general-learning' }],
    });
  }, { id, title, content });
  const session = (d) => d.page.evaluate(() => JSON.parse(localStorage.getItem('learnium2-session') || 'null'));
  const ready = async (d) => {
    await d.page.waitForSelector('#app-shell:not([hidden]) #new-challenge', { timeout: 30000 });
    await d.page.waitForSelector('.sync-startup', { state: 'detached', timeout: 30000 });
  };
  const reload = async (d) => { await d.page.reload(); await ready(d); };
  const sync = async (d) => {
    const result = await d.page.evaluate(async () => {
      const ui = await window.loadTestModule('/Learnium-2/src/core/sync/ui.js');
      await ui.runSync({ queue: false });
      return ui.runSync({ queue: false, full: true });
    });
    if (!result) throw new Error(`${d.name} sync failed: ${await d.page.locator('#sync-button').getAttribute('title')}`);
    return result;
  };
  const { finishSignIn } = require('./helpers/browser-account.cjs');
  const step = (s) => console.log('STEP', s);
  const shot = (d, name) => d.page.screenshot({ path: require('path').join(OUT, `reset-${name}.png`) });
  const profile = (d) => load(d, 'profiles', 'getCurrentProfile');
  const driveFiles = (id) => [...files.values()].filter((f) => f.appProperties.learniumApp === (id === 'default' ? 'learnium-2' : `learnium-2-profile-${id}`));
  const create = async (d, title) => {
    await d.page.click('#new-challenge');
    await d.page.selectOption('select[name=moduleId]', 'general-learning');
    await d.page.fill('#modal-root input[name=title]', title);
    await d.page.click('#modal-root form button[type=submit]');
    await d.page.locator('.challenge-card', { hasText: title }).waitFor();
  };
  const titles = (d) => d.page.locator('.challenge-card h2').allInnerTexts();
  const menu = async (d, title) => {
    await d.page.locator('.challenge-card', { hasText: title }).locator('[data-challenge-menu]').click();
    await d.page.waitForSelector('.floating-menu');
  };
  const reset = async (d, key, word, name) => {
    await d.page.click('#settings-button');
    await d.page.click(`[data-account-reset="${key}"]`);
    assert(await d.page.locator('[data-reset-submit]').isDisabled());
    await d.page.fill('[data-reset-confirm]', 'nope');
    assert(await d.page.locator('[data-reset-submit]').isDisabled());
    const [download] = await Promise.all([d.page.waitForEvent('download'), d.page.click('[data-reset-backup]')]);
    assert(download.suggestedFilename().endsWith('.json'));
    await d.page.fill('[data-reset-confirm]', word);
    if (name) await shot(d, name);
    await Promise.all([d.page.waitForNavigation({ timeout: 30000 }), d.page.click('[data-reset-submit]')]);
  };
  const noOverflow = async (d) => assert(await d.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'horizontal overflow');

  try {
    step('guest challenge pin and export');
    const g = await device('Guest', true);
    await g.page.click('[data-welcome-guest]');
    await ready(g);
    await create(g, 'First');
    await create(g, 'Second');
    await create(g, 'Third');
    const before = await titles(g);
    const last = before.at(-1);
    await menu(g, last);
    assert.match(await g.page.locator('.floating-menu button').first().innerText(), /Select/);
    assert.equal((await g.page.locator('.floating-menu button').nth(1).innerText()).trim(), 'Pin challenge');
    await shot(g, 'menu-mobile');
    await g.page.click('.floating-menu [data-pin]');
    await g.page.locator('.challenge-card.is-pinned').waitFor();
    assert.equal((await titles(g))[0], last);
    await reload(g);
    assert.equal((await titles(g))[0], last);
    await noOverflow(g);
    await g.page.locator('.challenge-card.is-pinned').scrollIntoViewIfNeeded();
    await shot(g, 'pinned-mobile');
    await menu(g, last);
    assert.equal((await g.page.locator('.floating-menu [data-pin]').innerText()).trim(), 'Unpin challenge');
    const [exported] = await Promise.all([g.page.waitForEvent('download'), g.page.click('.floating-menu [data-export]')]);
    const payload = JSON.parse(require('fs').readFileSync(await exported.path(), 'utf8'));
    assert.equal(payload.format, 'chess-notebook-backup');
    assert.deepEqual(payload.data.challenges.map((c) => c.title), [last]);
    await menu(g, last);
    await g.page.click('.floating-menu [data-pin]');
    await g.page.waitForSelector('.challenge-card.is-pinned', { state: 'detached' });
    assert.deepEqual(await titles(g), before);

    step('guest reset profile');
    await g.page.click('#settings-button');
    await g.page.waitForSelector('.account-reset-section');
    assert.equal(await g.page.locator('[data-account-reset]').count(), 2);
    assert.equal(await g.page.locator('[data-reset-all-completion]').count(), 1);
    await g.page.locator('.account-reset-section').scrollIntoViewIfNeeded();
    await shot(g, 'settings-guest-mobile');
    await g.page.click('#modal-root [data-close]');
    await reset(g, 'reset-profile', 'RESET', 'dialog-mobile');
    await ready(g);
    assert.equal((await titles(g)).length, 0);
    assert.equal((await profile(g)).name, 'My profile');

    step('exit guest mode');
    await create(g, 'Temporary');
    const guestWorkspace = (await session(g)).workspace;
    await g.page.click('#profile-button');
    await g.page.click('[data-exit-guest]');
    assert((await g.page.locator('.account-reset-warning').innerText()).includes('not backed up'));
    assert(await g.page.locator('[data-guest-signin]').isVisible());
    await shot(g, 'guest-exit-mobile');
    await g.page.click('[data-guest-exit]');
    await g.page.waitForSelector('#learnium-welcome [data-welcome-guest]', { timeout: 30000 });
    assert.equal((await session(g)).mode, 'signed-out');
    const names = await g.page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
    assert(!names.some((n) => n.includes(guestWorkspace)), names.join());
    await g.page.click('[data-welcome-guest]');
    await ready(g);
    assert.equal((await titles(g)).length, 0);

    step('account reset profile across devices');
    const a = await device('PC');
    await a.page.click('[data-welcome-google]');
    await finishSignIn(a.page);
    await a.page.click('#profile-button');
    assert.equal(await a.page.locator('[data-exit-guest]').count(), 0);
    await a.page.keyboard.press('Escape');
    await load(a, 'profiles', 'renameProfile', ['default', 'Alice study']);
    await create(a, 'Alpha');
    await create(a, 'Beta');
    await menu(a, 'Beta');
    await a.page.click('.floating-menu [data-pin]');
    await a.page.locator('.challenge-card.is-pinned').waitFor();
    await a.page.locator('.challenge-card.is-pinned').scrollIntoViewIfNeeded();
    await shot(a, 'pinned-desktop');
    await sync(a);
    const b = await device('Phone', true);
    await b.page.click('[data-welcome-google]');
    await finishSignIn(b.page);
    await sync(b);
    await reload(b);
    assert.equal((await titles(b))[0], 'Beta');
    assert(driveFiles('default').length > 0);

    await a.page.click('#settings-button');
    await a.page.waitForSelector('.account-reset-section');
    assert.equal(await a.page.locator('[data-account-reset]').count(), 4);
    await a.page.locator('.account-reset-section').scrollIntoViewIfNeeded();
    await shot(a, 'settings-desktop');
    await a.page.click('#modal-root [data-close]');
    await reset(a, 'reset-profile', 'RESET', 'dialog-desktop');
    await ready(a);
    const fresh = await profile(a);
    assert.notEqual(fresh.id, 'default');
    assert.equal(fresh.name, 'Alice study');
    assert.equal((await titles(a)).length, 0);
    assert.equal(driveFiles('default').length, 0);
    await b.page.reload();
    await ready(b);
    assert.equal((await profile(b)).id, fresh.id);
    assert.equal((await titles(b)).length, 0);
    await sync(b);
    assert.equal(driveFiles('default').length, 0);

    step('delete current profile');
    const second = await load(a, 'profiles', 'createProfile', ['Second profile']);
    await load(a, 'cloud-account', 'syncCloudAccount');
    await reset(a, 'delete-profile', 'DELETE');
    await ready(a);
    assert.equal((await profile(a)).id, second.id);
    await reset(a, 'delete-profile', 'DELETE');
    await ready(a);
    const only = await profile(a);
    assert.notEqual(only.id, second.id);
    assert.equal(only.name, 'My profile');

    step('reset account');
    await create(a, 'Gamma');
    await load(a, 'profiles', 'createProfile', ['Extra']);
    await sync(a);
    await reset(a, 'reset-account', 'RESET');
    await ready(a);
    assert.equal((await load(a, 'profiles', 'listProfiles')).length, 1);
    assert.equal((await titles(a)).length, 0);
    assert.equal(driveFiles(only.id).length, 0);
    assert((await session(a)).state.drive.connected);
    await b.page.reload();
    await ready(b);
    assert.equal((await profile(b)).id, (await profile(a)).id);

    step('delete account');
    await create(a, 'Delta');
    await sync(a);
    const sa = await session(a);
    addFile({ id: 'published', name: 'p.json', appProperties: { learniumApp: 'learnium-2-community', kind: 'challenge' } }, '{}');
    const me = await load(a, 'community/api', 'api', ['/me']);
    database.sqlite.prepare("INSERT INTO community_files (file_id,listing_id,owner_id,created_at) VALUES ('published','l',?,?)").run(me.user.id, new Date().toISOString());
    await reset(a, 'delete-account', 'DELETE', 'delete-account-desktop');
    await a.page.waitForSelector('#learnium-welcome [data-welcome-google]', { timeout: 30000 });
    assert.equal(database.sqlite.prepare('SELECT COUNT(*) AS n FROM learnium_accounts').get().n, 0);
    assert.deepEqual([...files.keys()], ['old-file']);
    const left = await a.page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
    assert(!left.some((n) => n.includes(sa.workspace)), left.join());
    await b.page.reload();
    await b.page.waitForSelector('#learnium-welcome [data-welcome-google]', { timeout: 30000 });
    assert((await b.page.locator('.welcome-error').innerText()).includes('deleted'));
    assert.deepEqual(await b.page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('learnium2-profiles')).workspaces)), ['main']);

    assert.deepEqual(errors, []);
    console.log('ALL TESTS PASSED');
  } catch (error) {
    console.error(error);
    for (const context of browser.contexts()) {
      for (const page of context.pages()) {
        await page.screenshot({ path: require('path').join(OUT, `reset-failure-${Date.now()}.png`) }).catch(() => {});
        console.error('PAGE', page.url(), (await page.locator('body').innerText().catch(() => '')).slice(0, 2000));
      }
    }
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
