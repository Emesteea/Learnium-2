// Run with a local Vite server: node tests/announcements.browser.cjs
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
const OUTPUT = process.env.LEARNIUM_TEST_OUTPUT || path.join(os.tmpdir(), 'learnium-announcements');
const load = (file) => import(pathToFileURL(path.resolve(__dirname, file)).href);

(async () => {
  const worker = (await load('../workers/community/combined.js')).default;
  const { createDatabase, createGoogle } = await load('./helpers/community-service.mjs');
  const google = createGoogle();
  google.addUser('developer');
  google.addUser('admin');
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
  let oldWorker = false;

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
            body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postDataBuffer(),
          });
          if (oldWorker && url.pathname.startsWith('/community/')) {
            const cors = { 'access-control-allow-origin': new URL(BASE).origin, 'access-control-allow-headers': 'Authorization, Content-Type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
            if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
            if (url.pathname.startsWith('/community/announcement-feed')) {
              const signed = Boolean(headers.authorization);
              return route.fulfill({ status: signed ? 404 : 401, headers: cors, contentType: 'application/json',
                body: JSON.stringify(signed ? { error: 'not_found', message: 'Unknown Community address.' } : { error: 'sign_in_required', message: 'Sign in with Google.' }) });
            }
            if (url.pathname === '/community/health') {
              return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ ok: true, configured: true, version: 3 }) });
            }
          }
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
            body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postDataBuffer(),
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

  const step = (message) => console.log('STEP', message);
  const until = async (check) => {
    for (let i = 0; i < 50; i++) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error('Condition was not met.');
  };
  const screenshot = (d, name) => d.page.screenshot({ path: path.join(OUTPUT, `${name}.png`), fullPage: true });
  const go = async (d, hash) => {
    await d.page.evaluate((value) => { location.hash = value; }, hash);
  };
  async function signIn(d) {
    await d.page.click('#nav-community');
    await d.page.waitForSelector('.community-search');
    await d.page.click('[data-signin]');
    await d.page.click('#modal-root [data-signin]');
    await accountTest.finishSignIn(d.page, { connectDrive: ['owner', 'admin'].includes(d.name) });
    await d.page.evaluate(() => { location.hash = '#/community'; });
    await d.page.waitForSelector('[data-profile]');
  }
  const call = (d, endpoint, body) => d.page.evaluate(async ({ endpoint, body }) => {
    const { api } = await window.loadTestModule('/Learnium-2/src/core/community/api.js');
    return api(endpoint, body === undefined ? {} : { method: 'POST', body });
  }, { endpoint, body });
  const noOverflow = async (d) => {
    const result = await d.page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth }));
    assert(result.width <= result.viewport + 1, `Horizontal overflow: ${result.width} > ${result.viewport}`);
  };
  // Scrolls down and checks that a control stays in view.
  const staysInView = async (d, selector, name, y = 500) => {
    await d.page.evaluate((top) => { document.querySelector('#app > *').style.minHeight = '2400px'; window.scrollTo(0, top); }, y);
    await d.page.waitForTimeout(200);
    const box = await d.page.locator(selector).boundingBox();
    assert(box && box.y >= 0 && box.y + box.height <= d.page.viewportSize().height + 1, `${selector} stays in view: ${JSON.stringify(box)}`);
    await d.page.screenshot({ path: path.join(OUTPUT, `pinned-${name}.png`) });
    await d.page.evaluate(() => { document.querySelector('#app > *').style.minHeight = ''; window.scrollTo(0, 0); });
  };
  const badge = async (d, count) => {
    await d.page.waitForFunction((count) => {
      const b = document.querySelector('[data-announcement-count]');
      return count === 0 ? (!b || b.hidden) : (b && !b.hidden && b.textContent === String(count));
    }, count);
  };
  const localFuture = (hours) => {
    const d = new Date(Date.now() + hours * 3600000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  const fixtures = fs.mkdtempSync(path.join(os.tmpdir(), 'learnium-announcement-media-'));
  const { execFileSync } = require('child_process');

  try {
    const image = path.join(fixtures, 'image.png');
    const vertical = path.join(fixtures, 'vertical.webm');
    const landscape = path.join(fixtures, 'landscape.mp4');
    const attachment = path.join(fixtures, 'notes.txt');
    fs.writeFileSync(attachment, 'Announcement attachment');
    const pdf = path.join(fixtures, 'Terms & Conditions (v2).pdf');
    const pdfBytes = Buffer.alloc(5 * 1024 * 1024, 0x20);
    pdfBytes.write('%PDF-1.4\n');
    fs.writeFileSync(pdf, pdfBytes);
    const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    ff(['-f', 'lavfi', '-i', 'color=c=purple:s=320x180', '-frames:v', '1', image]);
    ff(['-f', 'lavfi', '-i', 'color=c=blue:s=90x160:d=1', '-c:v', 'libvpx', vertical]);
    ff(['-f', 'lavfi', '-i', 'color=c=green:s=160x90:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', landscape]);

    const owner = await device('owner');
    const alice = await device('alice', true);
    const developer = await device('developer');
    const moderator = await device('moderator');
    const admin = await device('admin');

    step('sign in and assign team roles');
    for (const d of [owner, alice, developer, moderator, admin]) {
      await signIn(d);
      d.user = (await call(d, '/me')).user;
    }
    await call(owner, `/admin/users/${developer.user.id}`, { action: 'role', role: 'developer' });
    await call(owner, `/admin/users/${moderator.user.id}`, { action: 'role', role: 'moderator' });

    await go(owner, '#/admin');
    await owner.page.getByRole('button', { name: 'Users and team' }).or(owner.page.getByRole('tab', { name: 'Users and team' })).first().click();
    await owner.page.locator(`[data-user-action="role"][data-id="${admin.user.id}"]`).first().click();
    await owner.page.selectOption('#modal-root [name=role]', 'administrator');
    await owner.page.click('#modal-root button[type=submit]');
    await owner.page.waitForSelector('#modal-root form', { state: 'detached' });
    assert.equal((await call(admin, '/me')).user.role, 'administrator');
    await go(admin, '#/admin');
    await admin.page.getByText('Official challenges', { exact: true }).first().waitFor();

    step('Community discovery, official and community tabs');
    const db = env.COMMUNITY_DB.sqlite;
    const now = new Date().toISOString();
    for (let i = 1; i <= 12; i++) {
      const official = i <= 4;
      db.prepare(`INSERT INTO community_listings (id,owner_id,title,description,module_id,category,difficulty,language,source,status,file_id,checksum,size,entry_count,created_at,updated_at,published_at)
        VALUES (?,?,?,?,?,?,?,?,?,'published',?,?,?,?,?,?,?)`).run(
        `listing-${i}`, official ? owner.user.id : alice.user.id,
        `${official ? 'Official' : 'Learner'} challenge ${i}`, 'Practise and learn.', 'chess', 'Games and puzzles',
        'beginner', 'English', official ? 'official' : 'community', `file-${i}`, 'checksum', 10, 1, now, now, now);
    }
    for (const d of [owner, alice]) {
      await go(d, '#/community');
      await d.page.reload();
      await d.page.waitForSelector('[data-browse-section="official"] [data-card]');
      assert.equal(await d.page.locator('[data-browse-section="official"] [data-card]').count(), 3);
      assert.equal(await d.page.locator('[data-browse-section="community"] [data-card]').count(), 6);
      assert.deepEqual(await d.page.locator('[data-browse-section]').evaluateAll((nodes) => nodes.map((n) => n.dataset.browseSection)), ['official', 'community']);
      assert.match(await d.page.locator('.community-card-official .official').first().innerText(), /Official/);
      await noOverflow(d);
      await screenshot(d, `community-${d.name}`);
      await staysInView(d, '.page-sticky .community-search [name=q]', `community-${d.name}`, 250);
      await d.page.click('.community-tabs a[href="#/community/official"]');
      await d.page.waitForFunction(() => document.querySelectorAll('[data-browse-section="official"] [data-card]').length === 4);
      assert.equal(await d.page.locator('[data-browse-section="community"]').count(), 0);
      await d.page.click('.community-tabs a[href="#/community/challenges"]');
      await d.page.waitForFunction(() => document.querySelectorAll('[data-browse-section="community"] [data-card]').length === 8);
      assert.equal(await d.page.locator('.community-card-official').count(), 0);
      await d.page.fill('.community-search [name=q]', 'challenge 12');
      await d.page.waitForFunction(() => document.querySelectorAll('[data-card]').length === 1);
      await d.page.click('.community-tabs a[href="#/community/official"]');
      await d.page.getByText('No challenges match your search').waitFor();
      assert.equal(await d.page.inputValue('.community-search [name=q]'), 'challenge 12');
      await d.page.locator('[data-reset]').click();
      await d.page.waitForFunction(() => document.querySelectorAll('[data-card]').length === 4);
    }
    await alice.page.locator('[data-card] .community-favourite').first().click();
    await alice.page.waitForSelector('[data-card] .community-favourite.is-active');
    await go(alice, '#/community/favourites');
    await alice.page.waitForSelector('.community-card-official');

    step('existing announcements and unread navigation');
    const legacy = await call(owner, '/admin/announcements', { title: 'Earlier banner', body: 'This announcement existed before.', kind: 'info' });
    await owner.page.evaluate(() => window.dispatchEvent(new Event('learnium-announcements-changed')));
    await badge(owner, 1);
    assert.equal(await owner.page.evaluate(() => document.querySelector('#nav-community').nextElementSibling.id), 'nav-announcements');
    await owner.page.click('#nav-announcements');
    await owner.page.getByRole('heading', { name: 'Earlier banner' }).waitFor();
    assert.equal(await owner.page.getAttribute('#nav-announcements', 'aria-current'), 'page');
    await staysInView(owner, '.page-sticky [data-search] [name=q]', 'feed');

    step('owner publishes combined content');
    assert.equal(await owner.page.locator('.announcements-page .community-tabs').count(), 0);
    assert.equal(await owner.page.locator('a[href="#/announcements/new"]').count(), 0);
    await go(owner, '#/announcements/new');
    const p = owner.page;
    await p.waitForSelector('[data-format=media]');
    await screenshot(owner, 'format-choice');
    await p.click('[data-format=media]');
    await p.waitForSelector('[data-composer]');
    await p.fill('[data-composer] [name=title]', 'Welcome to the new Learnium');
    await p.fill('[data-rich-editor="body"]', 'We have added a dedicated place for news.');
    const add = async (type) => {
      await p.click(`[data-add="${type}"]`);
      return p.locator('[data-editor-block]').last();
    };
    p.on('dialog', (dialog) => dialog.accept());
    if (await p.locator('[data-connect-owner]').count()) {
      await p.click('[data-connect-owner]');
      await p.getByText('Your unsaved announcement was restored.', { exact: false }).waitFor({ timeout: 30000 });
      assert.equal(await p.inputValue('[data-composer] [name=title]'), 'Welcome to the new Learnium');
      assert.equal((await call(owner, '/announcement-feed/manage')).storage.ownerDrive, true);
    }
    let block = await add('image');
    await block.locator('[data-upload]').setInputFiles(image);
    await p.waitForFunction(() => document.querySelector('[data-editor-block] [data-upload-status]')?.textContent.includes('image.png'));
    await p.locator('[data-editor-block]').nth(0).locator('[data-rich-editor="caption"]').fill('A picture of the update');

    block = await add('video');
    await block.locator('[data-upload]').setInputFiles(vertical);
    await p.waitForFunction(() => [...document.querySelectorAll('[data-upload-status]')].some((n) => n.textContent.includes('vertical.webm')));
    await p.locator('[data-editor-block]').nth(1).locator('[data-rich-editor="caption"]').fill('Vertical video caption');

    block = await add('video');
    await block.locator('[data-upload]').setInputFiles(landscape);
    await p.waitForFunction(() => [...document.querySelectorAll('[data-upload-status]')].some((n) => n.textContent.includes('landscape.mp4')));

    block = await add('poll');
    await block.locator('[data-field=question]').fill('What should we add next?');
    await block.locator('[data-option="0"]').fill('More lessons');
    await block.locator('[data-option="1"]').fill('More games');

    block = await add('qa');
    await block.locator('[data-add-entry]').click();
    block = p.locator('[data-editor-block]').last();
    await block.locator('[data-entry-field=question]').fill('Is Learnium free?');
    await block.locator('[data-rich-editor="answer-0"]').fill('Yes, Learnium is free.');

    block = await add('file');
    await block.locator('[data-upload]').setInputFiles(attachment);
    await p.waitForFunction(() => [...document.querySelectorAll('[data-upload-status]')].some((n) => n.textContent.includes('notes.txt')));
    await p.locator('[data-editor-block]').last().locator('[data-rich-editor="caption"]').fill('Downloadable notes');

    block = await add('link');
    await block.locator('[data-field=url]').fill('https://example.com/news');
    await block.locator('[data-field=label]').fill('Read more news');

    block = await add('text');
    await block.locator('[data-rich-editor="text"]').fill('More details about the update.');

    block = await add('callout');
    await block.locator('[data-rich-editor="text"]').fill('Save your work before updating.');

    await p.click('[data-preview]');
    await p.locator('#modal-root').getByRole('heading', { name: 'Welcome to the new Learnium' }).waitFor();
    await p.click('#modal-root [data-close]');
    await screenshot(owner, 'composer-desktop');
    await staysInView(owner, '[data-save=release]', 'composer', 0);
    await p.click('[data-save=release]');
    await p.waitForSelector('.announcement-article');
    const richId = decodeURIComponent((await p.evaluate(() => location.hash)).split('/').pop());
    const rich = (await call(owner, `/announcement-feed/${richId}`)).announcement;
    assert.equal(rich.status, 'published');
    assert.equal(rich.endsAt, null);
    assert.equal(rich.blocks.length, 9);
    assert.equal(rich.format, 'media');
    assert(rich.blocks.filter((b) => b.media).every((b) => b.media.storage === 'owner'));
    await p.waitForSelector('.announcement-article .announcement-media img');
    await screenshot(owner, 'detail-desktop');

    step('guest opens a direct announcement link');
    const guest = await device('guest', true);
    await guest.page.evaluate(() => localStorage.removeItem('learnium2-session'));
    await guest.page.goto('about:blank');
    await guest.page.goto(`${BASE}#/announcements/view/${encodeURIComponent(richId)}`);
    await guest.page.waitForSelector('.announcement-article');
    assert.equal(await guest.page.evaluate(() => JSON.parse(localStorage.getItem('learnium2-session'))?.mode), 'guest');
    assert.equal(await guest.page.locator('.announcement-media.is-vertical').count(), 1);
    assert.equal(await guest.page.locator('.announcement-media.is-landscape').count(), 1);
    await guest.page.locator('.announcement-media.is-vertical [data-load-media]').click();
    await guest.page.waitForSelector('.announcement-media.is-vertical video');
    await guest.page.locator('.announcement-media.is-landscape [data-load-media]').click();
    await guest.page.waitForSelector('.announcement-media.is-landscape video');
    const downloadPromise = guest.page.waitForEvent('download');
    await guest.page.click('[data-download-media]');
    const download = await downloadPromise;
    assert.equal(download.suggestedFilename(), 'notes.txt');
    assert.equal(await guest.page.getAttribute('.announcement-link', 'href'), 'https://example.com/news');
    await guest.page.locator('.announcement-article [data-reaction=like]').click();
    await guest.page.locator('#modal-root [data-signin]').waitFor();
    await guest.page.click('#modal-root [data-close]');
    await noOverflow(guest);
    await screenshot(guest, 'detail-mobile');

    step('signed-in mobile learner interacts');
    await go(alice, '#/announcements');
    await alice.page.waitForSelector('.announcement-feed [data-announcement]');
    await badge(alice, 2);
    await alice.page.locator(`[data-announcement="${richId}"] h2 a`).click();
    await alice.page.waitForSelector('.announcement-article');
    await badge(alice, 1);
    await alice.page.click('[data-reaction=like]');
    await alice.page.waitForSelector('[data-reaction=like][aria-pressed=true]');
    await alice.page.locator('[data-vote-option]').first().click();
    await alice.page.waitForSelector('.announcement-poll-option.is-selected');

    const commentForm = alice.page.locator('[data-thread=comment] form');
    await commentForm.locator('[name=body]').fill('This is a helpful update.');
    await commentForm.locator('summary').click();
    await commentForm.locator('[name=anonymous]').check();
    await commentForm.locator('[type=submit]').click();
    await alice.page.getByText('This is a helpful update.').waitFor();

    const questionForm = alice.page.locator('[data-thread=question] form');
    await questionForm.locator('[name=body]').fill('When will more lessons arrive?');
    await questionForm.locator('summary').click();
    await questionForm.locator('[name=anonymous]').check();
    await questionForm.locator('[type=submit]').click();
    await alice.page.getByText('When will more lessons arrive?').waitFor();
    await noOverflow(alice);

    await go(owner, '#/announcements');
    await go(owner, `#/announcements/view/${richId}`);
    await p.waitForSelector('.announcement-article');
    assert.equal(await p.locator('[data-manage-action]').count(), 0);
    await p.locator('[data-thread=question] .announcement-comment').waitFor();
    assert.equal(await p.locator('[data-comment-action=answer], [data-comment-action=delete]').count(), 0);
    await go(owner, `#/admin/announcements/view/${richId}`);
    await p.locator('[data-comment-action=answer]').click();
    await p.fill('#modal-root [name=text]', 'Next week.');
    await p.click('#modal-root button[type=submit]');
    await p.getByText('Next week.').waitFor();

    await alice.page.locator('[data-thread=comment] [data-comment-action=edit]').click();
    await alice.page.fill('#modal-root [name=text]', 'Please review this comment.');
    await alice.page.click('#modal-root button[type=submit]');
    await alice.page.getByText('Please review this comment.').waitFor();

    step('developer drafts and administrator approval');
    await go(developer, '#/announcements/new');
    await developer.page.click('[data-format=message]');
    await developer.page.waitForSelector('[data-composer]');
    assert.equal(await developer.page.locator('[data-save=release]').count(), 0);
    await developer.page.fill('[data-composer] [name=title]', 'Developer update');
    await developer.page.fill('[data-rich-editor="body"]', 'A draft from a developer.');
    await developer.page.click('[data-save=submit]');
    await developer.page.waitForSelector('.announcement-article');
    const draftId = (await developer.page.evaluate(() => location.hash)).split('/').pop();
    assert.equal(await developer.page.evaluate(() => location.hash), `#/admin/announcements/view/${draftId}`);
    await go(admin, `#/admin/announcements/view/${draftId}`);
    await admin.page.click('[data-manage-action=reject]');
    await admin.page.fill('#modal-root [name=reason]', 'Please clarify the details.');
    await admin.page.click('#modal-root button[type=submit]');
    await admin.page.getByText('Please clarify the details.').waitFor();
    await developer.page.reload();
    await developer.page.getByText('Please clarify the details.').waitFor();
    await developer.page.click('[data-manage-action=submit]');
    await developer.page.waitForSelector('[data-manage-action=withdraw]');
    await admin.page.reload();
    await admin.page.click('[data-manage-action=approve]');
    await admin.page.waitForSelector('[data-manage-action=unpublish]');

    step('moderator reviews reported comments');
    await go(moderator, `#/announcements/view/${richId}`);
    await moderator.page.locator('[data-thread=comment] [data-comment-action=report]').click();
    await moderator.page.selectOption('#modal-root [name=reason]', 'spam');
    await moderator.page.click('#modal-root button[type=submit]');
    await moderator.page.waitForSelector('#modal-root form', { state: 'detached' });
    await go(moderator, '#/announcements/moderation');
    await moderator.page.click('[data-report-action=remove]');
    await moderator.page.getByText('No open reports').waitFor();

    step('schedule, edit, unpublish, and archive on mobile');
    await go(admin, '#/announcements/new');
    await admin.page.setViewportSize({ width: 390, height: 844 });
    await admin.page.click('[data-format=message]');
    await admin.page.waitForSelector('[data-composer]');
    await admin.page.fill('[data-composer] [name=title]', 'Scheduled maintenance');
    await admin.page.fill('[data-rich-editor="body"]', 'Maintenance will take place soon.');
    await admin.page.selectOption('[data-composer] [name=timing]', 'schedule');
    await admin.page.fill('[data-composer] [name=startsAt]', localFuture(2));
    await admin.page.selectOption('[data-composer] [name=expiration]', 'expire');
    await admin.page.fill('[data-composer] [name=endsAt]', localFuture(4));
    await noOverflow(admin);
    await screenshot(admin, 'composer-mobile');
    await admin.page.click('[data-save=release]');
    await admin.page.waitForSelector('.announcement-article');
    const scheduledId = (await admin.page.evaluate(() => location.hash)).split('/').pop();
    let scheduled = (await call(admin, `/announcement-feed/${scheduledId}`)).announcement;
    assert.equal(scheduled.status, 'scheduled');
    assert(scheduled.endsAt);
    await admin.page.click(`.announcement-detail a[href="#/admin/announcements/edit/${scheduledId}"]`);
    await admin.page.waitForSelector('[data-composer]');
    await admin.page.fill('[data-composer] [name=title]', 'Updated maintenance');
    await admin.page.selectOption('[data-composer] [name=timing]', 'now');
    await admin.page.selectOption('[data-composer] [name=expiration]', 'permanent');
    await admin.page.click('[data-save=save]');
    await admin.page.getByRole('heading', { name: 'Updated maintenance' }).waitFor();
    scheduled = (await call(admin, `/announcement-feed/${scheduledId}`)).announcement;
    assert.equal(scheduled.status, 'published');
    assert.equal(scheduled.endsAt, null);
    await admin.page.click('[data-manage-action=unpublish]');
    await admin.page.waitForSelector('[data-manage-action=publish]');
    await admin.page.click('[data-manage-action=archive]');
    await admin.page.waitForSelector('[data-manage-action=restore]');
    assert.equal((await call(admin, `/announcement-feed/${scheduledId}`)).announcement.status, 'archived');

    step('publisher Drive fallback');
    await go(owner, '#/announcements/manage');
    await p.waitForSelector('[data-owner-storage]');
    await p.uncheck('[data-owner-storage]');
    await p.waitForFunction(() => document.querySelector('.announcement-storage')?.textContent.includes('Publishers store new files'));
    await go(admin, '#/announcements/new');
    await admin.page.click('[data-format=media]');
    await admin.page.waitForSelector('[data-composer]');
    await admin.page.fill('[data-composer] [name=title]', 'Fallback media');
    await admin.page.click('[data-add=image]');
    await admin.page.locator('[data-upload]').setInputFiles(image);
    await admin.page.click('#modal-root [data-use]');
    await admin.page.waitForSelector('[data-connect]');
    admin.page.on('dialog', (dialog) => dialog.accept());
    await admin.page.click('[data-connect]');
    await admin.page.getByText('Your unsaved announcement was restored.', { exact: false }).waitFor({ timeout: 30000 });
    assert.equal(await admin.page.inputValue('[data-composer] [name=title]'), 'Fallback media');
    await admin.page.locator('[data-upload]').setInputFiles(image);
    await admin.page.click('#modal-root [data-use]');
    await admin.page.waitForFunction(() => document.querySelector('[data-upload-status]')?.textContent.includes('image.png'));
    await admin.page.click('[data-save=release]');
    await admin.page.waitForSelector('.announcement-article');
    const fallbackId = (await admin.page.evaluate(() => location.hash)).split('/').pop();
    assert.equal((await call(admin, `/announcement-feed/${fallbackId}`)).announcement.blocks[0].media.storage, 'publisher');

    await go(owner, '#/announcements/manage');
    await p.check('[data-owner-storage]');
    await p.waitForFunction(() => document.querySelector('.announcement-storage')?.textContent.includes('Your Google Drive is connected'));

    step('untitled media announcement with a PDF');
    await go(owner, '#/announcements/new');
    await p.click('[data-format=media]');
    await p.click('[data-add=image]');
    await p.locator('[data-upload]').setInputFiles(pdf);
    await p.locator('[data-upload-status]').getByText('This is a PDF', { exact: false }).waitFor();
    await p.click('[data-remove-block]');
    await p.click('[data-add=file]');
    await p.locator('[data-upload]').setInputFiles(pdf);
    await p.waitForFunction(() => document.querySelector('[data-upload-status]')?.textContent.includes('Terms & Conditions (v2).pdf'));
    await p.fill('[data-rich-editor="caption"]', 'Read the terms');
    await p.check('[data-composer] [name=banner]');
    await p.waitForSelector('[name=dismissible]');
    await p.uncheck('[name=dismissible]');
    await p.click('[data-save=release]');
    await p.waitForSelector('.announcement-article');
    const pdfId = (await p.evaluate(() => location.hash)).split('/').pop();
    const pdfAnnouncement = (await call(owner, `/announcement-feed/${pdfId}`)).announcement;
    assert.equal(pdfAnnouncement.title, '');
    assert.equal(pdfAnnouncement.dismissible, false);
    const pdfDownload = p.waitForEvent('download');
    await p.click('[data-download-media]');
    assert.equal((await pdfDownload).suggestedFilename(), 'Terms & Conditions (v2).pdf');
    const pdfTab = owner.context.waitForEvent('page');
    await p.click('[data-open-media]');
    const opened = await pdfTab;
    await until(() => opened.url().startsWith('blob:'));
    await opened.close();

    step('short note with formatting and a fixed banner');
    await go(owner, '#/announcements/new');
    await p.click('[data-format=note]');
    await p.click('[data-note-editor]');
    await p.keyboard.type('Remember to ');
    await p.click('[data-style=bold]');
    await p.keyboard.type('practise');
    await p.click('[data-style=bold]');
    await p.keyboard.press('Enter');
    await p.click('[data-style=italic]');
    await p.keyboard.type('every day');
    await p.click('[data-style=italic]');
    await p.click('[data-style=underline]');
    await p.keyboard.type('!');
    await p.uncheck('[name=dismissible]');
    await screenshot(owner, 'note-composer');
    await p.click('[data-save=release]');
    await p.waitForSelector('.announcement-article .announcement-note');
    const noteId = (await p.evaluate(() => location.hash)).split('/').pop();
    const note = (await call(owner, `/announcement-feed/${noteId}`)).announcement;
    assert.equal(note.body, 'Remember to practise\nevery day!');
    assert.deepEqual(note.formatting.filter((r) => r.bold).map((r) => r.text), ['practise']);
    assert(note.formatting.some((r) => r.italic && r.text.includes('every day')));
    assert(note.formatting.some((r) => r.underline && r.text === '!'));
    assert.equal(note.dismissible, false);
    await p.click(`.announcement-detail a[href="#/admin/announcements/edit/${noteId}"]`);
    await p.waitForSelector('[data-note-editor] strong');
    assert.equal(await p.isChecked('[name=dismissible]'), false);
    await p.click('[data-save=save]');
    await p.waitForSelector('.announcement-article .announcement-note');
    assert.deepEqual((await call(owner, `/announcement-feed/${noteId}`)).announcement.formatting, note.formatting);

    await go(alice, '#/modules');
    await alice.page.evaluate(() => window.dispatchEvent(new Event('learnium-announcements-changed')));
    const noteBanner = alice.page.locator('#app-announcements .app-announcement.is-note');
    await noteBanner.waitFor();
    assert.equal(await noteBanner.locator('a, button').count(), 0);
    assert.equal(await noteBanner.locator('strong').innerText(), 'practise');
    const summary = await call(alice, '/announcement-feed/summary');
    assert(summary.items.some((a) => a.id === noteId && !a.read));
    await badge(alice, summary.items.filter((a) => !a.read && a.format !== 'note').length);
    await screenshot(alice, 'note-banner-mobile');
    await noOverflow(alice);
    await go(alice, '#/announcements');
    const noteCard = alice.page.locator(`[data-announcement="${noteId}"]`);
    await noteCard.waitFor();
    assert.equal(await noteCard.locator('a').count(), 0);
    await noteCard.locator('[data-mark-read]:not([hidden])').waitFor();
    await noteCard.locator('.announcement-new').waitFor();
    assert.equal(await alice.page.locator(`[data-announcement="${pdfId}"] h2`).count(), 0);
    assert.match(await alice.page.locator(`[data-announcement="${pdfId}"]`).innerText(), /Read the terms/);
    assert.equal((await call(alice, `/announcement-feed/${noteId}`)).announcement.read, false);
    await noteCard.scrollIntoViewIfNeeded();
    await alice.page.screenshot({ path: path.join(OUTPUT, 'note-mark-read-mobile.png') });
    await noteCard.locator('[data-mark-read]').click();
    await until(async () => (await call(alice, `/announcement-feed/${noteId}`)).announcement.read);
    await noteCard.locator('[data-mark-read]').waitFor({ state: 'hidden' });
    await badge(alice, summary.items.filter((a) => !a.read && a.format !== 'note').length);

    step('mark all announcements as read');
    await go(alice, '#/announcements');
    await alice.page.waitForSelector('[data-read-all]:not([hidden])');
    await screenshot(alice, 'feed-mobile');
    await staysInView(alice, '.page-sticky [data-read-all]', 'feed-mobile');
    await noOverflow(alice);
    await alice.page.click('[data-read-all]');
    await badge(alice, 0);
    await alice.page.reload();
    await alice.page.waitForSelector('.announcement-feed [data-announcement]');
    await badge(alice, 0);

    step('sticky banners, closing, and notify again');
    const reminder = (await call(owner, '/announcement-feed', { format: 'message', title: 'Reminder', body: 'Finish your task', action: 'publish', banner: true })).announcement;
    const refresh = (d) => d.page.evaluate(() => window.dispatchEvent(new Event('learnium-announcements-changed')));
    const closeButton = (d) => d.page.locator(`[data-dismiss-announcement="${reminder.id}"]`);
    await go(alice, '#/modules');
    await refresh(alice);
    await closeButton(alice).waitFor();
    await badge(alice, 1);
    await alice.page.evaluate(() => window.scrollTo(0, 800));
    const sticky = await alice.page.evaluate(() => {
      const header = document.querySelector('#app-shell > header').getBoundingClientRect();
      const box = document.querySelector('#app-announcements').getBoundingClientRect();
      return { scrolled: scrollY, header: header.bottom, top: box.top, height: box.height, viewport: innerHeight };
    });
    assert(sticky.scrolled > 0);
    assert(Math.abs(sticky.top - sticky.header) < 2, JSON.stringify(sticky));
    assert(sticky.height <= sticky.viewport * 0.3 + 2);
    await alice.page.screenshot({ path: path.join(OUTPUT, 'sticky-banners-mobile.png') });
    await closeButton(alice).click();
    await closeButton(alice).waitFor({ state: 'detached' });
    await until(async () => (await call(alice, '/announcement-feed/summary')).items.find((a) => a.id === reminder.id).dismissed === reminder.updatedAt);
    await badge(alice, 1);
    await alice.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('learnium2-dismissed-announcements')).forEach((k) => localStorage.removeItem(k)));
    await alice.page.reload();
    await badge(alice, 1);
    await alice.page.waitForSelector('#app-announcements');
    assert.equal(await closeButton(alice).count(), 0);

    const edited = (await call(owner, `/announcement-feed/${reminder.id}/edit`, { format: 'message', title: 'Reminder', body: 'Finish your task today', action: 'save', revision: reminder.revision, banner: true })).announcement;
    await refresh(alice);
    await closeButton(alice).waitFor();
    assert.equal(await closeButton(alice).count(), 1);
    await closeButton(alice).click();
    await until(async () => (await call(alice, '/announcement-feed/summary')).items.find((a) => a.id === reminder.id).dismissed === edited.updatedAt);
    await go(alice, '#/announcements');
    await alice.page.click(`[data-mark-read="${reminder.id}"]`);
    await badge(alice, 0);
    await go(guest, '#/announcements');
    await guest.page.reload();
    await guest.page.click(`[data-mark-read="${reminder.id}"]`);
    await guest.page.locator(`[data-mark-read="${reminder.id}"]`).waitFor({ state: 'hidden' });

    await go(owner, `#/admin/announcements/view/${noteId}`);
    await owner.page.waitForSelector('[data-manage-action=unpublish]');
    assert.equal(await owner.page.locator('[data-manage-action=notify]').count(), 0);
    await go(owner, `#/admin/announcements/view/${reminder.id}`);
    await owner.page.click('[data-manage-action=notify]');
    await owner.page.click('#modal-root [data-confirm]');
    await until(async () => Boolean((await call(owner, `/announcement-feed/${reminder.id}`)).announcement.notifiedAt));
    await refresh(alice);
    await closeButton(alice).waitFor();
    await badge(alice, 1);
    await refresh(guest);
    await guest.page.locator(`[data-mark-read="${reminder.id}"]`).waitFor();
    await call(owner, `/announcement-feed/${reminder.id}/action`, { action: 'delete' });

    step('older Worker compatibility');
    oldWorker = true;
    for (const d of [guest, alice]) {
      await d.page.goto(`${BASE}#/announcements`);
      await d.page.reload();
      await d.page.getByText('Showing existing announcements.', { exact: false }).waitFor();
      await d.page.getByRole('heading', { name: 'Earlier banner' }).waitFor();
      await go(d, `#/announcements/view/${legacy.id}`);
      await d.page.getByRole('heading', { name: 'Earlier banner' }).waitFor();
      await noOverflow(d);
    }
    oldWorker = false;

    assert.deepEqual(errors, []);
    console.log('Announcements browser test passed.');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
    for (const context of browser.contexts()) {
      for (const page of context.pages()) {
        console.error('PAGE', page.url(), (await page.locator('body').innerText().catch(() => '')).slice(0, 8000));
      }
    }
  } finally {
    global.fetch = realFetch;
    await browser.close();
    fs.rmSync(fixtures, { recursive: true, force: true });
  }
})();
