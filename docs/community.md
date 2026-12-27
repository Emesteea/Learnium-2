# Community

Community is a free section of Learnium 2 where learners discover, copy, and publish challenges. All challenges in Community are free.

## How it works

- The creator's Google Drive stores each published challenge in the visible **Learnium Published Challenges** folder. Each publication or update creates a separate JSON file, shared with anyone who has its link.
- The existing Cloudflare Worker serves Community under `/community/`. A Cloudflare D1 database stores the catalogue, public profiles, likes, favourites, comments, reports, and moderation records.
- The Worker delivers published files to learners because Google Drive's public download addresses do not allow browsers on other websites to read them directly. The browser checks the file's checksum before saving a copy.
- Adding a challenge creates an independent copy in the selected profile. The copy is stored in the existing IndexedDB database and is included in synchronisation and backups.
- Normal Google sign-in requests only `drive.appdata`. The first publication requests the additional `drive.file` permission.

## Enable Community

Do these steps before deploying the frontend. Existing users keep their current Google Drive synchronisation.

### 1. Create a database

1. In [Cloudflare](https://dash.cloudflare.com/), open **Storage & databases → D1 SQL Database**.
2. Create a database named `learnium-2-community`. The free plan is sufficient to start.
3. No SQL needs to be entered. The Worker creates its tables automatically. The same table definitions are in [`workers/community/schema.sql`](../workers/community/schema.sql).

### 2. Connect the database to the existing Worker

1. Open **Workers & Pages → learnium-2-auth**.
2. Open **Settings → Bindings** and add a **D1 database** binding.
3. Set the variable name to `COMMUNITY_DB` and select `learnium-2-community`.
4. Open **Settings → Variables and Secrets**. Keep the existing `GOOGLE_CLIENT_SECRET` and any other existing secrets.
5. Add a secret named `COMMUNITY_OWNER_EMAIL` containing the email address of the Google account that should own Community. This account will see **Admin** in Community.

### 3. Allow publishing in Google

1. Open [Google Auth platform → Data Access](https://console.cloud.google.com/auth/scopes?project=learnium-518906) in the project used by Learnium.
2. Keep the existing `https://www.googleapis.com/auth/drive.appdata` scope.
3. Add `https://www.googleapis.com/auth/drive.file`, which lets Learnium create and manage files that Learnium itself creates.
4. Save the changes.

No new redirect address is needed.

### 4. Deploy the Worker

1. Open the existing `learnium-2-auth` Worker and choose **Edit code**. Save a copy of the current code first if you want an easy way to restore it.
2. Replace its contents with the complete contents of [`workers/community/deploy.js`](../workers/community/deploy.js) and deploy.
3. Open `https://learnium-2-auth.<your-subdomain>.workers.dev/community/health`. It should show `{"ok":true,"configured":true}`.
4. Open `<worker address>/health` and check that authentication still reports `{"ok":true,"configured":true}`.

If you use Wrangler, enable the D1 binding in [`workers/google-drive-auth/wrangler.toml`](../workers/google-drive-auth/wrangler.toml), enter the database ID, and run:

```sh
npx wrangler deploy --config workers/google-drive-auth/wrangler.toml
npx wrangler secret put COMMUNITY_OWNER_EMAIL --config workers/google-drive-auth/wrangler.toml
```

### 5. Deploy and check the website

Run **Deploy Learnium 2 to GitHub Pages**. The frontend uses the existing authentication service address automatically.

Sign in with the owner account, open **Community**, and publish a small challenge. Open it in a private browser window and add it to check that public downloads work. Then check that personal challenges still synchronise.

If the frontend is deployed before the Worker is configured, Community shows that it is unavailable, and personal challenges continue to work.

## Optional configuration

- `COMMUNITY_OWNER_IDS`: comma-separated Google Drive permission identifiers for owner accounts, as an alternative to `COMMUNITY_OWNER_EMAIL`.
- `GOOGLE_API_KEY`: an optional Google API key for the Drive API. If set, the Worker tries this API first when downloading public files.
- `VITE_COMMUNITY_URL`: an optional frontend build variable for using a separate Community service. Leave it unset to use the existing authentication service.

## Roles

| Role | Permissions |
| --- | --- |
| Owner | Manage all challenges, publish official challenges, assign roles, moderate content, and change review settings |
| Developer | Publish and manage official challenges |
| Moderator | Review and hide Community challenges, handle reports, and suspend regular users |
| User | Publish and manage their own challenges, and interact with Community |

To give someone a role, ask them to open Community while signed in and send you their Community user ID, shown by selecting **Public name**. Find that ID under **Admin → Users and team**.

By default, challenges appear immediately after publishing. The owner can enable **Admin → Settings → Review Community challenges before publishing**.

Moderators can hide a challenge from Learnium. The underlying file belongs to its creator, so only the creator can remove the file's direct Google Drive sharing.

## Development

Community interface code is in `src/core/community/`. The service is in `workers/community/worker.js`.

Each discipline can provide an optional `community` adapter. The shared syllabus provides `createSyllabusCommunity()`; Chess has its own adapter. A module without this adapter continues to work, but its challenges cannot be published.

After changing either Worker, run:

```sh
npm run build:worker
```

Commit the generated `workers/community/deploy.js` together with the source change.

Run the automated tests with `npm test`. With the development server running, run the browser test:

```sh
node tests/community.browser.cjs
```

The browser test simulates Google and Cloudflare services. Set `PLAYWRIGHT_MODULE`, `CHROMIUM_PATH`, and `LEARNIUM_TEST_URL` if needed.
