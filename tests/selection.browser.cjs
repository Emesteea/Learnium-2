// Run with a local Vite server: node tests/selection.browser.cjs
// Set SELECTION_SHOTS to a folder to save screenshots.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const { enterGuest, startOnChallenges } = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const SHOTS = process.env.SELECTION_SHOTS;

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
    const option = (name) => page.locator('.context-menu button', { hasText: name }).click();
    const stored = (store) => page.evaluate(async ([base, name]) => (await import(/* @vite-ignore */ `${base}src/core/db.js`)).getAll(name), [new URL(BASE).pathname, store]);
    const gone = (selector) => page.waitForSelector(selector, { state: 'detached' });

    await page.goto(BASE);
    await enterGuest(page);
    const ids = await page.evaluate(async (base) => {
      const load = (path) => import(/* @vite-ignore */ `${base}src/${path}`);
      const { exampleChallenge } = await load('core/module-guide/template.js');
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

    // My challenges: overview follows search; click selects.
    assert.match(await side(), /4 challenges/);
    await shot('01-home');
    await page.fill('#challenge-filter-search', 'World history');
    await page.waitForFunction(() => document.querySelector('.syllabus-side')?.textContent.includes('Showing 1 of 4'));
    await page.fill('#challenge-filter-search', '');
    await card(ids.chess).waitFor();
    await card(home).click();
    assert.deepEqual(await selected(), [home]);
    assert.match(await side(), /Ancient world/);
    await page.keyboard.press('Home');
    const first = (await selected())[0];
    await page.keyboard.press('ArrowRight');
    assert.notEqual((await selected())[0], first);
    await page.keyboard.press('Escape');
    assert.deepEqual(await selected(), []);

    // Bulk actions on challenges.
    await page.click('[data-select-toggle]');
    await card(home).click();
    await card(ids.chess).click();
    assert.equal((await selected()).length, 2);
    assert.match(await side(), /2 challenges selected/);
    await shot('02-home-multi');
    await page.click('[data-bar="category"]');
    await page.selectOption('[name="categoryChoice"]', 'new');
    await page.fill('[name="newCategory"]', 'Spring');
    await page.locator('.dialog button', { hasText: 'Save' }).click();
    await page.waitForFunction(() => document.querySelector('.syllabus-side')?.textContent.includes('Spring'));
    assert.equal((await stored('challenges')).filter((c) => c.category === 'Spring').length, 2);
    await page.click('[data-bar="pin"]');
    await page.waitForSelector('[data-bar="unpin"]');
    await page.click('[data-bar="unpin"]');
    await gone('[data-bar="unpin"]');
    await page.click('[data-bar="done"]');
    await gone('.selection-bar');

    // The side panel can be hidden and stays hidden.
    await page.click('[data-side-toggle]');
    assert.equal(await page.isVisible('.syllabus-side'), false);
    await page.waitForTimeout(200);
    await page.reload();
    await card(home).waitFor();
    assert.equal(await page.isVisible('.syllabus-side'), false);
    await page.click('[data-side-toggle]');

    // Double click opens the overview.
    await card(home).dblclick();
    await heading('World history');
    assert.match(await side(), /Challenge overview/);
    assert.equal(await page.locator('.side-next').count(), 0);
    assert.match(await page.textContent('[data-tile="f"] .type-label'), /^Link$/);

    // The Add menu is above the sticky toolbar.
    await page.click('[data-add]');
    assert.ok(await page.evaluate(() => {
      const bar = document.querySelector('.contents-toolbar').getBoundingClientRect();
      const menu = document.querySelector('.type-menu');
      const box = menu.getBoundingClientRect();
      const y = Math.min(Math.max(bar.top + bar.height / 2, box.top + 5), box.bottom - 5);
      return menu.contains(document.elementFromPoint(box.left + box.width / 2, y));
    }), 'Add menu is covered');
    await shot('03-add-menu');
    await page.keyboard.press('Escape');
    await gone('.type-menu');

    // Keyboard in the tree.
    await page.click('[data-open="a"]');
    await page.keyboard.press('ArrowRight');
    await page.waitForSelector('[data-open="b"]');
    await page.keyboard.press('ArrowRight');
    assert.deepEqual(await selected(), ['b']);
    assert.match(await side(), /509 BC/);
    await shot('04-syllabus');
    await page.keyboard.press('Enter');
    await heading('Early Rome');
    await page.keyboard.press('Escape');
    await heading('Ancient world');
    await page.keyboard.press('Escape');
    await heading('World history');
    assert.deepEqual(await selected(), ['a']);
    await page.keyboard.press('ArrowRight');
    assert.deepEqual(await selected(), ['b']);
    await page.keyboard.press('ArrowLeft');
    assert.deepEqual(await selected(), ['a']);
    await page.keyboard.press('ArrowLeft');
    await gone('[data-open="b"]');
    for (const view of ['grid', 'table']) {
      await page.click(`[data-view-choice="${view}"]`);
      assert.ok(await page.isVisible('.syllabus-side'));
      await fits(view);
      await shot(`05-${view}`);
    }
    await page.click('[data-view-choice="list"]');

    // Multi-select with Shift and Ctrl.
    await page.click('[data-open="c"]');
    await page.click('[data-open="e"]', { modifiers: ['Shift'] });
    assert.deepEqual(await selected(), ['c', 'd', 'e']);
    await page.click('[data-open="d"]', { modifiers: ['Control'] });
    assert.deepEqual(await selected(), ['c', 'e']);
    await shot('06-syllabus-multi');
    await page.click('[data-bar="complete"]');
    await page.waitForSelector('[data-bar="incomplete"]');
    await page.keyboard.press('Escape');
    await gone('.selection-bar');

    // Duplicate copies the attachment.
    await page.click('[data-open="e"]', { button: 'right' });
    await shot('07-menu');
    await option('Duplicate');
    const twin = page.locator('[data-tile]', { hasText: 'Map (copy)' });
    await twin.waitFor();
    assert.equal((await stored('settings')).filter((s) => s.key.includes('-asset:')).length, 2);
    await twin.locator('[data-open]').focus();
    await page.keyboard.press('Delete');
    await page.click('[data-confirm]');
    await twin.waitFor({ state: 'detached' });

    // Drag into an Item.
    await page.dragAndDrop('[data-tile="c"]', '[data-tile="d"]');
    await gone('[data-tile="c"]');
    assert.equal((await stored('entries')).find((e) => e.id === 'c').parentId, 'd');

    // Move to another module with contents, attachment, and history.
    await page.click('[data-open="a"]');
    await page.click('[data-open="e"]', { modifiers: ['Control'] });
    await page.click('[data-bar="move"]');
    await page.check(`[data-challenge-id="${ids.chess}"][data-parent-id=""]`);
    await shot('08-move');
    await page.click('[data-move]');
    await gone('[data-tile="a"]');
    const moved = (await stored('entries')).filter((e) => ['a', 'b', 'e'].includes(e.id));
    assert.ok(moved.every((e) => e.challengeId === ids.chess && e.moduleId === 'chess'));
    assert.equal((await stored('sessions')).find((s) => s.id === 's1').challengeId, ids.chess);
    assert.ok((await stored('settings')).some((s) => s.key.startsWith('chess-asset:') && s.value.challengeId === ids.chess));

    // Explorer: book icon, keys, menu, and dropping.
    await page.click('#explorer-button');
    await page.click('[data-explorer-scope="full"]');
    await page.waitForSelector(`[data-explorer-challenge="${ids.chess}"]`);
    await shot('09-explorer');
    await page.focus('[data-explorer-entry="d"]');
    await page.keyboard.press('ArrowRight');
    await page.waitForSelector('[data-explorer-entry="c"]');
    await page.click('[data-open="d"]');
    await page.keyboard.press('ArrowRight');
    await page.dragAndDrop('[data-tile="c"]', `[data-explorer-challenge="${home}"]:not([data-explorer-entry])`);
    await page.waitForSelector(`.syllabus-main > .entry-list > .entry-tree-node > [data-tile="c"]`);
    await page.click('[data-explorer-entry="c"]', { button: 'right' });
    await option('Mark incomplete');
    await page.waitForSelector('[data-tile="c"] .is-todo', { state: 'attached' });

    // A specialised tool cannot leave its module.
    await page.click(`[data-explorer-challenge="${ids.chess}"]:not([data-explorer-entry])`);
    await page.waitForSelector('[data-tile="a"]');
    const special = (await stored('entries')).find((e) => e.challengeId === ids.chess && ['puzzle', 'line', 'diagram', 'game'].includes(e.type));
    await page.click('[data-tree="expand"]');
    await page.click(`[data-open="${special.id}"]`, { button: 'right' });
    await option('Move to');
    const blocked = page.locator(`[data-challenge-id="${home}"][data-parent-id=""]`);
    assert.ok(await blocked.isDisabled());
    assert.match(await page.textContent('.move-tree'), /only works in Chess/);
    await shot('10-move-blocked');
    await page.keyboard.press('Escape');
    await gone('.dialog');

    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await shot('11-dark');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await page.click('#explorer-button');
    await page.locator('#app').focus();
    await page.keyboard.press('?');
    await page.waitForSelector('.shortcut-help');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await card(home).waitFor();
    assert.deepEqual(await selected(), [home]);

    // Dashboard and Modules.
    await page.click('#nav-dashboard');
    await page.click(`[data-dashboard-row="${home}"] td`);
    assert.deepEqual(await selected(), [home]);
    await page.dblclick(`[data-dashboard-row="${home}"] td`);
    await heading('World history');
    await page.click('#nav-modules');
    await page.click('[data-module-tile="chess"]');
    assert.deepEqual(await selected(), ['chess']);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.module-guide-back');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-module-tile="chess"].is-selected');

    // Phones open with one tap and keep the Select button.
    await page.setViewportSize({ width: 390, height: 780 });
    await page.click('#nav-my-challenges');
    await card(home).waitFor();
    await fits('home phone');
    await shot('12-phone-home');
    await card(home).click();
    await heading('World history');
    await page.click('[data-select-toggle]');
    await page.click('[data-open="c"]');
    await page.click('[data-open="d"]');
    await fits('syllabus phone');
    await shot('13-phone-multi');
    await page.click('[data-bar="done"]');
    await page.click('[data-open="d"]');
    await heading('Empty unit');
    assert.deepEqual(errors, []);
    console.log('Selection browser checks passed.');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
