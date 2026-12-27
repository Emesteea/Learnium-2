# Google Drive synchronisation

Learnium 2 saves learning data in the browser's IndexedDB and can synchronise it through Google Drive. Connect the same Google account on each device. Synchronisation covers all discipline modules, including challenges, lessons, notes, attachments, practice history, and preferences.

The connection is optional. Without it, Learnium continues to work locally.

## Activate synchronisation

Learnium 2 already uses the public OAuth client ID from the previous Learnium app. Its Drive files are stored separately in Google Drive's hidden app data folder, so the previous app's files remain unchanged.

### 1. Deploy the authentication service

1. Sign in to [Cloudflare](https://dash.cloudflare.com/) and open **Workers & Pages**.
2. Create a Worker named `learnium-2-auth`, starting with the Hello World template, and deploy it.
3. Choose **Edit code**, replace the template with the complete contents of [`workers/google-drive-auth/worker.js`](../workers/google-drive-auth/worker.js), and deploy again.
   If Community is enabled, deploy [`workers/community/deploy.js`](../workers/community/deploy.js), which contains both services. See [Community](community.md).
4. Open the Worker's **Settings → Variables and Secrets**. Add a **Secret** named `GOOGLE_CLIENT_SECRET`. Copy its value from the existing **Learnium** Web application client in [Google Auth platform → Clients](https://console.cloud.google.com/auth/clients?project=learnium-518906). Save the secret in Cloudflare only.
5. Copy the Worker's address, for example `https://learnium-2-auth.<your-subdomain>.workers.dev`. Opening `<worker address>/health` should show `{"ok":true,"configured":true}`.

Alternatively, from the repository root:

```sh
npx wrangler deploy --config workers/google-drive-auth/wrangler.toml
npx wrangler secret put GOOGLE_CLIENT_SECRET --config workers/google-drive-auth/wrangler.toml
```

### 2. Register addresses with Google

In the same Google OAuth client:

- Under **Authorized JavaScript origins**, keep the existing addresses and add `http://localhost:5174` and `https://emesteea.github.io` if they are missing.
- Under **Authorized redirect URIs**, add your Worker address followed by `/auth/callback`, for example `https://learnium-2-auth.<your-subdomain>.workers.dev/auth/callback`.
- Save the changes.

Make sure the Google Drive API is enabled in that Google Cloud project. While the Google app is in Testing, your Google account must be listed as a test user under **Google Auth platform → Audience**.

### 3. Connect Learnium 2

Download a full backup from **Settings → Backup & data** before the first synchronisation.

Open **Settings → Google Drive** and click **Connect Google Drive**. Approve access to Learnium's app data. Repeat on your other devices with the same Google account.

Learnium uses the deployed authentication service at `https://learnium-2-auth.emesteea29nov.workers.dev` by default, including during local development. To use a different service, add a GitHub repository variable named `VITE_GOOGLE_AUTH_URL` under **Learnium-2 → Settings → Secrets and variables → Actions → Variables**. Set its value to the Worker address, then run **Deploy Learnium 2 to GitHub Pages**. For local development, the same variable can be placed in `.env.local`.

### 4. Keep the connection persistent

After testing, open **Google Auth platform → Audience** and click **Publish app** if the app is still in Testing. Google expires refresh tokens after seven days for external apps in Testing. After publishing, disconnect and reconnect each device once.

Learnium then renews access automatically. Reconnecting is needed only if you disconnect, clear the site's browser data, revoke Google access, or Google otherwise invalidates the authorisation.

## How synchronisation works

- Changes are saved locally first. A persistent queue records changed records in the same IndexedDB transaction.
- Learnium synchronises when it opens, a few seconds after local changes, when the browser comes back online, when you return to the app, and every minute while the app is visible.
- At startup, Learnium waits up to five seconds for synchronisation before opening local data. You can also choose to continue with local data immediately.
- Only changed records are uploaded. Large attachments and embedded content are stored as separate files identified by their content, and unchanged files are reused.
- Deletions are recorded so that another device does not restore deleted content.
- The first connection merges existing local and Drive data.
- If two devices edit the same record before synchronising, Learnium preserves both versions and shows a conflict to review.
- Interrupted uploads are retried using the same Drive file identifier.
- Learnium keeps the latest three recovery snapshots in Google Drive. Download a snapshot from **Settings → Google Drive**, then restore it through **Backup & data**.
- Restoring a backup saves an additional recovery copy and propagates the restored data to other devices.

The authentication service handles Google authorisation only. It does not store learning data. The browser stores an encrypted refresh credential; the Google client secret remains in Cloudflare.

Disconnecting removes the connection from that device and keeps both local data and Google Drive data. Other devices remain connected. To revoke access completely, remove Learnium from your Google Account's third-party connections.

## Additional website addresses

By default, the Worker accepts Learnium 2 at `https://emesteea.github.io/Learnium-2/`, `http://localhost:5174/Learnium-2/`, and `http://127.0.0.1:5174/Learnium-2/`. To allow another origin, add a Worker variable `ALLOWED_ORIGINS` containing a comma-separated list of origins.

To use a different Google OAuth client, set `GOOGLE_CLIENT_ID` on the Worker and `VITE_GOOGLE_CLIENT_ID` for the Learnium build.

## Tests

```sh
npm test
npm run build
```

With the development server running and Playwright installed, run the two-browser integration test with simulated Google services:

```sh
node tests/google-drive-sync.browser.cjs
```

## Public information and Google branding

The files in `public/` provide public pages that work without signing in:

- `about.html` — Help & About
- `privacy.html` — Privacy Policy
- `terms.html` — Terms of Service

After deploying, add these addresses under [Google Auth platform → Branding](https://console.cloud.google.com/auth/branding?project=learnium-518906):

- Application home page: `https://emesteea.github.io/Learnium-2/`
- Application privacy policy link: `https://emesteea.github.io/Learnium-2/privacy.html`
- Application terms of service link: `https://emesteea.github.io/Learnium-2/terms.html`

## Profiles

One Google Drive connection synchronises every profile in the Learnium account. See [Profiles and Google accounts](profiles.md).
