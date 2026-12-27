# Google Drive synchronisation

Learnium 2 saves learning data in the browser's IndexedDB and can synchronise it through Google Drive. Sign in to the same Learnium account on each device; its saved Google Drive connection is then available automatically. Synchronisation covers all discipline modules, including challenges, lessons, notes, attachments, practice history, and preferences.

Google sign-in and the Google Drive connection are separate. Both are optional, and guests can use Learnium locally.

## Updating the existing deployment

The project owner merges and deploys this update. Reuse the existing `learnium-2-auth` Cloudflare Worker, the existing `learnium-2-community` D1 database, and the existing secrets. These use free service tiers, so the project remains free to operate.

1. In Cloudflare, open **Workers & Pages → learnium-2-auth**. Under **Settings → Bindings**, check that `COMMUNITY_DB` points to the existing D1 database. Keep `GOOGLE_CLIENT_SECRET`, `ENCRYPTION_KEY` if present, and all other existing secrets unchanged. Changing the secret used for encryption prevents the Worker from reading saved Drive authorisations.
2. In [Google Auth platform → Data Access](https://console.cloud.google.com/auth/scopes?project=learnium-518906), add the basic `openid`, `email`, and `profile` permissions if they are missing. Google may list email and profile as `userinfo.email` and `userinfo.profile`. Keep the existing `drive.appdata` and `drive.file` permissions and the existing redirect address.
3. Run `npm run build:worker` if the Worker source has changed. Open the existing Worker, choose **Edit code**, replace its contents with the complete contents of [`workers/community/deploy.js`](../../workers/community/deploy.js), and deploy. The Worker automatically adds the account tables to the existing database.
4. Open `<worker address>/account/health`. It should show `{"ok":true,"configured":true,"version":3}`. Also check `<worker address>/health` and `<worker address>/community/health`.
5. After the Worker is deployed, run **Deploy Learnium 2 to GitHub Pages**.
6. Check that an existing user keeps their data and Drive connection, that a new user can sign in and connect Drive, and that another device connects automatically.

Deploy the Worker before GitHub Pages because the updated website needs the account service to sign users in. If you use Wrangler, keep the existing D1 binding enabled in [`workers/google-drive-auth/wrangler.toml`](../../workers/google-drive-auth/wrangler.toml) and deploy with `npx wrangler deploy --config workers/google-drive-auth/wrangler.toml`.

## Activate synchronisation

Learnium 2 already uses the public OAuth client ID from the previous Learnium app. Its Drive files are stored separately in Google Drive's hidden app data folder, so the previous app's files remain unchanged.

### 1. Deploy the authentication service

1. Sign in to [Cloudflare](https://dash.cloudflare.com/) and open **Workers & Pages**.
2. Create a Worker named `learnium-2-auth`, starting with the Hello World template, and deploy it.
3. Choose **Edit code**, replace the template with the complete contents of [`workers/community/deploy.js`](../../workers/community/deploy.js), and deploy again. This combined Worker contains authentication, Learnium accounts, and Community. Create and bind its D1 database as described in [Community](14-community.md#enable-community). The standalone [`workers/google-drive-auth/worker.js`](../../workers/google-drive-auth/worker.js) provides the Google authorisation functions used by the combined Worker.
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
- Under [Google Auth platform → Data Access](https://console.cloud.google.com/auth/scopes?project=learnium-518906), include `openid`, `email`, and `profile` for sign-in, `https://www.googleapis.com/auth/drive.appdata` for synchronisation, and `https://www.googleapis.com/auth/drive.file` for Community publishing.
- Save the changes.

Make sure the Google Drive API is enabled in that Google Cloud project. While the Google app is in Testing, your Google account must be listed as a test user under **Google Auth platform → Audience**.

### 3. Connect Learnium 2

Download a full backup from **Settings → Backup & data** before the first synchronisation.

Sign in with **Continue with Google**, or open **Settings → Google Drive** as a guest and sign in there. Then choose **Use the same Google account** or **Choose another Google account** and approve access to Learnium's app data. On your other devices, sign in to the same Learnium account; Google Drive connects automatically.

Learnium uses the deployed authentication service at `https://learnium-2-auth.emesteea29nov.workers.dev` by default, including during local development. To use a different service, add a GitHub repository variable named `VITE_GOOGLE_AUTH_URL` under **Learnium-2 → Settings → Secrets and variables → Actions → Variables**. Set its value to the Worker address, then run **Deploy Learnium 2 to GitHub Pages**. For local development, the same variable can be placed in `.env.local`.

### 4. Keep the connection persistent

After testing, open **Google Auth platform → Audience** and click **Publish app** if the app is still in Testing. Google expires refresh tokens after seven days for external apps in Testing. After publishing, disconnect and reconnect Google Drive once for the Learnium account.

Learnium then renews access automatically. Reconnecting is needed only if you disconnect Google Drive, revoke Google access, or Google otherwise invalidates the authorisation. After clearing a browser's site data or signing out, signing in to Learnium again restores the saved Drive connection.

## How synchronisation works

See [Google sign-in](04-data-and-synchronisation.md#google-sign-in) and [Google Drive synchronisation](04-data-and-synchronisation.md#google-drive-synchronisation) for the authorisation flow, data transfer, conflicts, and recovery.

Disconnecting removes the saved Drive authorisation from Cloudflare and pauses synchronisation on every device for that Learnium account. It keeps both local data and Google Drive data, and the user remains signed in. Reconnect the same Google Drive to resume synchronisation. To revoke access completely, remove Learnium from the Google Account's third-party connections.

## Additional website addresses

By default, the Worker accepts Learnium 2 at `https://emesteea.github.io/Learnium-2/`, `http://localhost:5174/Learnium-2/`, and `http://127.0.0.1:5174/Learnium-2/`. To allow another origin, add a Worker variable `ALLOWED_ORIGINS` containing a comma-separated list of origins.

To use a different Google OAuth client, set `GOOGLE_CLIENT_ID` on the Worker and `VITE_GOOGLE_CLIENT_ID` for the Learnium build.

## Tests

Run `npm test` and `npm run build`. With the development server running and Playwright installed, run the two-browser integration test with simulated Google services:

```sh
node tests/google-drive-sync.browser.cjs
node tests/accounts.browser.cjs
```

See [Testing](06-development-and-deployment.md#testing) for browser test configuration.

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

One Google Drive connection synchronises the learning data of every profile in the Learnium account. Cloudflare D1 stores the profile list and the last active profile. See [Accounts and profiles](04-data-and-synchronisation.md#accounts-and-profiles).
