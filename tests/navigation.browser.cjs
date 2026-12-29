// Run with a local Vite server: node tests/navigation.browser.cjs
// Set NAV_SHOTS to a folder to save screenshots.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const { enterGuest, startOnChallenges } = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const SHOTS = process.env.NAV_SHOTS;

(async () => {
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1360, height: 820 } });
    await startOnChallenges(context);
    await context.route('**/*', (route) => (new URL(route.request().url()).origin === new URL(BASE).origin ? route.continue() : route.abort()));
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
    const heading = (text) => page.waitForFunction((value) => document.querySelector('#app h1')?.textContent === value, text);
    const fits = async (label) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} overflows`);
    const selected = () => page.$$eval('.selectable.is-selected', (nodes) => nodes.map((n) => n.dataset.tile || n.dataset.challenge || n.dataset.dashboardRow || n.dataset.moduleTile));
    const side = () => page.textContent('.syllabus-side');
    const gone = (selector) => page.waitForSelector(selector, { state: 'detached' });

    await page.goto(BASE);
    await enterGuest(page);
    const ids = await page.evaluate(async (base) => {
      const load = (path) => import(/* @vite-ignore */ `${base}src/${path}`);
      const { exampleChallenge } = await load('../tests/helpers/sample-challenge.mjs');
      const { prepareChallengeImport, saveChallengeImport } = await load('core/module-guide/import.js');
      const { default: modules } = await load('modules/registry.js');
      const { put, getAll } = await load('core/db.js');
      const made = {};
      for (const module of modules) {
        const c = await saveChallengeImport(prepareChallengeImport(JSON.stringify(exampleChallenge(module)), module));
        made[module.id] = c.id;
        if (module.id !== 'general-learning') continue;
        await put('challenges', { ...c, title: 'World history', category: 'History' });
        const item = (await getAll('entries')).find((e) => e.challengeId === c.id && e.type === 'item');
        const now = new Date().toISOString();
        const make = (id, parentId, title, sortOrder, extra = {}) => put('entries', { ...item, id, parentId, title, description: '', sortOrder, completed: false, createdAt: now, updatedAt: now, ...extra });
        await make('a', null, 'Ancient world', -5);
        await make('b', 'a', 'Early Rome', 1, { type: 'note', content: '<p>The Republic began in 509 BC.</p>' });
        await make('c', null, 'Reading list', -4, { type: 'note', content: '<p>Books to read.</p>' });
        await make('d', null, 'Empty unit', -3);
        await make('e', null, 'Map', -2, { type: 'material', assetId: 'asset-1', fileName: 'map.txt', mimeType: 'text/plain', fileSize: 5 });
        await make('f', null, 'Old link', -1, { type: 'link' });
        await put('settings', { key: `general-learning-asset:${encodeURIComponent(c.id)}:asset-1`, value: { id: 'asset-1', entryId: 'e', challengeId: c.id, fileName: 'map.txt', mimeType: 'text/plain', size: 5, base64: btoa('hello'), createdAt: now } });
        await put('sessions', { id: 's1', entryId: 'b', challengeId: c.id, moduleId: module.id, kind: 'exercise', status: 'completed', startedAt: now, completedAt: now, durationSeconds: 60 });
      }
      window.dispatchEvent(new Event('learnium-storage-data-changed'));
      return made;
    }, new URL(BASE).pathname);
    const home = ids['general-learning'];
    const card = (id) => page.locator(`[data-challenge="${id}"] .challenge-card-open`);
    await card(home).waitFor();
    const press = (key) => page.keyboard.press(key);
    const isSelected = (id) => page.waitForFunction((value) => [...document.querySelectorAll('.selectable.is-selected')].map((n) => n.dataset.tile || n.dataset.challenge || n.dataset.dashboardRow || n.dataset.moduleTile).join() === value, id);
    const view = (name) => page.click(`[data-view-choice="${name}"]`);
    const opener = (selector) => page.locator(`${selector} [data-quick-open]:visible`);
    const explorer = (open) => page.waitForFunction((value) => document.querySelector('#app-shell').classList.contains('explorer-open') === value, open);

    // Every challenge view has a visible Open button.
    for (const name of ['grid', 'list', 'table']) {
      await view(name);
      assert.equal(await opener(`[data-challenge="${home}"]`).count(), 1, name);
      await fits(name);
      await shot(`01-home-${name}`);
    }
    await view('grid');
    await press('ArrowDown');
    await press('ArrowUp');
    assert.deepEqual(await selected(), []);
    await opener(`[data-challenge="${home}"]`).click();
    await heading('World history');

    for (const name of ['grid', 'table', 'list']) {
      await view(name);
      assert.equal(await opener('[data-tile="c"]').count(), 1, name);
      await fits(name);
      await shot(`02-syllabus-${name}`);
    }

    // Right expands, opens, and continues.
    await press('ArrowDown');
    await isSelected('a');
    await press('ArrowUp');
    await isSelected('');
    assert.match(await side(), /Challenge overview/);
    await press('ArrowDown');
    await press('ArrowRight');
    await page.waitForSelector('[data-tile="b"]');
    await press('ArrowRight');
    await heading('Ancient world');
    assert.deepEqual(await selected(), []);
    await press('ArrowRight');
    await heading('Early Rome');
    // In an activity Right does nothing and Left goes back.
    await press('ArrowRight');
    await page.waitForTimeout(150);
    assert.equal(await page.textContent('#app h1'), 'Early Rome');
    await press('ArrowLeft');
    await heading('Ancient world');
    await isSelected('b');
    await press('ArrowLeft');
    await isSelected('');
    await press('ArrowLeft');
    await heading('World history');
    await isSelected('a');

    // Left and Esc collapse, clear, then go back.
    for (const key of ['ArrowLeft', 'Escape']) {
      await page.click('[data-open="b"]');
      await press(key);
      await gone('[data-tile="b"]');
      await isSelected('a');
      await press(key);
      await isSelected('');
      await page.click('[data-expand="a"]');
      await page.waitForSelector('[data-tile="b"]');
    }
    await opener('[data-tile="d"]').click();
    await heading('Empty unit');
    await press('ArrowLeft');
    await heading('World history');

    // The same steps inside the linked explorer.
    await page.click('[data-tree-toggle]');
    await explorer(true);
    await page.focus('[data-explorer-entry="a"]');
    await press('ArrowDown');
    await isSelected('b');
    await press('ArrowLeft');
    await isSelected('a');
    await gone('[data-explorer-entry="b"]');
    await press('Escape');
    await isSelected('');
    await press('ArrowLeft');
    await card(home).waitFor();
    await isSelected(home);
    await page.waitForFunction((id) => document.activeElement.dataset.explorerChallenge === id, home);
    await press('ArrowLeft');
    await isSelected('');
    await press('ArrowLeft');
    await explorer(false);

    // Esc closes an unlocked explorer on the home page only.
    await page.click('#explorer-button');
    await page.click('[data-explorer-action="lock"]');
    await page.locator('#app').focus();
    await press('Escape');
    await explorer(true);
    await page.click('[data-explorer-action="lock"]');
    await page.locator('#app').focus();
    await press('Escape');
    await explorer(false);

    // Chess analysis keeps the arrows.
    await opener(`[data-challenge="${ids.chess}"]`).click();
    await page.click('[data-tree="expand"]');
    await page.locator('[data-tile]:has(.type-line, .type-game) [data-quick-open]').first().click();
    await page.getByRole('button', { name: 'Analyse', exact: true }).click();
    await page.locator('#app').focus();
    await press('ArrowLeft');
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.board-panel').count(), 1);
    await press('Escape');
    await page.waitForSelector('.syllabus-main');

    // Dashboard.
    await page.click('#nav-dashboard');
    await opener(`[data-dashboard-row="${home}"]`).waitFor();
    await page.locator('.dashboard-table').scrollIntoViewIfNeeded();
    await shot('03-dashboard');
    await opener(`[data-dashboard-row="${home}"]`).click();
    await heading('World history');

    // Modules.
    await page.click('#nav-modules');
    await page.waitForSelector('[data-module-tile]');
    const modules = () => page.$$eval('[data-module-tile]', (nodes) => nodes.map((n) => n.dataset.moduleTile));
    await page.fill('#module-search', 'chess');
    assert.deepEqual(await modules(), ['chess']);
    await page.fill('#module-search', 'zzzz');
    await page.click('[data-clear-search]');
    await page.selectOption('#module-sort', 'name-asc');
    assert.equal((await modules())[0], 'chess');
    await page.selectOption('#module-sort', 'tools');
    assert.equal((await modules()).at(-1), 'general-learning');
    for (const name of ['grid', 'table', 'list']) {
      await view(name);
      await fits(name);
      assert.equal(await page.locator('.module-guide-grid > .view-table-head').isVisible(), name === 'table');
      await shot(`04-modules-${name}`);
    }
    await page.click('[data-module-tile="chess"]');
    await press('ArrowRight');
    await page.waitForSelector('.module-guide-back');
    await press('Escape');
    await isSelected('chess');
    await page.reload();
    await page.waitForSelector('.module-guide-page[data-view="list"]');
    await opener('[data-module-tile="chess"]').click();
    await page.waitForSelector('.module-guide-back');

    await page.setViewportSize({ width: 390, height: 780 });
    await page.click('.module-guide-back');
    await page.waitForSelector('[data-module-tile]');
    await fits('modules phone');
    await shot('05-phone-modules');
    await page.click('#nav-my-challenges');
    await card(home).waitFor();
    await fits('home phone');
    await shot('06-phone-home');
    await card(home).click();
    await heading('World history');
    await fits('syllabus phone');
    await shot('07-phone-syllabus');
    assert.deepEqual(errors, []);
    console.log('Navigation browser checks passed.');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
