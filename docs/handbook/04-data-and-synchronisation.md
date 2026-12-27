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

## Learning database

`src/core/db.js` opens the current profile's database at version 1. Every profile uses the same six object stores:

| Store | Key | Contents |
| --- | --- | --- |
| `challenges` | `id` | Challenge title, discipline (`moduleId`), objective, description, dates, ordering, and completion |
| `entries` | `id` | Syllabus content. Each entry has a `challengeId`, a `parentId`, a `type`, and content-specific fields |
| `sessions` | `id` | Practice and training history |
| `annotations` | `id` | Chess analysis comments and board markings, linked to an entry |
| `settings` | `key` | Preferences, per-challenge module documents, attachments, and internal synchronisation records |
| `imports` | `id` | Records of imported content |

An entry with no `parentId` is at the root of its challenge. Otherwise, its parent must be an Item in the same challenge. The hierarchy cannot contain cycles.

Challenges and entries normally carry `createdAt`, `updatedAt`, ordering fields, and a completion state. Deleting a challenge sets `deletedAt` on the challenge and its entries, hiding them while retaining training history. Deleting an individual entry in the shared syllabus also marks that entry and its descendants as deleted and removes their attachments and practice sessions.

### Module data

Modules use two main storage patterns:

1. **Individual records.** The shared syllabus stores entries, practice sessions, and import records in the corresponding stores. `createStorage()` in `src/core/syllabus/data/storage.js` scopes these operations to one challenge and rejects records belonging to another challenge. Web Development stores specialised fields in `entry.web`; Rubik's Cube uses `entry.cube`.
2. **Per-challenge documents.** `context.storage.load()` and `context.storage.save(value)` store a JSON value in `settings` under `module:<moduleId>:<challengeId>`. The shared syllabus keeps sorting preferences there.

Shared syllabus attachments are stored as base64 data in `settings` under `<moduleId>-asset:<challengeId>:<assetId>`. Chess also stores sorting preferences under `sort:<challengeId>:...`.

Store persistent data as JSON-compatible values so that it can be exported. Use Core storage and call `scheduleAutomaticBackup()` after direct writes; the shared syllabus and `context.storage` already do this.

## Accounts and profiles

The profile registry is stored in localStorage under `learnium2-profiles`. It contains one or more **workspaces**, each representing an account. The initial workspace is `main`, with one profile whose ID is `default`.

The first Google sign-in assigns that Google account as the owner of an unowned workspace. Signing in with a different Google account opens that account's existing workspace or creates a new one. All profiles in a workspace share one Google connection.

| Profile location | Learning database | Synchronisation database |
| --- | --- | --- |
| Default profile in `main` | `chess-notebook-local` | `learnium-2-sync` |
| Additional profile in `main` | `learnium-2-profile-<id>` | `learnium-2-sync-<id>` |
| Profile in another workspace | `learnium-2-workspace-<workspace>-profile-<id>` | `learnium-2-workspace-<workspace>-sync-<id>` |

The original database name is retained so that Learnium 2 can open existing Chess Notebook data. If both applications run in the same browser at the same address, they share that database.

Each page is bound to one workspace and profile when it loads. The tab remembers its selection in sessionStorage. Switching profiles saves pending work and reloads the page, which prevents pending operations from being written into a different profile.

To access another profile without switching, `src/core/profile-bridge.js` loads a hidden same-origin frame for that profile. The frame starts only the bridge and exposes operations for exporting, validating, restoring, synchronising, and backing up that profile's data. The parent checks the frame's origin and source before using it.

### Profile capacity

`DEFAULT_PROFILE_LIMIT` in `src/core/profiles.js` is **3**. Additional profiles are created only when the user requests them. Set the constant to a larger number, or to `null`, to change the default capacity.

`setProfileLimit(limit)` sets a limit for the current workspace on the current device. A future paid plan could call it after checking the user's entitlement. Lowering a limit keeps existing profiles and prevents creating additional ones until the account is below the limit. If offline devices create profiles at the same time, synchronisation preserves all of them, even when the total exceeds the limit.

### Profile deletion

Deleting a profile records a permanent deletion marker for that profile ID and removes its local databases. The marker synchronises so that other devices also remove the profile. Downloaded backups remain available. At least one profile must remain in a workspace.

Profiles and workspaces separate data within the application. They do not provide password protection or encrypt learning data.

## Google sign-in

Google sign-in and Google Drive connection are the same operation. Normal sign-in requests only the `https://www.googleapis.com/auth/drive.appdata` scope, which gives access to the application's hidden Drive folder. When a user first publishes to Community, Learnium also requests `https://www.googleapis.com/auth/drive.file` to create and manage published files. It reads the user's identity from Google Drive's account information.

The authorisation flow is:

1. The browser starts an OAuth 2.0 flow with state and PKCE checks through the Cloudflare Worker.
2. The Worker redirects the user to Google and receives the authorisation callback.
3. The browser completes the flow with the Worker. The Worker uses the Google client secret to exchange the authorisation code.
4. The browser receives an access token and an encrypted refresh credential. The Worker renews access when needed.

The Worker is stateless and stores no learning data or user credentials. The client secret is stored only in Cloudflare. The browser keeps connection information in its synchronisation database, separately from learning data, so credentials are excluded from backups.

Signing out removes the connection from the current device and keeps local and Drive data. Other devices remain connected. Users can revoke the Google permission entirely from their Google Account settings.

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
| `learnium-2-profiles` | Profile names, colours, and deletion information |

These identifiers also keep Learnium 2 data separate from the earlier Learnium application. The separate identifiers for additional profiles prevent older versions of Learnium from mixing their data into the default profile. A synchronisation run updates the profile list first, then the current profile, then the other profiles through the profile bridge.

For profile metadata, the most recent update wins, and deletion of a profile is permanent. Duplicate profile names created on different devices receive numeric suffixes.

### Conflicts and deletions

Each record version has a vector clock describing which changes it follows. A version that follows another replaces it. If two devices independently change the same record, Learnium retains both versions as a conflict.

While the conflict is unresolved, Learnium displays a live version in preference to a deleted one, then chooses the most recent version. The user can choose **Keep current**, **Use other version**, or, for challenges and entries, **Keep both**.

Deletions are synchronised as deletion records, called tombstones. After merging, `src/core/sync/integrity.js` checks relationships between records and repairs problems such as missing parents or circular hierarchies where possible. Incoming data is also validated and sanitised.

### Scheduling and recovery

Synchronisation runs at startup, about three seconds after local changes, when the browser comes back online, when the user returns to the app, and every minute while the app is visible. Startup waits up to five seconds for synchronisation before continuing with local data. The user can also choose to continue with local data immediately. Failed attempts are retried.

Each profile keeps the latest three regular recovery snapshots in Google Drive. Snapshots are created initially, after 25 change packs, when there are changes and a day has passed, or when requested manually. A user downloads a snapshot and restores it through **Backup & data**.

## Backups and restore

A backup is a portable JSON copy controlled by the user. Synchronisation keeps devices up to date, including propagating deletions and restored data. Keeping separate downloaded backups protects against accidental changes that synchronisation would spread.

Backups include all learning stores, including data belonging to modules that are not currently registered. They exclude the device-specific backup folder handle, internal synchronisation records, and Google credentials. Backup files are not encrypted.

| Backup | Format identifier | Structure |
| --- | --- | --- |
| One profile | `chess-notebook-backup` | Format version, metadata, optional `profile`, and `data` containing the stores |
| Several profiles | `learnium-2-profiles-backup` | Format version, metadata, and a `profiles` array containing each profile's name, ID, and data |

Both formats currently use `formatVersion: 1`. The single-profile identifier remains `chess-notebook-backup` for compatibility. Downloaded filenames use the Learnium 2 name:

- `learnium-2-backup-YYYYMMDD.json` for manual downloads.
- `learnium-2-before-restore-YYYY-MM-DD.json` for the copy downloaded before replacing data.
- `learnium-2-auto-<timestamp>.json` for automatic folder backups.
- `learnium-2-recovery-YYYY-MM-DD.json` for downloaded Drive recovery snapshots.

### Restore process

1. Read the file and check its format and version.
2. Validate unique keys, references between records, and the entry hierarchy.
3. Run each module's `data.prepareRestore()` and `data.validate()` to sanitise and check module data.
4. Determine destination profiles. With one local profile and one profile in the file, ask to replace the current profile. Otherwise, let the user choose one or all saved profiles and map each to an existing or new profile.
5. Download a recovery copy of any existing destination profiles.
6. Replace each destination's data in a single database transaction, preserving its local backup folder and internal synchronisation settings.

Restoring copies data into the chosen destination; the source profile ID does not determine the storage location. A new destination receives a new profile ID, and an existing destination keeps its name. Each destination in one restore operation must be different.

Each profile is restored atomically. A restore involving several profiles processes them one after another, so an error can leave some profiles already restored; the application reports this to the user. When Google Drive is connected, Core also saves a pre-restore recovery copy, and the restored data synchronises to other devices.

### Automatic folder backups

Automatic backups use the browser's File System Access API. After changes, Core waits briefly and writes a backup to each connected folder. With multiple profiles, each automatic backup contains all profiles in the workspace. Core reads the written file back to verify it, then keeps the five newest automatic copies. Manual downloads are never removed by this rotation.

## Community content

Publishing creates a versioned package containing only the selected learning content. Each module's `community` adapter defines the allowed fields. Progress, practice sessions, and personal answers are excluded; notes and Chess analysis are included only when selected.

Imported copies receive new identifiers and are written to the existing IndexedDB stores in one transaction. The copied challenge stores `community` information identifying the source, creator, version, and republishing permission. A creator's local challenge may store `communityPublication`, which links it to a publication; the server always determines who can edit that publication. These optional fields are preserved by synchronisation and backups and grant no server permissions.

The Community database also stores feedback and replies, announcements, and usage statistics. Only the names of profiles used for Community content or feedback are sent to this database. The visitor identifier and the usage statistics preference are stored in the browser and are not included in backups. See [Community](14-community.md) for the Community and administration features.

## Setup and testing

- [Google Drive synchronisation](13-google-drive-sync.md) explains how to set up the authentication service and Google OAuth.
- [Community](14-community.md) explains how to enable Community and administer it.
- Run the profile browser tests with `node tests/profiles.browser.cjs` and the synchronisation tests with `node tests/google-drive-sync.browser.cjs`. See [Testing](06-development-and-deployment.md#testing) for the required setup.

## Compatibility rules

- Keep existing database names, module IDs, store names, and backup format identifiers stable.
- Continue to read older records that lack newer optional fields, using default values.
- Preserve data for unknown or unavailable modules.
- If a new database store becomes necessary, add it to Core and include it in backup, restore, synchronisation, integrity checks, and profile cleanup. Consider the effect on compatibility with Chess Notebook before changing the database version.
- Keep device-specific settings and credentials out of portable backups and synchronised learning data.
