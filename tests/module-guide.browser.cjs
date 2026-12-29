// Run with a local Vite server: node tests/module-guide.browser.cjs
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const fs = require('fs');
const { enterGuest } = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const SHOTS = process.env.LEARNIUM_SCREENSHOTS || '/tmp/learnium-module-guide';
const MODULES = ['general-learning', 'chess', 'rubiks-cube', 'web-development'];

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : {});
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    await require('./helpers/browser-account.cjs').startOnChallenges(context);
    await context.addInitScript(() => {
      window.loadTestModule = (path) => {
        const matches = performance.getEntriesByType('resource').map((entry) => entry.name).filter((name) => new URL(name).pathname === path);
        const timestamped = matches.filter((name) => new URL(name).searchParams.has('t'));
        return import(timestamped.at(-1) || matches[0] || path);
      };
    });
    await context.route('**/*', (route) => (new URL(route.request().url()).origin === new URL(BASE).origin ? route.continue() : route.abort()));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(BASE);
    await enterGuest(page);
    const read = (store) => page.evaluate(async (name) => (await window.loadTestModule('/Learnium-2/src/core/db.js')).getAll(name), store);
    const active = () => page.$$eval('.main-navigation a.is-active', (nodes) => nodes.map((node) => node.id));

    await page.click('#nav-modules');
    await page.waitForSelector('[data-module-tile]');
    assert.deepEqual(await active(), ['nav-modules']);
    assert.deepEqual(await page.$$eval('[data-module-tile]', (nodes) => nodes.map((node) => node.dataset.moduleTile)), MODULES);
    await page.screenshot({ path: `${SHOTS}/list.png` });

    for (const [index, id] of MODULES.entries()) {
      await page.dblclick(`[data-module-tile="${id}"]`);
      await page.waitForSelector('[data-template]');
      assert.equal(new URL(page.url()).hash, `#/modules/${id}`);
      const template = await page.textContent('[data-template]');
      const example = JSON.parse(template.slice(template.indexOf('{\n  "format"')));
      assert.equal(example.data.challenges[0].moduleId, id);

      const left = await page.locator('.module-guide-content').boundingBox();
      const right = await page.locator('.module-guide-tools').boundingBox();
      const importBox = await page.locator('.module-guide-import').boundingBox();
      const templateBox = await page.locator('.module-guide-template').boundingBox();
      assert(right.x > left.x + left.width - 1);
      assert(importBox.y >= templateBox.y + templateBox.height && importBox.y <= templateBox.y + templateBox.height + 24, JSON.stringify({ importBox, templateBox }));
      assert.equal(templateBox.height, 888, 'the template keeps its full height');
      assert.equal(importBox.width, templateBox.width);
      assert(await page.locator('.module-guide-import').evaluate((node) => node.scrollHeight <= node.clientHeight), 'the import area does not scroll');
      await page.screenshot({ path: `${SHOTS}/${id}.png`, fullPage: true });

      await page.click('[data-template-copy]');
      await page.waitForFunction(async (text) => (await navigator.clipboard.readText()) === text, template);
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-template-download]')]);
      assert.equal(download.suggestedFilename(), `learnium-2-${id}-challenge-standard-guided.txt`);
      assert.equal(fs.readFileSync(await download.path(), 'utf8'), template);

      await page.fill('[data-import-text]', 'not json');
      await page.click('[data-import-check]');
      assert.match(await page.textContent('[data-import-error]'), /not valid JSON/);
      await page.click('[data-import-clear]');
      assert.equal(await page.inputValue('[data-import-text]'), '');
      assert.equal(await page.textContent('[data-import-error]'), '');

      const body = JSON.stringify(example, null, 2);
      if (index % 2) {
        await page.setInputFiles('[data-import-file]', { name: 'challenge.json', mimeType: 'application/json', buffer: Buffer.from(body) });
      } else {
        await page.fill('[data-import-text]', id === 'chess' ? template : `\`\`\`json\n${body}\n\`\`\``);
        await page.click('[data-import-check]');
      }
      await page.waitForSelector('[data-import-save]');
      await page.click('[data-import-save]');
      await page.waitForSelector('[data-import-open]');
      await page.locator('.module-guide-import').screenshot({ path: `${SHOTS}/${id}-imported.png` });
      await page.click('[data-import-open]');
      await page.waitForSelector('[data-add]');
      assert.deepEqual(await active(), ['nav-my-challenges']);

      const challenge = (await read('challenges')).find((row) => row.moduleId === id);
      const entries = (await read('entries')).filter((row) => row.challengeId === challenge.id);
      assert.equal(entries.length, example.data.entries.length);
      const visit = async (parentId) => {
        for (const entry of entries.filter((row) => (row.parentId || null) === parentId)) {
          await page.dblclick(`[data-open="${entry.id}"]`);
          await page.waitForSelector(`[data-open="${entry.id}"]`, { state: 'detached' });
          await page.waitForTimeout(100);
          if (entry.type === 'item') await visit(entry.id);
          else {
            assert.equal(await page.textContent('#app h1'), entry.title);
            if (['quiz', 'flashcards', 'exercise'].includes(entry.type)) {
              await page.click('[data-start]');
              await page.waitForTimeout(100);
            }
            await page.screenshot({ path: `${SHOTS}/${id}-${entry.type}.png` });
          }
          await page.click('[data-back]');
          await page.waitForSelector(`[data-open="${entry.id}"]`);
        }
      };
      await visit(null);

      await page.click('#nav-modules');
      await page.waitForSelector('[data-module-tile]');
    }

    // Back link, reload, and navigation to other tabs.
    await page.dblclick('[data-module-tile="chess"]');
    await page.waitForSelector('[data-template]');
    await page.reload();
    await page.waitForSelector('[data-template]');
    assert.deepEqual(await active(), ['nav-modules']);
    await page.click('.module-guide-back');
    await page.waitForSelector('[data-module-tile]');
    await page.click('#nav-community');
    await page.waitForSelector('.community-page');
    assert.deepEqual(await active(), ['nav-community']);
    await page.click('#nav-modules');
    await page.waitForSelector('[data-module-tile]');
    await page.click('#nav-announcements');
    await page.waitForSelector('.announcements-page');
    assert.deepEqual(await active(), ['nav-announcements']);
    await page.goBack();
    await page.waitForSelector('[data-module-tile]');
    await page.click('#nav-my-challenges');
    await page.waitForSelector('#new-challenge');
    assert.equal(await page.locator('[data-open-challenge]').count() >= 4, true);
    await page.goto(`${BASE}#/modules/music`);
    await page.waitForSelector('[data-module-tile]');

    for (const width of [1280, 1000, 880, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${BASE}#/modules`);
      await page.waitForSelector('[data-module-tile]');
      const nav = await page.$$eval('.main-navigation a', (nodes) => nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return { left: box.left, right: box.right, bottom: box.bottom, overflow: node.scrollWidth > node.clientWidth + 1 };
      }));
      assert(nav.every((item) => !item.overflow && item.right <= width), `${width} ${JSON.stringify(nav)}`);
      const actions = await page.locator('.topbar-actions').boundingBox();
      if (width > 980) assert(nav.at(-1).bottom <= actions.y, `${width} nav overlaps actions`);
      else if (width > 860) assert(nav.at(-1).bottom > actions.y + actions.height, `${width} nav overlaps actions`);
      else assert(nav.at(-1).bottom > 800, `${width} nav is not at the bottom`);
      await page.screenshot({ path: `${SHOTS}/list-${width}.png` });
      await page[width > 760 ? 'dblclick' : 'click']('[data-module-tile="web-development"]');
      await page.waitForSelector('[data-template]');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${width} page overflows`);
      if (width <= 900) {
        const left = await page.locator('.module-guide-content').boundingBox();
        const right = await page.locator('.module-guide-tools').boundingBox();
        const templateBox = await page.locator('.module-guide-template').boundingBox();
        const importBox = await page.locator('.module-guide-import').boundingBox();
        assert(right.y >= left.y + left.height - 1);
        assert(importBox.y >= templateBox.y + templateBox.height - 2);
      }
      await page.screenshot({ path: `${SHOTS}/page-${width}.png`, fullPage: true });
    }

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/dark.png` });
    assert.deepEqual(errors, []);
    console.log('Module guide browser checks passed.');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
