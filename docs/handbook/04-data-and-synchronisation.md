# Data and synchronisation

## Storage overview

Learnium saves working data in the browser. IndexedDB holds learning data, and localStorage holds the registry of workspaces and profiles. Browser storage is specific to the browser and the website's origin: `localhost`, `127.0.0.1`, and different ports each have separate data.

```text
User action
   │
   ▼
Core database for the current profile ──► IndexedDB
   │
   ├──► Automatic folder backup (optional)
   └──► Synchronisation queue ──► Google Drive (optional)
```

Local saving does not depend on Google Drive being available. Core manages backups and synchronisation for every module.

| Location | Information stored |
| --- | --- |
| Browser | Working learning data, a local copy of the profile list, the current session, and short-lived Google Drive access tokens |
| Cloudflare D1 | Learnium accounts, profile names, colours and deletion records, the last active profile, sign-in sessions, the Google Drive link and its encrypted authorisation, and Community data |
| Google Drive | Synchronised learning data and its recovery snapshots in the hidden application folder; published Community challenges in the separate published-files folder |

Guests save their learning data and profiles only in the browser.

## Learning database

`src/core/db.js` opens the current profile's database at version 1. Every profile uses the same six object stores:

| Store | Key | Contents |
| --- | --- | --- |
| `challenges` | `id` | Challenge title, discipline (`moduleId`), objective, description, dates, ordering, pinning, and completion |
| `entries` | `id` | Syllabus content. Each entry has a `challengeId`, a `parentId`, a `type`, and content-specific fields |
| `sessions` | `id` | Practice and training history |
| `annotations` | `id` | Chess analysis comments and board markings, linked to an entry |
| `settings` | `key` | Preferences, per-challenge module documents, attachments, and internal synchronisation records |
| `imports` | `id` | Records of imported content |

An entry with no `parentId` is at the root of its challenge. Otherwise, its parent must be an Item in the same challenge. The hierarchy cannot contain cycles.

A Note stores its formatted text in `content`. A Lesson also stores `content`, so existing single-page lessons and previews keep working. A Lesson with several pages also stores `pages`, each with a `title` and `content`. Optional `headingNumbering` is `none`, `1`, `1.1`, or `A`. Optional `pageNumbering` uses the same values and defaults to `1` when it is missing, so table of contents titles show numbering. Pages are parts of one Lesson entry. Highlights, comments, tables, image size and placement, paragraph alignment, columns, text colour, and fonts are stored in that HTML. Reading-mode highlight and comment changes stay in memory until the Save or Discard icons on the reading mode options bar. Existing notes and lessons keep their current text.

Challenges and entries normally carry `createdAt`, `updatedAt`, ordering fields, and a completion state. Deleting a challenge sets `deletedAt` on the challenge and its entries, hiding them while retaining training history. Deleting an individual entry in the shared syllabus also marks that entry and its descendants as deleted and removes their attachments and practice sessions.

### Module data

Modules use two main storage patterns:

1. **Individual records.** The shared syllabus stores entries, practice sessions, and import records in the corresponding stores. `createStorage()` in `src/core/syllabus/data/storage.js` scopes these operations to one challenge and rejects records belonging to another challenge. Web Development stores specialised fields in `entry.web`; Rubik's Cube uses `entry.cube`.
2. **Per-challenge documents.** `context.storage.load()` and `context.storage.save(value)` store a JSON value in `settings` under `module:<moduleId>:<challengeId>`. The shared syllabus keeps sorting preferences there.

Each saved challenge category is one `settings` record with the key `challenge-category:<lowercase name>` and the name as its value. Separate records let categories added on different devices both survive synchronisation, and full backups include them. A challenge still stores its category name in `category`, and any name in use is listed even without a saved record. Creating, editing, or deleting a challenge saves its category, so the category remains after its last challenge leaves it. Renaming or deleting a category rewrites that field on its challenges.

The chosen view for each area is a `settings` record with the key `view:challenges`, `view:community`, `view:syllabus`, or `view:modules` and the value `grid`, `list`, or `table`. Without a record the default applies. `view:side-panel` holds `false` when the side panel is hidden.

The last AI template choices are `settings` records `ai-template:challenge` and `ai-template:topic`, each holding `{ preset, values, workflow }`.

Item files use the format `learnium-2-item`, version 1, with `kind` set to `generated` or `exported`, a `moduleId`, and `data.entries`. Exported files also carry `data.assets` and `data.annotations`. They pass through the same content checks as Community packages, which keep content and attachments and reset progress. Backup restore and challenge import refuse this format. Imported entries receive new identifiers and are saved in one transaction.

Moving or duplicating entries saves all affected records in one transaction. A move to another challenge updates `challengeId`, `moduleId`, and `systemId` on the branch, including soft-deleted descendants, and carries its sessions, annotations, and attachments, whose keys change to the destination. Types outside the shared tools can move only within the same module. Copies and duplicates receive new identifiers and no sessions. A duplicated challenge also copies its module document and omits `pinned`, `communityPublication`, and import records.

Shared syllabus attachments are stored as base64 data in `settings` under `<moduleId>-asset:<challengeId>:<assetId>`. The stored content type for a Reference remains `material`, so existing Material entries, imports, and backups stay readable.

Store persistent data as JSON-compatible values so that it can be exported. Use Core storage and call `scheduleAutomaticBackup()` after direct writes; the shared syllabus and `context.storage` already do this.

## Accounts and profiles

The profile registry is stored in localStorage under `learnium2-profiles`. It contains one or more **workspaces**, each representing a Learnium account or a guest. The initial workspace is `main`, with one profile whose ID is `default`.

A Learnium account is identified by the Google account used to sign in. Signing in opens that account's existing local workspace or creates one. Different Learnium accounts have separate workspaces. For signed-in users, Cloudflare D1 is the authoritative store for profile information, including when Google Drive is disconnected.

`src/core/cloud-account.js` synchronises profiles with D1 at startup, after profile changes, when the browser comes back online, and every minute while the app is visible. The most recent profile update wins, and profile deletion is permanent. Cloudflare also saves the last active profile. When the user signs in or opens Learnium, it opens the profile most recently selected for that account. Profile changes made offline are sent when the service is reachable again.

| Profile location | Learning database | Synchronisation database |
| --- | --- | --- |
| Default profile in `main` | `chess-notebook-local` | `learnium-2-sync` |
| Additional profile in `main` | `learnium-2-profile-<id>` | `learnium-2-sync-<id>` |
| Profile in another workspace | `learnium-2-workspace-<workspace>-profile-<id>` | `learnium-2-workspace-<workspace>-sync-<id>` |

The original database name is retained so that Learnium 2 can open existing Chess Notebook data. If both applications run in the same browser at the same address, they share that database.

Each page is bound to one workspace and profile when it loads. The tab remembers its selection in sessionStorage. Switching profiles saves pending work and reloads the page, which prevents pending operations from being written into a different profile.

To access another profile without switching, `src/core/profile-bridge.js` loads a hidden same-origin frame for that profile. The frame starts only the bridge and exposes operations for exporting, validating, restoring, synchronising, and backing up that profile's data. The parent checks the frame's origin and source before using it.

### Profile capacity

`DEFAULT_PROFILE_LIMIT` in `src/core/profiles.js` is **3**. Additional profiles are created when the user requests them or when transferring several guest profiles into an existing account. Set the constant to a larger number, or to `null`, to change the default capacity.

`setProfileLimit(limit)` sets a limit for the current workspace on the current device. A future paid plan could call it after checking the user's entitlement. Lowering a limit keeps existing profiles and prevents creating additional ones until the account is below the limit. If offline devices create profiles at the same time, synchronisation preserves all of them, even when the total exceeds the limit.

### Profile deletion

Deleting a profile records a permanent deletion marker for that profile ID and removes its local databases. For signed-in users, the marker synchronises through Cloudflare D1 so that other devices also remove the profile. Downloaded backups remain available. At least one profile must remain in a workspace. If deleted profiles still have files in Google Drive, **Manage storage** offers to remove those files.

### Resetting and deleting profiles and accounts

The reset and deletion actions in Settings are implemented in `src/core/account-reset.js`. Resetting a profile retires its profile ID with a permanent deletion marker and creates a new profile ID with the same name and colour. Deleting the last profile and resetting an account likewise create a new blank profile. For signed-in users, `POST /account/profiles/retire` applies this in one D1 batch and records the retired IDs in `learnium_retired_profiles`. Learnium then deletes those profiles' Google Drive files, and later synchronisations recheck them in case another device uploaded during the change. An account reset is recorded in `learnium_account_resets`; a profile created on a device that had not yet seen that reset is retired when the device reconnects.

`POST /account/delete` removes the account and its Community records from D1 after the browser has deleted the account's Learnium files in Google Drive. `GET /account/deletion` checks beforehand that the account may be deleted and lists its published files. The server refuses to delete the owner account. Hashes of the deleted account's session tokens remain in `learnium_deleted_sessions` for up to 90 days, so other devices learn that the account was deleted and erase their local copy.

`src/core/workspace-erase.js` removes a workspace's local databases and cached settings when an account is deleted or a guest exits guest mode. An interrupted removal finishes the next time Learnium opens.

Profiles and workspaces separate data within the application. They do not provide password protection or encrypt learning data.

### Transferring guest data

When a guest signs up or signs in, Learnium automatically transfers the current guest workspace into that Learnium account:

- If the user creates a new account and that account has no existing workspace in this browser, the account takes over the guest workspace and keeps its profiles.
- Otherwise, a single guest profile's data is added to the account's active profile. If the guest has several profiles with data or custom names, Learnium creates separate account profiles for them while the profile limit allows it, and adds any remaining guest data to the active profile.

The transfer adds records and keeps existing account preferences when the same preference exists in both places. Device-specific backup folder settings are not transferred. Learnium records a pending transfer and a marker in each destination database, so an interrupted transfer can resume without duplicating data. It removes the guest workspace only after saving the data in the account. If a transfer fails, the original guest data remains available and the user can retry. When the original `main` workspace is transferred, Learnium hides that workspace but keeps its default database, `chess-notebook-local`, because the earlier Chess Notebook app shares it.

## Google sign-in

Google sign-in and Google Drive connection are separate operations. Sign-in requests only `openid`, `email`, and `profile`, which provide the user's Google identifier, verified email address, name, and profile picture.

The welcome page offers **Continue with Google** and **Continue as guest**. A new account goes through three setup steps: Google account, profile name, and Google Drive connection. The user can choose **Finish later** and resume from the account dialog with **Complete account setup**.

The authorisation flow is:

1. The browser starts an OAuth 2.0 flow with state and PKCE checks through the combined Cloudflare Worker.
2. The Worker redirects the user to Google and receives the authorisation callback.
3. The browser completes the flow with the Worker. The Worker uses the Google client secret to exchange the authorisation code.
4. For sign-in, the Worker reads the verified identity from Google and creates or opens the Learnium account. The browser receives a Learnium session token.
5. For a separate Drive connection, the Worker verifies the selected Drive account and stores its refresh credential, encrypted, in Cloudflare D1.

The browser stores the current session in localStorage under `learnium2-session`. D1 stores only a SHA-256 hash of each session token. A session lasts 90 days and is extended when it is used with less than half of that time remaining. Each session is bound to the website origin where it was created. Existing signed-in users can continue working with local data while offline.

The account tables are defined in [`workers/community/accounts.js`](../../workers/community/accounts.js) and are created automatically in the existing D1 database bound as `COMMUNITY_DB`:

| Table | Contents |
| --- | --- |
| `learnium_accounts` | Account identity, last active profile, setup state, Community identity, and Google Drive link |
| `learnium_profiles` | Profile names, colours, timestamps, and deletion markers for each account |
| `learnium_sessions` | Hashed session tokens, their website origins, and expiry times |
| `learnium_legacy_identities` | Email addresses and Drive identifiers recorded for migrating earlier Community users |
| `learnium_publication_drives` | The Drive account that stores each published file |
| `learnium_retired_profiles` | Profiles whose Google Drive files are removed after a reset or deletion |
| `learnium_account_resets` | The time of each account's latest reset |
| `learnium_deleted_sessions` | Hashed session tokens of deleted accounts, kept until they expire |

Cloudflare D1 stores account and Community information. Personal learning content is stored in the browser and, when connected, in Google Drive.

### Connecting and disconnecting Google Drive

Connecting Drive requests `https://www.googleapis.com/auth/drive.appdata`, which gives access to the application's hidden Drive folder. The user can choose the Google account used for sign-in or a different Google account. Each Learnium account has one Drive connection, shared by all of its profiles, and a Drive account can be linked to only one Learnium account.

The Worker encrypts the Drive refresh credential with AES-256-GCM. The encryption key is derived from `ENCRYPTION_KEY` when that secret is set, or otherwise from `GOOGLE_CLIENT_SECRET`. The Worker issues short-lived access tokens to signed-in devices, so other devices connect automatically. The browser keeps connection information and access tokens in its synchronisation database, separately from learning data. Sessions and credentials are excluded from backups.

**Disconnect** removes the stored Drive authorisation from Cloudflare and pauses synchronisation on every device for that account. The user remains signed in, and local and Drive data are kept. The account remembers which Drive it used, and reconnecting requires that same Drive. If Google expires or revokes the authorisation, the user must also reconnect. Users can revoke the Google permission entirely from their Google Account settings.

### Signing out

Signing out ends the current browser's session and returns to the welcome page. Other open tabs in the same browser also hide the account. Learnium first attempts to synchronise and warns about unsynchronised changes, offering a backup download. The account's local data remains in the browser, hidden from the interface, until the same account signs in again. Signing out also hides the account when the browser is offline. Other devices remain signed in, and the account's Drive connection remains saved.

Continuing as a guest after signing out starts a separate guest workspace.

### Migrating existing users

When a browser from an earlier version still has a saved Google Drive connection, Learnium automatically migrates it to a Learnium account and keeps the existing workspace, profiles, learning data, and Drive connection. Users without a saved connection can sign in with Google; Learnium reopens their existing local workspace when it recognises the previous identity.

The first time a migrated account synchronises with Drive, Learnium imports any profile information previously stored in Drive into Cloudflare D1. Later profile changes are saved only to D1. Earlier profile files already in Drive may remain there. Existing Community publications, comments, feedback, and roles are linked to the migrated Learnium account. Migration does not reconnect a Drive that the account has already disconnected.

The combined Worker retains the earlier authentication routes for browsers that still run the previous version of the website.

## Google Drive synchronisation

### Tracking and transferring changes

`src/core/sync/tracking.js` wraps database write transactions. When tracking is enabled, it records each changed record in `settings` within the same transaction as the user's change. These internal settings use reserved keys and are excluded from backups. This design added synchronisation without changing the database version, preserving compatibility with Chess Notebook.

The first synchronisation merges local and remote data. Later synchronisations transfer changed records in **change packs**. Large strings, such as attachments and embedded images, and binary data are stored as separate files identified by content hashes, so unchanged content is reused. Downloads are checked against their hashes.

The engine saves a journal before uploading, uses preallocated Drive file identifiers, and resumes interrupted operations. It then applies changes locally and saves its synchronisation state.

### Separating profiles in Drive

Drive files carry a `learniumApp` property:

| Value | Contents |
| --- | --- |
| `learnium-2` | Default profile |
| `learnium-2-profile-<id>` | An additional profile |
| `learnium-2-profiles` | Profile names, colours, and deletion information saved by earlier versions; imported once into Cloudflare D1 |

These identifiers also keep Learnium 2 data separate from the earlier Learnium application. The separate identifiers for additional profiles prevent older versions of Learnium from mixing their data into the default profile. A synchronisation run updates the profile list first, then the current profile, then the other profiles through the profile bridge.

Duplicate profile names created on different devices receive numeric suffixes.

### Conflicts and deletions

Each record version has a vector clock describing which changes it follows. A version that follows another replaces it. If two devices independently change the same record, Learnium retains both versions as a conflict.

While the conflict is unresolved, Learnium displays a live version in preference to a deleted one, then chooses the most recent version. The user can choose **Keep current**, **Use other version**, or, for challenges and entries, **Keep both**.

Deletions are synchronised as deletion records, called tombstones. After merging, `src/core/sync/integrity.js` checks relationships between records and repairs problems such as missing parents or circular hierarchies where possible. Incoming data is also validated and sanitised.

### Scheduling and recovery

Synchronisation runs at startup, about three seconds after local changes, when the browser comes back online, when the user returns to the app, and every minute while the app is visible. When the profile has local data or has synchronised before, Learnium opens immediately and synchronises in the background. On the first synchronisation of an empty profile, startup waits up to five seconds to download its data, and the user can choose to continue with local data immediately. The top-bar indicator distinguishes changes saved on the device from data synchronised with Google Drive. Failed attempts are retried. After two failed attempts, when offline, or when synchronisation takes longer than 30 seconds, a non-blocking notice offers **Retry** and **Continue with local data**.

Switching profiles saves pending changes and displays **Switching to [Profile Name]** while the selected profile opens. The choice is saved locally and uploaded to Cloudflare by the newly opened page, and Google Drive synchronisation then runs in the background.

Each profile keeps the latest three regular recovery snapshots in Google Drive. Snapshots are created initially, after 25 change packs, when there are changes and a day has passed, or when requested manually. A user downloads a snapshot and restores it through **Backup & data**.

### Storage warnings and cleanup

When Google Drive is not connected, a full-width warning banner appears below the navigation bar. A signed-in user who has not connected Drive sees **Connect now**. Users whose Drive was disconnected see **Reconnect**, and guests see **Sign in to connect**. Each button opens the Google Drive dialog.

Learnium reads the storage quota of the connected Google account, which includes space used by Gmail and Google Photos. A second banner warns when at least 85% of the storage is used. If Drive is full, new changes remain saved in the browser.

**Manage storage**, available from the Google Drive dialog, and **Settings → Backup & data → Export, delete, or restore selected challenges** open the same storage manager. It lists challenges across the current workspace's profiles, largest first.

- **Export selected** downloads the selected challenges and their related content, attachments, and practice history in the existing backup formats.
- **Delete selected permanently** removes the selected challenges, their content, attachments, and practice history from this device and other synchronised devices. Deletion records prevent other devices from restoring the deleted content.
- **Clean synchronisation history** replaces older change packs and recovery snapshots with one current recovery snapshot per profile. Permanent deletion performs this cleanup for the affected profiles when Drive is connected.
- **Restore exported challenges** adds challenges from a backup to the existing data. Each challenge returns to its original profile if that profile still exists, or to the current profile otherwise. Identical challenges are skipped, and a different existing version is kept alongside the imported copy.

Cleanup saves a local journal containing the replacement snapshot, uploads and verifies that snapshot, and removes superseded files. If Drive is full, Learnium removes superseded files in stages while keeping the replacement in the local journal. An interrupted cleanup resumes on the next synchronisation. Other devices read the compacted snapshot to receive the deletions. Cleanup stops if it detects changes from another device that have not yet been applied locally.

## Backups and restore

A backup is a portable JSON copy controlled by the user. Synchronisation keeps devices up to date, including propagating deletions and restored data. Keeping separate downloaded backups protects against accidental changes that synchronisation would spread.

Full backups include all learning stores, including data belonging to modules that are not currently registered. Exports of selected challenges include only those challenges and their related records. Backups exclude the device-specific backup folder handle, internal synchronisation records, Learnium sessions, and Google credentials. Backup files are not encrypted.

| Backup | Format identifier | Structure |
| --- | --- | --- |
| One profile | `chess-notebook-backup` | Format version, metadata, optional `profile`, and `data` containing the stores |
| Several profiles | `learnium-2-profiles-backup` | Format version, metadata, and a `profiles` array containing each profile's name, ID, and data |

Both formats currently use `formatVersion: 1`. The single-profile identifier remains `chess-notebook-backup` for compatibility. Downloaded filenames use the Learnium 2 name:

- `learnium-2-backup-YYYYMMDD.json` for manual downloads.
- `learnium-2-before-restore-YYYY-MM-DD.json` for the copy downloaded before replacing data.
- `learnium-2-auto-<timestamp>.json` for automatic folder backups.
- `learnium-2-recovery-YYYY-MM-DD.json` for downloaded Drive recovery snapshots.
- `learnium-2-<challenge-or-exported-challenges>-YYYYMMDD.json` for challenges exported from the storage manager.

### Restore process

1. Read the file and check its format and version.
2. Validate unique keys, references between records, and the entry hierarchy.
3. Run each module's `data.prepareRestore()` and `data.validate()` to sanitise and check module data.
4. Determine destination profiles. With one local profile and one profile in the file, ask to replace the current profile. Otherwise, let the user choose one or all saved profiles and map each to an existing or new profile.
5. Download a recovery copy of any existing destination profiles.
6. Replace each destination's data in a single database transaction, preserving its local backup folder and internal synchronisation settings.

The restore process in **Backup & data** copies data into the chosen destination; the source profile ID does not determine the storage location. A new destination receives a new profile ID, and an existing destination keeps its name. Each destination in one restore operation must be different.

To add selected challenges to existing data, use **Restore exported challenges** in the storage manager.

Each profile is restored atomically. A restore involving several profiles processes them one after another, so an error can leave some profiles already restored; the application reports this to the user. When Google Drive is connected, Core also saves a pre-restore recovery copy, and the restored data synchronises to other devices.

### Automatic folder backups

Automatic backups use the browser's File System Access API. After changes, Core waits briefly and writes a backup to each connected folder. With multiple profiles, each automatic backup contains all profiles in the workspace. Core reads the written file back to verify it, then keeps the five newest automatic copies. Manual downloads are never removed by this rotation.

## Community content

Publishing creates a versioned package containing only the selected learning content. Each module's `community` adapter defines the allowed fields. Progress, practice sessions, and personal answers are excluded; notes and Chess analysis are included only when selected.

Imported copies receive new identifiers and are written to the existing IndexedDB stores in one transaction. The copied challenge stores `community` information identifying the source, creator, version, and republishing permission. A creator's local challenge may store `communityPublication`, which links it to a publication; the server always determines who can edit that publication. These optional fields are preserved by synchronisation and backups and grant no server permissions.

Community publications, comments, reactions, feedback, and administrative permissions belong to the Learnium account. Signed-in users can comment, react, and send feedback without connecting Google Drive. Publishing or updating a challenge requires a connected Drive, and the published file is stored in that Drive.

The same Cloudflare D1 database also stores feedback and replies, [notifications](14-community.md#notifications), announcements, and usage statistics. Announcement content, read states, reactions, poll votes, comments, and reports are stored there, while announcement images, videos, and attachments are stored in Google Drive. It stores all profile names and colours for signed-in accounts as private account information. Only profiles used for Community content or feedback have their names shared through Community. The visitor identifier and the usage statistics preference are stored in the browser and are not included in backups. See [Community](14-community.md) for the Community and administration features.

## Setup and testing

- [Google Drive synchronisation](13-google-drive-sync.md) explains how to set up the authentication service and Google OAuth.
- [Community](14-community.md) explains how to enable Community and administer it.
- Run the account browser tests with `node tests/accounts.browser.cjs`, the reset and deletion tests with `node tests/account-reset.browser.cjs`, the profile browser tests with `node tests/profiles.browser.cjs`, and the synchronisation tests with `node tests/google-drive-sync.browser.cjs`. See [Testing](06-development-and-deployment.md#testing) for the required setup.

## Compatibility rules

- Keep existing database names, module IDs, store names, and backup format identifiers stable.
- Continue to read older records that lack newer optional fields, using default values.
- Preserve data for unknown or unavailable modules.
- Shared tools no longer carry module-specific data. A module declares outdated fields in `data.outdatedSharedTools`: Web Development removes `web` from shared-tool entries and `coding` sessions linked to an Exercise, and Rubik's Cube removes `cube` from shared-tool entries. `src/core/syllabus/data/cleanup.js` applies this when Core loads local data, restores a backup, merges synchronised data, and publishes or copies a Community challenge. The cleanup keeps the entries themselves and all Specialised Tools data, and running it again changes nothing. Older backups remain readable.
- If a new database store becomes necessary, add it to Core and include it in backup, restore, synchronisation, integrity checks, and profile cleanup. Consider the effect on compatibility with Chess Notebook before changing the database version.
- Keep device-specific settings and credentials out of portable backups and synchronised learning data.
