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
  const close = async (d) => {
    if (await d.page.locator('#modal-root [data-close]').count()) await d.page.locator('#modal-root [data-close]').click();
  };
  const signOut = async (d) => {
    await close(d);
    await d.page.click('#profile-button');
    await d.page.click('[data-profile-signout]');
    await d.page.waitForSelector('[data-confirm-signout]:not([disabled])');
    await d.page.click('[data-confirm-signout]');
    await d.page.waitForSelector('#learnium-welcome [data-welcome-google]', { timeout: 30000 });
  };
  const step = (s) => console.log('STEP', s);
  const shot = (d, name) => d.page.screenshot({ path: require('path').join(OUT, name) });
  const accountCall = async (token, path, body) => {
    const response = await worker.fetch(new Request(`${AUTH}/account${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Origin: new URL(BASE).origin, Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }), env);
    return { status: response.status, data: await response.json() };
  };

  try {
    step('welcome page');
    const a = await device('PC');
    assert(await a.page.locator('#app-shell').isHidden());
    assert.equal(await a.page.locator('[data-welcome-google] svg').count(), 1);
    await shot(a, 'accounts-welcome-desktop.png');

    step('cancelled sign-in');
    a.choice.cancel = true;
    await a.page.click('[data-welcome-google]');
    await a.page.waitForFunction(() => document.querySelector('.welcome-error')?.textContent.includes('cancelled'));

    step('guest data');
    await a.page.click('[data-welcome-guest]');
    await ready(a);
    await a.page.waitForSelector('#drive-warning:not([hidden])');
    await a.page.click('#new-challenge');
    await a.page.selectOption('select[name=moduleId]', 'general-learning');
    await a.page.fill('#modal-root input[name=title]', 'Guest challenge');
    await a.page.click('#modal-root form button[type=submit]');
    await a.page.waitForSelector('.challenge-card');
    await addChallenge(a, 'guest-large-challenge', 'Large guest challenge', `<p>${'LARGE-CONTENT-'.repeat(1000)}</p>`);
    await reload(a);

    step('sign in independently of Drive');
    await a.page.click('#profile-button');
    await a.page.click('[data-profile-account]');
    await a.page.click('[data-account-signin]');
    await a.page.waitForSelector('[data-setup-profile]', { timeout: 30000 });
    assert.equal(oauthRequests.at(-1).scope, 'openid email profile');
    let sa = await session(a);
    assert.equal(sa.mode, 'account');
    assert.equal(sa.user.email, 'alice@example.com');
    assert.equal((await db(a)).challenges.length, 2);
    await shot(a, 'accounts-setup-desktop.png');
    await a.page.fill('[name=profileName]', 'Alice learning');
    await a.page.click('[data-setup-profile] button[type=submit]');
    await a.page.waitForSelector('[data-drive-other]');
    await a.page.click('[data-later]');
    await a.page.waitForSelector('#drive-warning:not([hidden])');
    assert((await a.page.locator('#drive-warning').innerText()).includes('Connect now'));
    const bannerBox = await a.page.locator('#drive-warning').boundingBox();
    const railBox = await a.page.locator('.topbar').boundingBox();
    assert(Math.abs(bannerBox.width - (1440 - railBox.width)) < 2, `Banner width ${bannerBox.width}`);
    await shot(a, 'accounts-warning-desktop.png');

    step('community without Drive');
    const community = await a.page.evaluate(async () => {
      const api = await window.loadTestModule('/Learnium-2/src/core/community/api.js');
      return api.api('/me');
    });
    assert(community.user?.id);

    step('connect a different Drive');
    await a.page.click('#drive-warning button');
    await a.page.waitForSelector('[data-sync-connect-other]');
    await a.page.click('[data-sync-connect-other]');
    await a.page.waitForSelector('#sync-button:not([hidden])', { timeout: 30000 });
    await ready(a);
    await sync(a);
    sa = await session(a);
    assert.equal(sa.state.drive.email, 'storage@example.com');
    assert.equal(sa.user.email, 'alice@example.com');
    assert(await a.page.locator('#drive-warning').isHidden());
    const stored = database.sqlite.prepare('SELECT * FROM learnium_accounts WHERE email = ?').get('alice@example.com');
    assert(stored.drive_credential && !stored.drive_credential.includes('refresh:'));
    assert.equal(database.sqlite.prepare('SELECT name FROM learnium_profiles WHERE account_id = ?').get(stored.id).name, 'Alice learning');
    assert.equal([...files.values()].filter(f => f.appProperties.learniumApp === 'learnium-2-profiles').length, 0);

    step('create and switch profile');
    await a.page.click('#profile-button');
    await a.page.click('[data-create-profile]');
    await a.page.fill('#modal-root [name=profileName]', 'Second profile');
    await a.page.click('#modal-root form button[type=submit]');
    await a.page.waitForFunction(() => document.querySelector('.profile-button-name')?.textContent === 'Second profile', null, { timeout: 30000 });
    await ready(a);
    await addChallenge(a, 'second-profile-challenge', 'Second profile challenge');
    await sync(a);

    step('second device connects automatically');
    const b = await device('Phone', true);
    await shot(b, 'accounts-welcome-mobile.png');
    assert.equal(await b.page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await b.page.click('[data-welcome-google]');
    await b.page.waitForFunction(() => document.querySelector('.profile-button-name')?.textContent === 'Second profile', null, { timeout: 30000 });
    await ready(b);
    await sync(b);
    assert.equal((await session(b)).state.drive.email, 'storage@example.com');
    assert.equal((await db(b)).challenges[0].title, 'Second profile challenge');
    await shot(b, 'accounts-mobile-home.png');

    step('switch back to first profile');
    await b.page.click('#profile-button');
    await b.page.click('[data-switch-profile="default"]');
    await b.page.waitForFunction(() => document.querySelector('.profile-button-name')?.textContent === 'Alice learning', null, { timeout: 30000 });
    await ready(b);
    await sync(b);
    assert.equal((await db(b)).challenges.length, 2);
    await reload(a);
    assert.equal(await a.page.locator('.profile-button-name').innerText(), 'Alice learning');

    step('storage warning, export, delete, restore');
    quotaUsage = 92;
    await a.page.evaluate(async () => {
      const status = await window.loadTestModule('/Learnium-2/src/core/account-status.js');
      await status.readDriveQuota({ force: true });
      await status.refreshDriveBanners();
    });
    await a.page.waitForSelector('#drive-storage-warning:not([hidden])');
    await shot(a, 'accounts-storage-warning.png');
    await a.page.click('#drive-storage-warning button');
    await a.page.waitForSelector('.storage-challenge-list');
    await a.page.locator('.storage-challenge').filter({ hasText: 'Large guest challenge' }).locator('input').check();
    const downloadPromise = a.page.waitForEvent('download');
    await a.page.click('[data-export]');
    const download = await downloadPromise;
    const exported = require('path').join(OUT, 'accounts-export.json');
    await download.saveAs(exported);
    const exportedData = JSON.parse(require('fs').readFileSync(exported, 'utf8'));
    assert.equal(exportedData.data.challenges.length, 1);
    await shot(a, 'accounts-storage-manager.png');
    await a.page.click('[data-delete]');
    await a.page.click('[data-confirm-delete]');
    await a.page.waitForFunction(() => {
      const list = document.querySelector('.storage-challenge-list');
      return list && !list.textContent.includes('Large guest challenge');
    }, null, { timeout: 30000 });
    assert(!(await db(a)).challenges.some(c => c.id === 'guest-large-challenge'));
    assert(![...files.values()].some(f => f.content.includes('LARGE-CONTENT-LARGE-CONTENT-')), 'Deleted content remains in Drive');
    await close(a);
    await sync(b);
    assert(!(await db(b)).challenges.some(c => c.id === 'guest-large-challenge'));

    step('new device reads compacted data');
    const c = await device('Third device');
    await c.page.click('[data-welcome-google]');
    await ready(c);
    await sync(c);
    assert.deepEqual((await db(c)).challenges.map(ch => ch.title), ['Guest challenge']);

    step('restore exported challenge');
    await a.page.click('#settings-button');
    await a.page.click('[data-backup-settings]');
    await a.page.click('[data-manage-storage]');
    await a.page.setInputFiles('[data-restore-export]', exported);
    await a.page.waitForFunction(() => document.querySelector('.storage-challenge-list')?.textContent.includes('Large guest challenge'), null, { timeout: 30000 });
    await close(a);
    await sync(a);
    await sync(b);
    assert((await db(b)).challenges.some(ch => ch.id === 'guest-large-challenge'));

    step('delete while Drive is full');
    quotaUsage = 100;
    failUpload = 'before';
    await addChallenge(a, 'pending-full-challenge', 'Pending full challenge');
    await a.page.evaluate(async () => (await window.loadTestModule('/Learnium-2/src/core/sync/ui.js')).runSync({ queue: false }));
    // Freeing space removes old files; allow uploads again once the first deletion occurs.
    const originalDelete = files.delete.bind(files);
    files.delete = (id) => { failUpload = null; return originalDelete(id); };
    await a.page.evaluate(async () => {
      const { withAccountSyncLock } = await window.loadTestModule('/Learnium-2/src/core/sync/profiles.js');
      const { syncEngine } = await window.loadTestModule('/Learnium-2/src/core/sync/engine.js');
      await withAccountSyncLock(() => syncEngine.purgeChallenges(['guest-large-challenge']));
    });
    files.delete = originalDelete;
    failUpload = null;
    quotaUsage = 10;
    await sync(a);
    await sync(b);
    assert(!(await db(b)).challenges.some(ch => ch.id === 'guest-large-challenge'));
    assert((await db(b)).challenges.some(ch => ch.id === 'pending-full-challenge'));

    step('disconnect and reconnect Drive');
    await a.page.click('#sync-button');
    await a.page.click('[data-sync-disconnect]');
    await a.page.click('[data-confirm-disconnect]');
    await a.page.waitForSelector('[data-sync-connect]');
    assert.equal(await a.page.locator('[data-sync-connect-other]').count(), 0);
    assert.equal((await session(a)).mode, 'account');
    await close(a);
    await reload(b);
    await b.page.waitForSelector('#drive-warning:not([hidden])');
    await shot(b, 'accounts-warning-mobile.png');
    assert.equal(await b.page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);

    // A different Drive cannot replace the linked one.
    const { authInternals } = await import(pathToFileURL(require('path').resolve(__dirname, '../workers/google-drive-auth/worker.js')));
    const credential = (who) => authInternals.seal('connection', {
      refreshToken: `refresh:${who}:https://www.googleapis.com/auth/drive.appdata`,
      account: { id: people[who].drive, email: people[who].email, name: people[who].name },
      origin: new URL(BASE).origin, id: crypto.randomUUID(),
    }, env);
    sa = await session(a);
    const mismatch = await accountCall(sa.token, '/drive/link', { credential: await credential('bob') });
    assert.equal(mismatch.status, 409);

    await a.page.click('#drive-warning button');
    await a.page.click('[data-sync-connect]');
    await a.page.waitForSelector('#sync-button:not([hidden])', { timeout: 30000 });
    await ready(a);
    await sync(a);
    assert.equal((await session(a)).state.drive.connected, true);

    step('sign out hides account data');
    const otherTab = await a.context.newPage();
    await otherTab.goto(BASE);
    await otherTab.waitForSelector('#app-shell:not([hidden]) #new-challenge');
    const oldToken = (await session(a)).token;
    await signOut(a);
    assert(await a.page.locator('#app-shell').isHidden());
    assert.equal((await accountCall(oldToken, '')).status, 401);
    await otherTab.waitForSelector('#learnium-welcome [data-welcome-google]');
    await otherTab.close();

    step('guest after sign-out is separate');
    await a.page.click('[data-welcome-guest]');
    await ready(a);
    assert.equal((await db(a)).challenges.length, 0);
    await addChallenge(a, 'later-guest-challenge', 'Later guest challenge');

    step('transfer guest data into existing account');
    await a.page.click('#profile-button');
    await a.page.click('[data-profile-account]');
    await a.page.click('[data-account-signin]');
    await a.page.waitForFunction(() => JSON.parse(localStorage.getItem('learnium2-session') || '{}').mode === 'account', null, { timeout: 30000 });
    await a.page.waitForTimeout(500);
    await ready(a);
    await sync(a);
    const titles = (await db(a)).challenges.map(ch => ch.title);
    assert(titles.includes('Guest challenge'), JSON.stringify(titles));
    assert(titles.includes('Later guest challenge'), JSON.stringify(titles));
    assert.equal(titles.filter(t => t === 'Later guest challenge').length, 1);

    step('another account cannot link the same Drive');
    await signOut(a);
    a.choice.identity = 'bob';
    await a.page.click('[data-welcome-google]');
    await a.page.waitForSelector('[data-setup-profile]', { timeout: 30000 });
    assert.equal((await db(a)).challenges.length, 0);
    await a.page.click('[data-later]');
    const bob = await session(a);
    const inUse = await accountCall(bob.token, '/drive/link', { credential: await credential('storage') });
    assert.equal(inUse.status, 409);

    step('migrate an existing user');
    const legacy = await device('Legacy');
    await legacy.page.click('[data-welcome-guest]');
    await ready(legacy);
    await addChallenge(legacy, 'legacy-challenge', 'Legacy challenge');
    const legacyCredential = await credential('legacy');
    await legacy.page.evaluate(async (credential) => {
      const profiles = await window.loadTestModule('/Learnium-2/src/core/profiles.js');
      const storage = await window.loadTestModule('/Learnium-2/src/core/sync/storage.js');
      profiles.setWorkspaceOwner({ id: 'drive-legacy', name: 'Legacy', email: 'legacy@example.com' });
      profiles.updateWorkspace(profiles.getWorkspaceId(), ws => { ws.guest = false; });
      await storage.accountTransaction('meta', 'readwrite', tx => {
        tx.objectStore('meta').put({ key: 'connection', value: {
          credential, serviceUrl: 'https://learnium-2-auth.emesteea29nov.workers.dev',
          account: { id: 'drive-legacy', name: 'Legacy', email: 'legacy@example.com' },
          connectedAt: new Date().toISOString(),
        } });
      });
      localStorage.removeItem('learnium2-session');
    }, legacyCredential);
    await legacy.page.reload();
    await legacy.page.waitForFunction(() => JSON.parse(localStorage.getItem('learnium2-session') || '{}').mode === 'account', null, { timeout: 30000 });
    await legacy.page.waitForTimeout(500);
    await ready(legacy);
    assert.equal((await session(legacy)).user.email, 'legacy@example.com');
    assert((await db(legacy)).challenges.some(ch => ch.title === 'Legacy challenge'));
    assert.equal((await session(legacy)).state.drive.email, 'legacy@example.com');

    step('transfer preserves the database shared with Chess Notebook');
    const shared = await device('Shared');
    await shared.page.click('[data-welcome-guest]');
    await ready(shared);
    await addChallenge(shared, 'shared-challenge', 'Shared original challenge');
    assert.equal((await session(shared)).workspace, 'main');
    shared.choice.identity = 'bob';
    await shared.page.click('#profile-button');
    await shared.page.click('[data-profile-account]');
    await shared.page.click('[data-account-signin]');
    await shared.page.waitForFunction(() => JSON.parse(localStorage.getItem('learnium2-session') || '{}').mode === 'account', null, { timeout: 30000 });
    await shared.page.waitForTimeout(500);
    await ready(shared);
    assert((await db(shared)).challenges.some(ch => ch.title === 'Shared original challenge'));
    const original = await shared.page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open('chess-notebook-local');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        const read = database.transaction('challenges').objectStore('challenges').getAll();
        read.onsuccess = () => { database.close(); resolve(read.result.map(ch => ch.title)); };
        read.onerror = () => { database.close(); reject(read.error); };
      };
    }));
    assert.deepEqual(original, ['Shared original challenge']);
    await signOut(shared);
    await shared.page.click('[data-welcome-guest]');
    await ready(shared);
    assert.equal((await db(shared)).challenges.length, 0);

    assert.equal(files.get('old-file').content, '{"old":true}');
    assert.deepEqual(errors, []);
    console.log('ALL TESTS PASSED');
  } catch (error) {
    console.error(error);
    for (const context of browser.contexts()) {
      for (const page of context.pages()) {
        await page.screenshot({ path: require('path').join(OUT, `accounts-failure-${Date.now()}.png`) }).catch(() => {});
        console.error('PAGE', page.url(), (await page.locator('body').innerText().catch(() => '')).slice(0, 2000));
      }
    }
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
