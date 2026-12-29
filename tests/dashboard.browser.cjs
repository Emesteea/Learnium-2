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
      const { exampleChallenge } = await load('core/module-guide/template.js');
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
    await enterGuest(page);
    await page.waitForSelector('#empty-new-challenge');
    assert.equal(await page.locator('.global-dashboard').count(), 0, 'a blank profile has no statistics');
    await shot('01-blank');

    await add([{ moduleId: 'chess', title: 'My chess' }]);
    await page.waitForSelector('.global-dashboard.is-single');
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
      { moduleId: 'general-learning', title: 'My history', pinned: true },
      { moduleId: 'web-development', title: 'My web' },
      { moduleId: 'rubiks-cube', title: 'My cube' },
      { moduleId: 'chess', title: 'Shared chess', community: copy('community', 'Ana') },
      { moduleId: 'rubiks-cube', title: 'Shared cube', community: copy('', 'Ben') },
      { moduleId: 'chess', title: 'Official chess', community: copy('official', 'Learnium') },
      { moduleId: 'general-learning', title: 'Older official', community: copy('', 'Learnium') },
      { moduleId: 'chess', title: 'Finished official', completed: true, community: copy('official', 'Learnium') },
      { moduleId: 'web-development', title: 'Finished web', completed: true },
    ]);
    await page.waitForSelector(tile('Older official'));
    assert.deepEqual((await names()).sort(), ['Chess', 'General', "Rubik's Cube", 'Web Development']);
    assert.equal(await page.locator('.home-side .dashboard-module-bar:visible').count(), 4);
    const side = await page.locator('.home-side').boundingBox();
    const main = await page.locator('.home-main').boundingBox();
    assert.ok(side && main && side.x >= main.x + main.width - 1, 'the tools stay beside the challenges');
    const columns = await page.$$eval('.challenge-grid', (grids) => grids.map((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length));
    assert.ok(columns.some((count) => count >= 3), JSON.stringify(columns));
    await page.evaluate(() => window.scrollTo(0, 400));
    const stickyNew = await page.locator('#new-challenge').boundingBox();
    const topbar = await page.locator('.topbar').boundingBox();
    assert.ok(stickyNew && topbar && stickyNew.y >= topbar.y + topbar.height - 1, 'New Challenge stays visible while the list scrolls');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.setViewportSize({ width: 1280, height: 900 });
    const wideColumns = await page.$$eval('.challenge-grid', (grids) => grids.map((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length));
    assert.ok(wideColumns.some((count) => count >= 3), JSON.stringify(wideColumns));
    await page.setViewportSize({ width: 1440, height: 1000 });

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
      const bars = await page.$$eval('.dashboard-module-bar', (nodes) => nodes.map((node) => node.getBoundingClientRect()).map((box) => ({ y: box.y, width: box.width })));
      assert.equal(bars.length, 4);
      assert.ok(bars.every((bar, i) => bar.width > width * 0.7 && (!i || bar.y > bars[i - 1].y)), JSON.stringify(bars));
      const stacked = await page.locator('.home-side').boundingBox();
      const list = await page.locator('.home-main').boundingBox();
      assert.ok(stacked && list && stacked.y + stacked.height <= list.y + 1, `tools stay above the list at ${width}px`);
      await fits(`${width}px`);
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

    await page.click('[data-challenge-tab="completed"]');
    await page.waitForSelector(tile('Finished official'));
    const green = await style(tile('Finished web'), 'backgroundColor');
    assert.equal(await style(tile('Finished official'), 'backgroundColor'), green);
    assert.equal(await style(tile('Finished official'), 'borderTopColor'), await style(tile('Finished web'), 'borderTopColor'));
    assert.equal(await page.locator(`${tile('Finished official')} .community-badge.official`).count(), 1);
    await shot('08-completed');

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
