// Run with a local Vite server: node tests/sticky-nav.browser.cjs
// Set STICKY_SHOTS to a folder to save screenshots.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const { enterGuest, startOnChallenges } = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const SHOTS = process.env.STICKY_SHOTS;

(async () => {
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await startOnChallenges(context);
    await context.route('**/*', (route) => (new URL(route.request().url()).origin === new URL(BASE).origin ? route.continue() : route.abort()));
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(250); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
    const heading = (text) => page.waitForFunction((value) => document.querySelector('#app h1')?.textContent === value, text);
    const scroll = async (y) => { await page.evaluate((top) => window.scrollTo(0, top), y); await page.waitForTimeout(150); };
    const fits = async (label) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} overflows`);
    const atTop = async (selector) => {
      const box = await page.locator(selector).boundingBox();
      const bar = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sticky-top')));
      assert.ok(Math.abs(box.y - bar) < 2, `${selector} is at ${box.y}, expected ${bar}`);
      return box;
    };

    await page.goto(BASE);
    await enterGuest(page);
    await page.evaluate(async (base) => {
      const load = (path) => import(/* @vite-ignore */ `${base}src/${path}`);
      const { exampleChallenge } = await load('../tests/helpers/sample-challenge.mjs');
      const { prepareChallengeImport, saveChallengeImport } = await load('core/module-guide/import.js');
      const { default: modules } = await load('modules/registry.js');
      const { put, getAll } = await load('core/db.js');
      const module = modules.find((item) => item.id === 'chess');
      const c = await saveChallengeImport(prepareChallengeImport(JSON.stringify(exampleChallenge(module)), module));
      await put('challenges', { ...c, title: 'Chess Thinking and Tactical Awareness' });
      const entries = (await getAll('entries')).filter((e) => e.challengeId === c.id);
      const item = entries.find((e) => e.type === 'item');
      const puzzle = entries.find((e) => e.type === 'puzzle');
      const now = new Date().toISOString();
      const make = (id, parentId, title, extra = {}) => put('entries', { ...item, id, parentId, title, sortOrder: 50, createdAt: now, updatedAt: now, ...extra });
      await make('a', null, 'Practical Training');
      await make('b', 'a', 'Tactical Puzzle Training');
      await make('c', 'b', 'Advanced Combinations');
      for (let i = 0; i < 20; i++) await make(`n${i}`, 'c', `Topic ${i + 1}`, { sortOrder: i + 1 });
      await put('entries', { ...puzzle, id: 'pz', parentId: 'c', title: 'Back-rank mate', sortOrder: 0 });
      await make('nt', 'c', 'Reading notes', { type: 'note', content: '<p>Long note.</p>'.repeat(60), sortOrder: 0 });
      window.dispatchEvent(new Event('learnium-storage-data-changed'));
    }, new URL(BASE).pathname);

    await page.locator('.challenge-card-open').dblclick();
    await page.waitForSelector('.location-current');
    assert.equal(await page.locator('.quick-actions').isVisible(), false);
    for (const id of ['a', 'b', 'c']) await page.dblclick(`[data-open="${id}"]`);
    await heading('Advanced Combinations');
    await scroll(0);
    assert.match(await page.title(), /^Advanced Combinations · Chess Thinking and Tactical Awareness · /);
    await shot('01-top');

    // Scrolling adds the heading's actions to the navigation row.
    await scroll(700);
    await page.waitForSelector('.sticky-row.is-compact');
    const row = await atTop('.sticky-row');
    assert.ok(row.height < 70, `row is ${row.height}px tall`);
    await shot('02-scrolled');
    await page.click('[data-quick="add"]');
    await page.waitForSelector('.quick-group .type-menu');
    await shot('03-add');
    await page.evaluate(() => document.body.click());
    await page.click('.location-more button');
    await page.waitForSelector('.location-menu [data-location="a"]');
    await shot('04-folded');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.location-menu').count(), 0);
    const toolbar = await page.locator('.contents-toolbar').boundingBox();
    assert.ok(Math.abs(toolbar.y - (row.y + row.height)) < 2, `toolbar is at ${toolbar.y}`);
    await page.selectOption('#list-sort', 'title-desc');
    await page.waitForFunction(() => document.querySelector('#list-sort')?.value === 'title-desc');
    await page.waitForSelector('.sticky-row.is-compact');
    await page.click('[data-quick="complete"]');
    await page.waitForSelector('[data-quick="complete"].is-complete');
    await scroll(0);
    await page.waitForSelector('.sticky-row:not(.is-compact)');

    // Every step of the path works inside activities, including chess.
    await page.dblclick('[data-open="nt"]');
    await heading('Reading notes');
    await shot('05-note');
    await page.locator('.location-step.is-challenge button').click();
    await heading('Chess Thinking and Tactical Awareness');
    for (const id of ['a', 'b', 'c', 'pz']) await page.dblclick(`[data-open="${id}"]`);
    await page.waitForSelector('.board-square');
    await page.click('.activity-info-panel .location-compact');
    assert.equal(await page.locator('.location-menu [data-location]').count(), 5);
    await shot('06-chess');
    await page.click('.location-menu [data-location="c"]');
    await heading('Advanced Combinations');

    // Phones.
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 760 });
      await scroll(900);
      await page.waitForSelector('.sticky-row.is-compact');
      const phoneRow = await atTop('.sticky-row');
      assert.ok(phoneRow.height < 70, `phone row is ${phoneRow.height}px tall`);
      await fits(`syllabus ${width}`);
      await shot(`07-phone-${width}`);
    }
    await page.setViewportSize({ width: 390, height: 760 });
    await page.click('[data-quick="more"]');
    await page.locator('.quick-menu button', { hasText: 'Import' }).click();
    await page.waitForSelector('.type-menu-import');
    await shot('08-phone-import');
    await page.evaluate(() => document.body.click());
    await page.click('.location-compact');
    await shot('09-phone-path');
    await page.keyboard.press('Escape');
    await page.click('[data-open="nt"]');
    await heading('Reading notes');
    await scroll(800);
    await atTop('.sticky-row');
    await fits('note 390');
    await shot('10-phone-note');
    await page.click('[data-back]');
    await page.click('[data-open="pz"]');
    await page.waitForSelector('.board-square');
    await scroll(600);
    await atTop('.activity-info-panel .activity-topline');
    await fits('chess 390');
    await shot('11-phone-chess');
    await page.click('.location-compact');
    await page.click('.location-menu [data-location="home"]');
    await page.waitForSelector('#new-challenge');
    await fits('home 390');
    await shot('12-phone-home');
    await page.setViewportSize({ width: 320, height: 760 });
    await fits('home 320');
    await shot('12-phone-home-320');

    // Other pages get a slim bar once their header has gone.
    await page.setViewportSize({ width: 1280, height: 500 });
    for (const nav of ['dashboard', 'modules']) {
      await page.click(`#nav-${nav}`);
      await page.waitForSelector('.page-sticky h1');
      await page.evaluate(() => { document.querySelector('.page-sticky').nextElementSibling.style.minHeight = '1500px'; });
      await scroll(600);
      await atTop('.page-sticky');
      assert.equal(await page.locator('.compact-bar').count(), 0);
      await scroll(0);
    }
    await page.dblclick('[data-module-tile="chess"]');
    await page.waitForSelector('.module-guide-back');
    assert.equal(await page.locator('.compact-bar').count(), 0);
    await scroll(600);
    await page.waitForSelector('.compact-bar');
    assert.match(await page.textContent('.compact-title'), /Chess/);
    await shot('13-module');
    await page.click('.compact-back');
    await page.waitForSelector('[data-module-tile]');
    await page.waitForSelector('.compact-bar', { state: 'detached' });

    assert.deepEqual(errors, []);
    console.log('Sticky navigation browser checks passed.');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
