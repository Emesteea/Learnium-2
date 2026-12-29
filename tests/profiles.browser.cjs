// Run with a local Vite server: node tests/profiles.browser.cjs
// Requires Playwright. Set PLAYWRIGHT_MODULE, CHROMIUM_PATH, and LEARNIUM_TEST_URL as needed.
// Set LEARNIUM_TEST_AUTH_URL if the server uses a custom VITE_GOOGLE_AUTH_URL.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const accountTest = require('./helpers/browser-account.cjs');

const accounts = {
  'account-1': { permissionId: 'account-1', emailAddress: 'learner@example.com', displayName: 'Learner', photoLink: 'https://example.com/photo.png' },
  'account-2': { permissionId: 'account-2', emailAddress: 'second@example.com', displayName: 'Second learner' },
};
const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const AUTH = process.env.LEARNIUM_TEST_AUTH_URL || 'https://learnium-2-auth.emesteea29nov.workers.dev';
const files = new Map();
let changes = [];
let selectedAccount = 'account-1';
let seq = 0;
let refreshCount = 0;
let failUpload = null;
let requests = [];
let duringUpload = null;
const codes = new Map();

function recordChange(file, removed = false) {
  changes.push({ fileId: file.id, owner: file.owner, removed, ...(removed ? {} : { file: meta(file) }) });
}
function meta(file) {
  const { content, owner, ...rest } = file;
  return rest;
}
let activeUploadAccount = 'account-1';
function addFile(metadata, content) {
  const file = { ...metadata, owner: activeUploadAccount, content, createdTime: new Date().toISOString(), modifiedTime: new Date().toISOString() };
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
        const account = String(p.get('refresh_token')).replace('refresh-', '');
        return Response.json({ access_token: 'access-' + account, expires_in: 3600, token_type: 'Bearer' });
      }
      const code = codes.get(p.get('code'));
      if (!code) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      codes.delete(p.get('code'));
      if (code.startsWith('identity:')) {
        return Response.json({ access_token: 'access-' + code.slice(9), expires_in: 3600, token_type: 'Bearer', scope: 'openid email profile' });
      }
      return Response.json({ access_token: 'access-' + code, refresh_token: 'refresh-' + code, expires_in: 3600, token_type: 'Bearer', scope: 'https://www.googleapis.com/auth/drive.appdata' });
    }
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
      const headers = new Headers(options.headers);
      const id = (headers.get('authorization') || '').replace('Bearer access-', '');
      const account = accounts[id];
      return Response.json({ sub: `sub-${id}`, email: account.emailAddress, email_verified: true, name: account.displayName, picture: account.photoLink || '' });
    }
    if (url.startsWith('https://www.googleapis.com/drive/v3/about')) {
      const headers = new Headers(options.headers);
      const account = (headers.get('authorization') || '').replace('Bearer access-', '');
      return Response.json({ user: accounts[account] || accounts['account-1'] });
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
          codes.set(code, url.searchParams.get('scope').includes('openid') ? `identity:${selectedAccount}` : selectedAccount);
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
        const requestAccount = (req.headers().authorization || '').replace('Bearer access-', '') || 'account-1';
        activeUploadAccount = requestAccount;
        requests.push({ device: name, method: req.method(), path: url.pathname });

        if (url.pathname === '/drive/v3/changes/startPageToken') return send(200, { startPageToken: String(changes.length) });
        if (url.pathname === '/drive/v3/changes') {
          const start = Number(url.searchParams.get('pageToken'));
          return send(200, { changes: changes.slice(start).filter(c => !c.owner || c.owner === requestAccount), newStartPageToken: String(changes.length) });
        }
        if (url.pathname === '/drive/v3/about') return send(200, { user: accounts[requestAccount] });
        if (url.pathname === '/drive/v3/files/generateIds') return send(200, { ids: [`file-${++seq}`] });
        if (url.pathname === '/drive/v3/files' && req.method() === 'GET') {
          const requestedApp = (url.searchParams.get('q') || '').match(/value='([^']+)'/)?.[1] || 'learnium-2';
          return send(200, { files: [...files.values()].filter(f => f.appProperties.learniumApp === requestedApp && f.owner === requestAccount).map(meta) });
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
    try {
      return await syncOnce(d);
    } catch (error) {
      // Receiving deletion of the active profile reloads that device into another profile.
      if (!/Execution context was destroyed|navigation/i.test(error.message)) throw error;
      await d.page.waitForTimeout(1000);
      await d.page.waitForSelector('#profile-button');
      return syncOnce(d);
    }
  };
  const syncOnce = async (d) => {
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
    await d.page.waitForSelector('[data-sync-connect-form]');
    assert.equal(await d.page.locator('[data-sync-connect-form] input, [data-sync-connect-form] details').count(), 0);
    const dialogText = await d.page.locator('#modal-root').innerText();
    assert(!dialogText.includes('Connection service'));
    assert(!dialogText.includes('Authentication service address'));
    await d.page.click('[data-sync-connect-form] button[type=submit]');
    await d.page.waitForURL(BASE);
    await d.page.waitForSelector('#sync-button:not([hidden])');
    await d.page.waitForFunction(() => document.querySelector('#sync-button')?.dataset.status === 'synced');
  }
  const fs = require('fs');
  const step = s => console.log('STEP', s);
  const artifacts = process.env.LEARNIUM_TEST_ARTIFACTS || require('os').tmpdir();
  fs.mkdirSync(artifacts, { recursive: true });

  async function ready(page) {
    await page.waitForSelector('#profile-button');
    await page.waitForSelector('#app .home-page');
  }
  async function profiles(d) {
    return d.page.evaluate(async () => {
      const p = await window.loadTestModule('/Learnium-2/src/core/profiles.js');
      return { current: p.getCurrentProfile(), profiles: p.listProfiles(), workspace: p.getWorkspaceId() };
    });
  }
  async function titles(d) {
    return (await db(d)).challenges.map(c => c.title).sort();
  }
  async function createProfile(d, name) {
    await d.page.click('#profile-button');
    await d.page.click('[data-create-profile]');
    await d.page.fill('[name=profileName]', name);
    await Promise.all([
      d.page.waitForNavigation(),
      d.page.click('#modal-root form button[type=submit], #modal-root form button:not([type])'),
    ]);
    await ready(d.page);
    assert.equal((await profiles(d)).current.name, name);
  }
  async function switchTo(d, name) {
    const p = (await profiles(d)).profiles.find(p => p.name === name);
    assert(p, `Missing profile ${name}`);
    if ((await profiles(d)).current.id === p.id) return;
    await d.page.click('#profile-button');
    await Promise.all([
      d.page.waitForNavigation(),
      d.page.click(`[data-switch-profile="${p.id}"]`),
    ]);
    await ready(d.page);
  }
  async function addChallenge(d, title) {
    await d.page.click('#new-challenge');
    await d.page.selectOption('select[name=moduleId]', 'general-learning');
    await d.page.fill('#modal-root input[name=title]', title);
    await d.page.click('#modal-root form button[type=submit]');
    await d.page.waitForSelector('.challenge-card');
  }
  async function openBackup(d) {
    await d.page.click('#settings-button');
    await d.page.click('[data-backup-settings]');
    await d.page.waitForSelector('[data-download-backup]');
  }
  async function readDownload(download) {
    return JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
  }
  async function exportProfiles(d, names = null) {
    await openBackup(d);
    if (!names) {
      const pending = d.page.waitForEvent('download');
      await d.page.click('[data-download-backup]');
      const result = await readDownload(await pending);
      await d.page.click('#modal-root [data-close]');
      return result;
    }
    await d.page.click('[data-download-backup]');
    await d.page.click('[data-select-none]');
    assert.equal(await d.page.locator('#modal-root form button[type=submit], #modal-root form button:not([type])').isDisabled(), true);
    const list = (await profiles(d)).profiles;
    for (const name of names) {
      const p = list.find(p => p.name === name);
      await d.page.check(`input[name=profile][value="${p.id}"]`);
    }
    const pending = d.page.waitForEvent('download');
    await d.page.click('#modal-root form button:not([type=button])');
    return readDownload(await pending);
  }
  async function chooseRestore(d, backup) {
    await openBackup(d);
    await d.page.setInputFiles('[data-restore]', {
      name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
    });
  }
  async function submitRestore(d) {
    const form = d.page.locator('#modal-root form');
    await form.locator('button:not([type=button])').last().click();
    await d.page.waitForTimeout(100);
    if (await form.count() && (await form.locator('button:not([type=button])').last().innerText()) === 'Replace and restore') {
      await form.locator('button:not([type=button])').last().click();
    }
    await d.page.waitForFunction(() => !document.querySelector('#modal-root .dialog') ||
      document.querySelector('#modal-root [data-error]')?.textContent);
    if (await d.page.locator('#modal-root .dialog').count()) {
      throw new Error(await d.page.locator('#modal-root').innerText());
    }
  }
  async function signIn(d, account = 'account-1') {
    selectedAccount = account;
    await d.page.click('#profile-button');
    await d.page.click('[data-profile-account]');
    await d.page.click('[data-account-signin]');
    await accountTest.finishSignIn(d.page);
    await d.page.waitForFunction(async (expected) => {
      try {
        const a = await window.loadTestModule('/Learnium-2/src/core/sync/auth.js');
        const c = await a.getConnection();
        return c?.account.id === expected && document.querySelector('#profile-button') &&
          document.querySelector('#sync-button')?.dataset.status === 'synced';
      } catch { return false; }
    }, account, { timeout: 30000 });
    await ready(d.page);
  }
  async function signOut(d) {
    await d.page.click('#profile-button');
    await d.page.click('[data-profile-account]');
    await d.page.click('[data-account-signout]');
    await accountTest.signOut(d.page);
    await accountTest.enterGuest(d.page);
  }
  async function removeProfile(d, name) {
    const p = (await profiles(d)).profiles.find(p => p.name === name);
    await d.page.click('#profile-button');
    await d.page.click('[data-manage-profiles]');
    await d.page.click(`[data-delete-profile="${p.id}"]`);
    await d.page.click('[data-confirm-delete]');
    await d.page.waitForFunction(async (id) => {
      const p = await window.loadTestModule('/Learnium-2/src/core/profiles.js');
      return !p.listProfiles().some(x => x.id === id);
    }, p.id);
    await d.page.waitForTimeout(400);
    if (await d.page.locator('#modal-root [data-close]').count()) await d.page.click('#modal-root [data-close]');
  }

  try {
    const a = await device('Desktop');

    step('existing data remains in the default profile');
    await addChallenge(a, 'Original challenge');
    let info = await profiles(a);
    assert.equal(info.profiles.length, 1);
    assert.equal(info.current.name, 'My profile');
    const single = await exportProfiles(a);
    assert.equal(single.format, 'chess-notebook-backup');
    assert.equal(single.data.challenges[0].title, 'Original challenge');

    step('create profiles and validate names');
    await a.page.click('#profile-button');
    await a.page.click('[data-create-profile]');
    await a.page.fill('[name=profileName]', '   ');
    await a.page.locator('#modal-root form').evaluate(f => f.requestSubmit());
    await a.page.waitForFunction(() => document.querySelector('#modal-root [data-error]')?.textContent.includes('Enter a profile name'));
    await a.page.fill('[name=profileName]', 'my PROFILE');
    await a.page.locator('#modal-root form').evaluate(f => f.requestSubmit());
    await a.page.waitForFunction(() => document.querySelector('#modal-root [data-error]')?.textContent.includes('already exists'));
    await a.page.click('[data-cancel]');

    await createProfile(a, 'Study');
    assert.deepEqual(await titles(a), []);
    await addChallenge(a, 'Study challenge');
    await createProfile(a, 'Family');
    assert.deepEqual(await titles(a), []);
    await addChallenge(a, 'Family challenge');
    await a.page.click('#profile-button');
    assert.equal(await a.page.locator('[data-create-profile]').isDisabled(), true);
    await a.page.screenshot({ path: `${artifacts}/profiles-desktop.png` });
    await a.page.keyboard.press('Escape');

    await switchTo(a, 'My profile');
    assert.deepEqual(await titles(a), ['Original challenge']);
    await switchTo(a, 'Study');
    assert.deepEqual(await titles(a), ['Study challenge']);
    await a.page.reload();
    await ready(a.page);
    assert.equal((await profiles(a)).current.name, 'Study');

    step('rename profile');
    info = await profiles(a);
    const family = info.profiles.find(p => p.name === 'Family');
    await a.page.click('#profile-button');
    await a.page.click('[data-manage-profiles]');
    await a.page.click(`[data-rename-profile="${family.id}"]`);
    await a.page.fill('[name=profileName]', 'Home');
    await a.page.locator('#modal-root form').evaluate(f => f.requestSubmit());
    await a.page.waitForSelector('.profile-manage-row');
    await a.page.click('#modal-root [data-close]');

    step('selective export');
    const selected = await exportProfiles(a, ['Study']);
    assert.equal(selected.profile.name, 'Study');
    assert.deepEqual(selected.data.challenges.map(c => c.title), ['Study challenge']);
    const all = await exportProfiles(a, ['My profile', 'Study', 'Home']);
    assert.equal(all.format, 'learnium-2-profiles-backup');
    assert.deepEqual(all.profiles.map(p => p.name), ['My profile', 'Study', 'Home']);

    step('restore the same backup into different profiles');
    info = await profiles(a);
    for (const name of ['My profile', 'Home']) {
      const target = info.profiles.find(p => p.name === name);
      await chooseRestore(a, selected);
      await a.page.waitForSelector('[data-target]');
      await a.page.selectOption('[data-target]', target.id);
      await submitRestore(a);
    }
    assert.deepEqual(await titles(a), ['Study challenge']);
    await switchTo(a, 'My profile');
    assert.deepEqual(await titles(a), ['Study challenge']);
    await addChallenge(a, 'Independent edit');
    await switchTo(a, 'Home');
    assert.deepEqual(await titles(a), ['Study challenge']);

    step('restore into another account as new profiles');
    const b = await device('Other account', true);
    await addChallenge(b, 'Other account original');
    await chooseRestore(b, all);
    await b.page.waitForSelector('[name=restoreMode]');
    await b.page.check('[name=restoreMode][value=all]');
    // Three incoming profiles cannot all become new profiles when one already exists.
    const rows = b.page.locator('[data-restore-index]');
    assert.equal(await rows.count(), 3);
    await b.page.check('[name=restoreMode][value=one]');
    await b.page.selectOption('[data-source]', '2');
    await b.page.selectOption('[data-target]', 'new');
    await b.page.fill('[data-name]', '');
    await b.page.locator('#modal-root form').evaluate(f => f.requestSubmit());
    assert(await b.page.locator('#modal-root .dialog').count());
    await b.page.fill('[data-name]', 'Imported home');
    await b.page.screenshot({ path: `${artifacts}/restore-mobile.png` });
    await submitRestore(b);
    assert.deepEqual(await titles(b), ['Other account original']);
    await switchTo(b, 'Imported home');
    assert.deepEqual(await titles(b), ['Family challenge']);

    step('restore all profiles');
    await chooseRestore(a, all);
    await a.page.check('[name=restoreMode][value=all]');
    await submitRestore(a);
    for (const [name, expected] of [['My profile', 'Original challenge'], ['Study', 'Study challenge'], ['Home', 'Family challenge']]) {
      await switchTo(a, name);
      assert.deepEqual(await titles(a), [expected]);
    }

    step('legacy backup');
    const legacy = structuredClone(single);
    delete legacy.profile;
    await chooseRestore(a, legacy);
    await a.page.waitForSelector('[data-target]');
    await submitRestore(a);
    assert.deepEqual(await titles(a), ['Original challenge']);
    await chooseRestore(a, all);
    await a.page.check('[name=restoreMode][value=all]');
    await submitRestore(a);

    step('invalid backup leaves data unchanged');
    await chooseRestore(a, { format: 'invalid' });
    await a.page.waitForFunction(() => document.querySelector('#toast-region')?.textContent.includes('not a supported'));
    await a.page.click('#modal-root [data-close]');
    assert.deepEqual(await titles(a), ['Family challenge']);

    step('Google sign-in and cross-device profile synchronisation');
    await signIn(a);
    await a.page.click('#profile-button');
    assert.match(await a.page.locator('#profile-menu').innerText(), /learner@example.com/);
    await a.page.keyboard.press('Escape');

    const phone = await device('Phone', true);
    await signIn(phone);
    await sync(phone);
    assert.deepEqual((await profiles(phone)).profiles.map(p => p.name).sort(), ['Home', 'My profile', 'Study']);
    for (const [name, expected] of [['My profile', 'Original challenge'], ['Study', 'Study challenge'], ['Home', 'Family challenge']]) {
      await switchTo(phone, name);
      assert.deepEqual(await titles(phone), [expected]);
    }
    await addChallenge(phone, 'Phone family edit');
    await sync(phone);
    await switchTo(a, 'My profile');
    await sync(a);
    await switchTo(a, 'Home');
    assert.deepEqual(await titles(a), ['Family challenge', 'Phone family edit']);

    step('mobile layout');
    await phone.page.click('#profile-button');
    await phone.page.screenshot({ path: `${artifacts}/profiles-mobile.png` });
    assert.equal(await phone.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    const menuBox = await phone.page.locator('#profile-menu').boundingBox();
    assert(menuBox.x >= 0 && menuBox.x + menuBox.width <= 390);
    await phone.page.keyboard.press('Escape');
    await phone.page.setViewportSize({ width: 320, height: 700 });
    assert.equal(await phone.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    await phone.page.setViewportSize({ width: 390, height: 844 });

    step('feedback');
    const feedback = [];
    const feedbackRoute = async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const headers = {
        'access-control-allow-origin': new URL(BASE).origin,
        'access-control-allow-headers': 'Authorization, Content-Type',
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'content-type': 'application/json',
      };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      let data;
      if (url.pathname === '/community/me') data = { user: { id: 'learner', role: 'user', profiles: [] } };
      else if (url.pathname === '/community/feedback' && req.method() === 'POST') {
        const body = req.postDataJSON();
        feedback.push(body);
        data = { ok: true, id: 'feedback-1' };
      } else if (url.pathname === '/community/feedback') {
        data = { items: feedback.map((f, i) => ({
          id: `feedback-${i + 1}`, topic: f.topic, body: f.body, status: 'new',
          createdAt: new Date().toISOString(), author: { name: f.identity.name, anonymous: false }, replies: [],
        })), hasMore: false };
      } else return route.fallback();
      return route.fulfill({ status: 200, headers, body: JSON.stringify(data) });
    };
    await a.page.route(`${AUTH}/community/**`, feedbackRoute);
    await a.page.click('#profile-button');
    await a.page.click('[data-profile-feedback]');
    await a.page.waitForSelector('[data-feedback-form]');
    assert.equal(await a.page.locator('[data-feedback-form] [name=email]').count(), 0);
    assert.equal(await a.page.inputValue('[data-feedback-form] [name=identityName]'), 'Home');
    await a.page.fill('[name=message]', 'Please add more lessons.');
    await a.page.click('[data-feedback-form] button[type=submit]');
    await a.page.locator('.feedback-item').getByText('Please add more lessons.').waitFor();
    assert.equal(feedback.length, 1);
    assert.equal(feedback[0].identity.name, 'Home');
    await a.page.click('#modal-root [data-close]');
    await a.page.unroute(`${AUTH}/community/**`, feedbackRoute);

    step('delete profile across devices');
    await removeProfile(a, 'Home');
    await sync(a);
    // The phone is viewing the deleted profile, so it switches to a remaining profile.
    await sync(phone).catch(error => {
      if (!/Execution context was destroyed|navigation/i.test(error.message)) throw error;
    });
    await phone.page.waitForFunction(() => {
      const registry = JSON.parse(localStorage.getItem('learnium2-profiles') || '{}');
      const ws = registry.workspaces?.[registry.activeWorkspace];
      return ws?.profiles.filter(p => !p.deleted).length === 2 &&
        document.querySelector('#profile-button')?.getAttribute('aria-label')?.includes('My profile');
    });
    await ready(phone.page);
    await sync(phone);

    step('sign out and use a different Google account');
    await signOut(a);
    await a.page.click('#settings-button');
    await a.page.click('[data-feedback-settings]');
    await a.page.waitForSelector('[data-account-signin]');
    await a.page.click('#modal-root [data-close]');
    await signIn(a, 'account-2');
    assert.deepEqual(await titles(a), []);
    assert.equal((await profiles(a)).profiles.length, 1);
    await addChallenge(a, 'Second account challenge');
    await sync(a);
    await signOut(a);
    await signIn(a, 'account-1');
    assert.deepEqual((await profiles(a)).profiles.map(p => p.name).sort(), ['My profile', 'Study']);
    await switchTo(a, 'My profile');
    assert.deepEqual(await titles(a), ['Original challenge']);

    step('delete the original profile while retaining the Google connection');
    await removeProfile(a, 'My profile');
    await ready(a.page);
    assert.equal((await profiles(a)).current.name, 'Study');
    await sync(a);
    assert.deepEqual(await titles(a), ['Study challenge']);
    await a.page.click('#profile-button');
    await a.page.click('[data-manage-profiles]');
    assert.equal(await a.page.locator('[data-delete-profile]').isDisabled(), true);
    await a.page.click('#modal-root [data-close]');
    await sync(phone);
    assert.deepEqual((await profiles(phone)).profiles.map(p => p.name), ['Study']);

    step('future profile capacity');
    const capacity = await a.page.evaluate(async () => {
      const p = await window.loadTestModule('/Learnium-2/src/core/profiles.js');
      p.setProfileLimit(null);
      for (const name of ['Four', 'Five', 'Six']) await p.createProfile(name);
      const count = p.listProfiles().length;
      p.setProfileLimit(3);
      return { count, canCreate: p.canCreateProfile() };
    });
    assert.deepEqual(capacity, { count: 4, canCreate: false });

    step('background synchronisation and profile switching feedback');
    await switchTo(a, 'Four');
    await sync(a);
    await switchTo(a, 'Study');
    await sync(a);
    let releaseDrive;
    const driveGate = new Promise(resolve => { releaseDrive = resolve; });
    const holdDrive = async route => {
      await driveGate;
      await route.fallback().catch(() => {});
    };
    await a.context.route('https://www.googleapis.com/drive/**', holdDrive);
    try {
      await a.page.reload();
      await ready(a.page);
      assert.equal(await a.page.locator('.sync-startup').count(), 0);
      assert.equal(await a.page.locator('#app-shell').evaluate(node => node.inert), false);
      await a.page.waitForFunction(() => document.querySelector('#sync-button')?.dataset.status === 'syncing');
      await a.page.click('#new-challenge');
      await a.page.waitForSelector('#modal-root form');
      await a.page.click('#modal-root [data-cancel]');

      await a.context.addInitScript(() => {
        window.observedSwitchMessages = [];
        new MutationObserver(() => {
          for (const node of document.querySelectorAll('#profile-switch-overlay h2, .welcome-loading p')) {
            window.observedSwitchMessages.push(node.textContent);
          }
        }).observe(document, { childList: true, subtree: true });
      });
      await switchTo(a, 'Four');
      assert.equal(await a.page.locator('.sync-startup').count(), 0);
      const messages = await a.page.evaluate(() => window.observedSwitchMessages);
      assert(messages.some(message => message.includes('Switching to Four')), JSON.stringify(messages));
    } finally {
      releaseDrive();
      await a.context.unroute('https://www.googleapis.com/drive/**', holdDrive);
    }
    await switchTo(a, 'Study');
    await sync(a);
    await a.page.waitForFunction(() => document.querySelector('#sync-button')?.dataset.status === 'synced');

    step('synchronisation failure allows continuing with local data');
    await a.setOffline(true);
    await a.page.evaluate(async () => {
      const ui = await window.loadTestModule('/Learnium-2/src/core/sync/ui.js');
      await ui.runSync({ queue: false });
    });
    await a.page.waitForSelector('.sync-failure-notice');
    await a.page.click('.sync-failure-notice [data-local]');
    assert.equal(await a.page.locator('.sync-failure-notice').count(), 0);
    assert.deepEqual(await titles(a), ['Study challenge']);
    await a.setOffline(false);
    await sync(a);

    assert.deepEqual(errors, []);
    console.log('ALL PROFILE TESTS PASSED');
  } catch (error) {
    console.error(error);
    for (const context of browser.contexts()) {
      for (const page of context.pages()) {
        await page.screenshot({ path: `${artifacts}/profiles-failure-${Date.now()}.png` }).catch(() => {});
        console.error('PAGE', page.url(), (await page.locator('body').innerText().catch(() => '')).slice(0, 2000));
      }
    }
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
