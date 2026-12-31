# Development and deployment

## Local setup

Use Node.js 22, which is the version used by the deployment workflow, and npm.

```sh
npm ci
npm run dev
```

Open `http://localhost:5174/Learnium-2/`. The development server uses a fixed port because browser data and Google authorisation depend on the website address.

On Windows, double-clicking `START_LEARNIUM_2.bat` installs dependencies if needed, starts the server, and opens the application.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server on `localhost:5174` |
| `npm run build` | Create the production site in `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the Node unit tests in `tests/*.test.js` |

## Development rules

1. **Preserve existing data and behaviour.** Users may already have challenges, backups, and synchronised devices. Read existing records and backups correctly after a change.
2. **Keep responsibilities separate.** Put shared platform features in Core and discipline-specific features in their module. Follow the [module rules](05-design-and-modules.md#module-rules).
3. **Follow the shared design.** Build new disciplines as interactive syllabi using the module template, and reuse existing [shared utilities and components](10-shared-utilities.md).
4. **Keep the project free to operate.** The project has a zero-budget constraint. Prefer the existing static hosting, browser storage, and free service tiers, and avoid adding services that require payment.
5. **Keep the implementation straightforward.** Use vanilla JavaScript and existing dependencies. Add a dependency or abstraction only when there is a clear need.
6. **Protect user content and credentials.** Escape or sanitise user content, keep secrets out of the repository and browser bundle, and run user-written code in the existing sandbox.
7. **Verify the actual behaviour.** A successful build alone does not show that saving, restoring, or switching profiles works.
8. **Update documentation with the change.** Follow the [handbook maintenance rules](README.md#keeping-the-handbook-current), and update the public privacy policy if data handling changes.

The project owner decides product direction and major architectural changes. Implement the requested scope, and treat historical documents and future ideas as background.

## Where to make common changes

| Change | Start here |
| --- | --- |
| Homepage, challenge management, or settings | `src/core/controller.js`, `src/core/challenges.js` |
| New discipline | `templates/module/`, then `src/modules/registry.js` |
| Common syllabus content or behaviour | `src/core/syllabus/` |
| Discipline-specific tool | The relevant `src/modules/<id>/` folder |
| Selection, context menus, and shortcuts | `src/core/selection.js`, `src/core/selection.css` |
| Shared appearance | `src/styles.css` |
| Profiles and profile capacity | `src/core/profiles.js`, `src/core/profile-ui.js` |
| Backup and restore | `src/core/backup.js`, `src/core/profile-backup-ui.js` |
| Sign-in and accounts | `src/core/welcome.js`, `src/core/session.js`, `src/core/cloud-account.js`, `src/core/account-ui.js`, `workers/community/accounts.js` |
| Synchronisation and storage management | `src/core/sync/`, `src/core/account-status.js`, `src/core/storage-manager.js`, `workers/google-drive-auth/` |
| Community | `src/core/community/`, `src/community.css`, `workers/community/` |
| Help, privacy, or terms | `public/about.html`, `public/privacy.html`, `public/terms.html` |

A change to the shared syllabus affects Chess, General, Web Development, and Rubik's Cube. Check all four, including the tool groups in the Add and Import menus.

## Testing

Run:

```sh
npm test
npm run build
```

The unit tests in `tests/google-drive-auth.test.js` cover authentication and related synchronisation behaviour. `tests/community.test.js`, `tests/administration.test.js`, `tests/admin-activity.test.js`, and `tests/notifications.test.js` cover the Community and administration services using an in-memory SQLite database.

Browser tests use Playwright and simulated Google services. With the development server running and Playwright installed, run:

```sh
node tests/accounts.browser.cjs
node tests/google-drive-sync.browser.cjs
node tests/profiles.browser.cjs
node tests/community.browser.cjs
node tests/administration.browser.cjs
node tests/notifications.browser.cjs
node tests/explorer.browser.cjs
node tests/dashboard.browser.cjs
node tests/sticky-nav.browser.cjs
node tests/views.browser.cjs
node tests/selection.browser.cjs
node tests/clipboard-link.browser.cjs
node tests/navigation.browser.cjs
node tests/item-transfer.browser.cjs
node tests/admin-headers.browser.cjs
```

`tests/accounts.browser.cjs` covers the welcome page, guest transfer, separate sign-in and Drive connections, multiple devices, storage cleanup and restore, disconnection, sign-out, and migration of existing users.

Browser tests for other features call `startOnChallenges` from `tests/helpers/browser-account.cjs` so that the app opens on My challenges. `tests/dashboard.browser.cjs` covers the Dashboard start page.

Set `PLAYWRIGHT_MODULE` to the Playwright module location, `CHROMIUM_PATH` to a browser executable, and `LEARNIUM_TEST_URL` to another app address if needed. If the development server uses a custom authentication service, set `LEARNIUM_TEST_AUTH_URL` for the synchronisation test.

For interface changes, use the application in a browser and follow the affected flow from beginning to end. Check related screens that display the same data. Depending on the change, verify:

- Persistence after reloading the page.
- Separation between challenges and between profiles.
- Backup and restore, including older data when storage changes.
- Empty states, invalid input, and failed saves.
- Desktop and mobile layouts, and light and dark themes.
- On a phone or tablet, Study and Prepare, Back, Menu, and the one-screen tool pages, and that desktop remains unchanged.

Use a separate browser profile and test data when testing destructive operations. Avoid testing deletion or restore against a user's real data or Google Drive.

## Configuration

The application includes default public configuration for the existing Google and Cloudflare services, so users can sign in without entering a service address.

| Build variable | Purpose |
| --- | --- |
| `VITE_GOOGLE_AUTH_URL` | Overrides the default Cloudflare authentication service address |
| `VITE_GOOGLE_CLIENT_ID` | Overrides the public client ID exported by `src/core/sync/config.js`; the Worker's `GOOGLE_CLIENT_ID` controls the actual authorisation flow |
| `VITE_COMMUNITY_URL` | Optional separate Community service address; defaults to the authentication service |

For local overrides, create `.env.local` and restart the development server. For the deployed site, set repository variables under **Settings → Secrets and variables → Actions → Variables** and run the deployment workflow again.

All `VITE_` variables are included in the public browser bundle. Never put a client secret or other private credential in them. Store `GOOGLE_CLIENT_SECRET` and the optional `ENCRYPTION_KEY` as Cloudflare Worker secrets.

## Deployment

The source repository is [Emesteea/Learnium-2](https://github.com/Emesteea/Learnium-2). The published site is [https://emesteea.github.io/Learnium-2/](https://emesteea.github.io/Learnium-2/).

The project owner merges changes and deploys them.

1. Make changes on a branch, verify them, and open a pull request into `main`.
2. After the owner merges the changes, deploy the combined Cloudflare Worker first if the Worker changed.
3. Open **Actions → Deploy Learnium 2 to GitHub Pages** and run the workflow manually.
4. Check the published site.

The workflow in `.github/workflows/deploy.yml` is started manually with `workflow_dispatch`; merging into `main` does not publish the site automatically. It installs dependencies with `npm ci`, builds the app, and publishes `dist/`. The repository's Pages source must be set to **GitHub Actions**.

Vite uses `/Learnium-2/` as the base path. Use `import.meta.env.BASE_URL` when referring to files served from the site root.

Files in `public/` are copied directly to the published site. Keep `public/googlec79db40f6898e937.html`, which verifies ownership of the site for Google.

The Cloudflare Worker is deployed separately from the website. Learnium accounts require the generated `workers/community/deploy.js`, which includes authentication, accounts, and Community, together with the `COMMUNITY_DB` D1 binding. Always deploy the combined Worker before deploying a frontend that depends on it to GitHub Pages. Run `npm run build:worker` after changing either service.

Reuse the existing Worker, D1 database, and secrets to keep the project on free service tiers. See [Updating the existing deployment](13-google-drive-sync.md#updating-the-existing-deployment) for the account update, [Google Drive synchronisation](13-google-drive-sync.md) for Google OAuth settings and allowed addresses, and [Community](14-community.md) for initial database setup. Changing the Worker requires deploying it to Cloudflare; running the GitHub Pages workflow updates only the website.

## Saved versions

Git tags mark versions worth returning to. Each redesign tag names the development step and its pull request, and includes every earlier step.

| Tag | Pull request | Contents |
| --- | --- | --- |
| `before-redesign` | — | `main` before the redesign |
| `redesign-036-pr36-full-layout` | [#36](https://github.com/Emesteea/Learnium-2/pull/36) | Full layout and interface redesign |
| `redesign-037-pr37-dashboard-tab` | [#37](https://github.com/Emesteea/Learnium-2/pull/37) | Dashboard tab and lighter My challenges page |
| `redesign-038-pr38-sticky-navigation` | [#38](https://github.com/Emesteea/Learnium-2/pull/38) | Sticky navigation and clearer location path |
| `redesign-039-pr39-admin-and-notifications` | [#39](https://github.com/Emesteea/Learnium-2/pull/39) | Separate administration controls and notifications |
| `redesign-040-pr40-categories-and-headers` | [#40](https://github.com/Emesteea/Learnium-2/pull/40) | Category manager, visible filters, and pinned headers |
| `redesign-041-pr41-views-and-syllabus` | [#41](https://github.com/Emesteea/Learnium-2/pull/41) | Grid, list, and table views, compact syllabus, and pinned admin headers |
| `redesign-042-pr43-selection-and-moving` | [#43](https://github.com/Emesteea/Learnium-2/pull/43) | Selection, previews, bulk actions, and moving entries |
| `redesign-043-pr44-explorer-and-clipboard` | [#44](https://github.com/Emesteea/Learnium-2/pull/44) | Linked explorer, clipboard for entries, and keyboard refinements |
| `redesign-044-pr45-navigation-and-open-buttons` | [#45](https://github.com/Emesteea/Learnium-2/pull/45) | Stepwise keyboard navigation, Open buttons, and module browsing |

To try a saved version on the published site, choose its tag when running the deployment workflow, and deploy `main` again afterwards. To adopt a saved version, create a branch from `main`, restore the files with `git restore --source=<tag> --staged --worktree .`, keep the later entries in [Development history](09-development-history.md), and open a pull request. Merge branches that contain tagged commits with **Create a merge commit** so that those commits remain in the history of `main`.
