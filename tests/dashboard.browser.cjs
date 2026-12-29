// Run with a local Vite server: node tests/dashboard.browser.cjs
// Set DASHBOARD_SHOTS to a folder to save screenshots.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const { enterGuest } = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const SHOTS = process.env.DASHBOARD_SHOTS;

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : { args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.route('**/*', (route) => (new URL(route.request().url()).origin === new URL(BASE).origin ? route.continue() : route.abort()));
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(350); await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); } };
    const add = (list) => page.evaluate(async ([base, items]) => {
      const load = (path) => import(/* @vite-ignore */ `${base}src/${path}`);
      const { exampleChallenge } = await load('../tests/helpers/sample-challenge.mjs');
      const { prepareChallengeImport, saveChallengeImport } = await load('core/module-guide/import.js');
      const { default: modules } = await load('modules/registry.js');
      const { put } = await load('core/db.js');
      for (const { moduleId, ...values } of items) {
        const module = modules.find((item) => item.id === moduleId);
        const challenge = await saveChallengeImport(prepareChallengeImport(JSON.stringify(exampleChallenge(module)), module));
        await put('challenges', { ...challenge, ...values });
      }
      window.dispatchEvent(new Event('learnium-storage-data-changed'));
    }, [new URL(BASE).pathname, list]);
    const names = () => page.locator('.dashboard-module strong').allTextContents();
    const style = (selector, property) => page.locator(selector).first().evaluate((node, key) => getComputedStyle(node)[key], property);
    const tile = (title) => `.challenge-card:has(h2:text-is("${title}"), h3:text-is("${title}"))`;
    const fits = async (label) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${label} overflows`);

    await page.goto(BASE);
    await enterGuest(page, { dashboard: true });
    const nav = async (id) => { await page.click(`#nav-${id}`); await page.waitForSelector(`#nav-${id}.is-active`); };
    await page.waitForSelector('#empty-new-challenge');
    assert.equal(await page.locator('.global-dashboard').count(), 0, 'a blank profile has no statistics');
    assert.equal(await page.locator('.main-navigation a').first().getAttribute('id'), 'nav-dashboard');
    await shot('01-blank');
    await nav('dashboard');
    await page.waitForSelector('[data-dashboard-create]');
    await nav('my-challenges');

    await add([{ moduleId: 'chess', title: 'My chess' }]);
    await page.waitForSelector(tile('My chess'));
    assert.equal(await page.locator('.global-dashboard').count(), 0, 'My challenges has no dashboard');
    // A fresh start with challenges opens the Dashboard.
    await page.evaluate(() => sessionStorage.removeItem('learnium2-home-page'));
    await page.reload();
    await page.waitForSelector('.global-dashboard.is-single');
    assert.equal(await page.getAttribute('#nav-dashboard', 'aria-current'), 'page');
    assert.equal(await page.locator('.dashboard-module').count(), 0);
    assert.equal(await page.locator('.dashboard-ring:visible').count(), 1);
    await shot('02-single');
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.locator('.dashboard-ring:visible').count(), 0);
    await fits('single module on a phone');
    await shot('03-single-phone');
    await page.setViewportSize({ width: 1440, height: 1000 });

    const copy = (source, name) => ({ listingId: `listing-${name}`, title: name, creatorName: name, version: 1, ...(source ? { source } : {}) });
    await add([
      { moduleId: 'general-learning', title: 'My history', pinned: true, targetDate: '2020-01-01' },
      { moduleId: 'web-development', title: 'My web', targetDate: new Date(Date.now() + 4 * 864e5).toISOString().slice(0, 10) },
      { moduleId: 'rubiks-cube', title: 'My cube' },
      { moduleId: 'chess', title: 'Shared chess', community: copy('community', 'Ana') },
      { moduleId: 'rubiks-cube', title: 'Shared cube', community: copy('', 'Ben') },
      { moduleId: 'chess', title: 'Official chess', community: copy('official', 'Learnium') },
      { moduleId: 'general-learning', title: 'Older official', community: copy('', 'Learnium') },
      { moduleId: 'chess', title: 'Finished official', completed: true, community: copy('official', 'Learnium') },
      { moduleId: 'web-development', title: 'Finished web', completed: true },
    ]);
    await page.evaluate(async (base) => {
      const { getAll, put } = await import(/* @vite-ignore */ `${base}src/core/db.js`);
      const owner = (await getAll('challenges')).find((row) => row.title === 'My history');
      const entries = (await getAll('entries')).filter((row) => row.challengeId === owner.id);
      const entry = entries.find((row) => row.type === 'quiz') || entries.find((row) => row.type !== 'item');
      await put('entries', { ...entry, completed: true });
      for (const [i, days] of [0, 0, 1, 2, 4, 5, 8, 9, 12].entries()) {
        const at = new Date(Date.now() - days * 864e5 - 60000).toISOString();
        await put('sessions', { id: `s${i}`, challengeId: owner.id, entryId: entry.id, kind: 'quiz', status: 'completed', startedAt: at, completedAt: at, durationSeconds: 300 + ((i * 7) % 5) * 420, total: 4, correct: 3, answers: [] });
      }
      window.dispatchEvent(new Event('learnium-storage-data-changed'));
    }, new URL(BASE).pathname);
    await page.waitForSelector('.dashboard-recent li');
    assert.match(await page.textContent('.dashboard-activity'), /3 days/);
    assert.equal(await page.locator('.dashboard-attention .is-overdue').count(), 1);
    assert.equal(await page.locator('.dashboard-attention .is-upcoming').count(), 1);
    assert.equal(await page.locator('[data-dashboard-row]').count(), 8);
    await shot('04-dashboard');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await shot('04-dashboard-dark');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    assert.deepEqual((await names()).sort(), ['Chess', 'General', "Rubik's Cube", 'Web Development']);
    assert.equal(await page.locator('.dashboard-module .dashboard-ring:visible').count(), 4);
    assert.equal(await page.locator('.dashboard-module-bar:visible').count(), 0);

    // A row opens its challenge with the overview folded, and going back returns to My challenges.
    await page.locator('[data-dashboard-row]', { hasText: 'My history' }).locator('td').nth(2).dblclick();
    await page.waitForSelector('.syllabus-progress');
    assert.equal(await page.locator('.module-dashboard').isVisible(), false);
    assert.equal(await page.textContent('.compact-progress-value'), await page.textContent('.module-dashboard .dashboard-ring span'));
    await shot('04-challenge-folded');
    await page.click('.syllabus-progress > summary');
    await page.waitForSelector('.module-dashboard');
    await page.click('[data-mark]');
    await page.waitForSelector('[data-mark].is-complete');
    await page.waitForSelector('.syllabus-progress[open]');
    await page.click('[data-back]');
    await page.waitForSelector(tile('Older official'));

    assert.equal(await style(tile('My chess'), 'borderLeftColor'), 'rgb(184, 134, 11)');
    assert.equal(await style(tile('My web'), 'borderLeftColor'), 'rgb(204, 109, 31)');
    assert.equal(await style(tile('My history'), 'borderTopColor'), await style(tile('My web'), 'borderTopColor'), 'pinned tiles keep the normal border');
    assert.equal(await page.locator(`${tile('My history')} .challenge-pin-badge`).count(), 1);
    assert.equal(await page.locator(`${tile('Shared cube')} .community-badge`).textContent(), 'Community');
    assert.equal(await style(tile('Shared chess'), 'borderTopWidth'), await style(tile('Shared chess'), 'borderLeftWidth'));
    for (const title of ['Official chess', 'Older official']) {
      assert.match(await page.locator(`${tile(title)} .community-badge`).textContent(), /Official/);
      assert.equal(await style(tile(title), 'borderTopColor'), 'rgb(91, 69, 173)');
    }
    assert.equal(await page.locator('.challenge-card .module-icon').count(), await page.locator('.challenge-card').count());
    await shot('04-tiles');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await shot('05-tiles-dark');

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await nav('dashboard');
      const bars = await page.$$eval('.dashboard-module-bar', (nodes) => nodes.map((node) => node.getBoundingClientRect()).map((box) => ({ y: box.y, width: box.width })));
      assert.equal(bars.length, 4);
      assert.ok(bars.every((bar, i) => bar.width > width * 0.7 && (!i || bar.y > bars[i - 1].y)), JSON.stringify(bars));
      assert.equal(await page.locator('.dashboard-module .dashboard-ring:visible').count(), 0);
      await fits(`${width}px`);
      assert.equal(await style('[data-dashboard-row]', 'display'), 'grid');
      await shot(`06-dashboard-dark-${width}`);
      await nav('my-challenges');
      await fits(`challenges at ${width}px`);
      assert.equal(await page.locator('#challenge-sort').isVisible(), false);
      await page.click('#challenge-controls-toggle');
      assert.equal(await page.locator('#challenge-sort').isVisible(), true);
      await page.click('#challenge-controls-toggle');
      const rows = await page.$$eval('.challenge-card', (cards) => cards.map((card) => ['.eyebrow', '[data-challenge-menu]'].map((selector) => card.querySelector(selector).getBoundingClientRect())).map(([label, menu]) => label.top < menu.bottom && menu.top < label.bottom));
      assert.ok(rows.every(Boolean), `the menu left the title row at ${width}px`);
      await shot(`06-phone-dark-${width}`);
    }
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await page.setViewportSize({ width: 390, height: 844 });
    await shot('07-phone');
    if (SHOTS) {
      await page.screenshot({ path: `${SHOTS}/07-phone-top.png` });
      for (const [name, title] of [['pinned', 'My history'], ['community', 'Shared cube']]) await page.locator(tile(title)).screenshot({ path: `${SHOTS}/07-phone-${name}.png` });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });

    await page.click('[data-view-choice="list"]');
    await page.evaluate(() => window.scrollTo(0, 400));
    await page.waitForTimeout(100);
    assert.ok(Math.abs((await page.locator('.home-sticky').boundingBox()).y) < 1, 'controls stay at the top');
    assert.ok((await page.locator('#new-challenge').boundingBox()).y >= 0, 'the heading stays with the controls');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('[data-challenge-tab="completed"]');
    await page.waitForSelector(tile('Finished official'));
    const green = await style(tile('Finished web'), 'backgroundColor');
    assert.equal(await style(tile('Finished official'), 'backgroundColor'), green);
    assert.equal(await style(tile('Finished official'), 'borderTopColor'), await style(tile('Finished web'), 'borderTopColor'));
    assert.equal(await page.locator(`${tile('Finished official')} .community-badge.official`).count(), 1);
    await shot('08-completed');
    await nav('dashboard');

    // Challenges from modules this version does not have still count as used.
    await page.evaluate(async (base) => {
      const { put } = await import(/* @vite-ignore */ `${base}src/core/db.js`);
      for (const id of ['mathematics', 'music', 'physics']) await put('challenges', { id: `x-${id}`, moduleId: id, title: `Old ${id}`, createdAt: '2020-01-01T00:00:00.000Z', updatedAt: '2020-01-01T00:00:00.000Z' });
      window.dispatchEvent(new Event('learnium-storage-data-changed'));
    }, new URL(BASE).pathname);
    await page.waitForSelector('#dashboard-show-all');
    assert.equal((await names()).length, 6);
    await page.click('#dashboard-show-all');
    assert.equal((await names()).length, 7);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'dashboard-show-all');
    await shot('09-show-all');
    await page.click('#dashboard-show-all');
    assert.equal((await names()).length, 6);

    // Deleting the last challenge of a module removes it from the dashboard.
    await page.evaluate(async (base) => {
      const { getAll, put } = await import(/* @vite-ignore */ `${base}src/core/db.js`);
      for (const row of await getAll('challenges')) if (row.moduleId !== 'chess') await put('challenges', { ...row, deletedAt: new Date().toISOString() });
      window.dispatchEvent(new Event('learnium-storage-data-changed'));
    }, new URL(BASE).pathname);
    await page.waitForSelector('.global-dashboard.is-single');

    assert.deepEqual(errors, []);
    console.log('Dashboard browser checks passed.');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
