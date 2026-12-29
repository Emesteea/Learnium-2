// Run with a local Vite server: node tests/administration.browser.cjs
// Requires Playwright. Set PLAYWRIGHT_MODULE, CHROMIUM_PATH, and LEARNIUM_TEST_URL as needed.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');
const accountTest = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const AUTH = process.env.LEARNIUM_TEST_AUTH_URL || 'https://learnium-2-auth.emesteea29nov.workers.dev';
const OUTPUT = process.env.LEARNIUM_TEST_OUTPUT || path.join(os.tmpdir(), 'learnium-administration');
const load = (file) => import(pathToFileURL(path.resolve(__dirname, file)).href);

(async () => {
  const worker = (await load('../workers/community/combined.js')).default;
  const { createDatabase, createGoogle } = await load('./helpers/community-service.mjs');
  const google = createGoogle();
  const { samplePackage } = await load('./helpers/community-service.mjs');
  const oldWorker = (await load('../workers/google-drive-auth/worker.js')).default;
  google.addUser('owner', 'emesteea29nov@gmail.com');
  const env = { GOOGLE_CLIENT_SECRET: 'test-secret', ALLOWED_ORIGINS: new URL(BASE).origin, COMMUNITY_DB: createDatabase(),  };
  const codes = new Map();
  const realFetch = global.fetch;
  global.fetch = async (input, options = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === 'https://oauth2.googleapis.com/token') {
      const p = new URLSearchParams(options.body);
      if (p.get('grant_type') === 'refresh_token') {
        return Response.json({ access_token: `token-${p.get('refresh_token')}`, expires_in: 3600, token_type: 'Bearer' });
      }
      const grant = codes.get(p.get('code'));
      if (!grant) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      codes.delete(p.get('code'));
      return Response.json({ access_token: `token-${grant.user}`, refresh_token: grant.user, expires_in: 3600, token_type: 'Bearer', scope: grant.scope });
    }
    const response = await google.handle(input, options);
    if (response) return response;
    throw new Error(`Unexpected server request: ${url}`);
  };

  fs.mkdirSync(OUTPUT, { recursive: true });
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : {});
  const errors = [];
  let configured = true;
  let outdated = false;
  const analyticsRequests = [];

  async function device(name, mobile = false) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    await require('./helpers/browser-account.cjs').startOnChallenges(context);
    const cookies = new Map();
    const state = { denyPublishing: false };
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
        if (url.hostname === 'accounts.google.com') {
          const code = crypto.randomUUID();
          let scope = url.searchParams.get('scope');
          if (state.denyPublishing) scope = 'https://www.googleapis.com/auth/drive.appdata';
          codes.set(code, { user: name, scope });
          const callback = new URL(url.searchParams.get('redirect_uri'));
          callback.searchParams.set('code', code);
          callback.searchParams.set('state', url.searchParams.get('state'));
          return route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(callback.href)})</script>` });
        }
        if (url.origin === AUTH) {
          const headers = { ...req.headers() };
          if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
          const request = new Request(req.url(), {
            method: req.method(), headers,
            body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postData(),
          });
          if (url.pathname === '/community/analytics' && req.method() === 'POST') analyticsRequests.push({ name, body: JSON.parse(req.postData()) });
          const response = outdated
            ? await oldWorker.fetch(request, env)
            : await worker.fetch(request, configured ? env : { ...env, COMMUNITY_DB: undefined });
          const out = Object.fromEntries(response.headers);
          const cookie = response.headers.get('set-cookie');
          if (cookie) {
            const pair = cookie.split(';')[0];
            const i = pair.indexOf('=');
            cookies.set(pair.slice(0, i), pair.slice(i + 1));
          }
          if (response.status === 302) {
            return route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(out.location)})</script>` });
          }
          return route.fulfill({ status: response.status, headers: out, body: Buffer.from(await response.arrayBuffer()) });
        }
        if (url.hostname === 'www.googleapis.com') {
          const cors = {
            'access-control-allow-origin': '*',
            'access-control-allow-headers': '*',
            'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
            'access-control-expose-headers': 'Location',
          };
          if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
          const response = await google.handle(req.url(), {
            method: req.method(), headers: req.headers(),
            body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postData(),
          });
          return route.fulfill({ status: response.status, headers: { ...cors, ...Object.fromEntries(response.headers) }, body: Buffer.from(await response.arrayBuffer()) });
        }
        if (url.origin === new URL(BASE).origin) return route.continue();
        return route.abort();
      } catch (error) {
        console.error('ROUTE ERROR', req.method(), req.url(), error);
        errors.push(String(error));
        await route.abort().catch(() => {});
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { errors.push(`${name}: ${error.message}`); console.error('PAGEERROR', name, error); });
    await page.goto(BASE);
    await accountTest.enterGuest(page);
    return { name, context, page, state };
  }

  const moduleCall = (d, file, fn, ...args) => d.page.evaluate(async ({ file, fn, args }) => {
    const module = await window.loadTestModule(`/Learnium-2/src/${file}`);
    return module[fn](...args);
  }, { file, fn, args });
  const db = (d) => d.page.evaluate(async () => {
    const storage = await window.loadTestModule('/Learnium-2/src/core/db.js');
    const out = {};
    for (const name of storage.STORE_NAMES) out[name] = await storage.getAll(name);
    return out;
  });
  const step = (message) => console.log('STEP', message);
  const screenshot = (d, name) => d.page.screenshot({ path: path.join(OUTPUT, `${name}.png`), fullPage: true });
  const go = async (d, hash) => {
    await d.page.evaluate((value) => { location.hash = value; }, hash);
  };
  async function signIn(d) {
    await d.page.click('#nav-community');
    await d.page.waitForSelector('.community-search');
    await d.page.click('[data-signin]');
    await d.page.click('#modal-root [data-signin]');
    await accountTest.finishSignIn(d.page);
    await d.page.evaluate(() => { location.hash = '#/community'; });
    await d.page.waitForSelector('[data-profile]');
  }
  async function publishThroughUI(d, { title, official = false, grant = false } = {}) {
    await d.page.waitForSelector('.community-wizard form [name=title]');
    if (title) await d.page.fill('.community-wizard [name=title]', title);
    if (official) await d.page.check('.community-wizard [name=official]');
    await d.page.click('.community-wizard button[type=submit]');
    await d.page.waitForSelector('.community-selection');
    await d.page.click('.community-wizard button[type=submit]');
    await d.page.waitForSelector('.community-wizard [name=consent]');
    await d.page.check('.community-wizard [name=consent]');
    await d.page.click('.community-wizard button[type=submit]');
    if (grant) {
      await d.page.waitForFunction(() => document.querySelector('.community-wizard button[type=submit]')?.textContent === 'Publish challenge');
      await d.page.check('.community-wizard [name=consent]');
      await d.page.click('.community-wizard button[type=submit]');
    }
    await d.page.waitForSelector('.community-detail');
    await d.page.waitForSelector('.community-wizard', { state: 'detached' });
  }

  async function service(user, route, body) {
    const headers = { Origin: new URL(BASE).origin };
    if (user) {
      let token = `token-${user}`;
      for (const context of browser.contexts()) {
        for (const page of context.pages()) {
          const session = await page.evaluate(() => JSON.parse(localStorage.getItem('learnium2-session') || 'null')).catch(() => null);
          const expected = user === 'owner' ? 'emesteea29nov@gmail.com' : `${user}@example.com`;
          if (session?.mode === 'account' && session.user?.email === expected) token = session.token;
        }
      }
      headers.Authorization = `Bearer ${token}`;
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await worker.fetch(new Request(`${AUTH}/community${route}`, {
      method: body === undefined ? 'GET' : 'POST', headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }), env);
    const data = await response.json();
    assert(response.ok, `${route}: ${response.status} ${JSON.stringify(data)}`);
    return data;
  }
  async function until(check, message, timeout = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    throw new Error(`Timed out: ${message}`);
  }
  const sql = (query, ...args) => env.COMMUNITY_DB.sqlite.prepare(query).all(...args);
  const close = async (d) => {
    if (await d.page.locator('#modal-root [data-close]').count()) await d.page.click('#modal-root [data-close]');
  };
  async function noOverflow(d, label) {
    const overflow = await d.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, `Horizontal overflow: ${label}`);
  }

  try {
    const owner = await device('owner');
    const alice = await device('alice', true);
    const bob = await device('bob');

    step('owner access appears at startup');
    await signIn(owner);
    await owner.page.goto(BASE);
    await owner.page.waitForSelector('#new-challenge');
    await until(async () => (await owner.page.locator('[data-profile-community-admin]').count()) === 1, 'admin menu at startup');
    await owner.page.click('#profile-button');
    assert((await owner.page.locator('[data-profile-community-admin]').innerText()).includes('Admin panel'));
    await owner.page.click('[data-profile-account]');
    await owner.page.locator('[data-account-feedback]').waitFor({ state: 'visible' });
    assert.equal(await owner.page.locator('[data-account-admin]').count(), 0);
    await close(owner);
    await go(owner, '#/community');
    await owner.page.waitForSelector('.community-tabs');
    assert.equal(await owner.page.locator('.community-tabs a[href="#/admin"]').count(), 0);
    await owner.page.click('#profile-button');
    await owner.page.click('[data-profile-community-admin]');
    await owner.page.waitForSelector('.admin-shell [data-admin-tab=statistics]');
    assert.equal(await owner.page.evaluate(() => location.hash), '#/admin');
    assert.equal(await owner.page.locator('.community-tabs').count(), 0);
    assert.equal(await owner.page.getAttribute('#nav-community', 'aria-current'), null);
    assert.equal(await owner.page.locator('.topbar').isVisible(), false);
    await owner.page.keyboard.press('Control+Shift+E');
    assert.equal(await owner.page.locator('#file-explorer').isVisible(), false);
    await owner.page.click('[data-admin-shortcut=profile]');
    await owner.page.locator('#profile-menu [data-manage-profiles]').waitFor({ state: 'visible' });
    await owner.page.screenshot({ path: path.join(OUTPUT, 'admin-profile-desktop.png') });
    await owner.page.keyboard.press('Escape');
    assert.equal(await owner.page.locator('.profile-switcher #profile-menu').count(), 1);
    await owner.page.click('[data-admin-shortcut=settings]');
    await owner.page.waitForSelector('#modal-root .dialog');
    await close(owner);
    await owner.page.click('[data-admin-shortcut=sync]');
    await owner.page.waitForSelector('#modal-root .dialog');
    await close(owner);
    assert((await owner.page.locator('[data-admin-sync]').innerText()).length > 0);
    await owner.page.click('[data-admin-exit]');
    await owner.page.waitForSelector('#new-challenge');
    assert.equal(await owner.page.locator('.admin-shell').count(), 0);
    assert.equal(await owner.page.locator('.topbar').isVisible(), true);

    step('publish with a chosen profile name');
    await signIn(alice);
    assert.equal(await alice.page.locator('[data-profile-community-admin]').count(), 0);
    await alice.page.evaluate(async () => {
      const storage = await window.loadTestModule('/Learnium-2/src/core/db.js');
      await storage.putMany({
        challenges: [
          { id: 'one', moduleId: 'chess', title: 'First chess course', description: 'First course' },
          { id: 'two', moduleId: 'chess', title: 'Second chess course', description: 'Second course' },
        ],
        entries: [
          { id: 'one-entry', challengeId: 'one', parentId: null, type: 'item', title: 'Opening', moduleId: 'chess' },
          { id: 'two-entry', challengeId: 'two', parentId: null, type: 'item', title: 'Ending', moduleId: 'chess' },
        ],
      });
    });
    await alice.page.goto(`${BASE}#/community/publish/one`);
    await alice.page.waitForSelector('.community-wizard [name=title]');
    await alice.page.click('.community-wizard button[type=submit]');
    await alice.page.waitForSelector('.community-selection');
    await alice.page.click('.community-wizard button[type=submit]');
    await alice.page.waitForSelector('.community-wizard [name=identityName]');
    assert.equal(await alice.page.inputValue('.community-wizard [name=identityName]'), '');
    await alice.page.fill('.community-wizard [name=identityName]', 'Alice');
    await screenshot(alice, 'publish-name-mobile');
    await alice.page.check('.community-wizard [name=consent]');
    await alice.page.click('.community-wizard button[type=submit]');
    await alice.page.waitForFunction(() => document.querySelector('.community-wizard button[type=submit]')?.textContent === 'Publish challenge');
    assert.equal(await alice.page.inputValue('.community-wizard [name=identityName]'), 'Alice');
    await alice.page.check('.community-wizard [name=consent]');
    await alice.page.click('.community-wizard button[type=submit]');
    await alice.page.waitForSelector('.community-detail');
    await alice.page.waitForSelector('.community-wizard', { state: 'detached' });
    assert((await alice.page.locator('.community-detail-meta').innerText()).includes('Alice'));
    assert.equal((await moduleCall(alice, 'core/profiles.js', 'getCurrentProfile')).name, 'Alice');
    const first = sql("SELECT id FROM community_listings WHERE title='First chess course'")[0].id;

    step('publish anonymously');
    await go(alice, '#/community/publish/two');
    await alice.page.waitForSelector('.community-wizard [name=title]');
    await alice.page.click('.community-wizard button[type=submit]');
    await alice.page.waitForSelector('.community-selection');
    await alice.page.click('.community-wizard button[type=submit]');
    await alice.page.check('.community-wizard [name=anonymous]');
    assert.equal(await alice.page.locator('.community-wizard [name=identityName]').isVisible(), false);
    await alice.page.check('.community-wizard [name=consent]');
    await alice.page.click('.community-wizard button[type=submit]');
    await alice.page.waitForSelector('.community-detail');
    await alice.page.waitForSelector('.community-wizard', { state: 'detached' });
    const second = sql("SELECT id FROM community_listings WHERE title='Second chess course'")[0].id;
    assert.match(await alice.page.locator('.community-detail-meta').innerText(), /Learner \w+ \(anonymous\)/);

    step('comments and replies');
    await signIn(bob);
    await go(bob, `#/community/challenge/${first}`);
    await bob.page.click('[data-detail-tab=comments]');
    await bob.page.fill('[data-comment-form] textarea', 'An anonymous question');
    await bob.page.check('[data-comment-form] [name=anonymous]');
    await bob.page.click('[data-comment-form] button[type=submit]');
    await bob.page.locator('.community-comment').getByText('An anonymous question').waitFor();
    await bob.page.fill('[data-comment-form] textarea', 'A named question');
    assert.equal(await bob.page.locator('[data-comment-form] [name=anonymous]').isChecked(), false);
    await bob.page.fill('[data-comment-form] [name=identityName]', 'Bob');
    await bob.page.click('[data-comment-form] button[type=submit]');
    await bob.page.locator('.community-comment').getByText('A named question').waitFor();

    await go(alice, `#/community/challenge/${first}`);
    await alice.page.click('[data-detail-tab=comments]');
    const anonymousComment = alice.page.locator('.community-comment').filter({ hasText: 'An anonymous question' });
    await anonymousComment.waitFor();
    assert(!(await anonymousComment.innerText()).includes('Bob'));
    await anonymousComment.locator('[data-comment-action=reply]').click();
    await alice.page.fill('#modal-root textarea', 'An anonymous reply');
    await alice.page.check('#modal-root [name=anonymous]');
    await alice.page.click('#modal-root button[type=submit]');
    await alice.page.getByText('An anonymous reply').waitFor();

    await go(owner, `#/community/challenge/${first}/comments`);
    await owner.page.locator('.community-comment').first().waitFor();
    assert.equal(await owner.page.locator('[data-moderate], [data-edit-other], [data-comment-action=reply], [data-comment-action=delete]').count(), 0);
    assert(!(await owner.page.locator('.community-detail').innerText()).includes('Account:'));
    await go(owner, `#/admin/challenge/${first}/comments`);
    await owner.page.locator('.community-comment').filter({ hasText: 'An anonymous question' }).getByText(/Account: Bob/).waitFor();

    step('rename profile updates previous content');
    await moduleCall(alice, 'core/profiles.js', 'renameProfile', 'default', 'Alice Renamed');
    await until(() => sql("SELECT name FROM community_profiles WHERE name='Alice Renamed'").length === 1, 'profile rename synchronised');
    await bob.page.reload();
    await bob.page.waitForSelector('.community-detail-meta');
    assert((await bob.page.locator('.community-detail-meta').innerText()).includes('Alice Renamed'));

    step('edit publication anonymity');
    await alice.page.click('[data-manage=edit]');
    await alice.page.check('#modal-root [name=anonymous]');
    await alice.page.click('#modal-root button[type=submit]');
    await alice.page.waitForSelector('#modal-root .dialog', { state: 'detached' });
    await alice.page.locator('.community-detail-meta').getByText(/anonymous/).waitFor();
    await alice.page.click('[data-manage=edit]');
    await alice.page.uncheck('#modal-root [name=anonymous]');
    await alice.page.click('#modal-root button[type=submit]');
    await alice.page.waitForSelector('#modal-root .dialog', { state: 'detached' });
    await alice.page.locator('.community-detail-meta').getByText(/Alice Renamed/).waitFor();

    step('send feedback and reply');
    await alice.page.click('#profile-button');
    await alice.page.click('[data-profile-feedback]');
    await alice.page.waitForSelector('[data-feedback-form]');
    await alice.page.fill('[data-feedback-form] [name=message]', 'Please add <b>more</b> chess lessons.');
    await alice.page.check('[data-feedback-form] [name=anonymous]');
    await screenshot(alice, 'feedback-mobile');
    await noOverflow(alice, 'feedback mobile');
    await alice.page.click('[data-feedback-form] button[type=submit]');
    await alice.page.locator('.feedback-item').getByText('Please add <b>more</b> chess lessons.').waitFor();
    const feedback = sql('SELECT * FROM community_feedback')[0];
    assert.equal(feedback.topic, 'Suggestion');
    await close(alice);
    await service('owner', `/admin/feedback/${feedback.id}`, { action: 'reply', body: 'Thank you, we will add more.' });
    await alice.page.reload();
    await until(async () => (await alice.page.locator('.profile-notification').count()) === 1, 'feedback reply notification');
    await alice.page.click('#profile-button');
    await alice.page.click('[data-profile-feedback]');
    await alice.page.locator('.feedback-reply').getByText('Thank you, we will add more.').waitFor();
    await until(async () => (await alice.page.locator('.profile-notification').count()) === 0, 'feedback reply marked read');
    await close(alice);

    step('announcements');
    await service('owner', '/admin/announcements', { title: 'Scheduled update', body: 'Learnium will be updated tonight.', kind: 'maintenance' });
    await bob.page.reload();
    await bob.page.locator('.app-announcement').getByText('Learnium will be updated tonight.').waitFor();
    await bob.page.click('[data-dismiss-announcement]');
    assert.equal(await bob.page.locator('.app-announcement').count(), 0);
    await bob.page.reload();
    await bob.page.waitForSelector('.community-page');
    await bob.page.waitForTimeout(500);
    assert.equal(await bob.page.locator('.app-announcement').count(), 0);

    step('statistics and opt out');
    await go(bob, '#/community');
    await bob.page.fill('.community-search [name=q]', 'nothing matches this');
    await bob.page.getByText('No challenges match your search').waitFor();
    await moduleCall(bob, 'core/analytics.js', 'flushStatistics');
    await until(() => sql("SELECT * FROM app_metrics WHERE metric='search_empty'").length > 0, 'empty search recorded');
    assert(sql("SELECT * FROM app_metrics WHERE metric='visit'").length > 0);
    assert(sql("SELECT SUM(count) AS n FROM app_metrics WHERE metric='sign_in'")[0].n >= 3);
    await bob.page.click('#settings-button');
    await bob.page.uncheck('[data-statistics-settings]');
    await close(bob);
    await until(() => sql('SELECT COUNT(*) AS n FROM app_visitors')[0].n === 2, 'visitor statistics deleted');
    const before = analyticsRequests.filter((r) => r.name === 'bob').length;
    await bob.page.reload();
    await bob.page.waitForSelector('.community-page');
    await moduleCall(bob, 'core/analytics.js', 'track', 'page', 'home');
    await moduleCall(bob, 'core/analytics.js', 'flushStatistics');
    await bob.page.waitForTimeout(1000);
    assert.equal(analyticsRequests.filter((r) => r.name === 'bob').length, before);
    await bob.page.click('#settings-button');
    await bob.page.check('[data-statistics-settings]');
    await close(bob);

    step('developer and moderator access');
    const bobUser = (await service('bob', '/me')).user;
    await service('owner', `/admin/users/${bobUser.id}`, { action: 'role', role: 'developer' });
    await bob.page.goto(BASE);
    await until(async () => (await bob.page.locator('[data-profile-community-admin]').textContent().catch(() => '') || '').includes('Developer panel'), 'developer menu');
    await go(bob, '#/community/admin');
    await bob.page.waitForSelector('[data-admin-tab=official]');
    assert.equal(await bob.page.evaluate(() => location.hash), '#/admin');
    assert.equal(await bob.page.locator('[data-admin-user]').count(), 0);
    assert.equal(await bob.page.locator('[data-admin-tab=statistics]').count(), 0);
    assert.equal(await bob.page.locator('[data-admin-tab=feedback]').count(), 0);
    await service('owner', `/admin/users/${bobUser.id}`, { action: 'role', role: 'user' });
    await bob.page.reload();
    await bob.page.getByText('Administration is unavailable').waitFor();
    assert.equal(await bob.page.locator('[data-profile-community-admin]').count(), 0);

    step('owner administration tools');
    await go(owner, '#/admin');
    await owner.page.waitForSelector('[data-admin-tab=overview]');
    const adminTab = async (tab) => {
      if (owner.page.viewportSize().width <= 700) {
        await owner.page.selectOption('[data-admin-mobile]', tab);
      } else {
        await owner.page.click(`[data-admin-tab="${tab}"]`);
      }
      await owner.page.waitForSelector(`[data-admin-tab="${tab}"][aria-selected=true]`, { state: 'attached' });
      await owner.page.waitForTimeout(250);
      assert.equal(await owner.page.locator('.admin-error').count(), 0, `Admin tab ${tab} loaded`);
    };
    await adminTab('statistics');
    await owner.page.getByText('Unique visitors').first().waitFor();
    await owner.page.click('[data-stats-preset="7"]');
    await owner.page.waitForSelector('[data-stats-preset="7"][aria-pressed=true]');
    await owner.page.click('[data-stats-preset="today"]');
    await owner.page.waitForSelector('[data-stats-preset="today"][aria-pressed=true]');
    await owner.page.click('[data-stats-preset="custom"]');
    const today = new Date().toISOString().slice(0, 10);
    await owner.page.fill('[data-stats-filter] [name=from]', today);
    await owner.page.fill('[data-stats-filter] [name=to]', today);
    await owner.page.click('[data-stats-filter] button[type=submit]');
    await owner.page.waitForTimeout(400);
    assert.equal(await owner.page.locator('.admin-error').count(), 0);
    await screenshot(owner, 'admin-statistics-desktop');

    await adminTab('feedback');
    await owner.page.locator('#admin-panel').getByText('Please add <b>more</b> chess lessons.').waitFor();
    await owner.page.click('[data-feedback-action=reply]');
    await owner.page.fill('#modal-root textarea[name=body]', 'Another reply from the owner.');
    await owner.page.click('#modal-root button[type=submit]');
    await until(() => sql('SELECT COUNT(*) AS n FROM community_feedback_replies')[0].n === 2, 'admin feedback reply');
    await owner.page.waitForSelector('#modal-root .dialog', { state: 'detached' });
    await owner.page.click('[data-feedback-action=resolved]');
    await until(() => sql('SELECT status FROM community_feedback')[0].status === 'resolved', 'feedback resolved');

    await owner.page.click('.admin-feedback [data-admin-user]');
    await owner.page.click('[data-detail-action=feedback]');
    await owner.page.waitForSelector('[data-feedback-clear-user]');
    await owner.page.locator('#admin-panel').getByText('Please add <b>more</b> chess lessons.').waitFor();
    await owner.page.click('[data-feedback-clear-user]');
    await owner.page.waitForSelector('[data-feedback-clear-user]', { state: 'detached' });

    await adminTab('announcements');
    await owner.page.waitForSelector('[data-announcement-admin] [data-status]');
    assert.equal(await owner.page.getByText('Banner announcements').count(), 0);
    await owner.page.locator('[data-announcement-admin]').getByText('Scheduled update').waitFor();
    await adminTab('overview');
    await screenshot(owner, 'admin-overview-desktop');
    await owner.page.click('[data-new-announcement]');
    await owner.page.click('[data-format=message]');
    await owner.page.fill('[data-composer] [name=title]', 'Created in admin');
    await owner.page.fill('[data-rich-editor="body"]', 'Welcome to the new panel.');
    await owner.page.check('[data-composer] [name=banner]');
    await owner.page.click('[data-save=release]');
    await owner.page.waitForSelector('.announcement-article [data-admin-user]');
    await until(() => sql("SELECT COUNT(*) AS n FROM community_announcements WHERE title='Created in admin'")[0].n === 1, 'announcement created');
    await owner.page.locator('#app-announcements').getByText('Welcome to the new panel.').waitFor({ state: 'attached' });
    assert.equal(await owner.page.locator('#app-announcements').isVisible(), false);

    await adminTab('files');
    await owner.page.click('[data-files-page]');
    await until(() => sql('SELECT COUNT(*) AS n FROM community_file_checks')[0].n === 2, 'published files checked');

    await adminTab('listings');
    await owner.page.check('[data-bulk-all]');
    await owner.page.selectOption('[data-bulk-action]', 'feature');
    await owner.page.click('[data-bulk-apply]');
    await owner.page.click('#modal-root button[type=submit]');
    await until(() => sql('SELECT COUNT(*) AS n FROM community_listings WHERE featured=1')[0].n === 2, 'bulk feature');

    await adminTab('users');
    const downloadPromise = owner.page.waitForEvent('download');
    await owner.page.locator('[data-admin-export]').first().click();
    const download = await downloadPromise;
    const csv = fs.readFileSync(await download.path(), 'utf8');
    assert(csv.includes('Alice Renamed'), csv);
    await owner.page.waitForSelector('[data-guest-summary]');
    await owner.page.locator('.admin-user-row').filter({ hasText: 'alice@example.com' }).locator('button.button[data-user-details]').click();
    await owner.page.locator('[data-account-details]').getByText('alice@example.com').first().waitFor();
    await screenshot(owner, 'admin-user-details');
    await close(owner);

    step('user activity and comment moderation');
    await service('bob', `/listings/${first}/like`, { active: true });
    const news = (await service('owner', '/announcement-feed', { title: 'Activity news', body: 'News for everyone', action: 'publish' })).announcement;
    const newsComment = (await service('bob', `/announcement-feed/${news.id}/comments`, { body: 'Comment on the news' })).id;
    await service('alice', `/announcement-feed/${news.id}/reaction`, { reaction: 'helpful' });
    await adminTab('activity');
    await owner.page.locator('[data-activity]').filter({ hasText: 'Comment on the news' }).waitFor();
    await owner.page.locator('[data-activity]').filter({ hasText: 'A named question' }).waitFor();
    await screenshot(owner, 'admin-activity-desktop');
    await owner.page.click('[data-activity-category=reactions]');
    await owner.page.waitForSelector('[data-activity-category=reactions][aria-pressed=true]');
    assert.equal(await owner.page.locator('[data-activity]').count(), 2);
    await owner.page.selectOption('[data-activity-filters] [name=source]', 'announcements');
    await owner.page.waitForFunction(() => document.querySelectorAll('[data-activity]').length === 1);
    await owner.page.click('[data-activity-action=remove-activity]');
    await owner.page.click('#modal-root button[type=submit]');
    await until(() => sql('SELECT COUNT(*) AS n FROM announcement_reactions')[0].n === 0, 'reaction removed');
    await owner.page.click('[data-activity-reset]');
    await owner.page.waitForSelector('[data-activity-category=""][aria-pressed=true]');
    await owner.page.locator('[data-activity]').filter({ hasText: 'Comment on the news' }).locator('[data-activity-action=hide]').click();
    await owner.page.fill('#modal-root [name=reason]', 'Checking spam');
    await owner.page.click('#modal-root button[type=submit]');
    await until(() => sql('SELECT deleted FROM announcement_comments WHERE id=?', newsComment)[0].deleted === 2, 'comment hidden from activity');

    assert.equal(await owner.page.locator('[data-admin-tab=comments], [data-activity-category=reports], [data-activity-category=feedback]').count(), 0);
    await owner.page.click('[data-activity-category=comments]');
    await owner.page.locator('[data-admin-comment]').filter({ hasText: 'A named question' }).waitFor();
    await screenshot(owner, 'admin-comments-desktop');
    await owner.page.selectOption('[data-activity-filters] [name=source]', 'announcements');
    await owner.page.waitForFunction(() => document.querySelectorAll('[data-admin-comment]').length === 1);
    await owner.page.click('[data-activity-action=history]');
    await owner.page.locator('#modal-root').getByText('Checking spam').waitFor();
    await close(owner);
    await owner.page.click('[data-activity-action=restore]');
    await owner.page.click('#modal-root button[type=submit]');
    await until(() => sql('SELECT deleted FROM announcement_comments WHERE id=?', newsComment)[0].deleted === 0, 'comment restored');
    await owner.page.click('[data-activity-reset]');
    await owner.page.waitForFunction(() => document.querySelector('[data-activity-filters] [name=source]')?.value === '');
    await owner.page.fill('[data-activity-filters] [name=q]', 'named question');
    await owner.page.click('[data-activity-filters] button[type=submit]');
    await owner.page.waitForFunction(() => document.querySelectorAll('[data-admin-comment]').length === 1);
    await owner.page.check('[data-comment-bulk-all]');
    await owner.page.selectOption('[data-comment-bulk-action]', 'hide');
    await owner.page.click('[data-comment-bulk-apply]');
    await owner.page.click('#modal-root button[type=submit]');
    await until(() => sql("SELECT deleted FROM community_comments WHERE body='A named question'")[0].deleted === 2, 'bulk hide comment');
    await owner.page.waitForSelector('[data-activity-action=restore]');
    await owner.page.locator('.admin-activity-title a').click();
    await owner.page.waitForSelector('[data-detail-tab=comments][aria-selected=true]');
    await owner.page.waitForSelector('.community-comments');
    assert.equal(await owner.page.locator('.community-comment').filter({ hasText: 'A named question' }).count(), 0);
    await go(owner, '#/admin');
    await owner.page.waitForSelector('[data-activity-category=comments][aria-pressed=true]');
    await owner.page.click('[data-activity-reset]');
    await owner.page.waitForFunction(() => document.querySelectorAll('[data-admin-comment]').length > 1);
    await owner.page.locator('[data-admin-comment]').filter({ hasText: 'Comment on the news' }).locator('[data-admin-user]').click();
    await owner.page.click('[data-detail-action=comments]');
    await owner.page.waitForSelector('[data-activity-clear-user]');
    await owner.page.locator('[data-admin-comment]').filter({ hasText: 'Comment on the news' }).locator('[data-admin-user]').click();
    await owner.page.waitForSelector('#modal-root [data-user-action=suspend]');
    await owner.page.waitForSelector('#modal-root [data-user-action=role]');
    await owner.page.click('[data-detail-action=remove]');
    await owner.page.fill('#modal-root [name=reason]', 'Spam');
    await owner.page.click('#modal-root button[type=submit]');
    await until(() => sql('SELECT deleted FROM announcement_comments WHERE id=?', newsComment)[0].deleted === 1, 'user comments removed');
    await owner.page.click('[data-activity-clear-user]');
    await owner.page.waitForSelector('[data-activity-clear-user]', { state: 'detached' });

    await adminTab('audit');
    await owner.page.locator('#admin-panel').getByText('feature', { exact: true }).first().waitFor();
    await adminTab('health');
    await adminTab('settings');
    await owner.page.waitForSelector('[data-clear-statistics]');
    await owner.page.fill('[data-clear-statistics] [name=confirmation]', 'clear');
    await owner.page.click('[data-clear-statistics] button');
    await owner.page.getByText('Type CLEAR to confirm.').waitFor();
    await screenshot(owner, 'admin-settings-desktop');

    step('admin panel on mobile');
    await owner.page.setViewportSize({ width: 390, height: 844 });
    for (const tab of ['overview', 'activity', 'statistics', 'feedback', 'users', 'announcements', 'files', 'audit', 'health', 'settings']) {
      await adminTab(tab);
      await noOverflow(owner, `admin ${tab} mobile`);
      if (['statistics', 'feedback', 'activity', 'users'].includes(tab)) await screenshot(owner, `admin-${tab}-mobile`);
      if (tab === 'overview') {
        await owner.page.locator('#admin-panel [data-admin-user]').first().click();
        await owner.page.waitForSelector('[data-detail-action=activity]');
        await noOverflow(owner, 'user details mobile');
        await owner.page.screenshot({ path: path.join(OUTPUT, 'admin-user-details-mobile.png') });
        await close(owner);
      }
      if (tab === 'activity') {
        await owner.page.click('[data-activity-category=comments]');
        await owner.page.waitForSelector('#admin-panel [name=status]', { state: 'attached' });
        await owner.page.click('.admin-filter-toggle');
        await owner.page.waitForSelector('#admin-panel [name=status]');
        await noOverflow(owner, 'admin comments mobile');
        await screenshot(owner, 'admin-comments-mobile');
        await owner.page.click('[data-activity-category=""]');
        await owner.page.waitForSelector('#admin-panel [name=status]', { state: 'detached' });
        await owner.page.click('[data-admin-shortcut=profile]');
        await owner.page.locator('#profile-menu [data-manage-profiles]').waitFor({ state: 'visible' });
        const box = await owner.page.locator('#profile-menu').boundingBox();
        assert(box.x >= 0 && box.x + box.width <= 391 && box.y >= 0 && box.y + box.height <= 845, 'Profile menu is outside the viewport.');
        await owner.page.screenshot({ path: path.join(OUTPUT, 'admin-profile-mobile.png') });
        await owner.page.click('[data-admin-shortcut=profile]');
        await owner.page.locator('#profile-menu').waitFor({ state: 'hidden' });
      }
    }
    await owner.page.setViewportSize({ width: 1440, height: 1000 });

    step('delete Community data');
    await go(alice, '#/community');
    await alice.page.click('[data-profile]');
    await alice.page.click('[data-delete-community]');
    await alice.page.fill('#modal-root [name=confirm]', 'DELETE');
    await alice.page.click('#modal-root button[type=submit]');
    await until(() => sql('SELECT COUNT(*) AS n FROM community_feedback')[0].n === 0, 'feedback deleted with Community data');

    step('outdated Worker');
    outdated = true;
    await owner.page.goto(`${BASE}#/community`);
    await owner.page.reload();
    await owner.page.getByText('Community hasn’t been enabled yet. Your personal challenges still work.').waitFor();
    await screenshot(owner, 'outdated-worker');
    await owner.page.click('#nav-my-challenges');
    await owner.page.waitForSelector('#new-challenge');

    step('owner signs out');
    outdated = false;
    await owner.page.reload();
    await until(async () => (await owner.page.locator('[data-profile-community-admin]').count()) === 1, 'owner restored');
    await owner.page.click('#profile-button');
    await owner.page.click('[data-profile-account]');
    await owner.page.click('[data-account-signout]');
    await owner.page.click('[data-confirm-signout]');
    await until(async () => (await owner.page.locator('[data-profile-community-admin]').count()) === 0, 'admin hidden after sign out');

    assert.deepEqual(errors, []);
    console.log('ALL ADMINISTRATION TESTS PASSED');
  } catch (error) {
    console.error(error);
    let index = 0;
    for (const context of browser.contexts()) {
      for (const page of context.pages()) {
        await page.screenshot({ path: path.join(OUTPUT, `failure-${index++}.png`), fullPage: true }).catch(() => {});
        console.error('PAGE', page.url(), (await page.locator('body').innerText().catch(() => '')).slice(0, 2500));
      }
    }
    process.exitCode = 1;
  } finally {
    await browser.close();
    global.fetch = realFetch;
  }
})();
