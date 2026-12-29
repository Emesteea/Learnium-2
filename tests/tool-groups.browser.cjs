// Run with a local Vite server: node tests/tool-groups.browser.cjs
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const fs = require('fs');
const XLSX = require('xlsx');
const { enterGuest } = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const SHOTS = process.env.LEARNIUM_SCREENSHOTS || '/tmp/learnium-tool-groups';
const MODULES = ['general-learning', 'chess', 'web-development', 'rubiks-cube'];
const COMMON = ['item', 'note', 'lesson', 'material'];
const PRACTICE = ['quiz', 'flashcards', 'exercise'];

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : {});
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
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
    const write = (map) => page.evaluate(async (rows) => (await window.loadTestModule('/Learnium-2/src/core/db.js')).putMany(rows), map);
    const home = async () => {
      await page.goto(BASE);
      await page.waitForSelector('#new-challenge');
    };
    const openChallenge = async (id) => {
      await home();
      await page.locator(`[data-open-challenge="${id}"]`).first().dblclick();
      await page.waitForSelector('[data-add]');
    };
    const menu = async (selector) => {
      await page.click(selector);
      await page.waitForSelector('.type-menu');
      return page.$$eval('[data-tool-group]', (nodes) => nodes.map((node) => ({
        id: node.dataset.toolGroup,
        types: [...node.querySelectorAll('[data-type]')].map((button) => button.dataset.type),
      })));
    };
    const closeDialog = async () => {
      await page.click('#modal-root [data-cancel]');
      await page.waitForSelector('#modal-root .dialog', { state: 'detached' });
    };
    const submit = async () => {
      await page.click('#modal-root form [type=submit]');
      await page.waitForSelector('#modal-root .dialog', { state: 'detached' });
    };

    const now = new Date().toISOString();
    await write({ challenges: MODULES.map((moduleId, i) => ({ id: moduleId, moduleId, title: `Test ${moduleId}`, description: '', objective: '', completed: false, sortOrder: i, createdAt: now, updatedAt: now })) });

    const forms = {};
    const templates = {};
    for (const moduleId of MODULES) {
      await openChallenge(moduleId);
      assert.equal(await page.locator('[data-add-starter]').count(), 0);
      const expected = moduleId === 'general-learning' ? ['common', 'practice'] : ['common', 'specialised', 'practice'];
      for (const selector of ['[data-add]', '[data-import]', '[data-empty-add]']) {
        const groups = await menu(selector);
        assert.deepEqual(groups.map((group) => group.id), expected);
        assert.deepEqual(groups[0].types, COMMON);
        assert.deepEqual(groups.at(-1).types, PRACTICE);
        if (groups.length === 3) assert(groups[1].types.every((type) => !COMMON.includes(type) && !PRACTICE.includes(type)));
        const box = await page.locator('.type-menu').boundingBox();
        assert(box.x >= 0 && box.x + box.width <= 1440, JSON.stringify(box));
        if (selector === '[data-add]') await page.screenshot({ path: `${SHOTS}/${moduleId}-add.png` });
        await page.mouse.click(5, 500);
        await page.waitForSelector('.type-menu', { state: 'detached' });
      }

      for (const type of ['note', 'lesson', ...PRACTICE]) {
        await menu('[data-add]');
        await page.click(`.type-menu [data-type="${type}"]`);
        const html = await page.locator('#modal-root form').innerHTML();
        forms[type] ??= html;
        assert.equal(html, forms[type], `${moduleId} ${type} form`);
        await closeDialog();

        await menu('[data-import]');
        await page.click(`.type-menu [data-type="${type}"]`);
        const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-template]')]);
        const book = XLSX.read(fs.readFileSync(await download.path()));
        const header = JSON.stringify(XLSX.utils.sheet_to_json(book.Sheets.Import, { header: 1 }));
        templates[type] ??= header;
        assert.equal(header, templates[type], `${moduleId} ${type} template`);
        await closeDialog();
      }

      await menu('[data-add]');
      await page.click('.type-menu [data-type="exercise"]');
      await page.fill('#modal-root [name=title]', 'Written task');
      await page.fill('#modal-root [name=instructions]', 'Explain the idea.');
      await submit();
      await page.locator('[data-open]', { hasText: 'Written task' }).dblclick();
      await page.click('[data-start]');
      await page.fill('[data-exercise-response]', 'My answer');
      await page.click('[data-finish-exercise]');
      await page.waitForSelector('.exercise-work, .general-workspace');
    }

    // Import an old Web Development template that still has code columns.
    await openChallenge('web-development');
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Title', 'Parent Path', 'Order', 'Content', 'HTML'], ['Imported lesson', '', '1', 'Plain content', '<p>x</p>']]), 'Import');
    await menu('[data-import]');
    await page.click('.type-menu [data-type="lesson"]');
    await page.setInputFiles('[data-workbook]', { name: 'old.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) });
    await page.click('[data-commit]:not([disabled])');
    await page.locator('[data-open]', { hasText: 'Imported lesson' }).waitFor();
    assert.equal('web' in (await read('entries')).find((row) => row.title === 'Imported lesson'), false);

    // Specialised tools still work and save ordinary notes.
    await menu('[data-add]');
    await page.click('.type-menu [data-type="coding-workspace"]');
    await page.fill('#modal-root [name=title]', 'Workspace');
    await submit();
    await page.click('[data-action="workspace-snippet"]');
    await submit();
    await page.waitForFunction(() => document.body.innerText.includes('Note saved'));
    const webNote = (await read('entries')).find((row) => row.title === 'Workspace — notes');
    assert.equal('web' in webNote, false);
    assert.match(webNote.content, /index\.html/);

    await openChallenge('rubiks-cube');
    await menu('[data-add]');
    await page.click('.type-menu [data-type="interactive-cube"]');
    await page.fill('#modal-root [name=title]', 'Cube');
    await submit();
    await page.getByRole('button', { name: 'Scramble' }).click();
    await page.click('[data-save-note]');
    await page.waitForFunction(() => document.body.innerText.includes('Note saved'));
    const cubeNote = (await read('entries')).find((row) => row.title === 'Cube — saved moves');
    assert.equal('cube' in cubeNote, false);

    // Outdated data is cleaned on load, restore, and Community publishing.
    const file = { id: 'f1', path: 'script.js', content: '1' };
    const outdated = [
      { id: 'old-lesson', challengeId: 'web-development', moduleId: 'web-development', parentId: null, type: 'lesson', title: 'Old lesson', content: '<p>Old</p>', web: { blocks: [{ id: 'b', type: 'code', files: [file] }] } },
      { id: 'old-exercise', challengeId: 'web-development', moduleId: 'web-development', parentId: null, type: 'exercise', title: 'Old exercise', instructions: 'Code', web: { coding: true, files: [file] } },
      { id: 'old-note', challengeId: 'rubiks-cube', moduleId: 'rubiks-cube', parentId: null, type: 'note', title: 'Old note', content: '<p>Old</p>', cube: { puzzle: '3x3', demonstrations: [{ title: 'D', setup: '', moves: 'R' }] } },
    ];
    const attempt = { id: 'old-attempt', challengeId: 'web-development', moduleId: 'web-development', entryId: 'old-exercise', kind: 'coding', status: 'completed', completedAt: now, files: [file], results: [] };
    await write({ entries: outdated, sessions: [attempt] });

    const published = await page.evaluate(async () => {
      const pkg = await window.loadTestModule('/Learnium-2/src/core/community/package.js');
      const out = {};
      for (const id of ['chess', 'web-development', 'rubiks-cube']) {
        const loaded = await pkg.loadPublishableChallenge(id);
        const result = await pkg.exportChallenge(loaded, { selected: loaded.data.entries.map((row) => row.id) });
        out[id] = (await pkg.validatePackage(result)).entries;
      }
      return out;
    });
    assert.equal(published.chess.find((row) => row.type === 'exercise').instructions, 'Explain the idea.');
    assert.equal('web' in published['web-development'].find((row) => row.title === 'Old lesson'), false);
    assert(published['web-development'].find((row) => row.type === 'coding-workspace').web.code);
    assert.equal('cube' in published['rubiks-cube'].find((row) => row.title === 'Old note'), false);

    const restored = await page.evaluate(async ({ outdated, attempt }) => {
      const backup = await window.loadTestModule('/Learnium-2/src/core/backup.js');
      const db = await window.loadTestModule('/Learnium-2/src/core/db.js');
      return backup.validateProfileData({ challenges: await db.getAll('challenges'), entries: outdated, sessions: [attempt] });
    }, { outdated, attempt });
    assert(restored.entries.every((row) => !('web' in row) && !('cube' in row)));
    assert.equal(restored.sessions.length, 0);

    await home();
    const entries = await read('entries');
    for (const row of outdated) {
      const saved = entries.find((entry) => entry.id === row.id);
      assert.equal(saved.title, row.title);
      assert(!('web' in saved) && !('cube' in saved));
    }
    assert(entries.find((row) => row.title === 'Workspace').web.code);
    assert(entries.find((row) => row.title === 'Cube').cube);
    assert(!(await read('sessions')).some((row) => row.id === 'old-attempt'));

    await openChallenge('web-development');
    await page.locator('[data-open]', { hasText: 'Old exercise' }).dblclick();
    await page.waitForSelector('[data-start]');

    // Nested menus and mobile layout.
    await openChallenge('chess');
    await menu('[data-add]');
    await page.click('.type-menu [data-type="item"]');
    await page.fill('[data-titles]', 'Unit');
    await page.click('[data-preview-button]');
    await page.click('[data-create]');
    await page.click('[data-expand]');
    assert.equal((await menu('[data-add-parent]')).length, 3);
    const nested = await page.locator('.type-menu').boundingBox();
    assert(nested.x >= 0 && nested.x + nested.width <= 1440);

    await page.setViewportSize({ width: 390, height: 844 });
    await openChallenge('chess');
    await menu('[data-add]');
    const mobile = await page.locator('.type-menu').boundingBox();
    assert(mobile.x >= 0 && mobile.x + mobile.width <= 390, JSON.stringify(mobile));
    const columns = await page.$$eval('[data-tool-group]', (nodes) => nodes.map((node) => node.getBoundingClientRect().left));
    assert.equal(new Set(columns).size, 1);
    await page.screenshot({ path: `${SHOTS}/chess-mobile.png` });

    assert.deepEqual(errors, []);
    console.log('Tool groups browser test passed.');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
