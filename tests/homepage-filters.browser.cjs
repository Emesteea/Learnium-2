// Run with a local Vite server: node tests/homepage-filters.browser.cjs
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert');
const { enterGuest } = require('./helpers/browser-account.cjs');

const BASE = process.env.LEARNIUM_TEST_URL || 'http://localhost:5174/Learnium-2/';

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : {});
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await require('./helpers/browser-account.cjs').startOnChallenges(context);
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

    const shot = async (name) => {
      if (!process.env.FILTER_SHOTS) return;
      await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
      await page.screenshot({ path: `${process.env.FILTER_SHOTS}/${name}.png` });
    };
    const row = (name) => page.locator('.category-list li', { has: page.locator('strong', { hasText: name }) });
    const addCategory = async (name) => {
      await page.fill('[data-add-category] input', name);
      await page.click('[data-add-category] button');
    };
    // Categories can be prepared before the first challenge.
    await page.click('#manage-categories');
    await addCategory('Unused');
    await row('Unused').waitFor();
    await page.click('#modal-root [data-done]');

    async function create(moduleId, title, category = '', difficulty = '') {
      await page.click('#new-challenge');
      const form = page.locator('#modal-root form');
      await form.locator('[name=moduleId]').selectOption(moduleId);
      await form.locator('[name=title]').fill(title);
      const choice = form.locator('[name=categoryChoice]');
      assert.equal(await form.locator('[name=newCategory]').isVisible(), false);
      if (category && await choice.locator(`option[value="category:${category.toLowerCase()}"]`).count()) await choice.selectOption(`category:${category.toLowerCase()}`);
      else if (category) {
        await choice.selectOption('new');
        await form.locator('[name=newCategory]').fill(category);
      }
      await form.locator('[name=difficulty]').selectOption(difficulty);
      await form.locator('button:not([type=button])').last().click();
      await page.waitForSelector('#modal-root .dialog', { state: 'detached' });
    }
    await create('chess', 'Chess openings', 'Games', 'beginner');
    await create('web-development', 'Learn HTML', 'Programming', 'intermediate');
    await create('chess', 'Chess endgames', 'Games', 'advanced');
    await create('general-learning', 'Daily reading');

    const titles = async () => (await page.locator('.challenge-card h2').allTextContents()).sort();
    assert.equal((await titles()).length, 4);
    await page.selectOption('#challenge-filter-module', 'chess');
    assert.deepEqual(await titles(), ['Chess endgames', 'Chess openings']);
    await shot('home-filters');
    await page.selectOption('#challenge-filter-difficulty', 'beginner');
    assert.deepEqual(await titles(), ['Chess openings']);
    await page.locator('.challenge-filters [data-clear-challenge-filters]').click();
    await page.selectOption('#challenge-filter-category', 'category:programming');
    assert.deepEqual(await titles(), ['Learn HTML']);
    await page.selectOption('#challenge-filter-category', 'none');
    assert.deepEqual(await titles(), ['Daily reading']);
    await page.locator('.challenge-filters [data-clear-challenge-filters]').click();

    await page.locator('#challenge-filter-search').pressSequentially('chess');
    assert.equal(await page.locator('#challenge-filter-search').inputValue(), 'chess');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'challenge-filter-search');
    assert.deepEqual(await titles(), ['Chess endgames', 'Chess openings']);
    await page.fill('#challenge-filter-search', 'nothing matches this');
    await page.getByText('No matching challenges').waitFor();
    await page.locator('.empty-state [data-clear-challenge-filters]').click();
    assert.equal((await titles()).length, 4);

    await page.selectOption('#challenge-group', 'module');
    assert.equal(await page.locator('.challenge-group').count(), 3);

    const reading = page.locator('.challenge-card', { hasText: 'Daily reading' });
    await reading.locator('[data-challenge-menu]').click();
    await page.locator('[data-edit]').click();
    await page.selectOption('#modal-root [name=categoryChoice]', 'new');
    await page.fill('#modal-root [name=newCategory]', 'Books');
    await page.selectOption('#modal-root [name=difficulty]', 'beginner');
    await page.locator('#modal-root form button:not([type=button])').last().click();
    await page.waitForSelector('#modal-root .dialog', { state: 'detached' });
    await page.reload();
    await page.waitForSelector('#new-challenge');
    await page.click('[data-view-choice="list"]');
    assert.match(await page.locator('.challenge-card', { hasText: 'Daily reading' }).innerText(), /Books/);

    // Managing categories updates the challenges and the active filter.
    await page.selectOption('#challenge-filter-category', 'category:games');
    await page.click('#manage-categories');
    assert.match(await row('Games').innerText(), /2 challenges/);
    assert.match(await row('Unused').innerText(), /Not used/);
    await shot('category-manager');
    await addCategory('games');
    await page.locator('#modal-root [data-error]', { hasText: 'already exists' }).waitFor();
    await row('Games').locator('[data-mode=rename]').click();
    await page.fill('[data-rename] input', 'Board games');
    await page.press('[data-rename] input', 'Enter');
    await row('Board games').waitFor();
    assert.equal(await page.inputValue('#challenge-filter-category'), 'category:board games');
    assert.deepEqual(await titles(), ['Chess endgames', 'Chess openings']);
    await row('Board games').locator('[data-mode=delete]').click();
    assert.match(await page.textContent('.category-confirm'), /2 challenges will become uncategorised/);
    await page.click('.category-confirm [data-confirm]');
    await row('Board games').waitFor({ state: 'detached' });
    assert.equal(await page.inputValue('#challenge-filter-category'), '');
    assert.equal(await page.locator('#challenge-filter-category option[value="category:board games"]').count(), 0);
    await page.click('#modal-root [data-done]');
    await page.reload();
    await page.waitForSelector('#new-challenge');
    assert.equal(await page.locator('#challenge-filter-category option[value="category:unused"]').count(), 1);
    assert.doesNotMatch(await page.locator('.challenge-card', { hasText: 'Chess openings' }).innerText(), /games/i);

    await page.locator('.challenge-card', { hasText: 'Learn HTML' }).locator('[data-challenge-menu]').click();
    await page.locator('[data-complete]').click();
    await page.click('[data-challenge-tab=completed]');
    assert.deepEqual(await titles(), ['Learn HTML']);
    await page.selectOption('#challenge-filter-module', 'chess');
    assert.deepEqual(await titles(), []);
    await page.locator('.challenge-filters [data-clear-challenge-filters]').click();
    await page.click('[data-challenge-tab=active]');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('#challenge-controls-toggle');
    assert.equal(await page.locator('#challenge-filter-category').isVisible(), true);
    await shot('home-filters-phone');
    await page.click('#manage-categories');
    await shot('category-manager-phone');
    await page.click('#modal-root [data-done]');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await page.selectOption('#challenge-filter-module', 'chess');
    assert.equal((await titles()).length, 2);

    await page.evaluate(() => {
      sessionStorage.removeItem('test-switch-messages');
    });
    await context.addInitScript(() => {
      window.switchMessages = [];
      new MutationObserver(() => {
        for (const node of document.querySelectorAll('#profile-switch-overlay h2, .welcome-loading p, .sync-startup h2')) {
          if (!window.switchMessages.includes(node.textContent)) window.switchMessages.push(node.textContent);
        }
      }).observe(document, { childList: true, subtree: true });
    });
    await page.click('#profile-button');
    await page.click('[data-create-profile]');
    await page.fill('#modal-root [name=profileName]', 'Second learner');
    await Promise.all([
      page.waitForNavigation(),
      page.locator('#modal-root form button[type=submit], #modal-root form button:not([type])').last().click(),
    ]);
    await page.waitForSelector('#app-shell:not([hidden]) #new-challenge');
    await page.waitForSelector('.sync-startup', { state: 'detached' });
    assert.match(await page.locator('#profile-button').getAttribute('aria-label'), /Second learner/);
    assert.equal((await titles()).length, 0);
    await page.click('#manage-categories');
    await page.locator('.category-empty').waitFor();
    await page.click('#modal-root [data-done]');
    const messages = await page.evaluate(() => window.switchMessages);
    assert(messages.some((message) => message.includes('Switching to Second learner')), JSON.stringify(messages));

    await page.click('#profile-button');
    await Promise.all([
      page.waitForNavigation(),
      page.locator('[data-switch-profile]').first().click(),
    ]);
    await page.waitForSelector('#app-shell:not([hidden]) #new-challenge');
    assert.equal((await titles()).length, 3);
    assert.deepEqual(errors, []);
    console.log('Homepage filters and profile switching passed.');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
