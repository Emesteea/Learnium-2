// Run with a local Vite server: node tests/admin-headers.browser.cjs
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
const OUTPUT = process.env.LEARNIUM_TEST_OUTPUT || path.join(os.tmpdir(), 'learnium-admin-headers');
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
  let holdFiles = null;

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
          if (holdFiles && url.pathname === '/community/admin/files' && req.method() === 'POST') await holdFiles;
          let body = Buffer.from(await response.arrayBuffer());
          // Repeat seeded rows so that every list is long enough to scroll.
          if (req.method() === 'GET' && response.ok && /^\/community\/(admin\/(overview|listings|reports|users|audit|comments|activity|feedback|files)|announcement-feed(\/manage|\/moderation)?)$/.test(url.pathname)) {
            const data = JSON.parse(body);
            const key = Array.isArray(data.recent) ? 'recent' : 'items';
            if (data[key]?.length) {
              const seeded = data[key];
              data[key] = Array.from({ length: Math.max(20, seeded.length) }, (_, i) => {
                const item = seeded[i % seeded.length];
                return i < seeded.length ? item : { ...item, id: `${item.id}-${i}`, ...(item.key ? { key: `${item.key}-${i}` } : {}) };
              });
              body = Buffer.from(JSON.stringify(data));
              delete out['content-length'];
            }
          }
          return route.fulfill({ status: response.status, headers: out, body });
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
    const publish = async (user, title, extra = {}) => (await service(user, '/listings', {
      title, description: 'A course for testing views and headers.', category: 'Other',
      fileId: google.addPublication(user, samplePackage(title)), ...extra,
    })).listing;
    const owner = await device('owner');
    const p = owner.page;
    await signIn(owner);
    const bob = (await service('bob', '/me')).user.id;
    await service('owner', `/admin/users/${bob}`, { action: 'role', role: 'moderator' });
    const course = await publish('alice', 'Chess openings', { identity: { profileId: 'default', name: 'Alice' } });
    await publish('alice', 'Endgame practice for beginners', { identity: { profileId: 'default', name: 'Alice' } });
    await publish('owner', 'Official tactics', { official: true });
    const news = (await service('owner', '/announcement-feed', {
      title: 'Spring news', body: 'A long announcement.\n'.repeat(120), action: 'publish',
      blocks: [{ id: 'poll', type: 'poll', question: 'Which?', options: ['A', 'B'] }],
    })).announcement;
    const poll = news.blocks[0];
    await service('alice', `/listings/${course.id}/comments`, { body: 'Great course.' });
    await service('bob', `/listings/${course.id}/like`, { active: true });
    await service('bob', `/listings/${course.id}/added`, {});
    await service('owner', `/listings/${course.id}/favourite`, { active: true });
    await service('bob', '/reports', { targetType: 'listing', targetId: course.id, reason: 'other' });
    await service('alice', `/announcement-feed/${news.id}/vote`, { blockId: poll.id, optionId: poll.options[0].id });
    await service('alice', '/announcement-feed/read', { ids: [news.id] });
    const comment = await service('alice', `/announcement-feed/${news.id}/comments`, { body: 'Thanks for the news.' });
    await service('bob', `/announcement-feed/comments/${comment.id}/report`, { reason: 'spam', details: 'Check this.' });
    await service('alice', '/feedback', { topic: 'Suggestion', body: 'Please add more endgames.' });

    step('community views');
    await p.reload();
    await p.waitForSelector('[data-community-content][data-view=grid] .community-card');
    for (const width of [1440, 390]) {
      await p.setViewportSize({ width, height: width > 800 ? 900 : 844 });
      for (const view of ['grid', 'list', 'table']) {
        await p.click(`[data-view-choice=${view}]`);
        await p.waitForSelector(`[data-community-content][data-view=${view}]`);
        await noOverflow(owner, `community ${view} ${width}`);
        await shot(owner, `community-${view}-${width}`);
      }
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    const card = p.locator(`[data-card="${course.id}"]`);
    await card.locator('[data-view-expand]').click();
    await card.locator('.view-details').waitFor();
    await shot(owner, 'community-details');
    await go(owner, '#/community/favourites');
    await p.waitForSelector('[data-community-content] .view-switcher');
    assert.equal(await p.getAttribute('[data-community-content]', 'data-view'), 'table');
    await shot(owner, 'community-favourites');
    await card.locator('.community-card-open').click();
    await p.waitForSelector('.syllabus-side [data-side="open"]');
    await shot(owner, 'community-selected');
    await card.locator('.community-card-open').click({ button: 'right' });
    await p.locator('.context-menu', { hasText: 'Copy link' }).waitFor();
    await p.keyboard.press('Escape');
    await p.waitForSelector('.context-menu', { state: 'detached' });
    await p.click('[data-select-toggle]');
    await p.keyboard.press('Control+a');
    await p.click('[data-bar="remove"]');
    await p.waitForSelector('#modal-root .dialog');
    await p.keyboard.press('Escape');
    await p.waitForSelector('#modal-root .dialog', { state: 'detached' });
    await p.click('[data-bar="done"]');
    await p.dblclick(`[data-card="${course.id}"] .community-card-open`);
    await p.waitForSelector('.community-detail');

    step('banner limited to the home page');
    await go(owner, '#/admin/announcements/new');
    await p.click('[data-format=message]');
    await p.fill('[data-composer] [name=title]', 'Welcome home');
    await p.fill('[data-rich-editor="body"]', 'Only on the home page.');
    assert.equal(await p.locator('[name=bannerPlacement]').isVisible(), false);
    await p.check('[name=banner]');
    assert.equal(await p.inputValue('[name=bannerPlacement]'), 'all');
    await p.selectOption('[name=bannerPlacement]', 'home');
    await p.locator('[name=bannerPlacement]').scrollIntoViewIfNeeded();
    await shot(owner, 'banner-setting');
    await p.click('[data-save=release]');
    await p.getByText('Home page only').waitFor();
    await go(owner, '#/admin/announcements/new');
    await p.click('[data-format=note]');
    await p.locator('[name=bannerPlacement]').waitFor();
    await p.click('[data-admin-exit]');
    await p.waitForSelector('.admin-shell', { state: 'detached' });
    const banner = p.locator('.app-announcement', { hasText: 'Welcome home' });
    for (const [nav, visible] of [['dashboard', true], ['modules', false], ['my-challenges', true], ['community', false], ['dashboard', true], ['announcements', false]]) {
      await p.click(`#nav-${nav}`);
      await banner.waitFor({ state: visible ? 'visible' : 'detached' });
    }

    const tab = async (id) => {
      await p.evaluate(() => window.scrollTo(0, 0));
      if (p.viewportSize().width <= 860) await p.selectOption('[data-admin-mobile]', id);
      else await p.click(`[data-admin-tab="${id}"]`);
      await p.waitForSelector(`#admin-panel[aria-labelledby="admin-tab-${id}"]`, { state: 'attached' });
    };
    const pinned = async (label, controls) => {
      await p.waitForSelector('.admin-sticky');
      await p.evaluate(() => window.scrollTo(0, 900));
      await p.waitForSelector('.admin-sticky.is-stuck');
      const m = await p.evaluate(() => {
        const bar = document.querySelector('.admin-sticky').getBoundingClientRect();
        const bulk = document.querySelector('.admin-bulk')?.getBoundingClientRect();
        return { y: scrollY, gap: bar.top - document.querySelector('.admin-header').getBoundingClientRect().bottom, height: bar.height, bulk: bulk ? bulk.top - bar.bottom : 0 };
      });
      assert(m.y > 300, `${label} scrolls`);
      assert(Math.abs(m.gap) < 2, `${label} header stays pinned`);
      assert(Math.abs(m.bulk) < 2, `${label} bulk actions stay below the header`);
      assert(m.height < 260, `${label} header is ${m.height}px tall`);
      assert.equal(await p.locator('.compact-bar').count(), 0);
      for (const control of controls) assert(await p.locator(`.admin-sticky ${control}`).first().isVisible(), `${label} shows ${control}`);
      await noOverflow(owner, label);
      console.log('  ', label, Math.round(m.height));
    };
    const pages = [
      ['overview', ['[data-official]', '[data-new-announcement]'], []],
      ['activity', ['[data-admin-export]', '[data-activity-category]'], ['[name=q]', '[name=user]', '[name=source]', '[name=from]', '[name=to]', '[type=submit]', '[data-activity-reset]']],
      ['statistics', ['[data-admin-export]', '[data-stats-preset=custom]'], []],
      ['feedback', ['[data-admin-export]', '[data-feedback-filter]'], ['[name=q]', '[name=status]', '[name=topic]', '[type=submit]', '[data-feedback-reset]']],
      ['official', ['[data-admin-export]', '[data-official]'], ['[name=q]', '[name=status]', '[type=submit]']],
      ['listings', ['[data-admin-export]'], ['[name=q]', '[name=status]', '[type=submit]']],
      ['reports', [], ['[data-report-status]']],
      ['users', ['[data-admin-export]'], ['[name=q]', '[name=filter]', '[name=role]', '[name=sort]', '[type=submit]', '[data-user-reset]']],
      ['audit', ['[data-admin-export]'], ['[name=q]', '[name=type]', '[name=from]', '[name=to]', '[type=submit]', '[data-audit-reset]']],
      ['files', ['[data-files-all]', '[data-files-page]'], ['[data-file-filter]']],
      ['announcements', ['.admin-category', 'a[href="#/admin/announcements/new"]'], ['[data-status]']],
    ];
    await go(owner, '#/admin');
    await p.waitForSelector('#admin-panel');
    step('admin keyboard and context menu');
    for (const id of ['listings', 'users', 'feedback', 'audit']) {
      await tab(id);
      const rows = p.locator('#admin-panel :is(.community-admin-row, .admin-feedback)');
      await rows.first().waitFor();
      await p.evaluate(() => document.activeElement?.blur());
      assert.equal(await p.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))), true, 'arrows scroll in administration');
      await rows.first().locator('.community-actions :is(button, a), :scope > :is(button, a), [data-admin-user]').first().focus();
      await p.keyboard.press('Shift+F10');
      await p.waitForSelector('.context-menu');
      if (id === 'listings') await shot(owner, 'admin-context-menu');
      await p.keyboard.press('Escape');
      await p.waitForSelector('.context-menu', { state: 'detached' });
    }
    for (const [width, height] of [[1280, 720], [390, 844]]) {
      step(`admin headers at ${width}px`);
      await p.setViewportSize({ width, height });
      const phone = width < 800;
      for (const [id, always, filters] of pages) {
        await tab(id);
        await pinned(`${id} ${width}`, phone ? [...always, ...(filters.length ? ['.admin-filter-toggle'] : [])] : [...always, ...filters]);
        await shot(owner, `admin-${id}-${width}`);
        if (phone && filters.length) {
          assert.equal(await p.locator(`.admin-sticky ${filters[0]}`).isVisible(), false);
          await p.click('.admin-filter-toggle');
          for (const control of filters) assert(await p.locator(`.admin-sticky ${control}`).isVisible(), `${id} phone shows ${control}`);
          if (id === 'activity') await shot(owner, 'admin-filters-open');
          await p.click('.admin-filter-toggle');
        }
        if (id === 'activity') {
          for (const category of ['comments', 'reactions', 'publications', 'additions', 'polls', 'reads', '']) {
            await p.click(`[data-activity-category="${category}"]`);
            await p.waitForSelector(`[data-activity-category="${category}"][aria-pressed=true]`);
            await pinned(`activity ${category} ${width}`, phone ? ['.admin-filter-toggle'] : [...filters, ...(category === 'comments' ? ['[name=status]', '[name=kind]'] : [])]);
            if (category === 'comments') {
              assert.equal(await p.locator('[data-comment-bulk]').count(), 1);
              await shot(owner, `admin-comments-${width}`);
            }
          }
        }
        if (id === 'statistics') {
          await p.click('[data-stats-preset=custom]');
          await pinned(`custom dates ${width}`, ['[name=from]', '[name=to]', '[type=submit]']);
          await shot(owner, `admin-dates-${width}`);
        }
        if (id === 'files' && !phone) {
          let release;
          holdFiles = new Promise((resolve) => { release = resolve; });
          await p.click('[data-files-page]');
          await pinned('file check', ['[data-files-stop]']);
          await p.click('[data-files-stop]');
          holdFiles = null;
          release();
          await p.waitForSelector('[data-files-progress]', { state: 'hidden' });
        }
      }
      await go(owner, '#/admin/announcements/moderation');
      await p.locator('.admin-sticky h1', { hasText: 'Reported comments' }).waitFor();
      await pinned(`moderation ${width}`, ['.admin-category']);
      await go(owner, `#/admin/announcements/view/${news.id}`);
      await pinned(`detail ${width}`, ['.community-back', 'h1', '[data-manage-action=unpublish]']);
      await shot(owner, `admin-detail-${width}`);
    }
    for (const id of ['settings', 'health']) {
      await tab(id);
      await p.waitForSelector('.admin-heading');
      assert.equal(await p.locator('.admin-sticky').count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log('Admin header browser checks passed.');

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
