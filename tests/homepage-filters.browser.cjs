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

    async function create(moduleId, title, category = '', difficulty = '') {
      await page.click('#new-challenge');
      const form = page.locator('#modal-root form');
      await form.locator('[name=moduleId]').selectOption(moduleId);
      await form.locator('[name=title]').fill(title);
      await form.locator('[name=category]').fill(category);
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
    await page.locator('[data-more-challenge-filters]').click();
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
    await page.fill('#modal-root [name=category]', 'Books');
    await page.selectOption('#modal-root [name=difficulty]', 'beginner');
    await page.locator('#modal-root form button:not([type=button])').last().click();
    await page.waitForSelector('#modal-root .dialog', { state: 'detached' });
    await page.reload();
    await page.waitForSelector('#new-challenge');
    assert.match(await page.locator('.challenge-card', { hasText: 'Daily reading' }).innerText(), /Books/);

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
