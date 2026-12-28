// Run with a local Vite server: node tests/stage7.browser.cjs
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const { enterGuest } = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : { args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(BASE).origin) return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(BASE);
    await enterGuest(page);

    assert.equal(await page.locator('#import-challenge').count(), 1);
    assert.equal(await page.locator('.dashboard-module-circles').count(), 1);
    assert.equal(await page.locator('.dashboard-ring-module').count() > 0, true);
    assert.equal(await page.locator('.type-stat-track').count(), 0);

    const backup = {
      format: 'chess-notebook-backup',
      formatVersion: 1,
      data: {
        challenges: [{ id: 'imported-1', moduleId: 'general-learning', title: 'Imported notes', description: '', createdAt: '2026-12-28T00:00:00.000Z', updatedAt: '2026-12-28T00:00:00.000Z' }],
        entries: [
          { id: 'unit-1', challengeId: 'imported-1', parentId: null, type: 'item', title: 'Unit 1', sortOrder: 0 },
          { id: 'note-1', challengeId: 'imported-1', parentId: 'unit-1', type: 'note', title: 'First note', content: '<p>Hello</p>', sortOrder: 0 },
          { id: 'note-2', challengeId: 'imported-1', parentId: 'unit-1', type: 'note', title: 'Second note', content: '<p>Next</p>', sortOrder: 1 },
        ],
        sessions: [], annotations: [], imports: [], settings: [],
      },
    };
    await page.setInputFiles('#import-challenge-file', {
      name: 'imported-notes.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup)),
    });
    await page.waitForSelector('.challenge-card h2');
    assert.equal(await page.locator('.challenge-card h2', { hasText: 'Imported notes' }).count(), 1);

    await page.locator('.challenge-card', { hasText: 'Imported notes' }).locator('.challenge-card-open').click();
    await page.waitForSelector('.syllabus-tree');
    await page.click('[data-tree-open="unit-1"]');
    await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Unit 1');
    await page.click('[data-tree-open="note-1"]');
    await page.waitForSelector('.note-reading');
    await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'First note');
    await page.keyboard.press('Control+ArrowRight');
    await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Second note');
    await page.keyboard.press('Control+Shift+ArrowLeft');
    await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Unit 1');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('#home-button');
    await page.waitForSelector('#import-challenge');
    await page.locator('.challenge-card', { hasText: 'Imported notes' }).locator('.challenge-card-open').click();
    await page.waitForSelector('[data-tree-toggle]');
    if (!(await page.locator('.syllabus-tree').count())) await page.click('[data-tree-toggle]');
    await page.waitForSelector('.syllabus-tree');
    await page.locator('.syllabus-tree [data-tree-toggle]').click();
    await page.waitForSelector('.syllabus-tree', { state: 'detached' });
    await page.click('#home-button');
    await page.waitForSelector('#import-challenge');
    const importBox = await page.locator('#import-challenge').boundingBox();
    const newBox = await page.locator('#new-challenge').boundingBox();
    assert.ok(importBox && newBox && importBox.y <= newBox.y + 8);
    assert.deepEqual(errors, []);
    console.log('stage7 browser checks passed');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
