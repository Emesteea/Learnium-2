// Shared steps for browser tests that use the welcome page and separate Google flows.
const setupHandlers = new WeakSet();

// Tests of other features start on My challenges. tests/dashboard.browser.cjs covers the Dashboard start page.
async function startOnChallenges(context) {
  await context.addInitScript(() => {
    try {
      sessionStorage.setItem('learnium2-home-page', 'challenges');
      localStorage.setItem('learnium2-mobile-mode', 'prepare');
    } catch { /* Pages without storage. */ }
  });
}

async function enterGuest(page, { dashboard = false } = {}) {
  if (!setupHandlers.has(page)) {
    setupHandlers.add(page);
    // Regression tests for other features postpone the optional account setup.
    await page.addLocatorHandler(page.locator('#modal-root .account-setup'), async () => {
      await page.locator('#modal-root .account-setup [data-later]').click({ timeout: 5000 }).catch(() => {});
    });
  }
  await page.waitForSelector('#learnium-welcome [data-welcome-guest], #app-shell:not([hidden]) .home-page, #app-shell:not([hidden]) #new-challenge');
  if (await page.locator('#learnium-welcome [data-welcome-guest]').count()) {
    await page.click('#learnium-welcome [data-welcome-guest]');
  }
  await page.waitForSelector('#app-shell:not([hidden]) .home-page');
  const modeSwitch = page.locator('#mobile-utility-mode:visible, #mobile-mode-switch:visible').first();
  if (!dashboard && await modeSwitch.count() && !(await page.locator('#new-challenge').count())) {
    await modeSwitch.click();
  }
  await page.waitForSelector(dashboard ? '#app-shell:not([hidden]) .home-page' : '#app-shell:not([hidden]) #new-challenge');
}

// Complete sign-in after clicking a sign-in button, then connect Drive through its settings.
async function finishSignIn(page, { connectDrive = true } = {}) {
  await page.waitForFunction(() => {
    const session = JSON.parse(localStorage.getItem('learnium2-session') || 'null');
    return session?.mode === 'account' && !document.querySelector('#app-shell')?.hidden &&
      document.querySelector('#profile-button') && !document.querySelector('.sync-startup');
  }, null, { timeout: 30000 });
  const created = await page.evaluate(() => {
    const session = JSON.parse(localStorage.getItem('learnium2-session') || 'null');
    return Boolean(session?.state && !session.state.profileConfirmed);
  });
  if (created) {
    const later = await page.waitForSelector('[data-later]', { timeout: 1500 }).catch(() => null);
    if (later) await later.click();
  }
  if (connectDrive) {
    const connected = await page.evaluate(() => Boolean(JSON.parse(localStorage.getItem('learnium2-session') || 'null')?.state?.drive?.connected));
    if (!connected) {
      await page.click('#settings-button');
      await page.click('[data-sync-settings]');
      await page.waitForSelector('[data-sync-connect]');
      await Promise.all([
        page.waitForNavigation({ timeout: 30000 }),
        page.click('[data-sync-connect]'),
      ]).catch(async (error) => {
        // The OAuth flow may complete without a further navigation after the first one.
        if (!await page.locator('#sync-button:not([hidden])').count()) throw error;
      });
      await page.waitForSelector('#sync-button:not([hidden])', { timeout: 30000 });
    }
    await page.waitForFunction(() => document.querySelector('#sync-button')?.dataset.status === 'synced', null, { timeout: 30000 });
  }
}

async function signOut(page) {
  await page.waitForSelector('[data-confirm-signout]:not([disabled])');
  await page.click('[data-confirm-signout]');
  await page.waitForSelector('#learnium-welcome [data-welcome-guest]', { timeout: 30000 });
}

module.exports = { startOnChallenges, enterGuest, finishSignIn, signOut };
