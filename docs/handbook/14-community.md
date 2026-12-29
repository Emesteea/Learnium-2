# Community

Community is a free section of Learnium 2 where learners discover, copy, and publish challenges. All challenges in Community are free.

## Browsing challenges

Community opens on **Discover**, which shows up to three official challenges followed by up to six community challenges. **Official Challenges** lists all challenges published by the Learnium team, and **Community challenges** lists all challenges shared by learners. Both dedicated tabs load more challenges as needed. Official challenges have a purple card design and an **Official · Learnium team** badge wherever they appear. Search, sorting, and filters apply within the selected tab and remain in place when switching tabs. All filters are visible in the pinned header, except at 760 px and below, where **Filters** opens them and the keyboard's search key submits a search. The [view buttons](05-design-and-modules.md#views-and-the-syllabus-layout) beside search apply to Discover, both challenge tabs, and Favourites. **Favourites** and **My published** remain available beside these tabs. Administration panels open from the profile menu.

## How it works

- The Google Drive connected to the creator's Learnium account stores each published challenge in the visible **Learnium Published Challenges** folder. Each publication or update creates a separate JSON file, shared with anyone who has its link.
- The existing Cloudflare Worker serves Community under `/community/`. A Cloudflare D1 database stores the catalogue, shared profile names, likes, favourites, comments, feedback, notifications, announcements, usage statistics, reports, and moderation records. The same database stores Learnium accounts and their profiles.
- The Worker delivers published files to learners because Google Drive's public download addresses do not allow browsers on other websites to read them directly. The browser checks the file's checksum before saving a copy.
- Adding a challenge creates an independent copy in the selected profile. The copy is stored in the existing IndexedDB database and is included in synchronisation and backups.
- Google sign-in requests only `openid`, `email`, and `profile`. Connecting Google Drive separately requests `drive.appdata`. The first publication requests the additional `drive.file` permission for the connected Drive.
- Publications, comments, reactions, feedback, and administrative permissions belong to the Learnium account. Signed-in users can comment, react, and send feedback without connecting Google Drive. Publishing or updating a challenge requires a connected Drive. Disconnecting Drive keeps the account's Community content and permissions.

## Enable Community

Do these steps before deploying the frontend. Existing users keep their current Google Drive synchronisation. If the Worker and database already exist, reuse them and follow [Updating the existing deployment](13-google-drive-sync.md#updating-the-existing-deployment).

### 1. Create a database

1. In [Cloudflare](https://dash.cloudflare.com/), open **Storage & databases → D1 SQL Database**.
2. Create a database named `learnium-2-community`. The free plan is sufficient to start.
3. No SQL needs to be entered. The Worker creates its tables automatically. The Community table definitions are in [`workers/community/schema.sql`](../../workers/community/schema.sql), and the account table definitions are in [`workers/community/accounts.js`](../../workers/community/accounts.js).

### 2. Connect the database to the existing Worker

1. Open **Workers & Pages → learnium-2-auth**.
2. Open **Settings → Bindings** and add a **D1 database** binding.
3. Set the variable name to `COMMUNITY_DB` and select `learnium-2-community`.
4. Open **Settings → Variables and Secrets**. Keep the existing `GOOGLE_CLIENT_SECRET` and any other existing secrets.
5. Owners are registered in [`workers/community/admins.js`](../../workers/community/admins.js). Existing `COMMUNITY_OWNER_EMAIL` and `COMMUNITY_OWNER_IDS` settings continue to grant owner access and can be kept.

### 3. Allow publishing in Google

1. Open [Google Auth platform → Data Access](https://console.cloud.google.com/auth/scopes?project=learnium-518906) in the project used by Learnium.
2. Keep the existing `https://www.googleapis.com/auth/drive.appdata` scope.
3. Add `https://www.googleapis.com/auth/drive.file`, which lets Learnium create and manage files that Learnium itself creates.
4. Add the basic `openid`, `email`, and `profile` permissions if they are missing.
5. Save the changes.

No new redirect address is needed.

### 4. Deploy the Worker

1. Open the existing `learnium-2-auth` Worker and choose **Edit code**. Save a copy of the current code first if you want an easy way to restore it.
2. Replace its contents with the complete contents of [`workers/community/deploy.js`](../../workers/community/deploy.js) and deploy.
3. Open `https://learnium-2-auth.<your-subdomain>.workers.dev/community/health`. It should show `{"ok":true,"configured":true,"version":3,"announcements":1}`.
4. Open `<worker address>/health` and check that authentication still reports `{"ok":true,"configured":true}`.
5. Open `<worker address>/account/health` and check that accounts report `{"ok":true,"configured":true,"version":3}`.

If you use Wrangler, enable the D1 binding in [`workers/google-drive-auth/wrangler.toml`](../../workers/google-drive-auth/wrangler.toml), enter the database ID, and run:

```sh
npx wrangler deploy --config workers/google-drive-auth/wrangler.toml
```

### 5. Deploy and check the website

After deploying the combined Worker, the project owner runs **Deploy Learnium 2 to GitHub Pages**. The frontend uses the existing authentication service address automatically.

Sign in with the owner account, open **Community**, and publish a small challenge. Open it in a private browser window and add it to check that public downloads work. Then check that personal challenges still synchronise.

If the frontend is deployed before the Worker is configured, Google sign-in and Community are unavailable. Guests can still save personal challenges in their browser.

## Optional configuration

- `COMMUNITY_OWNER_IDS`: comma-separated identifiers for owner accounts, as an alternative to `COMMUNITY_OWNER_EMAIL`. Existing owners can retain their previous Google Drive permission identifiers through migration. Email addresses are the simplest way to register new owners.
- `GOOGLE_API_KEY`: an optional Google API key for the Drive API. If set, the Worker tries this API first when downloading public files.
- `VITE_COMMUNITY_URL`: an optional frontend build variable for using a separate Community service. Leave it unset to use the existing authentication service.

## Roles

| Role | Permissions |
| --- | --- |
| Owner | Manage all challenges, publish official challenges, assign roles, moderate content, view statistics and feedback, publish announcements, check service health, change review settings, and change the website name, tagline, and logo |
| Administrator | Publish and approve announcements, manage official challenges, and moderate Community and announcement comments |
| Developer | Publish and manage official challenges, prepare announcement drafts for approval, and answer questions on announcements |
| Moderator | Review and hide Community challenges, handle reports, suspend regular users, prepare announcement drafts for approval, and moderate announcement comments |
| User | Publish and manage their own challenges, and interact with Community |

## Register administrators

Add an owner to the `ADMINS` list in [`workers/community/admins.js`](../../workers/community/admins.js):

```js
export const ADMINS = [
  { email: 'owner@example.com', role: 'owner' },
];
```

Run `npm run build:worker` and deploy `workers/community/deploy.js`. The Worker compares this list with the verified email address of the Google account used to sign in to Learnium. Connecting a different Google account for Drive does not change administrative permissions. The profile menu shows **Admin panel**, **Developer panel**, or **Moderation panel** according to the role returned by the server. Every administrative request is checked by the server.

Only the owner can assign roles. To give someone an administrator, developer, or moderator role, search for their profile name in **Admin panel → Users and team**, or ask them to send their Community user ID, shown by selecting **Profile** in Community.

## Names and anonymous sharing

Publications, comments, and feedback use the active profile's name by default. If the profile is still named **My profile**, Learnium asks the user to choose a name. Renaming a profile updates its previous content. Deleted profiles keep their last name on existing content. Earlier content that uses a custom Community name keeps that name until the user updates it from **Community → Profile**.

Users can select **Use an anonymous name** separately for each publication, comment, and feedback message. Others then see a generated learner name. The owner can identify the account for moderation inside the administration panel.

Signed-in users send feedback directly to the Community database, whether or not Google Drive is connected. Users can read replies and delete their messages in **Feedback → My feedback**.

## Administration tools

The administration panel uses its own colour theme and a sidebar layout defined in `src/admin-theme.css`. While the panel is open, the main top bar, announcement banners, and Google Drive warning banners are hidden. The panel's navigation provides **Profile**, **App settings**, and **Sync status** shortcuts that open the same controls as the navigation rail or top bar (`src/core/community/admin-shortcuts.js`). **Back to Learnium** returns to the main application. The panel has its own top-level `#/admin` route and uses the existing sign-in and permission checks. Earlier `#/community/admin` addresses redirect there.

**Overview** includes a **＋ Announcement** shortcut that opens the new announcement form.

Team controls appear only inside the administration panel. On public Community and Announcements pages, team members see what any other user sees and keep the controls every creator has for their own challenges and comments. This separation is in the interface; the server still enforces the same permissions. New team controls belong in the panel.

Challenge links in the panel open `#/admin/challenge/<id>`, or `#/admin/challenge/<id>/comments`. This view reuses the Community detail page and adds the actions allowed for the viewer's role: moderation, editing details, deletion, the account behind anonymous content, team replies, and deleting other people's comments. **View public page** opens the public address. The option to publish a challenge as official is offered only when publishing starts from the panel.

The owner, administrators, and moderators share these tools:

- **User activity**: one timeline of activity from all users, including comments, likes and reactions, publications, challenges added, poll votes, and announcement reads. Announcement reads appear only when that category is selected. Reports and feedback are handled only in their own sections. Favourites are not shown, and poll votes show participation without the chosen option. Filter by activity type, source, user, text, or date. Each entry offers the moderation actions that apply to it, such as hiding comments, removing reactions or poll votes, moderating publications, and suspending users.
- **User activity → Comments**: selecting the Comments category shows comments, replies, and questions from Community challenges, official challenges, and announcements in one list, with additional status and type filters. Moderators can hide, restore, or remove comments individually or in bulk, open the original content, and review each comment's moderation history and reports. **Repeated text** marks identical comments from the same user, and **Frequent posting** marks five or more comments from the same user within ten minutes. **Moderate user** can suspend a user or hide or remove all of that user's comments, following the same limits as suspending a user.

Hidden comments keep their text and are stored with `deleted = 2`, so existing public queries exclude them. Only the owner can identify the account behind anonymous content. These sections are implemented in `src/core/community/admin-activity.js` and `workers/community/activity.js` and require the updated Worker.

The owner has these additional sections:

- **Statistics**: visits, visitors, Google users, sign-ins, discipline usage, Community activity, audience details, and errors, with charts and date filters. Dates use UTC.
- **Feedback**: read, search, filter, reply to, resolve, and delete feedback. Users read replies in **Feedback → My feedback**.
- **Published files**: check whether published Google Drive files are publicly available.
- **Service health**: check the database, authentication configuration, and stored records.

**Announcements** is available to every team role. The owner and administrators manage every announcement there, including earlier banner announcements. Developers and moderators prepare their drafts there and use **Published announcements** to open live announcements, answer questions, and, for moderators, remove comments. The owner, administrators, and moderators review **Reported comments** from announcements in the same section.

**Users and team** lists signed-in accounts. The owner also sees each account's email address, can search by email, and sees a summary of anonymous guest visits. Guests have no individual accounts. In a user's details, only the owner sees the account email, account creation date, Google Drive connection and email, number of learning profiles, active sign-in sessions, and counts of comments and feedback. The service never returns session tokens or Drive credentials.

Usernames throughout the panel open the user details dialog for the owner, administrators, and moderators (`src/core/community/admin-users.js`). Anonymous names are linked only for the owner. The dialog offers **View activity**, **View comments**, and **Copy user ID**, plus **View feedback** and **Copy email** for the owner. Depending on permissions, it also offers **Change role**, **Suspend** or **Restore access**, **Hide all comments**, and **Remove all comments**.

Most administration pages keep their title, actions, and filters in view while scrolling; see [Sticky navigation](05-design-and-modules.md#sticky-navigation-and-location-path).

The panel also supports bulk moderation, CSV exports, and filtering the activity log.

Usage statistics are collected by `src/core/analytics.js`. The browser sends general events and does not send learning content. Users can turn collection off in **Settings → Usage statistics**. Visitor and daily activity records expire after 90 days; aggregated daily counts expire after two years. The owner can clear usage statistics in **Admin → Settings** by typing **CLEAR**. This deletes the visit, visitor, and daily usage records. Users, Community challenges, comments, feedback, and account activity stay.

By default, challenges appear immediately after publishing. The owner can enable **Admin → Settings → Review Community challenges before publishing**.

The owner can also change the website name, tagline, and logo in **Admin → Settings**. The Worker stores that branding in D1 and serves it from the public `/community/branding` address, so every visitor sees the same identity. If the service is unavailable, Learnium keeps the default name, tagline, and logo. Deploy the updated Worker before the website so the branding form and public branding address are available.

Moderators can hide a challenge from Learnium. The underlying file belongs to its creator, so only the creator can remove the file's direct Google Drive sharing.

## Announcements

**Announcements** is immediately beside **Community** in the main navigation. Its badge shows the number of unread announcements, excluding short notes. Every unread announcement in the list, including short notes, has a **Mark as read** button. Opening an announcement also marks it as read, and **Mark all as read** marks every announcement as read. Signed-in users' read states are stored in Cloudflare D1; guests' read states are stored in their browser. Guests can read public announcements, and a direct link to an announcement opens Learnium as a guest when the visitor has no session. Signed-in users can react, comment, vote in polls, and ask questions.

All announcement administration takes place in the **Announcements** section of the administration panel. The owner and administrators publish announcements directly. Developers and moderators save drafts and submit them for approval. The owner or an administrator can approve a draft or return it with feedback. Team members answer questions and remove other people's comments there as well. A public link to an announcement that only the team can read opens in the panel for those team members. The server checks every permission.

Creating an announcement starts by choosing one of three formats:

- **Short note**: up to 500 characters without a title, with bold, italic, and underline formatting. It appears as a banner and in the Announcements list exactly as written, without a **Read announcement** link or comments.
- **Title and message**: a required title and a required message. The message uses the same bold, italic, and underline formatting as a short note.
- **Media and content**: an optional title and message together with content elements. The message, text, important notes, captions, link descriptions, and prepared answers use the same formatting.

The format, the closable banner setting, and message formatting are stored in the `announcement_formats` table. Formatting inside content elements is stored with those elements. Formatting is stored as styled text runs and is never rendered as HTML. Titles stay plain text. Earlier announcements are treated as Media and content when they contain elements and as Title and message otherwise.

Media and content announcements hold up to 12 elements: text, important notes, images with captions, vertical or landscape videos with captions, polls, questions and answers, downloadable attachments, and external links. Images must be PNG, JPEG, GIF, or WebP and no larger than 5 MB. Videos must be MP4 or WebM, about 60 seconds or shorter (the server allows up to 61 seconds), and no larger than 15 MB. Downloadable attachments, including PDFs, can be up to 15 MB and use supported document, data, image, or ZIP formats.

Publishers can publish immediately or schedule a future date and time. An announcement remains available permanently unless an expiration date is set. Publishers can also pin it, choose its audience, turn comments on or off, show it as a banner, edit it, unpublish it, archive it, or delete it. Archived announcements can be restored as drafts. For Short note, Title and message, and Media and content announcements, the publisher can choose whether learners may close the banner. A banner that cannot be closed stays visible until the announcement expires or is unpublished, archived, or deleted.

When a banner is on, **Where to show the banner** offers **Show across all pages**, the default, or **Show only on the home page**, which covers Dashboard and My challenges. The choice is stored in the `announcement_placements` table, and announcements without a record appear on all pages. The option needs the updated Worker.

Banners stay fixed below the top bar while the page scrolls behind them. When several banners are shown, the banner area is limited in height and scrolls internally. Closing a banner hides only that banner and leaves the announcement unread. The closed state is tied to the announcement's last update, so editing the announcement shows the same banner again without changing whether it was read. Signed-in users' closed banners are stored in the `announcement_dismissals` table and apply across their devices; guests' closed banners are stored in their browser.

**Notify again** is available in the administration panel for published announcements with a closable banner. It shows the banner again to everyone who closed it and marks the announcement unread for everyone. The `announcement_notifications` table records when this happened so that guests' browser-stored read states are also reset.

Moderators, administrators, and the owner can hide or remove comments and questions and review reported messages. The server limits the frequency of publishing, uploads, comments, reactions, votes, and reports.

Cloudflare D1 stores announcement text and metadata. Files are stored in the **Learnium Announcements** folder in the owner's Google Drive when the owner has connected Drive with publishing permission. The owner can turn this off in **Admin panel → Announcements**. If the owner's Drive is unavailable or disabled, the publisher can choose to store the file in their own Google Drive. Files are normally private until publication and become readable by anyone with the Google Drive link when published. Unpublishing, archiving, or deleting an announcement removes that sharing. Expiration hides the announcement from Learnium immediately; the Drive file itself may retain link sharing until the announcement is unpublished or archived. Deleted announcements leave their files in Google Drive, where the person who owns that Drive can remove them.

Existing banner announcements remain in the original `community_announcements` table and appear in both the banner and the Announcements section. Short notes always appear in both. Other new announcements appear only in the Announcements section unless the publisher enables the banner. If the frontend is deployed before the updated Worker, the Announcements section displays the existing banner announcements and explains that the service needs an update.

The interface is in `src/core/announcements/`, and the service is in `workers/community/announcements.js` and `workers/community/announcement-media.js`. Run `node tests/announcements.browser.cjs` to test these flows in a browser; this test uses FFmpeg to create sample media.

## Notifications

### Personal notifications

Signed-in users have a **Notifications** bell in the lower part of the left rail, above the profile button. At 980 px and below it sits beside the profile button in the top bar. Guests have no bell. Announcements remain the separate place for public news.

The bell shows the unread count and opens a list with **Mark all as read**. Opening an item marks it read and goes to the related page. Notifications cover:

- Comments and likes on the user's published challenges. Unread likes on one challenge are combined, and each person's like on a challenge notifies once.
- Replies to the user's comments and the first team answer to a question on an announcement.
- Challenges and updates approved or rejected, and challenges hidden, restored, or featured, including bulk actions and removals after a report. The reason or note entered with the decision is included.
- Suspension, restored access, and role changes. Reasons entered for these stay internal in the activity log.
- Replies to feedback, which share their read state with **Feedback → My feedback**.

A user's own actions create no notification. Anonymous authors keep their generated name, and likes show only a count. Suspended users can still read notifications. The `community_notifications` table stores references; names and text are read when shown, so notifications about removed or hidden content disappear. Records expire after 90 days and are removed with the account's Community data. Only events after the updated Worker is deployed are recorded.

### Administration notifications

The bell beside **Back to Learnium** counts open work for the viewer's role and groups it:

- **Needs action**: challenges awaiting review, announcement drafts awaiting approval, the viewer's own returned drafts, open reports, new feedback, and unanswered questions.
- **New activity**: publications, comments, and additions since the viewer last opened the list, up to seven days back. Developers see activity on official challenges.
- **Service problems**: published files that failed their last check.

Items in **Needs action** and **Service problems** stay listed until handled. New ones also put a dot on the profile button and a count beside the panel entry in the profile menu. Opening the list clears the dot and stores the time in `admin_inbox_seen`. Ordinary activity never shows the dot.

`src/core/app-services.js` checks counts every three minutes while the page is visible and after changes made in the app. The interface is in `src/core/notifications.js` and `src/core/community/admin-notifications.js`, and the service is in `workers/community/notifications.js`. Deploy the updated Worker before the website; with an older Worker both bells stay hidden.

## Development

Community interface code is in `src/core/community/`. The service is in `workers/community/worker.js`, which authenticates Community requests with the Learnium session.

Each discipline can provide an optional `community` adapter as described in [Community publishing](11-module-development.md#community-publishing). Chess has its own adapter.

After changing either Worker, run:

```sh
npm run build:worker
```

Commit the generated `workers/community/deploy.js` together with the source change.

Run the automated tests with `npm test`. With the development server running, run the browser test:

```sh
node tests/community.browser.cjs
```

The browser test simulates Google and Cloudflare services. See [Testing](06-development-and-deployment.md#testing) for browser test configuration.
