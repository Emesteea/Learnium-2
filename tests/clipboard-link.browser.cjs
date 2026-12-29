// Run with a local Vite server: node tests/clipboard-link.browser.cjs
// Set LINK_SHOTS to a folder to save screenshots.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const { enterGuest, startOnChallenges } = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const SHOTS = process.env.LINK_SHOTS;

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
    const exact = (name) => page.locator('.context-menu button').filter({ has: page.locator('.menu-label', { hasText: new RegExp(`^${name}$`) }) }).click();
    const tree = (id) => `[data-explorer-entry="${id}"]`;
    const inTree = (id) => page.waitForSelector(`.explorer-row.is-selected ${tree(id)}`);
    const onPage = (id) => page.waitForSelector(`[data-tile="${id}"].is-selected`);
    const live = async () => (await stored('entries')).filter((e) => !e.deletedAt);

    // Many challenges make the explorer scroll.
    await page.evaluate(async ([base, id]) => {
      const { put, getAll } = await import(/* @vite-ignore */ `${base}src/core/db.js`);
      const c = (await getAll('challenges')).find((row) => row.id === id);
      const item = (await getAll('entries')).find((row) => row.id === 'a');
      for (let i = 0; i < 45; i += 1) {
        const cid = `extra-${i}`;
        await put('challenges', { ...c, id: cid, title: `Extra ${i}`, sortOrder: i < 20 ? -100 + i : 100 + i });
        for (let k = 0; k < 4; k += 1) await put('entries', { ...item, id: `${cid}-${k}`, challengeId: cid, title: `Part ${k}`, sortOrder: k });
      }
      for (let k = 0; k < 14; k += 1) await put('entries', { ...item, id: `n${k}`, title: `Note ${k}`, type: 'note', content: 'x', sortOrder: 50 + k });
      await put('entries', { ...item, id: 'z', title: 'Last unit', sortOrder: 99 });
      for (let k = 0; k < 3; k += 1) await put('entries', { ...item, id: `z${k}`, parentId: 'z', title: `Inside ${k}`, type: 'note', content: 'x', sortOrder: k });
      window.dispatchEvent(new Event('learnium-storage-data-changed'));
    }, [new URL(BASE).pathname, home]);
    await card('extra-0').waitFor();

    // Down selects the first item even from a toolbar button, and Esc leaves no focus ring.
    await page.focus('[data-view-choice="grid"]');
    await page.keyboard.press('ArrowDown');
    assert.deepEqual(await selected(), ['extra-0']);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'app');
    await page.keyboard.press('ArrowDown');
    assert.deepEqual(await selected(), ['extra-0']);
    await page.keyboard.press('End');
    await page.waitForTimeout(100);
    const end = await page.evaluate(() => scrollY);
    await page.keyboard.press('ArrowDown');
    assert.ok((await page.evaluate(() => scrollY)) > end, 'Down past the end scrolls');
    await page.keyboard.press('Escape');

    // One Ctrl+click starts selection mode.
    await card(home).click({ modifiers: ['Control'] });
    await page.waitForSelector('.selection-bar');
    assert.equal(await page.locator('[data-bar="move"], [data-bar="copy"]').count(), 0);
    await card(home).click({ modifiers: ['Control'] });
    await gone('.selection-bar');

    // Select from the ••• menu, then duplicate the challenge.
    await page.click(`[data-challenge-menu="${home}"]`);
    await page.click('.context-menu [data-select-item]');
    await page.click('[data-bar="duplicate"]');
    const twin = page.locator('.challenge-card', { hasText: 'World history (copy)' });
    await twin.waitFor();
    const twinId = await twin.getAttribute('data-challenge');
    assert.equal((await live()).filter((e) => e.challengeId === twinId).length, (await live()).filter((e) => e.challengeId === home).length);
    assert.ok((await stored('settings')).some((s) => s.value?.challengeId === twinId));
    await page.keyboard.press('Escape');

    // Syllabus: an expanded container brings its contents into view.
    await card(home).dblclick();
    await heading('World history');
    await page.keyboard.press('ArrowDown');
    assert.deepEqual(await selected(), ['a']);
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowRight');
    await page.waitForSelector('[data-tile="z2"]');
    await page.waitForTimeout(150);
    const last = await page.locator('[data-tile="z2"]').boundingBox();
    assert.ok(last.y + last.height <= 820, 'contents of the last container are visible');
    await page.keyboard.press('ArrowLeft');
    await gone('[data-tile="z2"]');

    // Clipboard.
    await page.click('[data-open="c"]');
    await page.keyboard.press('Control+x');
    await page.waitForSelector('[data-tile="c"].is-cut');
    await shot('01-cut');
    await page.keyboard.press('Escape');
    await gone('.is-cut');
    assert.equal((await live()).find((e) => e.id === 'c').parentId, null);
    await page.click('[data-open="c"]', { button: 'right' });
    await shot('02-menu');
    await exact('Copy');
    await page.click('[data-open="d"]', { button: 'right' });
    await exact('Paste inside');
    await page.waitForSelector('[data-parent="d"] [data-tile]');
    await page.click('[data-release]');
    await page.click('[data-open="e"]');
    await page.keyboard.press('Control+x');
    await page.dblclick('[data-open="d"]');
    await heading('Empty unit');
    await page.keyboard.press('Control+v');
    await onPage('e');
    await gone('.clipboard-strip');
    await page.click('[data-open="e"]', { button: 'right' });
    await exact('Copy to…');
    await page.check(`[data-challenge-id="${ids.chess}"][data-parent-id=""]`);
    await page.click('[data-move]');
    await gone('.dialog');
    assert.ok((await stored('settings')).some((s) => s.key.startsWith('chess-asset:') && s.value.challengeId === ids.chess));
    await page.click('[data-back]');
    await heading('World history');

    // Linked explorer.
    await page.click('[data-tree-toggle]');
    assert.equal(await page.getAttribute('[data-explorer-action="link"]', 'aria-pressed'), 'true');
    assert.equal(await page.locator('[data-explorer-action="close"]').count(), 0);
    await inTree('d');
    await page.click('[data-open="c"]');
    await inTree('c');
    await page.focus(tree('c'));
    await page.keyboard.press('ArrowUp');
    await onPage('a');
    await page.keyboard.press('ArrowRight');
    await page.waitForSelector('[data-tile="b"]');
    await page.keyboard.press('ArrowDown');
    await onPage('b');
    await page.click('[data-expand="a"]');
    await gone(tree('b'));
    await page.click('[data-explorer-action="expand"]');
    await page.waitForSelector('[data-tile="z0"]');
    await page.click('[data-tree="collapse"]');
    await gone(tree('z0'));
    // From inside an Item, moving outside it changes the level shown.
    await page.dblclick('[data-open="a"]');
    await heading('Ancient world');
    await page.focus(tree('a'));
    await page.keyboard.press('ArrowDown');
    await onPage('b');
    await page.keyboard.press('ArrowDown');
    await heading('World history');
    await onPage('c');
    await page.waitForTimeout(300); assert.equal(await page.evaluate(() => document.activeElement.dataset.explorerEntry || document.activeElement.outerHTML.slice(0, 120)), 'c');

    await page.click('[data-explorer-scope="full"]');
    await page.waitForSelector('li.is-linked');
    const offset = await page.evaluate(() => {
      const body = document.querySelector('.explorer-body').getBoundingClientRect();
      const area = document.querySelector('li.is-linked').getBoundingClientRect();
      const mark = document.querySelector('.explorer-row.is-selected').getBoundingClientRect();
      return { mark: mark.top >= body.top && mark.bottom <= body.bottom, gap: Math.abs(area.top + area.height / 2 - (body.top + body.height / 2)), tall: area.height > body.height - 16 };
    });
    assert.ok(offset.mark && (offset.tall || offset.gap < 4), JSON.stringify(offset));
    await shot('03-linked');

    // Unlinked.
    await page.click('[data-explorer-action="link"]');
    await gone('li.is-linked');
    await page.click(`[data-explorer-toggle="a"]`);
    await page.waitForSelector(tree('b'));
    assert.equal(await page.locator('[data-tile="b"]').count(), 0);
    await page.focus(tree('b'));
    await page.keyboard.press('ArrowDown');
    assert.deepEqual(await selected(), ['c']);
    await page.click('[data-explorer-action="link"]');
    await page.waitForSelector('li.is-linked');

    // Jumps stop at the end and reveal an expanded last challenge.
    await page.click(`[data-explorer-toggle="challenge:extra-44"]`);
    await page.click('[data-explorer-challenge="extra-43"]:not([data-explorer-entry])');
    await heading('Extra 43');
    await page.locator('#app h1').click();
    await page.keyboard.press('Control+ArrowRight');
    await heading('Extra 44');
    await page.keyboard.press('Control+ArrowRight');
    await page.waitForTimeout(200);
    assert.equal(await page.textContent('#app h1'), 'Extra 44');
    const bottom = await page.evaluate(() => document.querySelector('[data-explorer-entry="extra-44-3"]').getBoundingClientRect().bottom - document.querySelector('.explorer-body').getBoundingClientRect().bottom);
    assert.ok(bottom <= 0, 'contents of the last challenge are visible');

    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await shot('04-dark');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });

    // Medium screens can still close the explorer.
    await page.setViewportSize({ width: 900, height: 800 });
    await shot('05-medium');
    await page.click('#explorer-button');
    await page.waitForFunction(() => !document.querySelector('#app-shell').classList.contains('explorer-open'));

    await page.setViewportSize({ width: 390, height: 780 });
    await page.click('[data-select-toggle]');
    await page.click('[data-open="extra-44-0"]');
    await shot('06-phone');
    await page.click('[data-bar="clip"]');
    await page.waitForSelector('[data-paste]');
    await fits('phone');
    await shot('07-phone-paste');
    assert.deepEqual(errors, []);
    console.log('Clipboard and link browser checks passed.');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
