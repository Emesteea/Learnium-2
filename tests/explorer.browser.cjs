// Run with a local Vite server: node tests/explorer.browser.cjs
// Set EXPLORER_SHOTS to a folder to save screenshots.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const { enterGuest } = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';
const SHOTS = process.env.EXPLORER_SHOTS;
const PANEL = '#file-explorer';

// Import each module's example challenge, plus one challenge that is already complete.
async function seed(page) {
  await page.evaluate(async (base) => {
    const load = (path) => import(/* @vite-ignore */ `${base}src/${path}`);
    const { exampleChallenge } = await load('../tests/helpers/sample-challenge.mjs');
    const { prepareChallengeImport, saveChallengeImport } = await load('core/module-guide/import.js');
    const { default: modules } = await load('modules/registry.js');
    const { put } = await load('core/db.js');
    const titles = { chess: 'Chess tactics', 'general-learning': 'World history', 'web-development': 'Web basics', 'rubiks-cube': 'Cube solving' };
    for (const module of modules) {
      const challenge = await saveChallengeImport(prepareChallengeImport(JSON.stringify(exampleChallenge(module)), module));
      await put('challenges', { ...challenge, title: titles[module.id] });
    }
    const done = await saveChallengeImport(prepareChallengeImport(JSON.stringify(exampleChallenge(modules[1])), modules[1]));
    await put('challenges', { ...done, title: 'Finished course', completed: true });
    window.dispatchEvent(new Event('learnium-storage-data-changed'));
  }, new URL(BASE).pathname);
  await page.locator('.challenge-card', { hasText: 'Cube solving' }).waitFor();
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : { args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await require('./helpers/browser-account.cjs').startOnChallenges(context);
    let banner = true;
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(BASE).origin) return route.continue();
      if (banner && url.pathname.endsWith('/announcements')) {
        return route.fulfill({
          status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({ items: [{ id: 'a1', kind: 'info', title: 'Holiday schedule', body: 'Support replies may take longer this week.', startsAt: '2020-01-01T00:00:00Z', updatedAt: '2020-01-01T00:00:00Z', audience: 'all', format: 'message', dismissible: true }] }),
        });
      }
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
    const isOpen = () => page.locator('#app-shell').evaluate((node) => node.classList.contains('explorer-open'));
    const waitOpen = (open) => page.waitForFunction((value) => document.querySelector('#app-shell').classList.contains('explorer-open') === value, open);
    const box = (selector) => page.locator(selector).first().boundingBox();
    const settle = () => page.evaluate(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      await frame();
      await frame();
      await Promise.all(document.getAnimations().filter((item) => item instanceof CSSTransition).map((item) => item.finished.catch(() => {})));
      await frame();
    });
    const action = (name) => page.click(name === 'close' ? '#explorer-button' : `${PANEL} [data-explorer-action="${name}"]`);
    const heading = (text) => page.waitForFunction((value) => document.querySelector('#app h1')?.textContent === value, text);
    const challengeNames = () => page.locator(`${PANEL} .is-challenge .explorer-label`).allTextContents();
    const openChallenge = (title) => page.locator('.challenge-card', { hasText: title }).locator('.challenge-card-open').dblclick();
    const expand = (title) => page.locator(`${PANEL} [aria-label="Expand ${title}"]`).click();
    const openEntry = (title) => page.locator(`${PANEL} .explorer-link[title="${title}"]`).first().click();
    const entryTitle = (challenge, type) => page.evaluate(async ([base, name, id]) => {
      const { getAll } = await import(/* @vite-ignore */ `${base}src/core/db.js`);
      const owner = (await getAll('challenges')).find((row) => row.title === name).id;
      return (await getAll('entries')).find((row) => row.challengeId === owner && row.type === id).title;
    }, [new URL(BASE).pathname, challenge, type]);

    await page.goto(BASE);
    await enterGuest(page);
    await seed(page);
    await page.waitForSelector('#app-announcements');

    // The first visit starts unlocked and closed, with the button clear of the banner.
    assert.equal(await isOpen(), false);
    const button = await box('#explorer-button');
    const card = await box('.app-announcement');
    const header = await box('.topbar');
    assert.ok(Math.abs(button.x - header.width) < 1 && button.y === 0, 'button sits in the top-left corner beside the rail');
    assert.ok(card.x >= button.x + button.width, 'banner leaves room for the button');
    await page.keyboard.press('Shift+E');
    assert.equal(await isOpen(), false, 'Shift+E does nothing on the homepage');
    await shot('01-home-closed');

    // Opening it moves the banner and the page to the right.
    await page.click('#explorer-button');
    await waitOpen(true);
    await settle();
    const panel = await box(PANEL);
    assert.ok(panel.width <= 215, 'compact width');
    assert.ok(Math.abs((await box('#explorer-button')).x - button.x) < 1, 'button stays in place when the explorer opens');
    assert.ok(Math.abs(panel.x - header.width) < 1, 'explorer opens beside the navigation rail');
    for (const selector of ['#app-announcements', '#app']) {
      const area = await box(selector);
      assert.ok(Math.abs(area.x - (header.width + panel.width)) < 1 && Math.abs(area.x + area.width - 1440) < 1, `${selector} shares the width`);
    }
    assert.equal((await box(`${PANEL} .explorer-row`)).height, 22);
    assert.deepEqual((await challengeNames()).sort(), ['Chess tactics', 'Cube solving', 'Web basics', 'World history']);
    await action('expand');
    assert.ok(await page.locator(`${PANEL} .explorer-row`).count() > 25);
    const weights = await page.evaluate((root) => ['.is-challenge .explorer-label', '.explorer-row:not(.is-challenge) .explorer-label'].map((s) => Number(getComputedStyle(document.querySelector(`${root} ${s}`)).fontWeight)), PANEL);
    assert.ok(weights[0] > weights[1]);
    const scrolling = await page.evaluate(() => {
      const body = document.querySelector('.explorer-body');
      const before = window.scrollY;
      body.scrollTop = 200;
      return [body.scrollTop > 0, window.scrollY === before];
    });
    assert.deepEqual(scrolling, [true, true], 'separate scrolling');
    await page.evaluate(() => { document.querySelector('.explorer-body').scrollTop = 0; });
    await shot('02-home-open-expanded');
    assert.equal(await page.getAttribute('#explorer-button', 'aria-expanded'), 'true');
    await action('collapse');
    assert.equal(await page.locator(`${PANEL} .explorer-row`).count(), 4);

    // Explorer filters and sorting are independent of the homepage.
    await action('filter');
    await page.fill('#explorer-filter-search', 'cube');
    assert.deepEqual(await challengeNames(), ['Cube solving']);
    assert.equal(await page.locator('.challenge-card').count(), 4);
    assert.equal(await page.inputValue('#challenge-filter-search'), '');
    await page.keyboard.press('Control+Shift+E');
    assert.equal(await isOpen(), true, 'shortcuts are ignored while typing');
    await shot('03-filter');
    await action('clear');
    await page.selectOption('#explorer-filter-module', 'chess');
    assert.deepEqual(await challengeNames(), ['Chess tactics']);
    await action('clear');
    await page.fill('#challenge-filter-search', 'web');
    await page.waitForFunction(() => document.querySelectorAll('.challenge-card').length === 1);
    assert.equal((await challengeNames()).length, 4);
    await page.fill('#challenge-filter-search', '');
    await action('sort');
    await page.selectOption('#explorer-sort', 'title-desc');
    assert.deepEqual(await challengeNames(), ['World history', 'Web basics', 'Cube solving', 'Chess tactics']);
    assert.equal(await page.inputValue('#challenge-sort'), 'manual');
    await action('sort');

    // Unlocked: closes with the shortcut and starts closed after a refresh.
    await page.locator('#app h1').click();
    await page.keyboard.press('Control+Shift+E');
    await waitOpen(false);
    await page.keyboard.press('Control+Shift+E');
    await waitOpen(true);
    await page.reload();
    await page.waitForSelector('.challenge-card');
    assert.equal(await isOpen(), false);

    // Locked: cannot be closed and survives a refresh and a new tab.
    await page.keyboard.press('Control+Shift+E');
    await action('lock');
    await page.keyboard.press('Control+Shift+E');
    assert.equal(await isOpen(), true);
    await page.click('#explorer-button');
    await page.locator('.toast', { hasText: 'Unlock it to close it' }).first().waitFor();
    assert.equal(await isOpen(), true);
    await page.reload();
    await page.waitForSelector('.challenge-card');
    assert.equal(await isOpen(), true);
    assert.deepEqual(await challengeNames(), ['World history', 'Web basics', 'Cube solving', 'Chess tactics'], 'sort is remembered');
    const second = await context.newPage();
    await second.goto(BASE);
    await second.waitForSelector('#app-shell.explorer-open');
    await second.close();
    await page.click('#nav-modules');
    await page.waitForFunction(() => location.hash.startsWith('#/modules'));
    assert.equal(await isOpen(), true);
    await shot('04-modules-locked');
    await page.click('#nav-my-challenges');
    await page.waitForSelector('.challenge-card');
    await action('lock');
    assert.equal(await isOpen(), true, 'unlocking does not close it');
    await action('close');
    await waitOpen(false);

    // A challenge shows its own tree, with a switch to the full explorer and back.
    await openChallenge('World history');
    await page.waitForSelector('[data-tree-toggle]');
    await page.click('[data-tree-toggle]');
    await waitOpen(true);
    assert.equal(await page.textContent('[data-tree-toggle]'), 'Hide contents');
    assert.deepEqual(await challengeNames(), ['World history']);
    assert.equal(await page.locator(`${PANEL} [data-explorer-action="filter"]`).count(), 0);
    await shot('05-challenge');
    await page.click('[data-explorer-scope="full"]');
    assert.equal((await challengeNames()).length, 4);
    await page.click('[data-explorer-scope="challenge"]');
    assert.deepEqual(await challengeNames(), ['World history']);
    await page.locator('#app h1').click();
    await page.keyboard.press('Control+Shift+E');
    assert.equal((await challengeNames()).length, 4);
    await page.keyboard.press('Shift+E');
    assert.deepEqual(await challengeNames(), ['World history']);
    await page.keyboard.press('Shift+E');
    await waitOpen(false);
    await page.keyboard.press('Shift+E');
    await waitOpen(true);

    // An unfinished quiz asks before another challenge opens.
    await action('expand');
    const quiz = await entryTitle('World history', 'quiz');
    await openEntry(quiz);
    await heading(quiz);
    await page.click('[data-start]');
    const answer = page.locator('.quiz-question input').first();
    if (await answer.getAttribute('type') === 'text') await answer.fill('x');
    else await answer.check();
    await page.click('[data-submit-answer]');
    await page.locator('#app h1').click();
    await page.keyboard.press('Control+Shift+E');
    await openEntry('Chess tactics');
    await page.waitForSelector('#modal-root .dialog');
    await page.click('#modal-root [data-cancel]');
    await heading(quiz);
    await openEntry('Chess tactics');
    await page.click('#modal-root [data-confirm]');
    await heading('Chess tactics');
    assert.equal((await challengeNames()).length, 4, 'the full explorer stays in place');

    // Chess keeps the explorer, and toggling it never restarts the puzzle.
    const puzzle = await entryTitle('Chess tactics', 'puzzle');
    await page.locator('#app h1').click();
    await page.keyboard.press('Shift+E');
    await action('expand');
    await openEntry(puzzle);
    await page.waitForSelector('.board-square');
    await settle();
    assert.equal(await isOpen(), true);
    assert.ok((await box('.board-panel')).x >= (await box(PANEL)).width, 'the board is beside the explorer');
    await shot('06-chess-open');
    await page.evaluate(() => { document.querySelector('.board-host').firstElementChild.dataset.kept = '1'; });
    await page.click('[data-tree-toggle]');
    await waitOpen(false);
    await shot('07-chess-closed');
    await page.click('[data-tree-toggle]');
    await waitOpen(true);
    assert.equal(await page.locator('.board-host > [data-kept]').count(), 1, 'the same board is still in place');
    const line = await entryTitle('Chess tactics', 'line');
    await openEntry(line);
    await heading(line);
    await page.waitForSelector('.board-square');

    // Training continues while the explorer moves, and leaving it asks first and saves the attempt.
    await page.getByRole('button', { name: 'Start training' }).click();
    const square = (name) => page.locator(`.board-square[data-square="${name}"]`);
    await square('e2').click();
    await square('e4').click();
    await page.waitForFunction(() => /Your turn/.test(document.querySelector('[data-feedback]')?.textContent));
    await page.click('[data-tree-toggle]');
    await page.click('[data-tree-toggle]');
    await waitOpen(true);
    assert.equal(await square('e4').locator('*').count() > 0, true, 'the played move is still on the board');
    assert.match(await page.textContent('[data-feedback]'), /Your turn/);
    page.once('dialog', (dialog) => dialog.dismiss());
    await openEntry(puzzle);
    await page.waitForTimeout(150);
    assert.equal(await page.textContent('#app h1'), line);
    page.once('dialog', (dialog) => dialog.accept());
    await openEntry(puzzle);
    await heading(puzzle);
    const saved = await page.evaluate(async (base) => {
      const { getAll } = await import(/* @vite-ignore */ `${base}src/core/db.js`);
      return (await getAll('sessions')).map((row) => row.status);
    }, new URL(BASE).pathname);
    assert.ok(saved.includes('abandoned'), 'the unfinished attempt is saved');
    await openEntry(line);
    await heading(line);
    await page.waitForSelector('.board-square');

    // The board always fits its panel and stays beside the explorer, in every mode and window size.
    const boardFits = async (label) => {
      const problems = await page.evaluate(() => {
        const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
        const board = rect('.chess-board'), panel = rect('.board-panel'), toolbar = document.querySelector('.board-toolbar');
        const layout = rect('.activity-layout'), found = [];
        if (Math.abs(board.width - board.height) > 1) found.push('board is not square');
        if (board.top < (toolbar.hidden ? panel.top : toolbar.getBoundingClientRect().bottom)) found.push('board covers its toolbar');
        if (board.bottom > panel.bottom || board.right > panel.right) found.push('board is cut off');
        if ([...document.querySelectorAll('.activity-right-column button')].some((node) => node.offsetParent && node.getBoundingClientRect().right > layout.right + 1)) found.push('a button is cut off');
        if (document.querySelector('.activity-title-copy').offsetWidth < 150) found.push('the title is squeezed');
        const page = rect('.activity-page');
        if (innerWidth > 860 && page.height > 470 && innerHeight >= 800 && innerWidth > 1080 && page.bottom + scrollY > innerHeight + 1) found.push('the page is taller than the window');
        return found;
      });
      assert.deepEqual(problems, [], label);
    };
    const game = await entryTitle('Chess tactics', 'game');
    for (const title of [puzzle, game, line]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await openEntry(title);
      await heading(title);
      await page.waitForSelector('.board-square');
      for (const mode of ['first', 'analyse']) {
        await page.setViewportSize({ width: 1440, height: 900 });
        if (mode === 'analyse') await page.getByRole('button', { name: 'Analyse', exact: true }).click();
        for (const [width, height] of [[1920, 1000], [1440, 900], [1366, 650], [1000, 800], [900, 700]]) {
          await page.setViewportSize({ width, height });
          await settle();
          assert.ok((await box('.board-panel')).x > 212, 'the explorer never covers the board');
          await boardFits(`${title} ${mode} ${width}x${height} open`);
          await page.click('[data-tree-toggle]');
          await settle();
          await boardFits(`${title} ${mode} ${width}x${height} closed`);
          await page.click('[data-tree-toggle]');
        }
      }
    }
    await page.setViewportSize({ width: 1000, height: 800 });
    await settle();
    await shot('08-chess-1000-unlocked');
    await action('lock');
    await settle();
    assert.ok((await box('#app')).x > 200);
    assert.ok((await box('#app h1')).height < 60, 'the title is readable beside a locked explorer');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await shot('09-chess-1000-locked');
    await page.setViewportSize({ width: 1440, height: 900 });

    // Other wide tools.
    await page.locator('#app h1').click();
    await page.keyboard.press('Control+Shift+E');
    for (const [title, type, selector] of [['Web basics', 'coding-workspace', '.cm-editor'], ['Cube solving', 'cube-timer', '.rubiks-cube']]) {
      const name = await entryTitle(title, type);
      await openEntry(title);
      await heading(title);
      await action('expand');
      await openEntry(name);
      await page.waitForSelector(selector);
      await settle();
      assert.ok((await box(selector)).x > 212);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${type} fits`);
      await page.evaluate((target) => { document.querySelector(target).dataset.kept = '1'; }, selector);
      await page.locator('#app h1').click();
      await page.keyboard.press('Shift+E');
      await page.keyboard.press('Control+Shift+E');
      assert.equal(await page.locator(`${selector}[data-kept]`).count(), 1, `${type} was not redrawn`);
      await shot(`10-${type}`);
    }

    // Returning home changes a challenge explorer to the full one.
    await page.keyboard.press('Shift+E');
    assert.deepEqual(await challengeNames(), ['Cube solving']);
    await page.click('#home-button');
    await page.waitForSelector('.challenge-card');
    assert.equal((await challengeNames()).length, 4);

    // Jump shortcuts treat challenges as the top level. The explorer is still locked open here.
    const jump = (keys) => page.keyboard.press(`Control+${keys}`);
    const marked = () => page.locator(`${PANEL} .is-current .explorer-label`).allTextContents();
    const until = (text) => page.waitForFunction(([root, value]) => document.querySelector(`${root} .is-current .explorer-label`)?.textContent === value, [PANEL, text]);
    assert.deepEqual(await marked(), ['Cube solving'], 'the challenge you left is highlighted');
    await page.locator('#app h1').click();
    await jump('Shift+ArrowLeft');
    assert.deepEqual(await marked(), ['Cube solving'], 'nothing is above the homepage');
    await action('collapse');
    await jump('ArrowRight');
    await until('Chess tactics');
    assert.equal(await page.locator(`${PANEL} .explorer-row`).count(), 4, 'passing a challenge does not expand it');
    await jump('ArrowRight');
    await page.waitForTimeout(150);
    assert.deepEqual(await marked(), ['Chess tactics'], 'the last challenge stops there');
    await page.locator('#challenge-filter-search').focus();
    await jump('ArrowLeft');
    assert.deepEqual(await marked(), ['Chess tactics'], 'jumps are ignored while typing');
    await page.locator('#app h1').click();
    await jump('ArrowLeft');
    await until('Cube solving');
    await jump('ArrowLeft');
    await until('Web basics');
    await jump('ArrowLeft');
    await until('World history');
    await jump('ArrowLeft');
    await page.waitForTimeout(150);
    assert.deepEqual(await marked(), ['World history'], 'the first challenge stops there');
    await jump('Shift+ArrowRight');
    await heading('World history');
    assert.equal((await challengeNames()).length, 4, 'the full explorer stays in place');
    // Going down again returns to the entry you came from.
    await jump('Shift+ArrowRight');
    await heading('Unit 1: Foundations');
    await jump('ArrowRight');
    await heading('Unit 2: Next topic');
    await jump('Shift+ArrowRight');
    await heading('What this unit covers');
    await jump('Shift+ArrowLeft');
    await heading('Unit 2: Next topic');
    await jump('Shift+ArrowLeft');
    await heading('World history');
    await jump('Shift+ArrowLeft');
    await page.waitForSelector('.challenge-card');
    await until('World history');
    for (const title of ['World history', 'Unit 2: Next topic', 'What this unit covers']) {
      await jump('Shift+ArrowRight');
      await heading(title);
    }
    // Challenges are neighbours at the top level, and the explorer keeps its scope.
    await jump('Shift+ArrowLeft');
    await heading('Unit 2: Next topic');
    await jump('Shift+ArrowLeft');
    await heading('World history');
    await page.keyboard.press('Shift+E');
    await jump('ArrowRight');
    await heading('Web basics');
    assert.deepEqual(await challengeNames(), ['Web basics']);
    // Every quick press counts, one jump at a time.
    const press = (key, count, repeat = false, shiftKey = false) => page.evaluate(async (options) => {
      for (let i = 0; i < options.count; i += 1) {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: options.key, shiftKey: options.shiftKey, repeat: options.repeat, ctrlKey: true, bubbles: true, cancelable: true }));
        if (options.repeat) await new Promise((resolve) => setTimeout(resolve, 30));
      }
    }, { key, count, repeat, shiftKey });
    await press('ArrowRight', 2);
    await heading('Chess tactics');
    // Holding the keys keeps moving and steps at a readable pace.
    await press('ArrowLeft', 4, true);
    await page.waitForTimeout(400);
    const paused = await page.textContent('#app h1');
    assert.ok(['Cube solving', 'Web basics'].includes(paused), `released early, stopped at ${paused}`);
    for (let step = 0; step < 3 && (await page.textContent('#app h1')) !== 'World history'; step += 1) await jump('ArrowLeft');
    await heading('World history');
    await jump('ArrowLeft');
    await page.waitForTimeout(200);
    assert.equal(await page.textContent('#app h1'), 'World history');
    await press('ArrowRight', 40, true, true);
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('.activity-page'))), true, 'holding down reaches an entry');
    await press('ArrowLeft', 60, true, true);
    await page.waitForSelector('.challenge-card');
    await until('World history');
    await jump('ArrowRight');
    await until('Web basics');
    await jump('ArrowRight');
    await until('Cube solving');
    await jump('ArrowRight');
    await until('Chess tactics');
    await press('ArrowLeft', 4, true);
    await page.waitForTimeout(200);
    for (let i = 0; i < 3; i += 1) await jump('ArrowRight');
    await until('Chess tactics');
    await jump('ArrowLeft');
    await until('Cube solving');
    await jump('Shift+ArrowRight');
    await heading('Cube solving');
    // Holding through heavy tools leaves only the last one open.
    await jump('ArrowLeft');
    await heading('Web basics');
    await action('expand');
    const tools = ['Build a counter', 'Personal portfolio', 'Format JSON'];
    await openEntry(tools[0]);
    await heading(tools[0]);
    await jump('ArrowRight');
    await heading(tools[1]);
    await jump('ArrowLeft');
    await heading(tools[0]);
    await jump('ArrowRight');
    await heading(tools[1]);
    await jump('ArrowRight');
    await heading(tools[2]);
    await jump('ArrowRight');
    await page.waitForTimeout(500);
    await heading(tools[2]);
    assert.equal(await page.locator('#app > .activity-page').count(), 1);
    for (let i = 0; i < 3; i += 1) await jump('Shift+ArrowLeft');
    await heading('Web basics');
    await jump('ArrowRight');
    await heading('Cube solving');
    await page.keyboard.press('Shift+E');

    // With the explorer closed, jumps work inside a challenge and going up from the top opens the full explorer.
    await action('lock');
    await action('close');
    await waitOpen(false);
    await jump('ArrowLeft');
    await heading('Web basics');
    assert.equal(await isOpen(), false);
    await jump('Shift+ArrowLeft');
    await page.waitForSelector('.challenge-card');
    await waitOpen(true);
    await until('Web basics');
    assert.equal((await challengeNames()).length, 4);
    await page.keyboard.press('Control+Shift+E');
    await waitOpen(false);
    await jump('Shift+ArrowRight');
    await jump('ArrowRight');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.challenge-card').count(), 4, 'jumps do nothing on the homepage while the explorer is closed');
    await page.keyboard.press('Control+Shift+E');
    await until('Web basics');

    // They also work on the other learner pages, and Enter opens the highlighted challenge.
    await page.click('#nav-modules');
    await page.waitForFunction(() => location.hash.startsWith('#/modules'));
    await jump('ArrowLeft');
    await until('World history');
    await page.keyboard.press('Enter');
    await heading('World history');

    // A completed challenge is not listed, so leaving it highlights the first challenge.
    await page.click('#home-button');
    await page.waitForSelector('.challenge-card');
    await page.locator('.challenge-tab', { hasText: 'Completed' }).click();
    await openChallenge('Finished course');
    await heading('Finished course');
    await jump('Shift+ArrowLeft');
    await page.waitForFunction(() => document.querySelector('#app .home-page'));
    await until('World history');

    // Unfinished practice asks before a jump leaves it.
    await jump('Shift+ArrowRight');
    await heading('World history');
    await openEntry('World history');
    await action('expand');
    await openEntry(quiz);
    await heading(quiz);
    await page.click('[data-start]');
    if (await answer.getAttribute('type') === 'text') await answer.fill('x');
    else await answer.check();
    await page.click('[data-submit-answer]');
    await page.locator('#app h1').click();
    await jump('Shift+ArrowLeft');
    await page.waitForSelector('#modal-root .dialog');
    await page.click('#modal-root [data-cancel]');
    await heading(quiz);
    await jump('Shift+ArrowLeft');
    await page.click('#modal-root [data-confirm]');
    await page.waitForFunction((title) => document.querySelector('#app h1')?.textContent !== title, quiz);
    await page.click('#home-button');
    await page.waitForSelector('#app .home-page');
    await page.locator('.challenge-tab', { hasText: 'Active' }).click();
    await page.waitForSelector('.challenge-card');
    await action('lock');

    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await action('expand');
    await shot('11-home-dark');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });

    // Phones: the lock is ignored, and the panel slides over the page.
    await page.setViewportSize({ width: 390, height: 844 });
    await waitOpen(false);
    await page.reload();
    await page.waitForSelector('.challenge-card');
    assert.equal(await isOpen(), false);
    assert.equal(await page.locator('#explorer-button').isVisible(), false);
    const phoneCard = await box('.app-announcement');
    assert.ok(phoneCard.x < 24, 'the phone banner no longer leaves room for the book icon');
    await shot('12-phone-closed');
    await page.click('#mobile-utility-menu');
    await page.locator('#mobile-nav-sheet button', { hasText: 'File explorer' }).click();
    await settle();
    assert.equal((await box('#app')).x, 0);
    assert.equal(await page.locator(`${PANEL} [data-explorer-action="lock"]`).count(), 0);
    await shot('13-phone-open');
    await openEntry('World history');
    await heading('World history');
    await waitOpen(false);
    await page.click('[data-tree-toggle]');
    await waitOpen(true);
    await page.mouse.click(370, 600);
    await waitOpen(false);

    // Without a banner, the button stays clear of the page.
    banner = false;
    await page.goto(BASE);
    await page.waitForSelector('.challenge-card');
    for (const width of [390, 900, 1180, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(100);
      if (await isOpen()) await action('lock').then(() => action('close'));
      if (width <= 860) {
        assert.equal(await page.locator('#explorer-button').isVisible(), false, `book icon stays away at ${width}px`);
        await shot(`14-no-banner-${width}`);
        continue;
      }
      const b = await box('#explorer-button');
      const h = await box('.home-page .eyebrow');
      assert.ok(b.x + b.width <= h.x || b.y + b.height <= h.y, `button is clear at ${width}px`);
      await shot(`14-no-banner-${width}`);
    }

    // The button is on every learner page, never covers content, and is absent from the Admin Panel.
    const buttonIsClear = async (label) => {
      const covered = await page.evaluate(() => {
        const button = document.querySelector('#explorer-button').getBoundingClientRect();
        if (!button.width) return ['no button'];
        const probe = document.createRange();
        return [...document.querySelectorAll('#app *, .app-announcement, .drive-warning-banner *')].filter((node) => {
          const own = [...node.childNodes].filter((child) => child.nodeType === 3 && child.textContent.trim());
          const areas = node.matches('button, input, select, a, img, canvas, .board-panel, .app-announcement') ? [node.getBoundingClientRect()] : own.flatMap((child) => { probe.selectNodeContents(child); return [...probe.getClientRects()]; });
          return areas.some((r) => r.width && r.right > button.left && r.left < button.right && r.bottom > button.top && r.top < button.bottom);
        }).map((node) => node.outerHTML.slice(0, 80));
      });
      assert.deepEqual(covered, [], label);
    };
    const sizes = [[390, 844], [900, 800], [1180, 800], [1440, 900], [1920, 1000]];
    const checkButton = async (label) => {
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await settle();
        await page.evaluate(() => window.scrollTo(0, 0));
        if (width <= 860) {
          assert.equal(await page.locator('#explorer-button').isVisible(), false, `${label} hides the book icon at ${width}px`);
          await shot(`15-${label}-${width}`);
          continue;
        }
        for (const drive of [true, false]) {
          await page.evaluate((shown) => { const node = document.querySelector('.drive-warning-banner'); if (node) node.hidden = !shown; }, drive);
          await buttonIsClear(`${label} at ${width}px, Drive notice ${drive ? 'shown' : 'hidden'}`);
        }
        await shot(`15-${label}-${width}`);
      }
    };
    for (const id of ['modules', 'community', 'announcements']) {
      await page.click(`#nav-${id}`);
      await page.waitForFunction((name) => location.hash.startsWith(`#/${name}`), id);
      await page.waitForTimeout(500);
      await checkButton(id);
    }
    await page.click('#nav-my-challenges');
    await openChallenge('Chess tactics');
    await heading('Chess tactics');
    await checkButton('challenge');
    const openExplorer = async () => {
      if (await page.locator('#explorer-button').isVisible()) await page.click('#explorer-button');
      else {
        await page.locator('.mobile-page-menu, #mobile-utility-menu').first().click();
        await page.locator('#mobile-nav-sheet button', { hasText: 'File explorer' }).click();
      }
    };
    const closeExplorer = async () => {
      if (await page.locator('#explorer-button').isVisible()) await action('close');
      else await page.mouse.click(20, 400);
    };
    await openExplorer();
    await waitOpen(true);
    assert.equal((await challengeNames()).length, 4, 'the button shows all challenges inside a challenge');
    await closeExplorer();
    await waitOpen(false);
    if (await page.locator('#explorer-button').isVisible()) {
      assert.equal(await page.evaluate(() => document.activeElement.id), 'explorer-button');
    }
    // The rail button closes the explorer however it was opened.
    for (const opener of ['#explorer-button', '[data-tree-toggle]']) {
      if (opener === '#explorer-button' && !(await page.locator('#explorer-button').isVisible())) continue;
      await page.click(opener);
      await waitOpen(true);
      await closeExplorer();
      await waitOpen(false);
    }
    for (const [name, title] of [['Chess tactics', line], ['Chess tactics', 'Before every move'], ['Web basics', tools[0]], ['Cube solving', 'Timed solves']]) {
      await openExplorer();
      await waitOpen(true);
      await action('expand');
      await page.locator(`${PANEL} li`, { hasText: name }).first().locator('.explorer-link', { hasText: title }).first().click();
      await heading(title);
      await closeExplorer();
      await waitOpen(false);
      await checkButton(title.replaceAll(' ', '-'));
    }
    assert.deepEqual(errors, []);
    console.log('explorer browser checks passed');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
