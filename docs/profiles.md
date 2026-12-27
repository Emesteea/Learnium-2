# Profiles and Google accounts

Learnium 2 starts with one default profile. Users can create additional profiles from the profile menu in the top bar.

## Profile capacity

`DEFAULT_PROFILE_LIMIT` in `src/core/profiles.js` sets the default capacity to **3**. Change this value to allow more profiles, or set it to `null` for unlimited profiles.

`setProfileLimit(limit)` sets an account-specific limit on the current device. A future paid plan can use this function after determining the user's entitlement. Lowering a limit preserves existing profiles and prevents creating additional ones until the account is below the limit. If devices create profiles while offline, synchronisation preserves all of them even if the combined number exceeds the limit.

## Storage

- The default profile continues to use the existing `chess-notebook-local` and `learnium-2-sync` databases.
- Additional profiles have separate data and synchronisation databases.
- All profiles under one account share that account's Google Drive connection.
- Profile names and deletions synchronise through Google Drive. Additional profiles use separate Drive file identifiers, so older versions of Learnium do not mix their data into the default profile.
- Signing in with a different Google account opens a separate set of profiles on that browser.

## Backups

A backup of one profile uses the existing `chess-notebook-backup` format. A backup containing several profiles uses `learnium-2-profiles-backup`. Restoring copies data into the selected destination profiles without using the source profile identifiers as storage locations.

## Feedback

Signed-in users send feedback directly to the Community database. Feedback uses the active profile's name or an optional anonymous name. The owner reads and replies to feedback in **Admin panel → Feedback**. Users can read replies and delete their messages in **Feedback → My feedback**.

## Tests

```sh
npm test
npm run build
node tests/profiles.browser.cjs
node tests/google-drive-sync.browser.cjs
```

The browser tests require a running Vite development server and Playwright. Configure `PLAYWRIGHT_MODULE`, `CHROMIUM_PATH`, and `LEARNIUM_TEST_URL` as needed.
