// Run with a local Vite server: node tests/community.browser.cjs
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
const OUTPUT = process.env.LEARNIUM_TEST_OUTPUT || path.join(os.tmpdir(), 'learnium-community');
const load = (file) => import(pathToFileURL(path.resolve(__dirname, file)).href);

(async () => {
  const worker = (await load('../workers/community/combined.js')).default;
  const { createDatabase, createGoogle } = await load('./helpers/community-service.mjs');
  const google = createGoogle();
  const env = { GOOGLE_CLIENT_SECRET: 'test-secret', ALLOWED_ORIGINS: new URL(BASE).origin, COMMUNITY_DB: createDatabase(), COMMUNITY_OWNER_EMAIL: 'owner@example.com' };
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
          const response = await worker.fetch(request, configured ? env : { ...env, COMMUNITY_DB: undefined });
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

  try {
    const alice = await device('alice');
    const bob = await device('bob', true);
    const owner = await device('owner');

    step('anonymous browsing and empty state');
    await bob.page.click('#nav-community');
    await bob.page.getByText('No Community challenges yet').waitFor();

    step('sign in and seed four disciplines');
    await signIn(alice);
    await alice.page.evaluate(async () => {
      const storage = await window.loadTestModule('/Learnium-2/src/core/db.js');
      const now = new Date().toISOString();
      const modules = [
        ['general-learning', 'English vocabulary'],
        ['chess', 'Chess fundamentals'],
        ['web-development', 'HTML and CSS projects'],
        ['rubiks-cube', 'Solve your first cube'],
      ];
      const challenges = [];
      const entries = [];
      modules.forEach(([moduleId, title], index) => {
        const id = `challenge-${moduleId}`;
        challenges.push({ id, moduleId, title, description: `A practical introduction to ${title.toLowerCase()}.`, objective: '', completed: false, sortOrder: index, createdAt: now, updatedAt: now });
        entries.push(
          { id: `${moduleId}-topic`, challengeId: id, parentId: null, type: 'item', title: 'Getting started', moduleId, sortOrder: 0, completed: false },
          { id: `${moduleId}-private`, challengeId: id, parentId: `${moduleId}-topic`, type: 'note', title: 'Private note', content: '<p>PRIVATE PERSONAL NOTE</p>', moduleId, sortOrder: 1, completed: false },
        );
      });
      entries.push(
        { id: 'general-lesson', challengeId: 'challenge-general-learning', parentId: 'general-learning-topic', type: 'lesson', title: 'Everyday words', content: '<p>Learn twenty useful words.</p>', moduleId: 'general-learning', sortOrder: 0, completed: true },
        { id: 'general-material', challengeId: 'challenge-general-learning', parentId: 'general-learning-topic', type: 'material', title: 'Word list', moduleId: 'general-learning', assetId: 'asset-1', fileName: 'words.txt', mimeType: 'text/plain', sortOrder: 2 },
        { id: 'chess-puzzle', challengeId: 'challenge-chess', parentId: 'chess-topic', type: 'puzzle', title: 'First moves', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', solutionPgn: '1. e4', moduleId: 'chess', sortOrder: 0 },
        { id: 'web-code', challengeId: 'challenge-web-development', parentId: 'web-development-topic', type: 'coding-workspace', title: 'My first page', moduleId: 'web-development', sortOrder: 0,
          web: { code: { mode: 'quick', files: [{ id: 'f1', path: 'index.html', content: '<h1>Hello</h1>' }], original: [], checkpoint: [], activeFileId: 'f1' } } },
        { id: 'cube-algorithm', challengeId: 'challenge-rubiks-cube', parentId: 'rubiks-cube-topic', type: 'cube-algorithm', title: 'Right-hand trigger', moduleId: 'rubiks-cube', sortOrder: 0,
          cube: { puzzle: '3x3', moves: "R U R' U'", familiarity: 'learned' } },
      );
      await storage.putMany({
        challenges, entries,
        sessions: [{ id: 'private-session', challengeId: 'challenge-general-learning', entryId: 'general-lesson', completedAt: now }],
        annotations: [{ id: 'private-annotation', challengeId: 'challenge-chess', entryId: 'chess-puzzle', kind: 'comment', moveIndex: 0, text: 'PRIVATE CHESS COMMENT' }],
        settings: [{ key: 'general-learning-asset:challenge-general-learning:asset-1', value: { id: 'asset-1', challengeId: 'challenge-general-learning', entryId: 'general-material', fileName: 'words.txt', mimeType: 'text/plain', base64: btoa('apple\nbook') } }],
      });
    });

    step('publish from the challenge menu and grant permission');
    await alice.page.goto(BASE);
    await alice.page.waitForSelector('#new-challenge');
    await alice.page.waitForSelector('[data-challenge="challenge-general-learning"]');
    await alice.page.click('[data-challenge-menu="challenge-general-learning"]');
    await alice.page.click('[data-publish-community]');
    await alice.page.waitForSelector('.community-wizard [name=title]');
    await alice.page.click('.community-wizard button[type=submit]');
    await alice.page.waitForSelector('.community-selection');
    assert.equal(await alice.page.locator('[data-select="general-learning-private"]').isChecked(), false);
    assert.equal(await alice.page.locator('[data-select="general-lesson"]').isChecked(), true);
    await alice.page.uncheck('[data-select="general-learning-topic"]');
    assert.equal(await alice.page.locator('[data-select="general-lesson"]').isChecked(), false);
    await alice.page.check('[data-select="general-lesson"]');
    assert.equal(await alice.page.locator('[data-select="general-learning-topic"]').isChecked(), true);
    assert.equal(await alice.page.locator('[data-select="general-learning-private"]').isChecked(), false);
    await alice.page.click('[data-all]');
    assert.equal(await alice.page.locator('[data-select]:not(:checked)').count(), 0, 'Select all includes notes');
    await alice.page.click('[data-default]');
    await screenshot(alice, 'publishing-content');
    await alice.page.click('.community-wizard button[type=submit]');
    await alice.page.waitForSelector('[name=consent]');
    await alice.page.fill('[name=identityName]', 'Alice Teacher');
    await screenshot(alice, 'publishing-preview');
    await alice.page.check('[name=consent]');
    await alice.page.click('.community-wizard button[type=submit]');
    await alice.page.waitForFunction(() => document.querySelector('.community-wizard button[type=submit]')?.textContent === 'Publish challenge');
    assert.equal(await alice.page.inputValue('[name=identityName]'), 'Alice Teacher');
    await alice.page.check('[name=consent]');
    await alice.page.click('.community-wizard button[type=submit]');
    await alice.page.waitForSelector('.community-detail');
    await alice.page.waitForSelector('.community-wizard', { state: 'detached' });
    assert((await alice.page.locator('.community-detail').innerText()).includes('Alice Teacher'));

    for (const moduleId of ['chess', 'web-development', 'rubiks-cube']) {
      step(`publish ${moduleId}`);
      await go(alice, `#/community/publish/challenge-${moduleId}`);
      await publishThroughUI(alice);
    }

    const publishedFiles = [...google.files.values()].filter((f) => f.appProperties?.learniumApp === 'learnium-2-community' && f.appProperties.kind === 'challenge');
    assert.equal(publishedFiles.length, 4);
    for (const file of publishedFiles) {
      assert(!file.content.includes('PRIVATE PERSONAL NOTE'));
      assert(!file.content.includes('PRIVATE CHESS COMMENT'));
      assert(!file.content.includes('private-session'));
    }

    step('official publication');
    await signIn(owner);
    await owner.page.evaluate(async () => {
      const storage = await window.loadTestModule('/Learnium-2/src/core/db.js');
      await storage.putMany({
        challenges: [{ id: 'official', moduleId: 'chess', title: 'Official chess course', description: 'Learn chess with Learnium.' }],
        entries: [{ id: 'official-entry', challengeId: 'official', parentId: null, type: 'item', title: 'The chessboard', moduleId: 'chess' }],
      });
    });
    await go(owner, '#/community/publish/official');
    await owner.page.waitForSelector('.community-wizard [name=title]');
    assert.equal(await owner.page.locator('.community-wizard [name=official]').count(), 0);
    await owner.page.reload();
    await owner.page.waitForSelector('[data-profile]');
    await go(owner, '#/admin');
    await owner.page.click('[data-official]');
    await owner.page.click('#modal-root form button[type=submit]');
    await publishThroughUI(owner, { official: true, grant: true });
    assert.match(new URL(owner.page.url()).hash, /^#\/admin\/challenge\//);

    step('discover, search, and filter');
    await bob.page.reload();
    await bob.page.waitForSelector('.community-card');
    await bob.page.getByRole('heading', { name: 'Official challenges' }).waitFor();
    assert.equal(await bob.page.locator('.community-card').count(), 5);
    await screenshot(bob, 'discover-mobile');
    await go(alice, '#/community');
    await alice.page.waitForSelector('.community-card');
    await screenshot(alice, 'discover-desktop');
    for (const view of ['list', 'table', 'grid']) {
      await alice.page.click(`[data-view-choice="${view}"]`);
      assert.equal(await alice.page.locator('.community-card [data-quick-open]').first().isVisible(), true);
      assert.equal(await alice.page.locator('.community-grid > .view-table-head').first().isVisible(), view === 'table');
      if (view !== 'grid') await screenshot(alice, `discover-${view}`);
    }
    assert.equal(await alice.page.locator('.community-search [name=category]').isVisible(), true);
    assert.equal(await bob.page.locator('.community-search [name=module]').isVisible(), false);
    await bob.page.click('[data-toggle-filters]');
    await bob.page.selectOption('.community-search [name=module]', 'chess');
    await bob.page.waitForFunction(() => document.querySelectorAll('.community-card').length === 2);
    await bob.page.fill('.community-search [name=q]', 'fundamentals');
    await bob.page.waitForFunction(() => document.querySelectorAll('.community-card').length === 1);
    await bob.page.click('.community-card [data-quick-open]');
    await bob.page.waitForSelector('.community-detail');

    step('preview and add without signing in');
    await bob.page.click('[data-detail-tab=syllabus]');
    await bob.page.waitForSelector('.community-preview-entry');
    await bob.page.locator('.community-preview-entry').filter({ hasText: 'First moves' }).locator('summary').click();
    await bob.page.click('[data-reaction=like]');
    await bob.page.getByRole('heading', { name: 'Sign in to Community' }).waitFor();
    await bob.page.click('#modal-root [data-cancel]');
    await bob.page.click('[data-add]');
    await bob.page.getByRole('heading', { name: 'Challenge added' }).waitFor();
    await bob.page.click('[data-open-added]');
    await bob.page.waitForFunction(() => !document.querySelector('.community-page'));
    assert(!(await bob.page.locator('#app').innerText()).includes('Unable to open challenge'));

    step('sign in, react, and comment');
    const listings = env.COMMUNITY_DB.sqlite.prepare('SELECT id, title, module_id FROM community_listings').all();
    const chess = listings.find((l) => l.title === 'Chess fundamentals');
    await go(bob, '#/community');
    await bob.page.waitForSelector('.community-search');
    await bob.page.click('[data-signin]');
    await bob.page.click('#modal-root [data-signin]');
    await accountTest.finishSignIn(bob.page);
    await go(bob, '#/community');
    await bob.page.waitForSelector('[data-profile]');
    await go(bob, `#/community/challenge/${chess.id}`);
    await bob.page.waitForSelector('[data-reaction=like]');
    await bob.page.click('[data-reaction=like]');
    await bob.page.waitForSelector('[data-reaction=like][aria-pressed=true]');
    await bob.page.click('[data-reaction=favourite]');
    await bob.page.waitForSelector('[data-reaction=favourite][aria-pressed=true]');
    await bob.page.click('[data-detail-tab=comments]');
    await bob.page.fill('[data-comment-form] textarea', 'Very useful <script>alert(1)</script>');
    await bob.page.fill('[data-comment-form] [name=identityName]', 'Bob');
    await bob.page.click('[data-comment-form] button[type=submit]');
    await bob.page.locator('.community-comment').getByText('Very useful <script>alert(1)</script>').waitFor();

    await go(alice, `#/community/challenge/${chess.id}`);
    await alice.page.waitForSelector('[data-detail-tab=comments]');
    await alice.page.click('[data-detail-tab=comments]');
    await alice.page.click('[data-comment-action=reply]');
    await alice.page.fill('#modal-root textarea', 'Glad it helps!');
    await alice.page.click('#modal-root button[type=submit]');
    await alice.page.getByText('Glad it helps!').waitFor();

    step('copy remaining disciplines into another profile');
    const secondProfile = await moduleCall(bob, 'core/profiles.js', 'createProfile', 'Second learner');
    const secondId = typeof secondProfile === 'string' ? secondProfile : secondProfile.id;
    for (const listing of listings.filter((l) => l.module_id !== 'chess' || l.title === 'Official chess course')) {
      await go(bob, `#/community/challenge/${listing.id}`);
      await bob.page.waitForFunction((title) => document.querySelector('.community-detail h1')?.textContent === title, listing.title);
      await bob.page.click('[data-add]');
      await bob.page.waitForSelector('#modal-root [name=profile]');
      await bob.page.click('#modal-root button[type=submit]');
      await bob.page.getByRole('heading', { name: 'Challenge added' }).waitFor();
      await bob.page.click('[data-open-added]');
      await bob.page.waitForFunction(() => !document.querySelector('.community-page'));
      await bob.page.waitForTimeout(300);
      assert(!(await bob.page.locator('#app').innerText()).includes('Unable to open challenge'), listing.title);
    }
    await go(bob, `#/community/challenge/${chess.id}`);
    await bob.page.waitForSelector('[data-another]');
    await bob.page.click('[data-another]');
    await bob.page.selectOption('#modal-root [name=profile]', secondId);
    await bob.page.waitForFunction(() => !document.querySelector('#modal-root button[type=submit]')?.disabled);
    await bob.page.click('#modal-root button[type=submit]');
    await bob.page.getByRole('heading', { name: 'Challenge added' }).waitFor();
    await bob.page.click('[data-close-added]');
    const otherCopies = await moduleCall(bob, 'core/profile-bridge.js', 'callProfile', secondId, 'communityCopies', chess.id);
    assert.equal(otherCopies.length, 1);

    step('verify copied data and backup');
    const copied = await db(bob);
    assert.equal(copied.challenges.length, 5);
    assert(copied.challenges.every((c) => c.community?.listingId));
    assert(copied.challenges.every((c) => ['official', 'community'].includes(c.community.source)));
    assert(copied.entries.every((e) => !e.completed));
    const general = copied.challenges.find((c) => c.moduleId === 'general-learning');
    assert(copied.settings.some((s) => s.key.startsWith('general-learning-asset:') && s.value.challengeId === general.id));
    const backup = await moduleCall(bob, 'core/backup.js', 'createBackupPayload');
    assert.equal(backup.data.challenges.length, 5);

    step('republishing restriction');
    await go(bob, `#/community/publish/${general.id}`);
    await bob.page.locator('.toast').filter({ hasText: 'personal learning only' }).waitFor();

    step('update publication');
    await go(alice, '#/community/published');
    await alice.page.waitForSelector(`[data-publication="${chess.id}"]`);
    await alice.page.click(`[data-publication="${chess.id}"] [data-manage=edit]`);
    await alice.page.fill('#modal-root [name=description]', 'Updated description for chess learners.');
    await alice.page.click('#modal-root button[type=submit]');
    await alice.page.waitForSelector('#modal-root .dialog', { state: 'detached' });
    await alice.page.click(`[data-publication="${chess.id}"] [data-manage=update]`);
    await alice.page.click('#modal-root form button[type=submit]');
    await publishThroughUI(alice, { title: 'Chess fundamentals, second edition' });
    await go(bob, '#/community/favourites');
    await bob.page.waitForSelector('.community-card');
    await bob.page.dblclick('.community-card-open');
    await bob.page.getByText('A newer version is available.').waitFor();

    step('report and moderate');
    await bob.page.click('[data-report]');
    await bob.page.selectOption('#modal-root [name=reason]', 'other');
    await bob.page.fill('#modal-root [name=details]', 'Please check this challenge.');
    await bob.page.click('#modal-root button[type=submit]');
    await bob.page.waitForSelector('#modal-root .dialog', { state: 'detached' });
    await go(owner, '#/admin');
    await owner.page.click('[data-admin-tab=reports]');
    await owner.page.getByText('Please check this challenge.').waitFor();
    await screenshot(owner, 'admin-reports');
    await owner.page.click('[data-report-action=dismiss]');
    await owner.page.click('#modal-root button[type=submit]');
    await owner.page.getByText('No reports here').waitFor();
    for (const tab of ['overview', 'official', 'listings', 'users', 'audit', 'settings']) {
      await owner.page.click(`[data-admin-tab="${tab}"]`);
      await owner.page.waitForSelector(`[data-admin-tab="${tab}"][aria-selected=true]`);
      await owner.page.waitForTimeout(150);
    }
    await owner.page.check('[data-settings] [name=requireReview]');
    await owner.page.click('[data-settings] button');
    await owner.page.locator('.toast').filter({ hasText: 'Community settings saved.' }).waitFor();

    step('unpublish, republish, and delete');
    await go(alice, `#/community/challenge/${chess.id}`);
    await alice.page.waitForSelector('[data-manage=unpublish]');
    await alice.page.click('[data-manage=unpublish]');
    await alice.page.click('[data-confirm]');
    await alice.page.waitForSelector('[data-manage=update]');
    await alice.page.waitForFunction(() => document.querySelector('[data-manage=update]')?.textContent === 'Republish');
    await alice.page.click('[data-manage=update]');
    await alice.page.click('[data-saved]');
    await alice.page.waitForSelector('.community-wizard [name=title]');
    await publishThroughUI(alice);
    await alice.page.getByText('Awaiting review').first().waitFor();

    await owner.page.click('[data-admin-tab=listings]');
    await owner.page.waitForSelector(`[data-moderate=approve][data-id="${chess.id}"]`);
    await owner.page.click(`[data-moderate=approve][data-id="${chess.id}"]`);
    await owner.page.click('#modal-root button[type=submit]');
    await owner.page.waitForSelector(`[data-moderate=hide][data-id="${chess.id}"]`);

    await alice.page.reload();
    await alice.page.waitForSelector('[data-manage=delete]');
    await alice.page.click('[data-manage=delete]');
    await alice.page.click('[data-confirm]');
    await alice.page.waitForURL('**/#/community/published');
    const retained = await db(bob);
    assert(retained.challenges.some((c) => c.community?.listingId === chess.id));

    await go(bob, '#/community/favourites');
    await bob.page.getByText('Challenge no longer available').waitFor();
    await bob.page.click('[data-remove-favourite]');
    await bob.page.getByText('No favourites yet').waitFor();

    step('home page, dark theme, and narrow screens');
    await bob.page.click('#nav-my-challenges');
    await bob.page.click('[data-view-choice="list"]');
    await bob.page.waitForSelector('.challenge-community-source');
    assert.equal(new URL(bob.page.url()).hash, '');
    await screenshot(bob, 'home-mobile');
    await bob.page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await bob.page.click('#nav-community');
    await bob.page.waitForSelector('.community-card');
    await screenshot(bob, 'discover-mobile-dark');
    for (const width of [320, 390, 768, 1440]) {
      await bob.page.setViewportSize({ width, height: 844 });
      const overflow = await bob.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(overflow, false, `Horizontal overflow at ${width}px`);
    }

    step('service unavailable');
    configured = false;
    await bob.page.reload();
    await bob.page.getByRole('heading', { name: 'Community is not available yet' }).waitFor();
    await bob.page.click('#nav-my-challenges');
    await bob.page.waitForSelector('#new-challenge');

    assert.deepEqual(errors, []);
    console.log('ALL COMMUNITY TESTS PASSED');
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
