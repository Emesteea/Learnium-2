// Run with a local Vite server: node tests/notifications.browser.cjs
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
const OUTPUT = process.env.LEARNIUM_TEST_OUTPUT || path.join(os.tmpdir(), 'learnium-notifications');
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
    const shot = (d, name) => d.page.screenshot({ path: path.join(OUTPUT, `${name}.png`) });
    const refresh = (d) => moduleCall(d, 'core/app-services.js', 'refreshNotificationCounts');
    const count = (d, selector = '#notifications-button') => d.page.locator(`${selector} .notification-count:not([hidden])`);
    const publish = async (user, title, extra = {}) => (await service(user, '/listings', {
      title, description: 'A course for testing notifications.', category: 'Other',
      fileId: google.addPublication(user, samplePackage(title)), ...extra,
    })).listing;
    const inside = async (d, selector) => {
      const box = await d.page.locator(selector).boundingBox();
      const size = d.page.viewportSize();
      assert(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width + 1 && box.y + box.height <= size.height + 1, `${selector} fits at ${size.width}px: ${JSON.stringify(box)}`);
    };
    const owner = await device('owner');
    const alice = await device('alice');
    const p = owner.page;
    const a = alice.page;

    step('guests have no bell');
    await a.waitForSelector('#profile-button');
    assert.equal(await a.locator('#notifications-button').isVisible(), false);
    await signIn(owner);
    await signIn(alice);
    await a.click('#notifications-button');
    await a.getByText('No notifications yet.').waitFor();
    await a.keyboard.press('Escape');
    assert.equal(await a.locator('.notification-panel').count(), 0);
    assert.equal(await a.evaluate(() => document.activeElement.id), 'notifications-button');

    step('public pages hide team controls');
    await service('owner', '/admin/settings', { requireReview: true });
    const own = await publish('owner', 'Owner course', { identity: { profileId: 'default', name: 'Olivia' } });
    await go(owner, `#/community/challenge/${own.id}`);
    await p.waitForSelector('[data-manage=edit]');
    assert.equal(await p.locator('[data-moderate]').count(), 0);
    const course = await publish('alice', 'Chess openings', { identity: { profileId: 'default', name: 'Alice' } });
    await go(owner, `#/community/challenge/${course.id}`);
    await p.getByText('This challenge is no longer available.').waitFor();

    step('new admin work shows a dot and a count');
    await go(owner, '#/community');
    await p.waitForSelector('[data-profile]');
    await refresh(owner);
    await p.waitForSelector('.profile-notification');
    await p.click('#profile-button');
    assert.equal(await p.locator('[data-profile-community-admin] .profile-menu-count').innerText(), '2');
    await shot(owner, 'profile-dot');

    const aliceId = (await service('alice', '/me')).user.id;
    const bobId = (await service('bob', '/me')).user.id;
    await service('owner', `/admin/users/${bobId}`, { action: 'role', role: 'developer' });
    await service('bob', '/announcement-feed', { title: 'Spring update', body: 'Draft', action: 'submit' });
    const news = (await service('owner', '/announcement-feed', {
      title: 'Ask the team', body: 'Questions welcome.', action: 'publish', blocks: [{ id: 'qa', type: 'qa', prompt: 'Ask us', entries: [] }],
    })).announcement;
    await service('alice', `/announcement-feed/${news.id}/comments`, { kind: 'question', blockId: news.blocks[0].id, body: 'When do new lessons arrive?' });
    const feedback = (await service('alice', '/feedback', { topic: 'Suggestion', body: 'Please add more endgames.' })).id;
    await service('owner', `/admin/listings/${own.id}`, { action: 'approve' });
    await service('bob', `/listings/${own.id}/comments`, { body: 'Very helpful.' });
    await service('bob', `/listings/${own.id}/added`, {});
    await service('bob', '/reports', { targetType: 'listing', targetId: own.id, reason: 'other' });
    env.COMMUNITY_DB.sqlite.prepare("INSERT INTO community_file_checks VALUES (?, ?, 'unavailable', ?)").run(own.id, own.driveFileId, new Date().toISOString());

    step('admin bell groups work and opens it');
    await p.click('[data-profile-community-admin]');
    await count(owner, '[data-admin-bell]').waitFor();
    assert.equal(await count(owner, '[data-admin-bell]').innerText(), '6');
    await p.click('[data-admin-bell]');
    for (const group of ['action', 'activity', 'service']) await p.waitForSelector(`[data-inbox-group=${group}]`);
    await until(() => sql('SELECT * FROM admin_inbox_seen').length === 1, 'admin inbox seen');
    await inside(owner, '.notification-panel');
    await shot(owner, 'admin-bell');
    await p.click('[data-inbox-kind=feedback] .notification-item');
    await p.waitForSelector('[data-admin-tab=feedback][aria-selected=true]');
    await p.click('[data-admin-bell]');
    await p.click('[data-inbox-kind=question] .notification-section-head button');
    await p.waitForSelector('[data-admin-tab=activity][aria-selected=true]');
    await p.locator('#admin-panel').getByText('When do new lessons arrive?').waitFor();
    await p.click('[data-admin-bell]');
    await p.click('[data-inbox-kind=draft] .notification-section-head a');
    await p.waitForSelector('select[data-status]');
    assert.equal(await p.inputValue('select[data-status]'), 'pending');
    await p.click('[data-admin-bell]');
    await p.click('[data-inbox-kind=question] .notification-item');
    await p.click('[data-comment-action=answer]');
    await p.fill('#modal-root [name=text]', 'Next week.');
    await p.click('#modal-root button[type=submit]');
    await until(async () => (await count(owner, '[data-admin-bell]').innerText()) === '5', 'handled question leaves the count');

    step('challenge details inside the admin panel');
    await p.click('[data-admin-bell]');
    await p.click('[data-inbox-kind=review] .notification-item');
    await p.waitForSelector('[data-admin-challenge]');
    await p.waitForSelector('[data-admin-challenge] [data-moderate=approve]');
    assert.equal(await p.locator('[data-admin-tab=listings][aria-selected=true]').count(), 1);
    await p.click('[data-detail-tab=syllabus]');
    await p.waitForSelector('[data-preview-root]');
    await p.click('[data-moderate=approve]');
    await p.fill('#modal-root textarea', 'Welcome aboard.');
    await p.click('#modal-root button[type=submit]');
    await p.waitForSelector('[data-moderate=hide]');
    assert.equal(await p.getAttribute('[data-detail-tab=syllabus]', 'aria-selected'), 'true');
    await p.click('[data-edit-other]');
    await p.fill('#modal-root [name=title]', 'Chess openings for beginners');
    await p.click('#modal-root button[type=submit]');
    await p.getByRole('heading', { name: 'Chess openings for beginners' }).waitFor();
    await service('bob', `/listings/${course.id}/comments`, { body: 'Which opening should I start with?', identity: { anonymous: true } });
    await service('bob', `/listings/${course.id}/like`, { active: true });
    await p.click('[data-reaction=like]');
    await p.waitForSelector('[data-reaction=like][aria-pressed=true]');
    await p.click('[data-detail-tab=comments]');
    await p.locator('.community-comment').getByText(/Account:/).waitFor();
    await shot(owner, 'admin-challenge');
    await p.click('[data-comment-action=reply]');
    await p.fill('#modal-root textarea', 'Start with the Italian Game.');
    await p.fill('#modal-root [name=identityName]', 'Olivia');
    await p.click('#modal-root button[type=submit]');
    await p.getByText('Start with the Italian Game.').waitFor();
    await p.setViewportSize({ width: 1280, height: 500 });
    await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await p.locator('.compact-bar .compact-back').waitFor();
    await shot(owner, 'admin-challenge-bar');
    await p.click('.compact-bar .compact-back');
    await p.setViewportSize({ width: 1440, height: 1000 });
    await p.waitForSelector('[data-admin-tab=announcements][aria-selected=true]');
    await p.click('[data-admin-tab=listings]');
    await p.locator('.community-admin-row h3 a', { hasText: 'Chess openings' }).waitFor();
    await p.evaluate(() => { document.querySelector('#admin-panel').style.minHeight = '3000px'; window.scrollTo(0, 800); });
    await p.locator('.admin-sticky.is-stuck [name=q]').waitFor();
    await shot(owner, 'admin-list-bar');
    const [barBox, bulkBox] = [await p.locator('.admin-sticky').boundingBox(), await p.locator('.admin-bulk').boundingBox()];
    assert(Math.abs(bulkBox.y - (barBox.y + barBox.height)) < 2, 'bulk actions stay below the bar');
    await p.fill('.admin-sticky [name=q]', 'Chess');
    await p.press('.admin-sticky [name=q]', 'Enter');
    await p.waitForFunction(() => scrollY === 0 && document.querySelector('.admin-filters [name=q]')?.value === 'Chess');
    await p.evaluate(() => { document.querySelector('#admin-panel').style.minHeight = ''; });
    await p.locator('.community-admin-row h3 a', { hasText: 'Chess openings' }).click();
    await p.waitForSelector('[data-admin-challenge] .community-detail');
    await p.click('[data-admin-exit]');
    await p.waitForSelector('.admin-shell', { state: 'detached' });
    assert.equal(await p.locator('.profile-notification').count(), 0);

    step('personal notifications');
    await service('owner', `/admin/feedback/${feedback}`, { action: 'reply', body: 'Endgames are coming soon.' });
    await service('owner', `/admin/listings/${course.id}`, { action: 'feature' });
    await refresh(alice);
    await until(async () => (await count(alice).innerText()) === '7', 'seven unread notifications');
    await a.click('#notifications-button');
    await a.waitForSelector('[data-notification]');
    const text = await a.locator('.notification-panel').innerText();
    for (const expected of ['2 people liked', 'Note: Welcome aboard.', 'was approved', 'is now featured', 'Next week.', 'Endgames are coming soon.']) assert(text.includes(expected), expected);
    await inside(alice, '.notification-panel');
    await shot(alice, 'personal-desktop');
    await a.locator('[data-kind=comment]').first().click();
    await a.waitForSelector('[data-detail-tab=comments][aria-selected=true]');
    await until(async () => (await count(alice).innerText()) === '6', 'opened notification is read');
    await a.click('#notifications-button');
    await a.click('[data-kind=feedback]');
    await a.locator('.feedback-reply').getByText('Endgames are coming soon.').waitFor();
    await close(alice);
    await a.click('#notifications-button');
    await a.click('[data-kind=answer]');
    await a.getByText('Next week.').waitFor();

    step('layouts');
    for (const width of [320, 390, 900]) {
      await a.setViewportSize({ width, height: 800 });
      await a.waitForTimeout(200);
      await noOverflow(alice, `top bar ${width}`);
      await inside(alice, '#settings-button');
      await inside(alice, '#notifications-button');
      await shot(alice, `topbar-${width}`);
      await a.click('#notifications-button');
      await a.waitForSelector('[data-notification]');
      await inside(alice, '.notification-panel');
      await shot(alice, `personal-${width}`);
      await a.click('.notification-close');
    }
    await a.setViewportSize({ width: 1280, height: 800 });
    await a.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await a.click('#notifications-button');
    await a.waitForSelector('[data-notification]');
    await shot(alice, 'personal-dark');
    await a.click('.notification-panel [data-read-all]');
    await until(async () => (await count(alice).count()) === 0, 'all read');
    await a.keyboard.press('Escape');
    await a.evaluate(() => { delete document.documentElement.dataset.theme; });

    await go(owner, `#/admin/challenge/${course.id}/comments`);
    await p.waitForSelector('.community-comment');
    for (const width of [320, 390]) {
      await p.setViewportSize({ width, height: 800 });
      await p.waitForTimeout(200);
      await noOverflow(owner, `admin ${width}`);
      await inside(owner, '[data-admin-exit]');
      await shot(owner, `admin-challenge-${width}`);
      await p.click('[data-admin-bell]');
      await p.waitForSelector('[data-inbox-group]');
      await inside(owner, '.notification-panel');
      await shot(owner, `admin-bell-${width}`);
      await p.keyboard.press('Escape');
    }

    step('suspension and role changes');
    await service('owner', `/admin/users/${aliceId}`, { action: 'suspend', reason: 'Checking' });
    await refresh(alice);
    await a.click('#notifications-button');
    await a.click('[data-kind=suspended]');
    await a.getByText('Community access suspended').waitFor();
    await service('owner', `/admin/users/${aliceId}`, { action: 'unsuspend' });
    await service('owner', `/admin/users/${aliceId}`, { action: 'role', role: 'developer' });
    await refresh(alice);
    await a.click('#notifications-button');
    await a.click('[data-kind=role]');
    await a.waitForSelector('[data-admin-tab=announcements]');
    await a.click('[data-admin-tab=announcements]');
    await a.getByRole('link', { name: 'Published announcements' }).click();
    await a.getByRole('link', { name: 'Ask the team' }).click();
    await a.waitForSelector('[data-comment-action=answer]');

    assert.deepEqual(errors, []);
    console.log('ALL NOTIFICATION TESTS PASSED');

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
