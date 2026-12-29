// Run with a local Vite server: node tests/item-transfer.browser.cjs
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const fs = require('fs');
const { enterGuest, startOnChallenges } = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const SHOTS = process.env.ITEM_SHOTS;

(async () => {
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1360, height: 820 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    await startOnChallenges(context);
    await context.route('**/*', (route) => (new URL(route.request().url()).origin === new URL(BASE).origin ? route.continue() : route.abort()));
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const shot = async (name) => { if (SHOTS) { await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove())); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
    const db = (fn, arg) => page.evaluate(async ([body, value, base]) => {
      const load = (path) => import(/* @vite-ignore */ `${base}src/${path}`);
      return new Function('load', 'arg', `return (async () => { ${body} })()`)(load, value);
    }, [fn, arg, new URL(BASE).pathname]);
    const read = (store) => db('return (await load("core/db.js")).getAll(arg);', store);
    const template = () => page.textContent('[data-template]');
    const example = async () => { const t = await template(); return JSON.parse(t.slice(t.indexOf('{\n  "format"'))); };
    const heading = (text) => page.waitForFunction((value) => document.querySelector('#app h1')?.textContent === value, text);
    const tile = (title) => page.locator('[data-tile]', { has: page.locator('strong', { hasText: new RegExp(`^${title}$`) }) });
    const menuItem = (name) => page.getByRole('menuitem', { name }).first();

    await page.goto(BASE);
    await enterGuest(page);

    // Template choices.
    await page.goto(`${BASE}#/modules/general-learning`);
    await page.waitForSelector('[data-ai-preset]');
    assert.equal(await page.isVisible('.ai-settings'), false);
    await shot('01-default');
    await page.selectOption('[data-ai-preset]', 'exam');
    assert.match(await template(), /Purpose: Exam preparation/);
    await page.selectOption('[data-ai-preset]', 'standard');
    await page.selectOption('[data-ai-preset]', 'custom');
    assert.equal(await page.isDisabled('[data-ai-setting="approach"]'), true);
    await page.selectOption('[data-ai-setting="purpose"]', 'revision');
    await page.selectOption('[data-ai-setting="approach"]', 'mixed');
    assert.equal(await page.$eval('[data-ai-setting="depth"] option[value="comprehensive"]', (o) => o.disabled), true);
    await page.selectOption('[data-ai-setting="depth"]', 'detailed');
    assert.match(await page.textContent('[data-ai-summary]'), /not applied/);
    await page.click('[data-ai-generate]');
    assert.match(await template(), /Depth: Detailed/);
    await page.click('[data-ai-workflow="quick"]');
    await page.click('[data-ai-details]');
    await page.fill('[data-detail="topic"]', 'Optics');
    assert.match(await template(), /Topic: Optics/);
    await shot('02-custom');
    await page.reload();
    await page.waitForSelector('[data-ai-summary]:has-text("Custom · Detailed")');

    // Pre-filled form.
    const source = await example();
    Object.assign(source.data.challenges[0], { title: 'Optics', difficulty: 'hard', category: 'Physics' });
    await page.fill('[data-import-text]', 'nope');
    await page.click('[data-import-check]');
    await page.click('[data-repair]');
    await page.waitForFunction(async () => (await navigator.clipboard.readText()).includes('could not import'));
    await page.fill('[data-import-text]', JSON.stringify(source));
    await page.click('[data-import-check]');
    await page.waitForSelector('.import-warning');
    assert.equal(await page.isDisabled('.challenge-form [name=moduleId]'), true);
    assert.equal(await page.inputValue('.challenge-form [name=newCategory]'), 'Physics');
    await shot('03-form');
    await page.click('.challenge-form [data-cancel]');
    assert.equal((await read('challenges')).length, 0);
    await page.click('[data-import-check]');
    await page.fill('.challenge-form [name=title]', 'Light and optics');
    await page.click('[data-import-save]');
    await page.waitForSelector('[data-import-open]');
    assert.equal((await read('challenges'))[0].title, 'Light and optics');
    assert.ok((await read('settings')).some((row) => row.key === 'challenge-category:physics'));

    // The same form from My challenges.
    source.data.challenges[0].title = 'From file';
    await page.click('#nav-my-challenges');
    await page.setInputFiles('#import-challenge-file', { name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(source)) });
    await page.click('[data-import-save]');
    await page.locator('.challenge-card h2', { hasText: 'From file' }).waitFor();

    // Topic import in every module.
    await db(`const { put } = await load('core/db.js'); const now = new Date().toISOString();
      for (const id of ['general-learning', 'chess', 'rubiks-cube', 'web-development']) await put('challenges', { id, moduleId: id, title: 'Blank ' + id, description: '', objective: 'Learn', difficulty: 'beginner', startDate: '', targetDate: '', completed: false, sortOrder: 9, createdAt: now, updatedAt: now });
      window.dispatchEvent(new Event('learnium-storage-data-changed'));`);
    const open = async (id) => {
      await page.click('#nav-my-challenges');
      await page.locator(`[data-challenge="${id}"] [data-quick-open]:visible`).click();
      await heading(`Blank ${id}`);
    };
    const exportTile = async (title) => {
      await tile(title).first().click({ button: 'right' });
      const [download] = await Promise.all([page.waitForEvent('download'), menuItem('Export item').click()]);
      return JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    };
    const startImport = async (payload) => {
      await page.click('[data-import]');
      await page.click('[data-item-import]');
      await page.setInputFiles('[data-item-file]', { name: 'i.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(payload)) });
    };
    const finish = async (title) => {
      await page.fill('[data-item-title]', title);
      await page.click('[data-item-save]');
      await page.waitForSelector('.item-import', { state: 'detached' });
      await tile(title).waitFor();
    };
    const exported = {};
    for (const id of ['general-learning', 'chess', 'rubiks-cube', 'web-development']) {
      await open(id);
      await page.click('[data-empty-item]');
      await page.waitForSelector('.item-import [data-template]');
      assert.match(await template(), new RegExp(`Challenge: Blank ${id}`));
      assert.match(await template(), /Level: beginner/);
      const topic = await example();
      if (id === 'chess') {
        await page.fill('[data-item-text]', '{bad');
        await page.click('[data-item-check]');
        await page.waitForSelector('[data-repair]');
        await shot('04-item');
      }
      await page.fill('[data-item-text]', JSON.stringify(topic));
      await page.click('[data-item-check]');
      await page.waitForSelector('[data-item-save]');
      assert.equal(await page.locator('.move-tree').count(), 0);
      await finish('Topic');
      const entries = (await read('entries')).filter((e) => e.challengeId === id);
      assert.equal(entries.length, topic.data.entries.length);
      const root = entries.find((e) => !e.parentId);
      if (id === 'chess' || id === 'general-learning') {
        await db(`const { put } = await load('core/db.js'); const now = new Date().toISOString(); const [cid, pid, line] = arg;
          await put('entries', { id: cid + '-m', challengeId: cid, moduleId: cid, parentId: pid, type: 'material', title: 'Sheet', assetId: 'as1', fileName: 's.txt', mimeType: 'text/plain', fileSize: 5, completed: true, sortOrder: 50, createdAt: now, updatedAt: now });
          await put('settings', { key: cid + '-asset:' + cid + ':as1', value: { id: 'as1', entryId: cid + '-m', challengeId: cid, fileName: 's.txt', mimeType: 'text/plain', size: 5, base64: btoa('hello'), createdAt: now } });
          if (line) await put('annotations', { id: 'an1', entryId: line, challengeId: cid, kind: 'comment', moveIndex: 0, text: 'Nice', source: 'user', createdAt: now, updatedAt: now });`,
        [id, root.id, entries.find((e) => e.type === 'line')?.id || null]);
      }
      exported[id] = await exportTile('Topic');
      assert.equal(exported[id].kind, 'exported');
      await startImport(exported[id]);
      await page.check(`[name=item-destination][data-parent-id="${root.id}"]`);
      if (id === 'chess') await shot('05-preview');
      await finish('Nested copy');
      await heading('Topic');
      assert.equal(await page.locator('[data-tile].is-selected').count(), 1);
      await page.click('[data-import]');
      assert.equal(await page.locator('[data-item-import]').count(), 0);
      await page.keyboard.press('Escape');
      const copy = (await read('entries')).find((e) => e.challengeId === id && e.title === 'Nested copy');
      assert.equal(copy.parentId, root.id);
      if (exported[id].data.assets.length) {
        const sheet = (await read('entries')).find((e) => e.parentId === copy.id && e.type === 'material');
        assert.equal(sheet.completed, false);
        assert.ok((await read('settings')).some((row) => row.value?.id === sheet.assetId && row.value.entryId === sheet.id));
      }
      if (id === 'chess') assert.equal((await read('annotations')).length, 2);
    }

    // Across modules, wrapping, and the explorer menu.
    await open('general-learning');
    await startImport(exported.chess);
    await page.waitForSelector('[data-error]:has-text("only works in")');
    await page.fill('[data-item-text]', JSON.stringify({ format: 'learnium-2-item', formatVersion: 1, kind: 'generated', moduleId: 'general-learning', data: { entries: [{ id: 1, type: 'note', title: 'Loose', content: 'Hi' }] } }));
    await page.click('[data-item-check]');
    await finish('Wrapped');
    await page.click('[data-tree-toggle]');
    await page.locator('[data-explorer-entry]', { hasText: 'Wrapped' }).click({ button: 'right' });
    await Promise.all([page.waitForEvent('download'), menuItem('Export item').click()]);
    await page.click('[data-tree-toggle]');
    await open('chess');
    await startImport(exported['general-learning']);
    await finish('Shared');
    assert.ok((await read('settings')).filter((row) => row.key.startsWith('chess-asset:')).length === 3);

    await page.setViewportSize({ width: 390, height: 780 });
    await page.click('[data-import]');
    await page.click('[data-item-import]');
    await page.waitForSelector('.item-import');
    await shot('06-phone');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log('Item transfer browser checks passed.');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
