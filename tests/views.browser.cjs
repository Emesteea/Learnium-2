// Run with a local Vite server: node tests/views.browser.cjs
// Set VIEW_SHOTS to a folder to save screenshots.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const { enterGuest, startOnChallenges } = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const SHOTS = process.env.VIEW_SHOTS;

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

    const choose = (view) => page.click(`[data-view-choice="${view}"]`);
    await page.setViewportSize({ width: 1360, height: 820 });
    await page.goto(BASE);
    await enterGuest(page);
    await page.evaluate(async (base) => {
      const load = (path) => import(/* @vite-ignore */ `${base}src/${path}`);
      const { exampleChallenge } = await load('../tests/helpers/sample-challenge.mjs');
      const { prepareChallengeImport, saveChallengeImport } = await load('core/module-guide/import.js');
      const { default: modules } = await load('modules/registry.js');
      const { put, getAll } = await load('core/db.js');
      for (const module of modules) {
        const c = await saveChallengeImport(prepareChallengeImport(JSON.stringify(exampleChallenge(module)), module));
        if (module.id !== 'general-learning') continue;
        await put('challenges', { ...c, id: c.id, title: 'World history', category: 'History', difficulty: 'beginner', targetDate: '2027-06-01' });
        const item = (await getAll('entries')).find((e) => e.challengeId === c.id && e.type === 'item');
        const now = new Date().toISOString();
        const make = (id, parentId, title, extra = {}) => put('entries', { ...item, id, parentId, title, description: '', sortOrder: 50, createdAt: now, updatedAt: now, ...extra });
        await make('a', null, 'Ancient world', { sortOrder: -1 });
        await make('b', 'a', 'Rome', { sortOrder: 1 });
        await make('c', 'b', 'The Republic', { type: 'note', content: '<p>The Republic began in 509 BC.</p>' });
        await make('d', 'a', 'Egypt', { type: 'note', content: '<p>Life along the Nile.</p>', sortOrder: 2 });
        await make('e', null, 'Empty unit');
      }
      window.dispatchEvent(new Event('learnium-storage-data-changed'));
    }, new URL(BASE).pathname);

    // My challenges starts as a grid, and details open without opening the challenge.
    const card = page.locator('.challenge-card', { hasText: 'World history' });
    await card.waitFor();
    assert.equal(await page.getAttribute('.home-page', 'data-view'), 'grid');
    await shot('01-grid');
    await card.locator('[data-view-expand]').click();
    assert.match(await card.locator('.view-details').innerText(), /History/);
    await shot('02-grid-details');
    await card.locator('[data-view-expand]').click();
    for (const view of ['list', 'table']) {
      await choose(view);
      await fits(view);
      await shot(`03-${view}`);
    }
    await page.reload();
    await card.waitFor();
    assert.equal(await page.getAttribute('.home-page', 'data-view'), 'table');
    await choose('grid');

    // The syllabus.
    await card.locator('.challenge-card-open').dblclick();
    await page.waitForSelector('.syllabus-side');
    assert.equal(await page.getAttribute('.contents-page', 'data-view'), 'list');
    assert.equal(await page.locator('.side-next').count(), 0);
    await page.click('[data-tree="expand"]');
    await page.waitForSelector('[data-open="c"]');
    const row = await page.locator('[data-tile="a"]').boundingBox();
    assert.ok(row.height <= 46 && row.width <= 761, JSON.stringify(row));
    await shot('04-syllabus');
    await page.click('[data-entry-preview="c"]');
    assert.match(await page.textContent('.syllabus-side'), /509 BC/);
    await shot('05-preview');
    await page.click('[data-side-close]');
    for (const view of ['grid', 'table']) {
      await choose(view);
      await page.click('[data-entry-preview="d"]');
      await page.waitForSelector('.syllabus-side [data-side-open="d"]');
      assert.equal(await page.locator('.entry-inline-preview').count(), 0);
      await fits(`syllabus ${view}`);
      await shot(`06-syllabus-${view}`);
      await page.click('[data-side-close]');
    }
    await page.click('[data-tree="collapse"]');
    await page.waitForSelector('[data-open="c"]', { state: 'detached' });
    await choose('list');
    await page.click('[data-open="a"]');
    await page.click('.side-actions [data-side-open="a"]');
    await page.waitForSelector('[data-open="a"]', { state: 'detached' });
    await page.locator('.location-step.is-challenge button').click();
    await heading('World history');

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 760 });
      await page.click('[data-tree="expand"]');
      await page.waitForSelector('[data-open="c"]');
      for (const view of ['list', 'grid', 'table']) {
        await choose(view);
        await page.click('[data-entry-preview="d"]');
        await page.waitForSelector('[data-side-edit="d"]');
        await fits(`syllabus ${view} ${width}`);
        await shot(`07-${view}-${width}`);
        await page.click('[data-entry-preview="d"]');
      }
      await choose('list');
    }
    await page.setViewportSize({ width: 390, height: 760 });
    await page.click('[data-back]');
    await card.waitFor();
    for (const view of ['grid', 'list', 'table']) {
      await choose(view);
      await fits(`home ${view} 390`);
      await shot(`08-home-${view}-390`);
    }
    assert.deepEqual(errors, []);
    console.log('View browser checks passed.');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
